"""DICOM de-identification for training data export (DICOM PS3.15 Basic Profile).

This module pseudonymizes *values*: a DICOM identifier in, a stable ``ANON-``
token out. It deliberately knows nothing about how an export addresses a frame
-- the study/series/instance/frame key, the image path and the WADO-RS URL are
built in ``app.services.training_export.images`` from ids that were already run
through :class:`Pseudonyms` there, so a pseudonym and the key it appears in
can never disagree.
"""

from __future__ import annotations

import hashlib
import hmac
import os
import re
import secrets
from typing import Any

# DICOM tags that contain PHI and must be removed or replaced
# Based on DICOM PS3.15 Table E.1-1 (Basic Application Level Confidentiality Profile)
PHI_TAGS_TO_REMOVE = [
    "PatientName",
    "PatientBirthDate",
    "PatientBirthTime",
    "PatientAddress",
    "PatientTelephoneNumbers",
    "PatientMotherBirthName",
    "OtherPatientNames",
    "OtherPatientIDs",
    "OtherPatientIDsSequence",
    "ReferringPhysicianName",
    "ReferringPhysicianAddress",
    "ReferringPhysicianTelephoneNumbers",
    "InstitutionName",
    "InstitutionAddress",
    "InstitutionalDepartmentName",
    "PerformingPhysicianName",
    "OperatorsName",
    "NameOfPhysiciansReadingStudy",
    "RequestingPhysician",
    "MilitaryRank",
    "BranchOfService",
    "RegionOfResidence",
    "EthnicGroup",
    "Occupation",
    "MedicalRecordLocator",
    "ResponsiblePerson",
    "ResponsibleOrganization",
]

# Tags that get pseudonymized (replaced with keyed-hash tokens)
PHI_TAGS_TO_PSEUDONYMIZE = [
    "PatientID",
    "AccessionNumber",
    "StudyID",
]


MIN_KEY_LENGTH = 32


class Pseudonyms:
    """Replaces identifiers by tokens that only the holder of the key can link.

    Without a key, anybody who knows an identifier could compute its token and
    find that patient in the dataset; that is why there is no default one.
    """

    def __init__(self, key: bytes | None = None) -> None:
        self._key = key or secrets.token_bytes(32)

    @classmethod
    def from_env(cls) -> Pseudonyms:
        """Keyed by ``PSEUDONYM_KEY``, or by a random key that nobody keeps.

        The random one makes every export stand alone. A key of one's own gives
        the same tokens each time, and so the means to link them again.
        """
        key = os.getenv("PSEUDONYM_KEY", "").strip()
        if key and len(key) < MIN_KEY_LENGTH:
            raise ValueError(f"PSEUDONYM_KEY needs at least {MIN_KEY_LENGTH} characters")
        return cls(key.encode())

    def token(self, value: str) -> str:
        if not value:
            return ""
        digest = hmac.new(self._key, value.encode(), hashlib.sha256).hexdigest()
        return f"ANON-{digest[:16].upper()}"

    def metadata(self, metadata: dict[str, Any]) -> dict[str, Any]:
        """A copy without the PHI fields, given names as DICOM or snake_case."""
        result = dict(metadata)
        for tag in PHI_TAGS_TO_REMOVE:
            result.pop(tag, None)
            result.pop(_to_snake_case(tag), None)
        for tag in PHI_TAGS_TO_PSEUDONYMIZE:
            for name in (tag, _to_snake_case(tag)):
                if result.get(name):
                    result[name] = self.token(str(result[name]))
        return result


def _to_snake_case(name: str) -> str:
    """Convert CamelCase to snake_case."""
    s1 = re.sub(r"(.)([A-Z][a-z]+)", r"\1_\2", name)
    return re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", s1).lower()
