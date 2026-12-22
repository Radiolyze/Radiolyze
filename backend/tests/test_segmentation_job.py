"""The worker's side of a segmentation: following the segmenter, and giving up."""

from __future__ import annotations

from datetime import timedelta

import httpx
import pytest
from rq.job import Job

from app import tasks
from app.models import AuditEvent, SegmentationJob
from app.queue import get_dead_letter_queue, get_queue, get_redis, get_segmentation_queue
from app.utils.time import utc_now

URL = "/api/v1/segmentation/jobs"
MANIFEST = {"labels": [{"id": 1}]}


class FakeSegmenter:
    """Answers status requests one after the other, the last one for ever."""

    def __init__(self, *answers: dict | Exception) -> None:
        self.answers = list(answers)
        self.submitted: list[str] = []
        self.cancelled: list[str] = []

    def submit(self, *, job_id: str, **_: str) -> None:
        self.submitted.append(job_id)

    def status(self, _job_id: str) -> dict:
        answer = self.answers.pop(0) if len(self.answers) > 1 else self.answers[0]
        if isinstance(answer, Exception):
            raise answer
        return answer


@pytest.fixture()
def segmenter(monkeypatch):
    monkeypatch.setenv("SEGMENTATION_POLL_INTERVAL", "0")
    monkeypatch.setattr(tasks, "get_current_job", lambda: None)

    def install(*answers: dict | Exception) -> FakeSegmenter:
        fake = FakeSegmenter(*answers)
        monkeypatch.setattr(tasks, "submit_segmentation", fake.submit)
        monkeypatch.setattr(tasks, "get_job_status", fake.status)
        monkeypatch.setattr(tasks, "cancel_segmentation", fake.cancelled.append)
        return fake

    return install


@pytest.fixture()
def payload(client) -> dict:
    body = {"study_uid": "1.2", "series_uid": "1.2.3", "preset": "total"}
    return {**body, "job_id": client.post(URL, json=body).json()["job_id"]}


def _job(db, payload: dict) -> SegmentationJob:
    db.expire_all()
    return db.get(SegmentationJob, payload["job_id"])


def _dead_letters() -> int:
    return get_dead_letter_queue("segmentation").count


def test_it_has_a_queue_of_its_own(client, payload):
    assert get_segmentation_queue().job_ids == [payload["job_id"]]
    assert get_queue().count == 0
    # RQ would stop it without a reason, so the task has to be first.
    rq_job = Job.fetch(payload["job_id"], connection=get_redis())
    assert rq_job.timeout > 1800
    assert set(client.get("/api/v1/metrics").json()["dead_letter_queue_counts"]) == {
        "failed-inference",
        "failed-segmentation",
    }


def test_success_despite_a_segmenter_that_does_not_answer_for_a_moment(db, payload, segmenter):
    fake = segmenter(
        {"status": "running", "progress": 0.2},
        httpx.ReadTimeout("busy"),
        httpx.ConnectError("restarting"),
        {"status": "done", "progress": 1.0, "manifest": MANIFEST},
    )
    assert tasks.run_segmentation_job(payload)["status"] == "finished"
    job = _job(db, payload)
    assert (job.status, job.progress, job.manifest_json) == ("finished", 1.0, MANIFEST)
    assert fake.submitted == [payload["job_id"]]


def test_a_failure_worth_retrying_is_left_to_the_queue(db, payload, segmenter):
    segmenter({"status": "failed", "error": "PACS unreachable", "retryable": True})
    with pytest.raises(RuntimeError, match="PACS unreachable"):
        tasks.run_segmentation_job(payload)
    assert _job(db, payload).error_message == "PACS unreachable"
    assert _dead_letters() == 1


def test_a_permanent_failure_is_not_repeated(db, payload, segmenter, monkeypatch):
    class WithRetriesLeft:
        retries_left = 3

    monkeypatch.setattr(tasks, "get_current_job", WithRetriesLeft)
    segmenter({"status": "failed", "error": "Slices are missing", "retryable": False})
    # Returns, because RQ repeats what raises.
    assert tasks.run_segmentation_job(payload) == {"status": "failed"}
    job = _job(db, payload)
    assert (job.status, job.error_message) == ("failed", "Slices are missing")
    assert _dead_letters() == 0
    assert db.query(AuditEvent).filter_by(event_type="segmentation_failed").count() == 1


def test_a_job_that_takes_too_long_is_stopped(db, payload, segmenter, monkeypatch):
    monkeypatch.setenv("SEGMENTATION_JOB_TIMEOUT", "0.05")
    fake = segmenter({"status": "running", "progress": 0.2})
    assert tasks.run_segmentation_job(payload) == {"status": "failed"}
    assert "SEGMENTATION_JOB_TIMEOUT" in _job(db, payload).error_message
    assert fake.cancelled == [payload["job_id"]]


def test_a_segmenter_that_is_gone_for_good_fails_the_attempt(db, payload, segmenter, monkeypatch):
    monkeypatch.setattr(tasks, "_SEGMENTER_UNREACHABLE_AFTER_S", 0.05)
    segmenter(httpx.ConnectError("down"))
    with pytest.raises(httpx.ConnectError):
        tasks.run_segmentation_job(payload)


def test_deleting_a_job_stops_it(client, db, payload, segmenter, monkeypatch):
    from app.api import segmentation

    cancelled: list[str] = []
    monkeypatch.setattr(segmentation, "cancel_segmentation", cancelled.append)
    fake = segmenter({"status": "running", "progress": 0.2})
    original = fake.status

    def deleted_meanwhile(job_id: str) -> dict:
        assert client.delete(f"{URL}/{job_id}").status_code == 204
        return original(job_id)

    monkeypatch.setattr(tasks, "get_job_status", deleted_meanwhile)
    assert tasks.run_segmentation_job(payload) == {"status": "deleted"}
    assert cancelled == [payload["job_id"]]


@pytest.mark.parametrize(
    ("status", "minutes", "in_queue", "expected"),
    [
        ("queued", 300, True, "queued"),
        ("queued", 300, False, "failed"),
        ("queued", 0, False, "queued"),
        ("started", 10, False, "started"),
        ("started", 25, True, "failed"),
    ],
)
def test_only_a_job_nobody_works_on_is_given_up(
    client, db, payload, status, minutes, in_queue, expected
):
    if not in_queue:
        Job.fetch(payload["job_id"], connection=get_redis()).delete()
    job = _job(db, payload)
    job.status = status
    job.updated_at = utc_now() - timedelta(minutes=minutes)
    db.commit()
    assert client.get(f"{URL}/{payload['job_id']}").json()["status"] == expected


def test_the_worker_runs_the_retries(monkeypatch):
    """RQ only starts a delayed retry if one of its workers has a scheduler."""
    from app import worker

    calls: list[tuple] = []

    class FakeWorker:
        def __init__(self, queues, connection) -> None:
            calls.append(tuple(queues))

        def work(self, **options) -> None:
            calls.append(options)

    monkeypatch.setattr(worker, "Worker", FakeWorker)
    monkeypatch.setattr("sys.argv", ["worker"])
    worker.main()
    monkeypatch.setattr("sys.argv", ["worker", "segmentation"])
    worker.main()
    with_scheduler = {"with_scheduler": True}
    assert calls == [
        ("inference", "segmentation"),
        with_scheduler,
        ("segmentation",),
        with_scheduler,
    ]
