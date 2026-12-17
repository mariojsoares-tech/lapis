#!/usr/bin/env python3
"""
Redact sensitive material from meeting transcripts BEFORE they are given to
Claude. Runs entirely on this machine: nothing is sent anywhere. Standard
library only.

Usage:
    _bin/redact-transcript.py <file-or-folder> [more files/folders...]

For every .md / .txt file it writes a cleaned copy next to the original,
e.g. transcript.txt -> transcript.redacted.txt. The original is never changed.
The report lists WHICH lines were redacted and WHY, never the removed text.

Always removed: secrets (API keys, tokens, passwords, connection strings,
.env-style values) and bank or card numbers.

Only with LAPIS_REDACT_TOPICS=1 (lapis.yml: redaction.sensitive_topics):
salary, health, biometric, race, sexual orientation, legal advice, financials,
regulatory filings, pricing, deal terms, M&A and money amounts.

LAPIS_BLOCKED_TERMS (lapis.yml: redaction.blocked_terms), one per line: if a
transcript mentions any of them, no copy is written and the script says stop.

LIMITS: this is keyword- and pattern-based. It will miss things said in
unusual words, and it will sometimes remove harmless sentences. Skim the copy.

Exit codes: 0 done · 1 bad usage/file · 2 a blocked term was found.
"""

import os
import re
import sys
from pathlib import Path

# ── Blocked terms (from the workspace settings: stop, do not process) ───────
BLOCKED_PATTERNS = [
    re.compile(r"(?<![\w-])%s(?![\w])" % re.escape(term.strip()), re.IGNORECASE)
    for term in os.environ.get("LAPIS_BLOCKED_TERMS", "").split("\n")
    if term.strip()
]
SENSITIVE_TOPICS = os.environ.get("LAPIS_REDACT_TOPICS") == "1"

# ── Secrets: cut out the value only ─────────────────────────────────────────
# (category, pattern, group-to-redact or 0 for whole match)
SECRET_PATTERNS = [
    ("secret", re.compile(r"\bAKIA[0-9A-Z]{16}\b"), 0),                        # AWS key id
    ("secret", re.compile(r"\bgh[pousr]_[A-Za-z0-9]{30,}\b"), 0),              # GitHub
    ("secret", re.compile(r"\bglpat-[A-Za-z0-9_\-]{20,}"), 0),                 # glpat
    ("secret", re.compile(r"\bxox[abprs]-[A-Za-z0-9\-]{10,}"), 0),             # Slack
    ("secret", re.compile(r"\bsk-(?:ant-)?[A-Za-z0-9_\-]{20,}"), 0),           # Anthropic/OpenAI
    ("secret", re.compile(r"\bAIza[0-9A-Za-z_\-]{35}\b"), 0),                  # Google
    ("secret", re.compile(r"\b[spr]k_(?:live|test)_[A-Za-z0-9]{16,}"), 0),     # Stripe
    ("secret", re.compile(r"\beyJ[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]{8,}"), 0),  # JWT
    ("secret", re.compile(r"(?i)\bbearer\s+([A-Za-z0-9._~+/=\-]{16,})"), 1),
    ("secret", re.compile(r"\bssh-(?:rsa|ed25519|dss)\s+[A-Za-z0-9+/=]{40,}"), 0),
    # Connection strings: postgres://..., mongodb+srv://..., jdbc:..., redis://...
    ("secret", re.compile(
        r"(?i)\b(?:jdbc:[a-z0-9]+:|(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|"
        r"amqp|amqps|mssql|sqlserver|oracle)://)\S+"), 0),
    # Any URL carrying user:password@
    ("secret", re.compile(r"\b[a-z][a-z0-9+.\-]*://[^\s:/@]+:[^\s@/]+@\S+", re.IGNORECASE), 0),
    # .env / config style:  DB_PASSWORD=..., api_key: ...
    ("secret", re.compile(
        r"(?i)\b[A-Z0-9_]*(?:SECRET|PASSWORD|PASSWD|PWD|TOKEN|API_?KEY|PRIVATE_?KEY|ACCESS_?KEY|"
        r"CONN(?:ECTION)?_?STRING|CREDENTIALS?)[A-Z0-9_]*\s*[:=]\s*[\"']?([^\s\"']+)"), 1),
    # Spoken: "the password is Summer2024!" (only if the value looks like a
    # credential, so "the password is weak" survives)
    ("secret", re.compile(
        r"(?i)\b(?:password|passwort|passcode|pin|token|api key|secret|key)\s+(?:is|was|=|:)\s+"
        r"[\"'`]?((?=\S*[\d!@#$%^&*_])[^\s\"'`]{4,})"), 1),
    # Long random-looking strings: 32+ chars mixing upper, lower and digits, with
    # no - or _ (so file names like 2026-06-15_1430_meeting-name are left alone)
    ("secret", re.compile(
        r"(?<![\w\-])(?=[A-Za-z0-9+/=]*\d)(?=[A-Za-z0-9+/=]*[a-z])(?=[A-Za-z0-9+/=]*[A-Z])"
        r"[A-Za-z0-9+/=]{32,}(?![\w\-])"), 0),
    # IBAN
    ("bank/card number", re.compile(r"\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){3,7}(?:[ ]?[A-Z0-9]{1,4})?\b"), 0),
]
PEM_BLOCK = re.compile(
    r"-----BEGIN [A-Z0-9 ]*(?:PRIVATE KEY|CERTIFICATE|OPENSSH PRIVATE KEY)-----.*?-----END [A-Z0-9 ]*-----",
    re.DOTALL,
)
CARD_CANDIDATE = re.compile(r"\b\d(?:[ \-]?\d){12,18}\b")

