"""Assemble the export ZIP: dataset files, README, rendered frames."""

from __future__ import annotations

import io
import json
import zipfile
from typing import Any, Protocol

from ...anonymize import Pseudonyms
from ...models import Annotation
from . import coco, huggingface, radiolyze
from ._common import (
    DATA_CAPTURE_NOTE,
    IDENTIFIED_NOTE,
    PSEUDONYM_NOTE,
    SPLIT_NOTE,
    ExportFormat,
)
from .images import build_manifest, collect_image_entries, fetch_manifest_images, fetch_urls


class _WriteDataset(Protocol):
    def __call__(
        self,
        zf: zipfile.ZipFile,
        train_annotations: list[Annotation],
        val_annotations: list[Annotation],
        pseudonyms: Pseudonyms | None,
    ) -> None: ...


#: What each format contributes. Everything else about the archive -- the notes in
#: the README, the rendered frames and their manifest -- is the same for all
#: three and lives below.
_FORMATS: dict[ExportFormat, tuple[_WriteDataset, str]] = {
    "coco": (coco.write_dataset, coco.README),
    "huggingface": (huggingface.write_dataset, huggingface.README),
    "radiolyze": (radiolyze.write_dataset, radiolyze.README),
}


def build_export_zip(
    export_format: ExportFormat,
    train_annotations: list[Annotation],
    val_annotations: list[Annotation],
    include_images: bool,
    pseudonyms: Pseudonyms | None,
) -> bytes:
    """Create ZIP file with exported dataset, identified if ``pseudonyms`` is None."""
    try:
        write_dataset, readme = _FORMATS[export_format]
    except KeyError:  # pragma: no cover - the route validates against ExportFormat
        raise ValueError(f"Unsupported export format: {export_format}") from None

    readme += SPLIT_NOTE.format(train=len(train_annotations), val=len(val_annotations))
    readme += PSEUDONYM_NOTE if pseudonyms else IDENTIFIED_NOTE
    if include_images:
        readme += DATA_CAPTURE_NOTE

    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as zf:
        write_dataset(zf, train_annotations, val_annotations, pseudonyms)
        zf.writestr("README.md", readme)

        if include_images:
            _write_images(zf, train_annotations, val_annotations, pseudonyms)

    buffer.seek(0)
    return buffer.read()


def _write_images(
    zf: zipfile.ZipFile,
    train_annotations: list[Annotation],
    val_annotations: list[Annotation],
    pseudonyms: Pseudonyms | None,
) -> None:
    """Fetch every annotated frame into the archive, next to its manifest.

    The member names have to match the paths the dataset files point at, so
    they carry the same pseudonyms; the frames are still fetched from the real
    PACS URLs, which the manifest does not publish.
    """
    entries: dict[str, dict[str, Any]] = {}
    collect_image_entries(train_annotations, "train", entries, pseudonyms=pseudonyms)
    collect_image_entries(val_annotations, "val", entries, pseudonyms=pseudonyms)
    if not entries:
        return

    manifest = build_manifest(entries)
    status_counts = fetch_manifest_images(manifest, zf.writestr, fetch_urls(entries))
    zf.writestr(
        "images/manifest.json",
        json.dumps({"images": manifest, "status": status_counts}, indent=2),
    )
