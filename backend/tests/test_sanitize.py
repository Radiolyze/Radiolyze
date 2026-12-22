"""Tests for input sanitization utilities."""

from __future__ import annotations

import time

import pytest

from app.utils.sanitize import sanitize_medical_text


class TestSanitizeMedicalText:
    def test_none_returns_none(self):
        assert sanitize_medical_text(None) is None

    def test_plain_text_unchanged(self):
        text = "Normalbefund. Lunge beidseits belüftet."
        assert sanitize_medical_text(text) == text

    def test_strips_html_tags(self):
        text = "<script>alert('xss')</script>Befund normal"
        result = sanitize_medical_text(text)
        assert "<script>" not in result
        assert "Befund normal" in result

    def test_strips_nested_html(self):
        text = "<div><b>Bold</b> <i>Italic</i></div>"
        result = sanitize_medical_text(text)
        assert "<" not in result
        assert "Bold" in result
        assert "Italic" in result

    def test_removes_null_bytes(self):
        text = "Normal\x00befund"
        result = sanitize_medical_text(text)
        assert "\x00" not in result
        assert "Normalbefund" in result

    def test_removes_control_characters(self):
        text = "Normal\x01\x02\x03befund"
        result = sanitize_medical_text(text)
        assert "Normalbefund" in result

    def test_preserves_newlines_and_tabs(self):
        text = "Befund:\n\tLunge normal\n\tHerz normal"
        result = sanitize_medical_text(text)
        assert "\n" in result
        assert "\t" in result

    def test_unicode_normalization(self):
        # ü as u + combining diaeresis (NFD) -> ü (NFC)
        text = "Lu\u0308ftung"
        result = sanitize_medical_text(text)
        assert result == "Lüftung"

    def test_truncates_to_max_length(self):
        text = "a" * 100
        result = sanitize_medical_text(text, max_length=50)
        assert len(result) == 50

    @pytest.mark.parametrize(
        "text",
        [
            "CT: 5mm Nodule in LUL. MR: T1/T2-hyperintens. <3cm",
            "Rundherd <5 mm im Segment 2 rechts, zweiter Herd >10 mm im Segment 4 links.",
            "LK <1cm axillär,\nmediastinal >2cm",
            "HU <-10 bzw. >40",
            "Abstand <b 5 mm, sonst >3 mm",
            "p<0,05 und a>b",
            "Verlauf: 5 mm -> 8 mm <- Voruntersuchung",
        ],
    )
    def test_comparisons_are_not_markup(self, text):
        """The old ``<[^>]+>`` silently deleted whatever stood between < and >."""
        assert sanitize_medical_text(text) == text

    @pytest.mark.parametrize(
        "markup",
        [
            "<br>",
            "<br/>",
            "<BR />",
            "</p>",
            "<img src=x onerror=alert(1)>",
            "<a href=\"https://example.org/?a>b\" class='c'>",
            "<span\nstyle='color:red'>",
        ],
    )
    def test_strips_tags_with_attributes(self, markup):
        assert sanitize_medical_text(f"Herd <5 mm{markup} rechts") == "Herd <5 mm rechts"

    def test_long_malformed_markup_stays_cheap(self):
        """Without ``<`` excluded from bare values this took over ten seconds."""
        text = "<b a=b" * 8_000
        started = time.perf_counter()
        assert sanitize_medical_text(text) == text
        assert time.perf_counter() - started < 2

    def test_german_umlauts_preserved(self):
        text = "Größe des Ösophagus. Übersicht der Nüchternaufnahme."
        result = sanitize_medical_text(text)
        assert "Größe" in result
        assert "Ösophagus" in result
        assert "Übersicht" in result

    def test_empty_string(self):
        assert sanitize_medical_text("") == ""
