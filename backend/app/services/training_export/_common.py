"""Pieces every export format shares.

Kept separate from the format modules so that none of them has to import
another: the three of them are siblings, not a chain.
"""

from __future__ import annotations

from typing import Literal

ExportFormat = Literal["coco", "huggingface", "radiolyze"]

#: Appended to a format's README when the archive carries the rendered frames.
#: All three formats say the same thing here, so they say it once.
DATA_CAPTURE_NOTE = """

## Data Capture
This package contains rendered PNGs in `images/` and `images/manifest.json`
with their metadata and hashes. They show what the PACS renders: names that are
part of the image itself are still in it.
"""

SPLIT_NOTE = """
## Split
{train} annotations for training, {val} for validation. All images of a patient
are on the same side. With a single patient there is no validation data.
"""

PSEUDONYM_NOTE = """
## Pseudonyms
Study, series and instance ids are replaced by `ANON-` tokens, and notes are left
out. Labels are exported as they were entered.
"""

IDENTIFIED_NOTE = """
## Not de-identified
This package contains the original ids of the PACS and free-text notes.
"""
