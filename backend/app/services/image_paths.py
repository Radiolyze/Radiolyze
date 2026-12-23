"""Which files a client may name as images for the model."""

from __future__ import annotations

import os
from pathlib import Path

from .exceptions import ValidationError


def _allowed_dirs() -> list[Path]:
    dirs = (os.getenv("IMAGE_STORAGE_DIR") or "/data/images", "/tmp/dicom")
    return [Path(directory).resolve() for directory in dirs]


def validate_image_paths(paths: list[str] | None) -> list[str]:
    """Refuse every path outside the allowed directories.

    Returns the *resolved* paths, which is what the model is sent and the input
    hash covers -- so two spellings of one file are one request.
    """
    validated: list[str] = []
    for raw_path in paths or []:
        try:
            resolved = Path(raw_path).resolve()
        except (OSError, ValueError, RuntimeError):
            resolved = None  # A null byte or a loop of links.
        if resolved is None or not any(map(resolved.is_relative_to, _allowed_dirs())):
            raise ValidationError(f"Image path not in allowed directory: {raw_path}")
        validated.append(str(resolved))
    return validated