# ── Money amounts: cut out the amount only ──────────────────────────────────
_cur = r"(?:CHF|SFr\.?|Fr\.|EUR|USD|GBP|€|\$|£)"
_num = r"\d[\d'’,.]*(?:\s?(?:k|m|mio\.?|mn|bn|million|millions|billion|thousand|Mio\.?|Mrd\.?|Tsd\.?))?\b"
MONEY = re.compile(
    r"(?i)(?:%s\s?%s|%s\s?(?:%s|francs?|franken|euros?|dollars?))" % (_cur, _num, _num, _cur)
)
# Amounts said without a currency, as people do in meetings: "5K", "2.5k",
# "3 million", "100,000", "1'200", "3000". Plain 4-digit numbers from 1900 to
# 2099 are left alone because they are usually years.
BARE_AMOUNT = re.compile(
    r"(?i)(?<![\w\-./:])(?:"
    r"\d+(?:[.,]\d+)?\s?k"                                                 # 5K, 2.5k
    r"|\d+(?:[.,]\d+)?\s?(?:mio\.?|mn|million|millions|bn|billion|billions|thousand|grand|tausend)"
    r"|\d{1,3}(?:[,'’]\d{3})+(?:\.\d+)?"                                   # 100,000  1'200
    r"|(?!(?:19|20)\d{2}(?!\d))\d{4,}"                                     # 3000, but not 2026
    r")(?![\w\-/:]|[.,]\d)"
    # Counts of things are not money: "5000 emails", "10K users".
    r"(?!\s+(?:users?|emails?|entries|entry|items?|files?|passwords?|variables?|safes?|documents?|"
    r"records?|rows?|lines?|words?|devices?|accounts?|people|downloads?|installs?|events?|requests?|"
    r"ms|milliseconds?|seconds?|minutes?|hours?|days?|pixels?|px|characters?|chars?|bytes?|kb|mb|gb|"
    r"times|steps?|tickets?|bugs?|tests?|sessions?|visits?|clicks?|views?|signups?|sign-ups?|members?)\b)"
)
# A sentence holding any number next to money words ("400 or 250 a month",
# "the fee would be 30") is removed whole: the numbers are prices or deal values.
MONEY_CONTEXT = re.compile(
    r"(?i)\b(?:(?:a|per|each|every)\s+(?:month|year)|(?:per|each|every)\s+(?:seat|user|licen[cs]e|customer|"
    r"developer|device|install(?:ation)?|account|tenant|company|client|partner)s?|monthly|yearly|"
    r"annual(?:ly)?|fees?|costs?|paid|pays?|paying|invoiced?|worth|deal sizes?|deals?|"
    r"acv|tcv|ltv|mrr|arr|budget|spend)\b"
)
HAS_NUMBER = re.compile(r"\d")

