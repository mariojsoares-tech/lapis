#!/usr/bin/env bash
# Publish a Lapis card as a private Claude artifact via HEADLESS Claude Code
# runs, in the house style defined by _bin/share-page-style.md.
#
# Usage:
#   _bin/share-card.sh <card-path-relative-to-root> [existing-artifact-url]
#
# When an existing artifact URL is given, the page is republished to the SAME
# link (the Artifact tool's `url` parameter), so previously shared links show
# the updated version.
#
# EXPERIMENTAL: publishing relies on the Artifact tool, which headless Claude
# Code only registers when CLAUDE_CODE_ENTRYPOINT=claude-desktop is set (an
# undocumented switch, exported below). It may break after a CLI update.
#
# Two phases, because some managed policies block file writes in headless
# runs, so the model never writes files itself:
#   1. generate — claude (Read only) emits the HTML between markers; THIS
#      script writes it to _data/share/<basename>.html.
#   2. publish — claude loads the Artifact tool via ToolSearch (it is a
#      deferred tool in headless mode and invisible without ToolSearch),
#      reads the file, publishes, and emits the URL between markers.
#
# On success the last stdout line is:  ARTIFACT_URL=<https://claude.ai/...>
# Exit codes: 0 ok · 1 generic failure · 2 bad args · 3 signed out (auth lapse)

set -u

CARD_REL="${1:-}"
EXISTING_URL="${2:-}"
if [ -z "$CARD_REL" ]; then
  echo "[error] usage: share-card.sh <card-path> [existing-artifact-url]" >&2
  exit 2
fi

APP_ROOT="${LAPIS_APP_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
WORKSPACE="${LAPIS_WORKSPACE:-$HOME/Lapis}"
CARD="$WORKSPACE/$CARD_REL"
STYLE="$APP_ROOT/_bin/share-page-style.md"
SHARE_DIR="$WORKSPACE/_data/share"
LOG_DIR="$SHARE_DIR/_logs"
mkdir -p "$LOG_DIR"
cd "$WORKSPACE"

# company_name from $WORKSPACE/_context/lapis.yml (bash only, no YAML parser).
# Strips CR, surrounding whitespace and one pair of single/double quotes;
# falls back to "Lapis" when the file or key is missing or empty.
COMPANY_NAME=""
if [ -f "$WORKSPACE/_context/lapis.yml" ]; then
  _cn="$(grep -E '^company_name:' "$WORKSPACE/_context/lapis.yml" | head -n 1 | tr -d '\r' | sed -E 's/^company_name:[[:space:]]*//')"
  case "$_cn" in
    \"*) _cn="${_cn#\"}"; COMPANY_NAME="${_cn%%\"*}" ;;   # double-quoted: up to closing quote
    \'*) _cn="${_cn#\'}"; COMPANY_NAME="${_cn%%\'*}" ;;   # single-quoted: up to closing quote
    *) COMPANY_NAME="$(printf '%s' "$_cn" | sed -E 's/(^|[[:space:]]+)#.*$//')" ;;  # plain: drop " # comment"
  esac
  COMPANY_NAME="$(printf '%s' "$COMPANY_NAME" | sed -E 's/^[[:space:]]+//; s/[[:space:]]+$//')"
fi
[ -n "$COMPANY_NAME" ] || COMPANY_NAME="Lapis"

TS="$(date +%Y-%m-%dT%H%M%S)"
BASE="$(basename "$CARD_REL" .md)"
HTML_REL="_data/share/$BASE.html"
HTML_ABS="$WORKSPACE/$HTML_REL"
LOG_FILE="$LOG_DIR/share-$BASE-$TS.log"
GEN_FILE="$LOG_DIR/gen-$BASE-$TS.txt"
PUB_FILE="$LOG_DIR/pub-$BASE-$TS.txt"

# launchd / spawned procs get a tiny fd limit; Node-based `claude` needs more.
ulimit -n 65536 2>/dev/null || true

if [ ! -f "$CARD" ]; then
  echo "[error] card not found: $CARD_REL" | tee -a "$LOG_FILE" >&2
  exit 2
fi
if [ ! -f "$STYLE" ]; then
  echo "[error] style guide missing: _bin/share-page-style.md" | tee -a "$LOG_FILE" >&2
  exit 1
fi

CLAUDE="$(command -v claude || true)"
if [ -z "$CLAUDE" ]; then
  for c in "$HOME/.local/bin/claude" "/usr/local/bin/claude" "/opt/homebrew/bin/claude"; do
    if [ -x "$c" ]; then CLAUDE="$c"; break; fi
  done
fi
if [ -z "$CLAUDE" ]; then
  echo "[error] claude CLI not found" | tee -a "$LOG_FILE" >&2
  exit 1
fi

# The Artifact tool is feature-gated in headless mode: the CLI only registers
# it (as a deferred tool, loadable via ToolSearch) when it believes it was
# launched from the Claude desktop app. Verified 2026-08-25 on CLI 2.1.245:
# without this variable, ToolSearch cannot find the Artifact tool at all.
# Undocumented switch — if sharing breaks after a CLI update, re-test this first.
export CLAUDE_CODE_ENTRYPOINT="claude-desktop"

AUTH_HELP="Signed out — in a terminal run: claude  then /login, then retry the share."
is_auth_failure() {
  grep -qiE 'not logged in|please run /login|invalid authentication|failed to authenticate|api error: 401|401 invalid|unauthorized' "$1" 2>/dev/null
}

