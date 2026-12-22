"""Tests for the TotalSegmentator pipeline.

Because TotalSegmentator pulls PyTorch + nnU-Net (~2 GB) we never call the
real runner in tests. Instead we monkey-patch `_set_runner_for_testing` with
a fake that writes a few NIfTI label files into the requested output dir,
exercising the full collection / resampling / meshing path.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest
import SimpleITK as sitk

from app.colors import color_for_label
from app.segment_total import (
    TotalSegmentatorUnavailable,
    _collect_labels,
    _resolve_runner,
    _set_runner_for_testing,
)
from app.segment_total import (
    segment_total as run_segment_total,
)


def _reference_volume(shape=(16, 32, 32), spacing=(0.7, 0.7, 1.5)) -> sitk.Image:
    arr = np.zeros(shape, dtype=np.float32)
    image = sitk.GetImageFromArray(arr)
    image.SetSpacing(spacing)
    image.SetOrigin((10.0, -5.0, 100.0))
    image.SetDirection((1, 0, 0, 0, 1, 0, 0, 0, 1))
    return image


def _binary_sphere(shape, center, radius) -> np.ndarray:
    z, y, x = np.indices(shape)
    cz, cy, cx = center
    return (z - cz) ** 2 + (y - cy) ** 2 + (x - cx) ** 2 <= radius**2


def _write_mask(path: Path, mask: np.ndarray, reference: sitk.Image) -> None:
    image = sitk.GetImageFromArray(mask.astype(np.uint8))
    image.CopyInformation(reference)
    sitk.WriteImage(image, str(path), useCompression=True)


@pytest.fixture(autouse=True)
def reset_runner():
    """Make sure no test leaves a stale runner pointer behind."""
    yield
    _set_runner_for_testing(None)


def test_resolve_runner_raises_when_totalsegmentator_missing(monkeypatch):
    _set_runner_for_testing(None)

    import builtins

    real_import = builtins.__import__

    def _block(name, globals=None, locals=None, fromlist=(), level=0):
        if name.startswith("totalsegmentator"):
            raise ImportError("simulated missing dep")
        return real_import(name, globals, locals, fromlist, level)

    monkeypatch.setattr(builtins, "__import__", _block)

    with pytest.raises(TotalSegmentatorUnavailable):
        _resolve_runner()


def test_segment_total_collects_two_organs(tmp_path):
    reference = _reference_volume()
    job_dir = tmp_path / "job"
    job_dir.mkdir()

    spleen = _binary_sphere(reference.GetSize()[::-1], center=(8, 16, 16), radius=4)
    kidney = _binary_sphere(reference.GetSize()[::-1], center=(8, 8, 8), radius=3)

    def _fake_runner(*, input, output, task, fast, device, ml=False, quiet=True):
        out = Path(output)
        out.mkdir(parents=True, exist_ok=True)
        _write_mask(out / "spleen.nii.gz", spleen, reference)
        _write_mask(out / "kidney_left.nii.gz", kidney, reference)

    _set_runner_for_testing(_fake_runner)

    labels = run_segment_total(reference, job_dir=job_dir, fast=True)
    names = sorted(label.name for label in labels)
    assert names == ["kidney_left", "spleen"]

    spleen_label = next(label for label in labels if label.name == "spleen")
    assert spleen_label.color == color_for_label("spleen")
    assert int(spleen_label.array.sum()) > 0
    assert spleen_label.image.GetSpacing() == reference.GetSpacing()


def test_segment_total_skips_empty_masks(tmp_path):
    reference = _reference_volume()
    job_dir = tmp_path / "job"
    job_dir.mkdir()

    nonempty = _binary_sphere(reference.GetSize()[::-1], center=(8, 16, 16), radius=4)
    empty = np.zeros(reference.GetSize()[::-1], dtype=bool)

    def _fake_runner(**_kwargs):
        out = Path(_kwargs["output"])
        out.mkdir(parents=True, exist_ok=True)
        _write_mask(out / "spleen.nii.gz", nonempty, reference)
        _write_mask(out / "phantom.nii.gz", empty, reference)

    _set_runner_for_testing(_fake_runner)

    labels = run_segment_total(reference, job_dir=job_dir)
    assert [label.name for label in labels] == ["spleen"]


def test_segment_total_resamples_mismatched_grid(tmp_path):
    """TotalSegmentator at fast=True writes 3 mm masks. We must resample
    them onto the source CT grid before meshing, otherwise the mesh ends up
    in the wrong physical location."""
    reference = _reference_volume(shape=(16, 32, 32), spacing=(0.7, 0.7, 1.5))
    job_dir = tmp_path / "job"
    job_dir.mkdir()

    coarse_arr = np.zeros((4, 8, 8), dtype=np.uint8)
    coarse_arr[2, 4, 4] = 1  # one voxel at the coarse grid centre
    coarse = sitk.GetImageFromArray(coarse_arr)
    coarse.SetSpacing((3.0, 3.0, 3.0))
    coarse.SetOrigin(reference.GetOrigin())
    coarse.SetDirection(reference.GetDirection())

    out_dir = job_dir / "totalseg_out"
    out_dir.mkdir()
    sitk.WriteImage(coarse, str(out_dir / "spleen.nii.gz"), useCompression=True)

    labels = _collect_labels(out_dir, reference=reference)
    assert len(labels) == 1
    spleen = labels[0]
    # After resampling the mask must live on the reference grid, not the 3 mm one.
    assert spleen.image.GetSize() == reference.GetSize()
    assert spleen.image.GetSpacing() == reference.GetSpacing()


def test_every_organ_has_its_own_id_in_every_patient(tmp_path):
    """Meshes are stored by id: two organs with one id show one under the name
    of the other. TotalSegmentator writes empty files for organs it did not
    find, so an organ keeps its id even if others are missing."""
    reference = _reference_volume()
    sphere = _binary_sphere(reference.GetSize()[::-1], (8, 16, 16), 3)
    names = [f"organ_{i:03}" for i in range(117)]

    def _ids(job: str, *, absent: set[str]) -> dict[str, int]:
        def _runner(**kwargs):
            for name in names:
                mask = np.zeros_like(sphere) if name in absent else sphere
                _write_mask(Path(kwargs["output"]) / f"{name}.nii.gz", mask, reference)

        _set_runner_for_testing(_runner)
        labels = run_segment_total(reference, job_dir=tmp_path / job)
        return {label.name: label.label_id for label in labels}

    everything = _ids("a", absent=set())
    assert len(set(everything.values())) == len(names)

    partial = _ids("b", absent={"organ_000", "organ_050"})
    assert len(partial) == 115
    assert all(everything[name] == label_id for name, label_id in partial.items())


def test_color_palette_handles_unknown_labels():
    assert color_for_label("rib_left_4") != (0.78, 0.78, 0.78)
    assert color_for_label("vertebrae_T7") != (0.78, 0.78, 0.78)
    assert color_for_label("totally_made_up_label") == (0.78, 0.78, 0.78)


def test_color_palette_includes_canonical_organs():
    for organ in ["spleen", "liver", "aorta", "heart_myocardium", "lung_upper_lobe_left"]:
        rgb = color_for_label(organ)
        assert all(0.0 <= v <= 1.0 for v in rgb)
