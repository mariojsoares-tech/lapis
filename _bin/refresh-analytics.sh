#!/usr/bin/env bash
# Build or refresh an analytics snapshot under _data/analytics/<slug>.json by
# querying the PM's analytics tool through a HEADLESS Claude Code run.
#
# Usage (normally started by the Lapis server, which sets the environment):
#   ANALYTICS_SLUG=web-app ANALYTICS_TOOL=Acme ANALYTICS_MCP_TOOLS="mcp__acme" \
#   ANALYTICS_INSTRUCTIONS="..." ANALYTICS_MODE=refresh _bin/refresh-analytics.sh
#
# Environment:
#   ANALYTICS_SLUG          dashboard slug (or pass it as the first argument)
#   ANALYTICS_TOOL          name of the analytics tool, for prompts and messages
#   ANALYTICS_MCP_TOOLS     space-separated Claude Code tool allowlist entries
#                           for the connector (for example "mcp__<server>")
#   ANALYTICS_INSTRUCTIONS  the PM's own words on what to look at
#   ANALYTICS_MODE          refresh (update data in an existing snapshot) or
#                           create (build the snapshot from scratch)
#
# The connector tools must be on the allowlist: in --print mode only tools on
# --allowedTools are pre-approved and everything else is refused. The run never
# bypasses permissions, and --disallowedTools removes shell and file-writing
# tools as a second guard (the script writes the snapshot itself).
#
# The model emits the full JSON between markers (it OMITS playbook fields);
# this script validates it and then re-attaches every `playbook` from the
# previous file by tile name, so an automated run can never alter the authored
# PM guidance.

set -u

SLUG="${1:-${ANALYTICS_SLUG:-}}"
TOOL="${ANALYTICS_TOOL:-the analytics tool}"
MCP_TOOLS="${ANALYTICS_MCP_TOOLS:-}"
INSTRUCTIONS="${ANALYTICS_INSTRUCTIONS:-}"
MODE="${ANALYTICS_MODE:-refresh}"
if [ -z "$SLUG" ]; then
  echo "[error] no dashboard slug (pass it as an argument or set ANALYTICS_SLUG)" >&2
  exit 1
fi
if [ -z "$MCP_TOOLS" ]; then
  echo "[error] ANALYTICS_MCP_TOOLS is empty: no $TOOL connector is allowed" >&2
  exit 1
fi
APP_ROOT="${LAPIS_APP_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
WORKSPACE="${LAPIS_WORKSPACE:-$HOME/Lapis}"
DATA_DIR="$WORKSPACE/_data/analytics"
JSON="$DATA_DIR/$SLUG.json"
LOG_DIR="$DATA_DIR/_logs"
mkdir -p "$LOG_DIR"
cd "$WORKSPACE"
TS="$(date +%Y-%m-%dT%H%M%S)"
TODAY="$(date +%Y-%m-%d)"
LOG_FILE="$LOG_DIR/refresh-$TS.log"
OUT_FILE="$LOG_DIR/raw-$SLUG-$TS.txt"

# launchd / spawned procs get a tiny fd limit; Node-based `claude` needs more.
ulimit -n 65536 2>/dev/null || true

if [ "$MODE" = "refresh" ] && [ ! -f "$JSON" ]; then
  echo "[error] no snapshot at $JSON" | tee -a "$LOG_FILE" >&2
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

# Recognise the "the CLI is signed out" failure signature. The headless run
# borrows the interactive Claude login to reach the analytics connector; that
# login lapses periodically and every past failure has been this, not the
# analytics logic. Give a one-step, human-readable fix instead of "exited 1".
AUTH_HELP="Signed out — in a terminal run: claude  then /login, then retry the refresh."
is_auth_failure() {
  grep -qiE 'not logged in|please run /login|invalid authentication|failed to authenticate|api error: 401|401 invalid|unauthorized' "$1" 2>/dev/null
}

echo "[$(date -u +%FT%TZ)] $MODE start — $SLUG" | tee -a "$LOG_FILE"

# Pre-flight: a cheap login check so we fail in seconds (with a clear message)
# rather than after the full, expensive analytics pull.
PREFLIGHT="$LOG_DIR/preflight-$TS.txt"
if ! printf 'reply with the single word OK' | "$CLAUDE" --print >"$PREFLIGHT" 2>&1; then
  if is_auth_failure "$PREFLIGHT"; then
    echo "[fail] $SLUG — $AUTH_HELP" | tee -a "$LOG_FILE" >&2
    rm -f "$PREFLIGHT"
    exit 3
  fi
  # Non-auth pre-flight failure: keep the file for diagnosis and continue,
  # the main run below will surface the real error.
fi
rm -f "$PREFLIGHT"

COMMON="Emit the JSON between these exact markers and nothing else between them:
<<<ANALYTICS-JSON>>>
{ ...the full JSON... }
<<<END>>>
Emit the JSON raw, do NOT wrap it in a markdown code fence (no three backticks).
After the closing marker, add a one-line summary of what changed."

if [ "$MODE" = "create" ]; then
  PROMPT="Build the first analytics snapshot for dashboard '$SLUG' from $TOOL, then print the JSON.

What the PM wants to see on this dashboard, in their own words:
$INSTRUCTIONS

