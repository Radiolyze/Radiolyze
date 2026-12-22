"""Input sanitization for free-text medical report fields.

Removes pasted HTML markup, null bytes and control characters, and normalizes
Unicode. This is tidying, not a security boundary: whoever renders the text
escapes it for its own format (React does, ``pdf_export`` does it explicitly).

That order matters clinically. ``<`` and ``>`` are ordinary characters in a
report -- "Rundherd <5 mm, zweiter Herd >10 mm" -- so anything that is not
unmistakably an HTML tag has to survive.
"""

from __future__ import annotations

import re
import unicodedata

# Maximum field lengths
MAX_FINDINGS_LENGTH = 50_000
MAX_IMPRESSION_LENGTH = 20_000
MAX_COMMENT_LENGTH = 5_000

# Only known tag names, and only with well-formed ``name=value`` attributes.
# A generic ``<[^>]+>`` deletes everything between a "less than" and the next
# "greater than", and a tag name alone is not enough either: "<b 5 mm, >3 mm"
# starts like a tag.
_HTML_TAG_NAMES = (
    "a|abbr|article|b|blockquote|body|br|button|code|div|em|embed|font|footer|form|h[1-6]|head"
    "|header|hr|html|i|iframe|img|input|li|link|meta|nav|object|ol|p|pre|script|section|small"
    "|span|strike|strong|style|sub|sup|svg|table|tbody|td|textarea|tfoot|th|thead|title|tr|u|ul"
)
_HTML_TAG_RE = re.compile(
    rf"</?(?:{_HTML_TAG_NAMES})"
    r"""(?:\s+[a-z][\w:.-]*\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'<>]+))*\s*/?>""",
    re.IGNORECASE,
)

# Null bytes and other control characters (except newline, tab, carriage return)
_CONTROL_CHAR_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def sanitize_medical_text(text: str | None, max_length: int = MAX_FINDINGS_LENGTH) -> str | None:
    """Sanitize free-text input for safe storage and processing.

    - Strips HTML tags, keeping comparisons such as ``<5 mm``
    - Removes null bytes and control characters
    - Normalizes Unicode to NFC form
    - Truncates to max_length

    Returns None if input is None (preserves optional semantics).
    """
    if text is None:
        return None

    # Normalize Unicode to NFC (canonical composition)
    text = unicodedata.normalize("NFC", text)

    # Remove null bytes and control characters
    text = _CONTROL_CHAR_RE.sub("", text)

    # Strip HTML tags
    text = _HTML_TAG_RE.sub("", text)

    # Truncate to maximum length
    if len(text) > max_length:
        text = text[:max_length]

    return text
