"""Mock output is invented text: it must never pass for a model's reading.

Two rules, for every task family: a mock is recorded under a ``mock-`` model
name whatever model was requested, and a failing model fails the request unless
``VLLM_FALLBACK_TO_MOCK`` asks for the mock explicitly.
"""

from __future__ import annotations

import asyncio
import json
from unittest.mock import patch

import httpx
import pytest

from app import inference_clients, tasks
from app.asr_providers import transcribe_audio
from app.models import AuditEvent, InferenceJob, Report

REAL_MODEL = "medgemma-radiology"
UIDS = {"study_uid": "1.2", "series_uid": "1.2.3"}

FAMILIES = {
    "impression": lambda: inference_clients.generate_impression_text("Rundherd rechts."),
    "summary": lambda: inference_clients.generate_inference_summary_text(
        "Rundherd rechts.", model_name=REAL_MODEL
    ),
    "localize": lambda: inference_clients.generate_localize_findings(
        {"wado_url": "http://orthanc/foo", "series_modality": "CR"}, model_name=REAL_MODEL
    ),
    "volume": lambda: inference_clients.generate_volume_inference_summary(
        **UIDS, model_name=REAL_MODEL
    ),
    "comparison": lambda: inference_clients.generate_comparison_text(
        current_study_uid="1.2",
        current_series_uid="1.2.3",
        prior_study_uid="1.1",
        prior_series_uid="1.1.3",
        model_name=REAL_MODEL,
    ),
}
all_families = pytest.mark.parametrize("call", FAMILIES.values(), ids=FAMILIES.keys())

PREPROCESS = {"slices": [{"index": 1, "data_url": "data:image/png;base64,A"}]}


@pytest.fixture
def broken_vllm(monkeypatch):
    """vLLM is configured but down; the fallback flag is left at its default."""
    monkeypatch.setenv("VLLM_ENABLED", "true")
    monkeypatch.setenv("VLLM_MODEL_NAME", REAL_MODEL)
    monkeypatch.delenv("VLLM_FALLBACK_TO_MOCK", raising=False)
    with (
        patch("app.vllm_client._vllm_chat_completion", side_effect=httpx.ConnectError("down")),
        patch("app.segmentation_client.preprocess_for_medgemma", return_value=PREPROCESS),
    ):
        yield


@all_families
def test_a_demo_result_names_the_mock_not_the_requested_model(call) -> None:
    *_, model, metadata = call()

    assert model.startswith("mock-")
    assert metadata["provider"] == "mock"


@all_families
def test_a_failing_model_fails_the_request_by_default(broken_vllm, call) -> None:
    with pytest.raises(RuntimeError, match="failed"):
        call()


@all_families
def test_the_opt_in_fallback_is_labelled_too(broken_vllm, monkeypatch, call) -> None:
    monkeypatch.setenv("VLLM_FALLBACK_TO_MOCK", "true")

    *_, model, metadata = call()

    assert model.startswith("mock-")
    assert metadata["provider"] == "mock"
    assert "down" in metadata["error"]


@pytest.mark.parametrize("family", ["volume", "comparison"])
def test_a_failing_segmenter_fails_the_request_by_default(broken_vllm, family) -> None:
    with patch(
        "app.segmentation_client.preprocess_for_medgemma",
        side_effect=httpx.ConnectError("segmenter down"),
    ):
        with pytest.raises(RuntimeError, match="preprocess failed"):
            FAMILIES[family]()


@pytest.mark.parametrize(
    "generate",
    [
        inference_clients.generate_impression_text,
        inference_clients.generate_inference_summary_text,
    ],
)
def test_nothing_to_read_is_an_error_not_a_random_summary(broken_vllm, generate) -> None:
    with pytest.raises(RuntimeError, match="neither findings text nor images"):
        generate("  ")


def test_localize_without_an_image_does_not_report_no_findings() -> None:
    with pytest.raises(RuntimeError, match="wado_url"):
        inference_clients.generate_localize_findings({"series_modality": "CR"})


# --- What ends up in the database ---------------------------------------------


def _run_job(report_id: str) -> None:
    tasks.run_inference_job(
        {
            "job_id": "job-1",
            "report_id": report_id,
            "study_id": "study-1",
            "findings_text": "Rundherd rechts.",
            "model_version": REAL_MODEL,
        }
    )


def test_an_outage_leaves_the_report_alone_and_the_job_failed(
    broken_vllm, db, sample_report
) -> None:
    report_id = sample_report["id"]
    before = db.get(Report, report_id).impression_text

    with pytest.raises(RuntimeError):
        _run_job(report_id)

    db.expire_all()
    assert db.get(Report, report_id).impression_text == before
    job = db.get(InferenceJob, "job-1")
    assert job.status == "failed"
    assert job.summary_text is None


def test_a_demo_job_is_stored_and_audited_as_a_mock(db, sample_report) -> None:
    _run_job(sample_report["id"])

    db.expire_all()
    job = db.get(InferenceJob, "job-1")
    assert job.status == "finished"
    assert job.model_version == "mock-medgemma-0.1"
    event = db.query(AuditEvent).filter(AuditEvent.event_type == "inference_completed").one()
    assert event.metadata_json["model_version"] == "mock-medgemma-0.1"
    assert event.metadata_json["requested_model"] == REAL_MODEL


# --- Streaming ----------------------------------------------------------------


def _collect_stream(monkeypatch, tokens: list[str]) -> list[str]:
    """Stream from a vLLM that sends ``tokens`` and then drops the connection."""

    class _Dropping(httpx.AsyncByteStream):
        async def __aiter__(self):
            for token in tokens:
                chunk = {"choices": [{"delta": {"content": token}}]}
                yield f"data: {json.dumps(chunk)}\n\n".encode()
            raise httpx.ReadError("connection reset")

    transport = httpx.MockTransport(lambda _request: httpx.Response(200, stream=_Dropping()))
    real_client = httpx.AsyncClient
    monkeypatch.setattr(
        "app.inference_clients.impression.httpx.AsyncClient",
        lambda **kwargs: real_client(transport=transport, **kwargs),
    )

    received: list[str] = []

    async def _collect() -> None:
        async for token in inference_clients.generate_impression_stream("Rundherd."):
            received.append(token)

    try:
        asyncio.run(_collect())
    except RuntimeError:
        received.append("<raised>")
    return received


def test_a_dropped_stream_raises_by_default(broken_vllm, monkeypatch) -> None:
    assert _collect_stream(monkeypatch, []) == ["<raised>"]


def test_mock_text_never_continues_a_started_stream(broken_vllm, monkeypatch) -> None:
    monkeypatch.setenv("VLLM_FALLBACK_TO_MOCK", "true")

    assert _collect_stream(monkeypatch, ["Kein "]) == ["Kein ", "<raised>"]
    fallback = _collect_stream(monkeypatch, [])
    assert len(fallback) == 1
    assert fallback[0].startswith("Automatische Beurteilung")


# --- Dictation ----------------------------------------------------------------


def test_a_failing_asr_service_does_not_invent_a_dictation(monkeypatch) -> None:
    monkeypatch.setenv("MEDASR_ENABLED", "true")
    monkeypatch.delenv("MEDASR_FALLBACK_TO_MOCK", raising=False)

    with patch(
        "app.asr_providers._post_openai_compatible_transcription",
        side_effect=httpx.ConnectError("down"),
    ):
        with pytest.raises(RuntimeError, match="ASR transcription failed"):
            asyncio.run(transcribe_audio(content=b"x", filename="a.wav", content_type="audio/wav"))
