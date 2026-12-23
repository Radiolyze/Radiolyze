"""Divide annotations into training and validation data."""

from __future__ import annotations

import hashlib

from ...models import Annotation


def split_by_patient(
    annotations: list[Annotation], patients: dict[str, str], ratio: float
) -> tuple[list[Annotation], list[Annotation]]:
    """Put all annotations of a patient on one side, close to ``ratio``.

    Images of one patient are so alike that a model validated on a patient it was
    trained on looks better than it is. ``patients`` names the patient of each
    study; an unknown study counts as a patient of its own.

    Patients are taken in the order of a hash, so the date plays no part and the
    same data is always divided the same way. With two patients or more both
    sides get data.
    """
    by_patient: dict[str, list[Annotation]] = {}
    for annotation in annotations:
        patient = patients.get(annotation.study_id) or annotation.study_id
        by_patient.setdefault(patient, []).append(annotation)
    if len(by_patient) < 2:
        return annotations, []

    def size(patient: str) -> int:
        return len(by_patient[patient])

    wanted = len(annotations) * ratio
    count = 0
    for_training: set[str] = set()
    for patient in sorted(by_patient, key=lambda p: hashlib.sha256(p.encode()).digest()):
        if abs(count + size(patient) - wanted) < abs(count - wanted):
            for_training.add(patient)
            count += size(patient)
    if len(for_training) == len(by_patient):
        for_training.remove(min(for_training, key=size))

    train: list[Annotation] = []
    val: list[Annotation] = []
    for patient, group in by_patient.items():
        (train if patient in for_training else val).extend(group)
    return train, val
