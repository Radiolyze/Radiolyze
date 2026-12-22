"""Find critical findings in report text.

The rule for every doubt: a warning too many costs a click, one too few may
cost a patient. A mention therefore counts unless its own wording clearly rules
it out. "No large pneumothorax" or "no change in the pneumothorax" do not.
"""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Iterator

from .models import QARule

_BLEED_EN = r"(?:ha?emorrhages?|ha?ematomas?|bleed(?:s|ing)?)"
_BLEED_DE = r"(?:ein)?blutung(?:en)?"
_HEMATOMA_DE = r"h(?:ä|ae)matom(?:e|en|s)?"

# (finding type, pattern), whole words only. The more specific one comes first:
# a mention is reported once. Abbreviations count only in capitals. "PE" is not
# among them, it is also short for a biopsy ("Probeexzision").
_PATTERNS: list[tuple[str, str]] = [
    ("Spannungspneumothorax", r"spannungs-?pneumothora(?:x|xe|zes|ces)"),
    ("Tension Pneumothorax", r"tension (?:hydro|ha?emo)?pneumothora(?:x|xes|ces)"),
    ("Pneumothorax", r"\w*pneumothora(?:x|xe|xes|zes|ces)|(?-i:PTX)"),
    (
        "Lungenembolie",
        r"(?:lungen|pulmonal)\w*[- ]?(?:thromb\w*)?embol(?:ie|ien|us|i)|(?-i:LAE)",
    ),
    (
        "Pulmonary Embolism",
        r"pulmonary (?:arter(?:y|ial) )?(?:thrombo-?)?embol(?:ism|isms|us|i)|saddle embol(?:ism|us)",
    ),
    (
        "Aortendissektion",
        r"aorten-?dissektion(?:en)?|dissektion der (?:\w+ ){0,2}aorta(?: \w+)?"
        r"|typ[- ][ab][- ]dissektion|aorten-?ruptur|rupturiertes (?:\w*aorten-?)aneurysma",
    ),
    (
        "Aortic Dissection",
        r"aortic (?:dissection|rupture)|dissection of the (?:\w+ ){0,2}aorta"
        r"|type[- ][ab][- ]dissection|ruptured (?:\w+ ){0,2}aort\w+ aneurysm",
    ),
    (
        "Intrakranielle Blutung",
        rf"(?:intrakranielle|intra[zc]erebrale|subarachnoidale|subdurale|epidurale|intraventrikuläre)[nrs]?"
        rf" (?:{_BLEED_DE}|{_HEMATOMA_DE})"
        r"|(?:\w*hirn|subarachnoidal|subdural|epidural|intra[zc]erebral|stammganglien|ventrikel|pons)"
        rf"-?(?:{_BLEED_DE}|{_HEMATOMA_DE})|(?-i:SAB|ICB|SDH|EDH)",
    ),
    (
        "Intracranial Hemorrhage",
        r"(?:intracranial|intracerebral|subarachnoid|subdural|epidural|extradural|cerebral"
        rf"|cerebellar|brain|intraventricular) (?:\w+ )?{_BLEED_EN}|(?-i:SAH|ICH)",
    ),
    (
        "Schlaganfall",
        r"schlaganf[aä]ll\w*|(?:\w*hirn(?:stamm)?|media|posterior|anterior|territorial|thalamus|pons)"
        r"-?infarkt(?:e|en|es|s)?|(?:ischämische[nrs]?|zerebrale[nrs]?) (?:insulte?s?|infarkte?s?)",
    ),
    (
        "Stroke",
        r"strokes?(?! volume)|(?:cerebral|cerebellar|brain|brainstem|isch(?:a)?emic|territorial|MCA|PCA|ACA)"
        r" infarct(?:s|ion|ions)?",
    ),
    ("Perikarderguss", r"(?:perikard|herzbeutel)-?(?:erg[uü]ss(?:e|es)?|tamponade)"),
    ("Pericardial Effusion", r"pericardial (?:effusions?|tamponade)|cardiac tamponade"),
    (
        "Freie abdominelle Luft",
        r"freie[nrs]? (?:\w+ )?(?:luft|gas)|pneumoperitoneum|hohlorgan-?perforation(?:en)?",
    ),
    ("Free Abdominal Air", r"free (?:\w+ )?(?:air|gas)"),
]
_DEFAULTS = [
    (finding_type, re.compile(rf"(?<!\w)(?:{pattern})(?!\w)", re.IGNORECASE))
    for finding_type, pattern in _PATTERNS
]

_SENTENCE_END = re.compile(r"[.;!?\n]")
_TOKEN = re.compile(r"[\w-]+|[,/]")

_NEGATIONS = frozenset("kein keine keinen keiner keinem keines ohne weder no without".split())
# The only words that may stand between the negation and the finding. A size or a
# place is missing on purpose: "no large" leaves room for a small one.
_FILLERS = frozenset(
    "hinweis hinweise anhalt nachweis zeichen auf für fuer von vom ein eine einen einer eines "
    "der die das den dem des evidence sign signs indication of for a an any the "
    "ct-morphologisch ct-morphologische ct-morphologischer mr-morphologisch "
    "acute akut akute akuten akuter akutes frisch frische frischen frischer frisches "
    "visible sichtbare sichtbaren sichtbarer erkennbare erkennbaren erkennbarer "
    "nachweisbare nachweisbaren nachweisbarer abgrenzbare abgrenzbaren abgrenzbarer".split()
)
_OR = frozenset("oder or nor /".split())
# None of these belongs to a list of things that are absent.
_LIST_BREAKS = frozenset(
    "aber jedoch allerdings sondern dafür hingegen dagegen nur bei mit nach trotz jetzt nun neu "
    "zeigt zeigen besteht bestehen ist sind but however only with after despite now new shows "
    "is are has there due".split()
)
_MAX_ITEM_WORDS = 4