# ── Topics: replace the whole sentence ──────────────────────────────────────
# Harmless phrases that contain a trigger word. They are ignored when checking.
SAFE_PHRASES = re.compile(
    r"(?i)\b(?:race conditions?|user acquisitions?|customer acquisitions?|"
    r"acquisition (?:funnel|stage|channels?|costs?|rates?|campaigns?)|data loss|"
    r"deal with|dealing with|dealt with|biometric (?:unlock|login|authentication|auth)|"
    r"fingerprint (?:unlock|login)|face ?id|touch ?id)\b"
)

def _kw(*words):
    return re.compile(r"(?i)\b(?:%s)\b" % "|".join(words))

TOPICS = [
    ("salary", _kw(
        r"salar(?:y|ies)", r"pay ?(?:rise|raise|cut|grade|band)s?", r"bonus(?:es)?", r"compensation",
        r"payroll", r"wages?", r"lohn", r"löhne", r"lohnerhöhung", r"gehalt", r"gehälter", r"salaire")),
    ("health", _kw(
        r"sick(?:ness)?(?: leave| note)?", r"illness(?:es)?", r"diagnos(?:is|ed|es)", r"medical",
        r"doctor'?s?", r"hospitali[sz]ed", r"hospital", r"surgery", r"therap(?:y|ist)", r"mental health",
        r"burn-?out", r"pregnan(?:t|cy)", r"maternity leave", r"disabilit(?:y|ies)", r"medication",
        r"cancer", r"depression", r"anxiety disorder", r"krank(?:heit|geschrieben)?", r"arzt",
        r"spital", r"krankenhaus", r"schwanger(?:schaft)?")),
    ("biometric", _kw(
        r"biometric (?:data|templates?|records?|samples?)", r"fingerprint (?:data|scans?|records?)",
        r"face scans?", r"retina scans?", r"iris scans?", r"dna")),
    ("race/ethnicity", _kw(
        r"race", r"racial", r"ethnicit(?:y|ies)", r"ethnic(?: origin| background)?", r"skin colou?r")),
    ("sexual orientation", _kw(
        r"sexual orientation", r"gay", r"lesbian", r"bisexual", r"homosexual", r"heterosexual",
        r"transgender", r"queer")),
    ("legal (privileged)", _kw(
        r"attorneys?", r"lawyers?", r"legal (?:counsel|advice|opinion)", r"privileged",
        r"attorney-client", r"litigation", r"lawsuits?", r"su(?:e|ed|ing)", r"court case",
        r"settlement", r"anw[aä]lt(?:in)?", r"rechtsanw[aä]lt(?:in)?", r"klage")),
    ("financials", _kw(
        r"revenues?", r"turnover", r"profits?", r"profit and loss", r"p&l", r"net loss",
        r"operating loss", r"ebitda", r"(?:gross|net|profit|operating) margins?", r"arr", r"mrr",
        r"burn rate", r"runway", r"cash ?flow", r"forecasts?", r"budgets?", r"financial results",
        r"(?:quarterly|annual) results", r"earnings", r"umsatz", r"gewinn", r"verlust")),
    ("regulatory filing", _kw(
        r"regulatory (?:filings?|submissions?|reports?)",
        r"(?:filing|submission|report) (?:to|with) (?:the )?(?:finma|regulator|sec|edöb|fdpic)",
        r"finma (?:filings?|submissions?|reports?|audit)", r"sec filings?")),
    ("pricing", _kw(
        r"prices?", r"priced", r"pricing", r"discount(?:s|ed)?", r"rebates?", r"list price",
        r"per seat", r"per (?:user|licen[cs]e) per (?:month|year)", r"preise?", r"preisgestaltung",
        r"rabatt(?:e)?", r"prix", r"tarif(?:e|s)?", r"(?:licen[cs]e |subscription |monthly |annual )?fees?",
        r"gebühr(?:en)?")),
    ("deal terms", _kw(
        r"term ?sheets?", r"deal (?:terms|value|size|structure)", r"the deal", r"contract (?:terms|value)",
        r"payment terms", r"renewal terms", r"sla penalt(?:y|ies)", r"negotiat(?:e|ed|ing|ion|ions)",
        r"letter of intent", r"loi", r"exclusivity", r"vertragsbedingungen", r"verhandlung(?:en)?")),
    ("M&A", _kw(
        r"acquisitions?", r"acquir(?:e|ed|es|ing)", r"mergers?", r"m&a", r"takeover", r"buy-?out",
        r"due diligence", r"valuation", r"investors?", r"funding round", r"übernahme", r"fusion")),
]

