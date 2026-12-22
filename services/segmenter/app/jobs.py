"""Runs segmentations, each in a process of its own.

A segmentation keeps a CPU busy for minutes and may need more memory than there
is. In the process that answers the backend, the first made every status request
time out, and the second would take the service down.

The state of a job is a file next to its results, written by the job itself.
"""

from __future__ import annotations

import json
import logging
import os
import signal
import subprocess
import sys
import threading
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, dataclass
from pathlib import Path

from .config import data_root, job_dir, max_parallel_jobs
from .pipeline import JobRequest

logger = logging.getLogger(__name__)

INTERRUPTED = "Interrupted by a restart of the segmenter"
_SERVICE_ROOT = Path(__file__).resolve().parent.parent


@dataclass(frozen=True)
class JobState:
    status: str  # queued | running | done | failed
    progress: float = 0.0
    error: str | None = None
    # Whether a failed job may succeed if it is simply started again.
    retryable: bool = False

    @property
    def is_over(self) -> bool:
        return self.status in {"done", "failed"}


def write_state(job_id: str, state: JobState) -> None:
    """Atomic, so that a reader never sees half a file."""
    target = job_dir(job_id) / "status.json"
    tmp = target.with_suffix(f".{os.getpid()}.tmp")
    tmp.write_text(json.dumps(asdict(state)), encoding="utf-8")
    os.replace(tmp, target)


def _read_state(job_id: str) -> JobState | None:
    try:
        raw = (data_root() / job_id / "status.json").read_text(encoding="utf-8")
        return JobState(**json.loads(raw))
    except (OSError, ValueError, TypeError):
        return None


class JobRunner:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._executor: ThreadPoolExecutor | None = None
        # Jobs of this service that are not over; the process once it has started.
        self._active: dict[str, subprocess.Popen[bytes] | None] = {}
        self._cancelled: set[str] = set()
        self._is_stopping = False

    def submit(self, job: JobRequest) -> JobState:
        """Start a job, unless it is under way or done.

        The backend sends a job again when it lost contact. That must not start
        the same calculation twice.
        """
        with self._lock:
            state = self._state(job.job_id)
            if state and (job.job_id in self._active or state.status == "done"):
                return state
            if self._executor is None:
                self._is_stopping = False
                self._executor = ThreadPoolExecutor(max_parallel_jobs(), "segmentation")
            state = JobState("queued")
            write_state(job.job_id, state)
            self._active[job.job_id] = None
            self._executor.submit(self._run, job)
            return state

    def get(self, job_id: str) -> JobState | None:
        with self._lock:
            return self._state(job_id)

    def _state(self, job_id: str) -> JobState | None:
        state = _read_state(job_id)
        if state is None:
            return None
        if job_id in self._active:
            # Over only once the process is: until then it cannot be sent again.
            return JobState("running", state.progress) if state.is_over else state
        if not state.is_over:
            return JobState("failed", state.progress, INTERRUPTED, retryable=True)
        return state

    def cancel(self, job_id: str) -> bool:
        """Stop a job. Returns whether there was one to stop."""
        with self._lock:
            if job_id not in self._active:
                return False
            self._cancelled.add(job_id)
            _kill(self._active[job_id])
            return True

    def shutdown(self) -> None:
        with self._lock:
            self._is_stopping = True
            for process in self._active.values():
                _kill(process)
            executor, self._executor = self._executor, None
        if executor is not None:
            executor.shutdown(wait=True)

    def _run(self, job: JobRequest) -> None:
        process: subprocess.Popen[bytes] | None = None
        try:
            with self._lock:
                if not self._is_stopping and job.job_id not in self._cancelled:
                    process = subprocess.Popen(
                        [sys.executable, "-m", "app.run_job"],
                        stdin=subprocess.PIPE,
                        cwd=_SERVICE_ROOT,
                        # A group of its own: TotalSegmentator starts more processes.
                        start_new_session=True,
                    )
                    self._active[job.job_id] = process
            if process is not None:
                process.communicate(job.model_dump_json().encode())
        except Exception:
            logger.exception("Could not run segmentation %s", job.job_id)
        finally:
            _kill(process)
            with self._lock:
                state = _read_state(job.job_id)
                if state is None or not state.is_over:
                    progress = state.progress if state else 0.0
                    error, retryable = self._explain(job.job_id, process)
                    write_state(job.job_id, JobState("failed", progress, error, retryable))
                    logger.error("Segmentation %s failed: %s", job.job_id, error)
                del self._active[job.job_id]
                self._cancelled.discard(job.job_id)

    def _explain(self, job_id: str, process: subprocess.Popen[bytes] | None) -> tuple[str, bool]:
        """Why a process ended without saying so itself, and whether to try again."""
        if job_id in self._cancelled:
            return "Cancelled", False
        if self._is_stopping:
            return INTERRUPTED, True
        if process is not None and process.returncode == -signal.SIGKILL:
            return (
                "The segmentation was killed, most likely because it needed more memory than "
                "the segmenter has",
                False,
            )
        code = process.returncode if process is not None else None
        return f"The segmentation ended unexpectedly (exit code {code})", True


def _kill(process: subprocess.Popen[bytes] | None) -> None:
    """End a process with everything it has started."""
    if process is None:
        return
    try:
        os.killpg(process.pid, signal.SIGKILL)
    except (ProcessLookupError, PermissionError):
        pass


runner = JobRunner()
