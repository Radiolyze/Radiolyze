"""``python -m app.worker [<queue>...]``: works on the given queues.

Without arguments on all of them, AI jobs first. The compose file starts one
worker for each queue, so that they do not wait for each other.
"""

from __future__ import annotations

import sys

from rq import Worker

from .queue import get_queue_name, get_redis, get_segmentation_queue_name
from .tracing import setup_tracing


def main() -> None:
    # Distributed tracing (GAP-05): the worker is a separate process, so it
    # initialises its own TracerProvider (no-op unless ENABLE_TRACING is set).
    setup_tracing("radiolyze-worker")
    queues = sys.argv[1:] or [get_queue_name(), get_segmentation_queue_name()]
    worker = Worker(queues, connection=get_redis())
    # The scheduler starts the retries. Without it, a job that failed once would
    # wait for its next attempt forever.
    worker.work(with_scheduler=True)


if __name__ == "__main__":
    main()