# Keeps "Name:", "[00:12:03] Name:", "- **Name:**" prefixes when a sentence is removed.
SPEAKER_PREFIX = re.compile(
    r"^\s*(?:[-*]\s+)?(?:\[?\d{1,2}:\d{2}(?::\d{2})?\]?\s*)?(?:\*\*)?[A-ZÀ-Ý][\w .'’\-]{0,40}?(?:\*\*)?:(?:\*\*)?\s+"
)
SENTENCE_SPLIT = re.compile(r"(?<=[.!?])\s+")


def _luhn_ok(digits):
    total, alt = 0, False
    for d in reversed(digits):
        n = int(d)
        if alt:
            n *= 2
            if n > 9:
                n -= 9
        total += n
        alt = not alt
    return total % 10 == 0


def _tag(category):
    return "[REDACTED: %s]" % category


def redact_tokens(text, hits):
    """Cut out secrets and money amounts, keep the rest of the sentence."""
    for category, pattern, group in SECRET_PATTERNS:
        def repl(m, category=category, group=group):
            hits.add(category)
            if group == 0:
                return _tag(category)
            start, end = m.span(group)
            s = m.start()
            return m.group(0)[: start - s] + _tag(category) + m.group(0)[end - s:]
        text = pattern.sub(repl, text)

    def card_repl(m):
        digits = re.sub(r"\D", "", m.group(0))
        if 13 <= len(digits) <= 19 and _luhn_ok(digits):
            hits.add("bank/card number")
            return _tag("bank/card number")
        return m.group(0)
    text = CARD_CANDIDATE.sub(card_repl, text)

    def money_repl(m):
        hits.add("money amount")
        return _tag("money amount")
    if not SENSITIVE_TOPICS:
        return text
    text = MONEY.sub(money_repl, text)
    return BARE_AMOUNT.sub(money_repl, text)


def redact_sentence(sentence, hits):
    if not SENSITIVE_TOPICS:
        return redact_tokens(sentence, hits)
    check = SAFE_PHRASES.sub(" ", sentence)
    for category, pattern in TOPICS:
        if pattern.search(check):
            hits.add(category)
            return _tag(category)
    # Strip timestamps like 0:12 or 1:19:05 before looking for numbers.
    numbers_only = re.sub(r"\b\d{1,2}(?::\d{2}){1,2}\b", " ", check)
    if HAS_NUMBER.search(numbers_only) and (
        MONEY_CONTEXT.search(numbers_only) or MONEY.search(sentence) or BARE_AMOUNT.search(sentence)
    ):
        # Remove the whole sentence: in "2.5 to 3000" the small number leaks too.
        hits.add("money amount")
        return _tag("money amount")
    return redact_tokens(sentence, hits)