echo "[$(date -u +%FT%TZ)] share start — $CARD_REL" | tee -a "$LOG_FILE"

# Pre-flight: cheap login check so auth lapses fail in seconds with a clear
# message instead of after the full page build.
PREFLIGHT="$LOG_DIR/preflight-$TS.txt"
if ! printf 'reply with the single word OK' | "$CLAUDE" --print >"$PREFLIGHT" 2>&1; then
  if is_auth_failure "$PREFLIGHT"; then
    echo "[fail] $CARD_REL — $AUTH_HELP" | tee -a "$LOG_FILE" >&2
    rm -f "$PREFLIGHT"
    exit 3
  fi
fi
rm -f "$PREFLIGHT"

# ---- Phase 1: generate the HTML ------------------------------------------

GEN_PROMPT="Turn one Lapis card into a polished shareable web page.

Steps:
1. Read $CARD_REL — the card. Note its frontmatter type and title.
2. Read $STYLE — the house style guide. Follow it exactly, including the accent color for this card's type, the light+dark theme token pattern, and the mandatory footer line. The company name for the eyebrow and footer is: $COMPANY_NAME
3. Emit the complete self-contained HTML page between these exact markers:
<<<HTML>>>
...the full page, starting with <title>...
<<<END-HTML>>>
Emit the HTML raw — do NOT wrap it in a markdown code fence. Keep ALL of the card's content — this is a faithful, better-dressed rendering, not a summary."

echo "[$(date -u +%FT%TZ)] phase 1: generate" | tee -a "$LOG_FILE"
if ! printf '%s' "$GEN_PROMPT" | "$CLAUDE" --print \
    --allowedTools "Read" --add-dir "$APP_ROOT" \
    --disallowedTools "Bash,Edit,Write,NotebookEdit,Task,Agent" \
    >"$GEN_FILE" 2>&1; then
  rc=$?
  if is_auth_failure "$GEN_FILE"; then
    echo "[fail] $CARD_REL — $AUTH_HELP" | tee -a "$LOG_FILE" >&2
    exit 3
  fi
  echo "[fail] $CARD_REL — generate exited $rc (see $GEN_FILE)" | tee -a "$LOG_FILE" >&2
  exit "$rc"
fi

# Extract the page; tolerate an accidental surrounding code fence.
awk '/<<<HTML>>>/{flag=1;next} /<<<END-HTML>>>/{flag=0} flag' "$GEN_FILE" \
  | sed '/^[[:space:]]*```/d' >"$HTML_ABS.tmp"
if ! grep -q "<title>" "$HTML_ABS.tmp"; then
  rm -f "$HTML_ABS.tmp"
  echo "[fail] $CARD_REL — no HTML between markers (see $GEN_FILE)" | tee -a "$LOG_FILE" >&2
  exit 1
fi
mv "$HTML_ABS.tmp" "$HTML_ABS"
echo "[ok] wrote $HTML_REL ($(wc -c <"$HTML_ABS" | tr -d ' ') bytes)" | tee -a "$LOG_FILE"

# ---- Phase 2: publish as artifact -----------------------------------------

UPDATE_NOTE=""
if [ -n "$EXISTING_URL" ]; then
  UPDATE_NOTE="This card was shared before — pass url: \"$EXISTING_URL\" to the Artifact tool so the SAME link is updated."
fi

PUB_PROMPT="Publish one already-built HTML page as a private artifact.

Steps:
1. Use ToolSearch with query \"select:Artifact\" to load the Artifact tool (it is deferred in this mode and invisible until loaded).
2. Read the file $HTML_REL completely.
3. Publish it with the Artifact tool: file_path $HTML_REL, a one-sentence description of what the page is, favicon 📝. $UPDATE_NOTE
4. Emit the published artifact URL between these exact markers and nothing else between them:
<<<ARTIFACT-URL>>>
https://claude.ai/...
<<<END>>>"

echo "[$(date -u +%FT%TZ)] phase 2: publish" | tee -a "$LOG_FILE"
if printf '%s' "$PUB_PROMPT" | "$CLAUDE" --print \
    --allowedTools "Read ToolSearch Artifact" \
    --disallowedTools "Bash,Edit,Write,NotebookEdit,Task,Agent" \
    >"$PUB_FILE" 2>&1; then
  URL=$(awk '/<<<ARTIFACT-URL>>>/{flag=1;next} /<<<END>>>/{flag=0} flag' "$PUB_FILE" | tr -d '[:space:]')
  if ! printf '%s' "$URL" | grep -qE '^https://claude\.ai/'; then
    echo "[fail] $CARD_REL — no artifact URL between markers (see $PUB_FILE)" | tee -a "$LOG_FILE" >&2
    exit 1
  fi
  echo "[ok] $CARD_REL — $URL" | tee -a "$LOG_FILE"
  echo "ARTIFACT_URL=$URL"
else
  rc=$?
  if is_auth_failure "$PUB_FILE"; then
    echo "[fail] $CARD_REL — $AUTH_HELP" | tee -a "$LOG_FILE" >&2
    exit 3
  fi
  echo "[fail] $CARD_REL — publish exited $rc (see $PUB_FILE)" | tee -a "$LOG_FILE" >&2
  exit "$rc"
fi

echo "[$(date -u +%FT%TZ)] share done" | tee -a "$LOG_FILE"