Steps:
1. Read $APP_ROOT/docs/analytics-snapshot.md: it defines the exact JSON format, tile types and fields.
2. Use the $TOOL connector tools you are allowed to call to pull the numbers the PM described. Never invent data: leave out any tile you cannot fill from real results.
3. Output the COMPLETE snapshot JSON, setting \"refreshed\" to $TODAY and \"dashboard.slug\" to $SLUG. For line tiles mark the final (today) point with \"partial\": true. Do NOT include any 'playbook' fields.

$COMMON"
else
  PROMPT="Refresh the analytics snapshot for dashboard '$SLUG' by re-querying $TOOL, then print the updated JSON.

What the PM looks at on this dashboard, in their own words:
$INSTRUCTIONS

Steps:
1. Read $WORKSPACE/_data/analytics/$SLUG.json to learn the exact tile shape (sections[].tiles[]). The file contains 'playbook' fields: IGNORE them and OMIT them from your output; they are re-attached automatically. $APP_ROOT/docs/analytics-snapshot.md describes the format.
2. Use the $TOOL connector tools you are allowed to call to re-query the data behind each tile. Never invent data.
3. Output the COMPLETE updated JSON, preserving every tile's type/name/description/url and the section structure, updating only data fields, and setting \"refreshed\" to $TODAY. For line tiles mark the final (today) point with \"partial\": true. Do NOT include any 'playbook' fields.

$COMMON"
fi

if printf '%s' "$PROMPT" | "$CLAUDE" --print \
    --add-dir "$APP_ROOT" \
    --allowedTools "$MCP_TOOLS Read" \
    --disallowedTools "Bash,Edit,Write,NotebookEdit,Task,Agent" \
    >"$OUT_FILE" 2>&1; then
  # The model sometimes wraps the JSON in a markdown code fence — strip fence lines.
  NEW_JSON=$(awk '/<<<ANALYTICS-JSON>>>/{flag=1;next} /<<<END>>>/{flag=0} flag' "$OUT_FILE" | sed '/^[[:space:]]*```/d')
  if [ -z "$NEW_JSON" ]; then
    echo "[fail] $SLUG — no JSON between markers (see $OUT_FILE)" | tee -a "$LOG_FILE" >&2
    exit 1
  fi
  # Validate, then re-attach playbooks from the existing file by tile name, and
  # write atomically. All in one python pass so a bad emit never touches $JSON.
  if NEW_JSON="$NEW_JSON" OLD_JSON_PATH="$JSON" TODAY="$TODAY" TS="$TS" python3 - "$JSON" <<'PY'
import json, os, sys

target = sys.argv[1]
new = json.loads(os.environ["NEW_JSON"])
corrupt = False
try:
    with open(os.environ["OLD_JSON_PATH"]) as f:
        old = json.load(f)
    if not isinstance(old, dict):
        raise ValueError("snapshot is not a JSON object")
except FileNotFoundError:
    old = {}  # create mode: nothing to carry over
except (ValueError, UnicodeDecodeError):
    # json.JSONDecodeError is a ValueError. A corrupt snapshot is treated like
    # a missing one: it is moved aside below and no playbooks carry over.
    old = {}
    corrupt = True

# Map tile name -> playbook from the old file.
playbooks = {}
for sec in old.get("sections", []):
    for t in sec.get("tiles", []):
        if "playbook" in t:
            playbooks[t["name"]] = t["playbook"]

restored = 0
for sec in new.get("sections", []):
    for t in sec.get("tiles", []):
        pb = playbooks.get(t.get("name"))
        if pb is not None:
            t["playbook"] = pb
            restored += 1

# Basic sanity: don't write an empty/sectionless result.
if not new.get("sections"):
    print("ERROR: emitted JSON has no sections", file=sys.stderr)
    sys.exit(2)

if corrupt:
    base = target[:-5] if target.endswith(".json") else target
    aside = f"{base}.corrupt-{os.environ.get('TS', 'unknown')}.json"
    os.replace(target, aside)
    print(f"moved unreadable snapshot to {os.path.basename(aside)}")

tmp = target + ".tmp"
with open(tmp, "w") as f:
    json.dump(new, f, indent=2, ensure_ascii=False)
    f.write("\n")
os.replace(tmp, target)
print(f"playbooks restored: {restored}")
PY
  then
    echo "[ok] $SLUG — wrote $(wc -c <"$JSON" | tr -d ' ') bytes" | tee -a "$LOG_FILE"
    awk '/<<<END>>>/{flag=1;next} flag' "$OUT_FILE" >>"$LOG_FILE"
  else
    echo "[fail] $SLUG — JSON invalid or merge failed (see $OUT_FILE)" | tee -a "$LOG_FILE" >&2
    exit 1
  fi
else
  rc=$?
  if is_auth_failure "$OUT_FILE"; then
    echo "[fail] $SLUG — $AUTH_HELP" | tee -a "$LOG_FILE" >&2
    exit 3
  fi
  echo "[fail] $SLUG — claude exited $rc (see $OUT_FILE)" | tee -a "$LOG_FILE" >&2
  exit $rc
fi

echo "[$(date -u +%FT%TZ)] $MODE done" | tee -a "$LOG_FILE"