def redact_line(line, hits):
    m = SPEAKER_PREFIX.match(line)
    prefix, body = (line[: m.end()], line[m.end():]) if m else ("", line)
    lead = body[: len(body) - len(body.lstrip())]
    parts = SENTENCE_SPLIT.split(body.strip())
    cleaned = [redact_sentence(p, hits) for p in parts if p]
    # Collapse runs of the same tag so a long passage becomes one marker.
    collapsed = []
    for c in cleaned:
        if not (collapsed and c == collapsed[-1] and c.startswith("[REDACTED")):
            collapsed.append(c)
    return prefix + lead + " ".join(collapsed)


def find_blocked(text):
    found = set()
    for pattern in BLOCKED_PATTERNS:
        for m in pattern.finditer(text):
            found.add(m.group(0))
    return sorted(found)


def process_text(text):
    """Returns (redacted text or None, {category: [line numbers]}, blocked list)."""
    blocked = find_blocked(text)
    if blocked:
        return None, {}, blocked

    report = {}
    # Multi-line key blocks first, so they become a single line before splitting.
    def pem_repl(m):
        line_no = text.count("\n", 0, m.start()) + 1
        report.setdefault("secret", []).append(line_no)
        return _tag("secret")
    text = PEM_BLOCK.sub(pem_repl, text)

    out_lines = []
    for i, line in enumerate(text.split("\n"), start=1):
        hits = set()
        new = redact_line(line, hits) if line.strip() else line
        for category in hits:
            report.setdefault(category, []).append(i)
        out_lines.append(new)
    return "\n".join(out_lines), report, []


def process_file(path):
    """Returns (output_path or None, {category: [line numbers]}, blocked list)."""
    text = path.read_text(encoding="utf-8", errors="replace")
    out_text, report, blocked = process_text(text)
    if blocked:
        return None, {}, blocked
    out_path = path.with_name("%s.redacted%s" % (path.stem, path.suffix))
    out_path.write_text(out_text, encoding="utf-8")
    return out_path, report, []


def run_stdin_json():
    """Used by the Lapis app: transcript on stdin, JSON result on stdout."""
    import json
    text = sys.stdin.read()
    out_text, report, blocked = process_text(text)
    json.dump({"text": out_text, "report": report, "blocked": blocked}, sys.stdout)
    return 0


def collect(paths):
    files = []
    for raw in paths:
        p = Path(raw).expanduser()
        if p.is_dir():
            files += sorted(f for f in p.rglob("*") if f.suffix.lower() in (".md", ".txt"))
        elif p.is_file():
            files.append(p)
        else:
            print("Not found: %s" % raw, file=sys.stderr)
            sys.exit(1)
    return [f for f in files if ".redacted." not in f.name]


def main(argv):
    if argv == ["--stdin-json"]:
        return run_stdin_json()
    if not argv or argv[0] in ("-h", "--help"):
        print(__doc__)
        return 0 if argv else 1

    files = collect(argv)
    if not files:
        print("No .md or .txt files found.", file=sys.stderr)
        return 1

    any_blocked = False
    for f in files:
        out, report, blocked = process_file(f)
        print("\n%s" % f)
        if blocked:
            any_blocked = True
            print("  STOP - this transcript mentions a blocked term (%s)." % ", ".join(blocked))
            print("  No copy was written. Do not share it with Claude.")
            continue
        if not report:
            print("  Nothing restricted found. Copy written to %s" % out.name)
            continue
        total = len({n for lines in report.values() for n in lines})
        print("  %d line(s) redacted. Copy written to %s" % (total, out.name))
        for category in sorted(report):
            lines = sorted(set(report[category]))
            shown = ", ".join(str(n) for n in lines[:15]) + (" ..." if len(lines) > 15 else "")
            print("    - %-20s line %s" % (category, shown))

    print("\nAutomatic redaction can miss things. Skim each .redacted copy before sharing it.")
    return 2 if any_blocked else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
