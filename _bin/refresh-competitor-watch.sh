#!/usr/bin/env bash
# Refresh one or more competitor-watch domains by invoking Claude non-interactively.
# Usage:
#   bin/refresh-competitor-watch.sh            # refreshes every .json under _data/competitor-watch/
#   bin/refresh-competitor-watch.sh passwords  # refresh a single domain
#   bin/refresh-competitor-watch.sh passwords files

set -u

# Bump the file-descriptor limit: Node-based tools like `claude` can fail to
# start with "EMFILE: too many open files" under a low default.
ulimit -n 65536 2>/dev/null || true

APP_ROOT="${LAPIS_APP_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
WORKSPACE="${LAPIS_WORKSPACE:-$HOME/Lapis}"
DATA_DIR="$WORKSPACE/_data/competitor-watch"
LOG_DIR="$WORKSPACE/_data/competitor-watch/_logs"
mkdir -p "$LOG_DIR"
TS="$(date +%Y-%m-%dT%H%M%S)"
LOG_FILE="$LOG_DIR/refresh-$TS.log"

# Find claude on PATH or in known locations.
CLAUDE="$(command -v claude || true)"
if [ -z "$CLAUDE" ]; then
  for c in "$HOME/.local/bin/claude" "/usr/local/bin/claude" "/opt/homebrew/bin/claude"; do
    if [ -x "$c" ]; then CLAUDE="$c"; break; fi
  done
fi
if [ -z "$CLAUDE" ]; then
  echo "[ERROR] claude CLI not found on PATH or known locations" | tee -a "$LOG_FILE"
  exit 1
fi

# Resolve which domains to refresh.
if [ "$#" -gt 0 ]; then
  DOMAINS=("$@")
else
  DOMAINS=()
  for f in "$DATA_DIR"/*.json; do
    [ -e "$f" ] || continue
    base="$(basename "$f" .json)"
    case "$base" in
      _*) continue ;;   # skip hidden / meta files
    esac
    DOMAINS+=("$base")
  done
fi

echo "[$(date -u +%FT%TZ)] refresh start — domains: ${DOMAINS[*]}" | tee -a "$LOG_FILE"
echo "Workspace: $WORKSPACE" | tee -a "$LOG_FILE"
echo "Claude: $CLAUDE" | tee -a "$LOG_FILE"

cd "$WORKSPACE"

# The PM's company context, passed to the model inside <pm-context>.
COMPANY_MD="$WORKSPACE/_context/company.md"
PM_CONTEXT=""
if [ -f "$COMPANY_MD" ]; then PM_CONTEXT="$(cat "$COMPANY_MD")"; fi

EXIT=0
for d in "${DOMAINS[@]}"; do
  json="$DATA_DIR/$d.json"
  if [ ! -f "$json" ]; then
    echo "[skip] $d — file not found: $json" | tee -a "$LOG_FILE"
    continue
  fi
  echo "" | tee -a "$LOG_FILE"
  echo "[$(date -u +%FT%TZ)] refresh — $d" | tee -a "$LOG_FILE"
  PROMPT="Refresh the competitor-watch domain '$d'. Follow $APP_ROOT/_skills/competitor-watch-refresh/SKILL.md exactly. The data file is _data/competitor-watch/$d.json — read it via the Read tool, then do focused web research for each company using the window-selection rule in the skill: 60 days for any company whose existing events[] array is empty (to seed history), 7 days otherwise. Dedupe + append new events, prune events older than 90 days, rebuild top_changes (3-5 items max, each with a 'why' explaining why it matters competitively to the PM's company, using <pm-context>), update 'latest' per company, bump 'refreshed' to today's date. Emit the updated JSON to stdout between the markers '<<<COMPETITOR-WATCH-JSON>>>' and '<<<END>>>' as the skill specifies. Do NOT use the Write tool — the wrapper script will write the file.

<pm-context>
$PM_CONTEXT
</pm-context>"
  # Headless claude into a stdout capture file. This run reads untrusted web
  # pages, so it never bypasses permissions: in --print mode only the tools on
  # --allowedTools are pre-approved and anything else is refused, and
  # --disallowedTools removes the dangerous ones outright as a second guard
  # (it also wins over a permissive default mode in the user's settings).
  # The model only emits JSON between markers; this script writes the file.
  OUT_FILE="$LOG_DIR/raw-$d-$TS.txt"
  if printf '%s\n' "$PROMPT" | "$CLAUDE" --print \
      --allowedTools "Read,WebSearch,WebFetch" \
      --disallowedTools "Bash,Edit,Write,NotebookEdit,Task,Agent" \
      --add-dir "$APP_ROOT" \
      >"$OUT_FILE" 2>&1; then
    # Extract JSON between markers using awk.
    NEW_JSON=$(awk '/<<<COMPETITOR-WATCH-JSON>>>/{flag=1;next} /<<<END>>>/{flag=0} flag' "$OUT_FILE")
    if [ -z "$NEW_JSON" ]; then
      echo "[fail] $d — no JSON between markers in output (see $OUT_FILE)" | tee -a "$LOG_FILE"
      EXIT=1
    elif ! printf '%s' "$NEW_JSON" | python3 -c "import sys,json; json.loads(sys.stdin.read())" 2>/dev/null; then
      echo "[fail] $d — emitted JSON did not parse (see $OUT_FILE)" | tee -a "$LOG_FILE"
      EXIT=1
    else
      # Atomic write: temp file + mv.
      TMP="$json.tmp.$$"
      printf '%s\n' "$NEW_JSON" >"$TMP" && mv "$TMP" "$json"
      # Summary block (everything after the closing marker) for the log.
      awk '/<<<END>>>/{flag=1;next} flag' "$OUT_FILE" >>"$LOG_FILE"
      echo "[ok] $d (wrote $(wc -c <"$json" | tr -d ' ') bytes)" | tee -a "$LOG_FILE"
    fi
  else
    rc=$?
    echo "[fail] $d — claude exited $rc (see $OUT_FILE)" | tee -a "$LOG_FILE"
    EXIT=$rc
  fi
done

echo "" | tee -a "$LOG_FILE"
echo "[$(date -u +%FT%TZ)] refresh done (exit $EXIT)" | tee -a "$LOG_FILE"
exit $EXIT