_RULED_OUT_AFTER = re.compile(
    r"\s*(?:(?:rechts|links|beidseits|bds|right|left|hier|aktuell|derzeit|currently|ist|sind|war"
    r"|waren|wird|wurde|kann|konnte|is|are|was|were|has|been|can|could|be)\s+)*"
    r"(?:nicht\s+(?:mehr\s+)?(?:nachweisbar|nachgewiesen|nachzuweisen|erkennbar|abgrenzbar"
    r"|sichtbar|vorhanden|darstellbar|zu\s+erkennen)"
    r"|ausgeschlossen|not\s+(?:seen|identified|present|evident|visible|detected|visuali[sz]ed)"
    r"|absent|excluded|ruled\s+out)(?!\w)"
    # "Pneumothorax: none" as in a structured report
    r"|\s*:\s*(?:nein|keine?r?s?|no|none|negativ|negative|absent)\s*(?:,|$)",
    re.IGNORECASE,
)
_NOT_RULED_OUT_AFTER = re.compile(
    r"(?<!\w)(?:nicht|not|cannot\s+be|can't\s+be)\s+(?:\w+\s+){0,2}"
    r"(?:ausgeschlossen|auszuschlie(?:ß|ss)en|excluded|ruled\s+out)(?!\w)",
    re.IGNORECASE,
)


def _list_continues(after: str) -> bool:
    """Whether the finding is an item of "…, finding, x or y"."""
    tokens = [token.lower() for token in _TOKEN.findall(after)]
    if not tokens or tokens[0] not in _OR | {","}:
        return False
    words = 0
    for token in tokens:
        if token in _OR:
            return True
        words = 0 if token == "," else words + 1
        if words > _MAX_ITEM_WORDS or token in _LIST_BREAKS or token in _NEGATIONS:
            return False
    return False


def _negated_before(before: str, after: str) -> bool:
    """Read backwards from the finding to a negation that reaches it."""
    tokens = [token.lower() for token in _TOKEN.findall(before)]
    # "weder x noch y"; otherwise "noch" says that something is still there.
    joins = _OR | {"noch"} if "weder" in tokens else _OR
    in_list = False
    words = 0
    while tokens:
        token = tokens.pop()
        if token in _NEGATIONS:
            return True
        if token in joins or token == ",":
            # "No effusion, pneumothorax on the right" is a finding. Only a list
            # that goes on to an "or" carries the negation across a comma.
            is_next_to_comma = before.rstrip().endswith(",")
            if token == "," and not in_list and not (is_next_to_comma and _list_continues(after)):
                return False
            in_list = True
            words = 0
        elif in_list:
            words += token not in _FILLERS
            if words > _MAX_ITEM_WORDS or token in _LIST_BREAKS:
                return False
        elif token not in _FILLERS:
            return False
    return False


def _is_ruled_out(text: str, start: int, end: int) -> bool:
    before = _SENTENCE_END.split(text[:start])[-1]
    after = _SENTENCE_END.split(text[end:], maxsplit=1)[0]
    if _NOT_RULED_OUT_AFTER.search(after[:80]):
        return False
    return bool(_RULED_OUT_AFTER.match(after)) or _negated_before(before, after)


def _mentions(
    rules: list[QARule],
) -> Iterator[tuple[str, str, re.Pattern[str]]]:
    """(finding type, severity, pattern): the hospital's own rules come first."""
    for rule in rules:
        keyword = str(rule.config_json.get("keyword") or "").strip()
        if rule.rule_type == "critical_finding" and rule.is_active and keyword:
            pattern = re.compile(re.escape(keyword), re.IGNORECASE)
            yield rule.name, rule.severity or "critical", pattern
    for finding_type, pattern in _DEFAULTS:
        yield finding_type, "critical", pattern


def detect_critical_findings(
    findings_text: str | None,
    impression_text: str | None,
    rules: list[QARule] | None = None,
) -> list[dict[str, str]]:
    """Critical findings the text names and does not rule out, one per type.

    Each item: {"finding_type": ..., "severity": ..., "matched_text": ...}
    """
    text = unicodedata.normalize("NFC", f"{findings_text or ''}\n{impression_text or ''}")
    found: dict[str, dict[str, str]] = {}
    seen: list[tuple[int, int]] = []

    for finding_type, severity, pattern in _mentions(rules or []):
        for match in pattern.finditer(text):
            start, end = match.span()
            if any(s <= start and end <= e for s, e in seen):
                continue
            seen.append((start, end))
            if finding_type not in found and not _is_ruled_out(text, start, end):
                found[finding_type] = {
                    "finding_type": finding_type,
                    "severity": severity,
                    "matched_text": match.group(),
                }
    return list(found.values())
