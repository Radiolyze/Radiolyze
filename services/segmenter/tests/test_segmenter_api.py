"""The HTTP surface with real jobs: own processes, a PACS, files on disk."""

from __future__ import annotations

import time

import pytest

from .conftest import ct_series

TWO_ORGANS = "write('spleen', (8, 16, 16)); write('liver', (8, 12, 12))"


def _start(client, job_id: str, preset: str = "bone") -> str:
    body = {"job_id": job_id, "study_uid": "1.2.3", "series_uid": "1.2.3.4"}
    response = client.post(f"/segment/{preset}", json=body)
    assert response.status_code == 202, response.text
    return response.json()["status"]


def _wait(client, job_id: str, until=lambda s: s["status"] in {"done", "failed"}) -> dict:
    deadline = time.monotonic() + 60
    status = {}
    while time.monotonic() < deadline:
        status = client.get(f"/jobs/{job_id}").json()
        if until(status):
            return status
        time.sleep(0.05)
    raise AssertionError(f"Timed out; last={status}")


def _is_calculating(status: dict) -> bool:
    return status["progress"] >= 0.2


def test_bone(client, tmp_path):
    assert "bone" in client.get("/health").json()["presets"]
    assert _start(client, "job-1") == "queued"

    status = _wait(client, "job-1")
    assert (status["status"], status["progress"], status["error"]) == ("done", 1.0, None)
    [bone] = status["manifest"]["labels"]
    assert bone["name"] == "bone"
    assert bone["volume_ml"] > 0
    assert client.get("/jobs/job-1/manifest").json() == status["manifest"]

    assert client.get("/jobs/job-1/mesh/1").content.startswith(b"glTF")
    assert b"<VTKFile" in client.get("/jobs/job-1/mesh/1?format=vtp").content
    assert client.get("/jobs/job-1/mask/1").content
    names = {p.name for p in (tmp_path / "data" / "job-1").rglob("*") if p.is_file()}
    assert {"manifest.json", "1.glb", "1.vtp", "1_bone.nii.gz"} <= names


def test_total(client, total_segmentator):
    total_segmentator(TWO_ORGANS)
    _start(client, "job-1", "total")
    status = _wait(client, "job-1")
    assert status["error"] is None
    assert [label["name"] for label in status["manifest"]["labels"]] == ["liver", "spleen"]


def test_total_is_refused_without_totalsegmentator(client, monkeypatch):
    from app import main

    monkeypatch.setattr(main, "_totalseg_version", lambda: None)
    body = {"job_id": "job-1", "study_uid": "1", "series_uid": "2"}
    assert client.post("/segment/total", json=body).status_code == 503


@pytest.mark.parametrize("preset", ["bone", "total"])
def test_an_unsuitable_series_fails_for_good(client, pacs, preset):
    del pacs.series[10]
    _start(client, "gap", preset)
    status = _wait(client, "gap")
    assert status["status"] == "failed"
    assert "missing" in status["error"]
    assert status["retryable"] is False

    pacs.series = ct_series(modality="MR")
    _start(client, "mr", preset)
    status = _wait(client, "mr")
    assert "CT" in status["error"]
    assert status["retryable"] is False


def test_a_pacs_failure_may_be_retried_with_the_same_id(client, pacs):
    series, pacs.series = pacs.series, []
    _start(client, "job-1")
    status = _wait(client, "job-1")
    assert (status["status"], status["retryable"]) == ("failed", True)

    pacs.series = series
    _start(client, "job-1")
    assert _wait(client, "job-1")["status"] == "done"


def test_the_service_answers_while_a_job_keeps_the_cpu_busy(client, total_segmentator):
    # Holds Python's interpreter lock all the time, like the worst of numpy code.
    total_segmentator("while True: pass")
    _start(client, "job-1", "total")
    _wait(client, "job-1", _is_calculating)

    started = time.monotonic()
    for _ in range(10):
        assert client.get("/jobs/job-1").json()["status"] == "running"
    assert time.monotonic() - started < 2
    client.delete("/jobs/job-1")


def test_a_job_that_is_sent_again_is_not_started_again(client, pacs, total_segmentator):
    total_segmentator("time.sleep(1); " + TWO_ORGANS)
    _start(client, "job-1", "total")
    _wait(client, "job-1", _is_calculating)
    assert _start(client, "job-1", "total") == "running"
    _wait(client, "job-1")
    assert _start(client, "job-1", "total") == "done"
    assert pacs.series_requests == 1


def test_cancelling_stops_the_job_and_lets_the_next_one_run(client, total_segmentator):
    total_segmentator("time.sleep(600)")
    _start(client, "running", "total")
    _start(client, "waiting", "total")
    _start(client, "next", "bone")
    _wait(client, "running", _is_calculating)
    assert client.get("/jobs/waiting").json()["status"] == "queued"

    for job_id in ("waiting", "running"):
        assert client.delete(f"/jobs/{job_id}").status_code == 204
    for job_id in ("waiting", "running"):
        status = _wait(client, job_id)
        assert (status["error"], status["retryable"]) == ("Cancelled", False)
    assert _wait(client, "next")["status"] == "done"
    assert client.delete("/jobs/unknown").status_code == 204


def test_running_out_of_memory_is_reported(client, total_segmentator):
    """The kernel kills the job then, and leaves the service alone."""
    total_segmentator("os.kill(os.getpid(), signal.SIGKILL)")
    _start(client, "job-1", "total")
    status = _wait(client, "job-1")
    assert status["status"] == "failed"
    assert "memory" in status["error"]
    assert status["retryable"] is False


def test_a_restart_of_the_service_fails_running_jobs(client, total_segmentator):
    from app import jobs

    total_segmentator("time.sleep(600)")
    _start(client, "job-1", "total")
    _wait(client, "job-1", _is_calculating)
    # Killed without notice: the next instance knows only the file.
    status = jobs.JobRunner().get("job-1")
    assert (status.status, status.error, status.retryable) == ("failed", jobs.INTERRUPTED, True)

    jobs.runner.shutdown()
    status = client.get("/jobs/job-1").json()
    assert (status["error"], status["retryable"]) == (jobs.INTERRUPTED, True)


def test_unknown_jobs_and_ids_that_leave_the_directory(client):
    assert client.get("/jobs/nope").status_code == 404
    assert client.get("/jobs/nope/manifest").status_code == 404
    body = {"job_id": "../outside", "study_uid": "1", "series_uid": "2"}
    assert client.post("/segment/bone", json=body).status_code == 422


def test_preprocessing_for_the_ai(client):
    response = client.post("/preprocess/medgemma", json={"study_uid": "1", "series_uid": "2"})
    assert response.status_code == 200
    assert response.json()["total_count"] == 24
