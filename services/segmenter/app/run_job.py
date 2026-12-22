"""``python -m app.run_job``: one segmentation, described as JSON on stdin."""

from __future__ import annotations

import logging
import os
import sys

from .jobs import JobState, write_state
from .pipeline import PERMANENT_ERRORS, JobRequest, run_pipeline

logger = logging.getLogger(__name__)


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    # The service that answers status requests comes first.
    os.nice(10)
    job = JobRequest.model_validate_json(sys.stdin.read())
    progress = 0.0

    def report(value: float) -> None:
        nonlocal progress
        progress = value
        write_state(job.job_id, JobState("running", progress))

    try:
        run_pipeline(job, report)
    except Exception as exc:
        logger.exception("Segmentation %s failed", job.job_id)
        error = str(exc) or type(exc).__name__
        retryable = not isinstance(exc, PERMANENT_ERRORS)
        write_state(job.job_id, JobState("failed", progress, error, retryable))
        return
    write_state(job.job_id, JobState("done", 1.0))


if __name__ == "__main__":
    main()
