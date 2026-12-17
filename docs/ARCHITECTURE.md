# Lapis architecture

Lapis is a single-user workspace for product opportunities. Markdown, YAML and JSONL files are the source of truth; the web app under `.app/` is a viewer and editor over them. If the app disappeared, the folders would still make sense.

Five domains sit side by side: **Product** (opportunities, one folder each), **Meetings** (events that touch one or more opportunities), **Tasks** (a personal action-item inbox), **Analytics** (dashboard snapshots, optional) and **Competitor watch** (weekly web research per domain, optional). Home is a daily briefing.

## Run and develop

- **Start:** `cd .app && npm install` once, then `npm start`. This runs Vite (frontend, `:5173`, `strictPort: true`) and Fastify (`127.0.0.1:5174`, via `tsx watch`) together. Vite proxies `/api` to `:5174` (keeping the browser's `Host`), so the browser only makes same-origin calls and the server registers no CORS. A first `onRequest` hook refuses any request whose `Host` hostname is not `localhost`, `127.0.0.1` or `[::1]` (DNS rebinding) or whose `Origin`, when present, is not one of Lapis's own local origins. `bin/lapis` does the same in the background after checking that `claude` is on the PATH; `bin/lapis-stop` stops it.
- **Demo:** `cd .app && npm run demo` runs `scripts/run-demo.ts`. It seeds `examples/demo-workspace/` into `<repo>/.demo-run/` with the dates moved to today (`server/demo-seed.ts`), then starts `npm start` with `LAPIS_WORKSPACE` pointing there and `LAPIS_DEMO=1`.
- **Tests and types:** `cd .app && npm test` (Node's test runner through `tsx`, files in `tests/`) and `npx tsc --noEmit`. UI changes are checked in the browser with `npm run demo`.
- **Environment:** `LAPIS_WORKSPACE`, `LAPIS_DEMO`, `CLAUDE_BIN` (default `claude`), `ANTHROPIC_MODEL`, `PORT` (default 5174).
- **What Git tracks:** `.gitignore` is an allowlist: the app, `_skills/`, `_templates/`, `_bin/`, `bin/`, `docs/` and `examples/`. A local `workspace/` folder and the demo copy (`.demo-run/`) are ignored.

## App and workspace are separate

`server/paths.ts` defines two roots:

- **`APP_ROOT`**, the repo root, holds app assets: `_skills/`, `_templates/`, `_bin/`.
- **`WORKSPACE`** holds your content. It is `LAPIS_WORKSPACE` when set, otherwise `~/Lapis` (`~/Lapis Workspace` if the app itself is in `~/Lapis`).

The default is not the repo root on purpose: the server treats any top-level folder whose name does not start with `_` or `.` (and is not `node_modules`) as an opportunity, so `docs/` and `examples/` would show up as opportunities. `isOpportunityDirName` encodes that rule. Child scripts get `LAPIS_WORKSPACE` and `LAPIS_APP_ROOT` through `scriptEnv()`.

## Workspace layout

```
<workspace>/
├── _config.yml              active opportunity + skill defaults (created by the app)
├── _context/                the PM's context, see "PM context and onboarding"
│   ├── lapis.yml, about-me.md, company.md, voice.md
│   └── _onboarding-chat.jsonl
├── _archive/                archived opportunities (restorable from the overview)
├── _meetings/               all meetings (cross-cutting, not per opportunity)
│   ├── _chat-history.jsonl, _chat-state.json     meetings-inbox chat
│   └── YYYY-MM-DD_<slug>/
│       ├── meeting.md              frontmatter (participants, opportunities) + Summary / Decisions / Next steps
│       ├── transcript.txt
│       ├── _chat-history.jsonl, _chat-state.json
│       └── _thinking-log.md        decisions logged from this meeting
├── _tasks/                  personal action items
│   ├── YYYY-MM-DD_HHmm_<slug>.md   one task per file
│   ├── _chat-history.jsonl, _chat-state.json     tasks-inbox chat
│   └── _trash/                     soft-deleted tasks
├── _data/                   generated or scraped data
│   ├── competitor-watch/           one JSON per domain, _logs/, _archive/
│   ├── analytics/                  one JSON snapshot per dashboard
│   ├── share/                      share-as-page state
│   ├── claude-usage.json           last plan usage reported by the CLI
│   └── claude-connectors.json      last connector status reported by the CLI
└── <opportunity-slug>/
    ├── <date>_<slug>.md            cards: opportunity, feedback, research, ... (type in frontmatter)
    ├── thinking-log.md             decisions logged via /log, /forward, /park, /decision
    ├── links.yml                   roadmap and tracker references (from _templates/links.yml)
    ├── _chat-history.jsonl, _chat-state.json (brainstorm mode), _phase-summaries.yml
    ├── _revisions/                 prior versions overwritten by `mode: replace`
    └── _trash/                     soft-deleted cards
```

Folders and files that start with `_` are internal: they never show up as opportunities or cards. That is also why the app's scripts live in `_bin/`: anything without an underscore at the top level is treated as an opportunity. `_chat-state.json` exists wherever a chat exists (each opportunity, each meeting, the meetings inbox, the tasks inbox).

The opportunity card's filename is not fixed. Newer cards are date-prefixed (`<date>_<slug>.md` with `type: opportunity`); a literal `opportunity.md` is still read. Code that reads or writes the opportunity card must go through `findOpportunityFile(dir)`, which prefers `opportunity.md` and otherwise picks the latest `type: opportunity` card (sorted by `revised`, then `created`, then mtime). Never hardcode a filename.

## Routing

`main.tsx` wraps `<App/>` in a `BrowserRouter`. `App.tsx` renders the app-wide `TopBar` and `ClaudeStatusBanner` above the routes (both hidden in Present mode and on `/welcome`).

| Route | Component | View |
|---|---|---|
| `/` | `HomeView` | Daily briefing: greeting, Today (due and overdue tasks plus quick add), Pick up where you left off, Recent activity, analytics card when configured |
| `/welcome` | `WelcomeView` | First run: Claude Code status, then the onboarding interview. `?redo=1` starts a fresh interview over the current files |
| `/context` | `ContextView` | Read-only summary of the four context files and the tools, parse errors, **Redo onboarding**, and a chat (`/api/context-chat`, skill `context-update`) that changes them through the marker pattern |
| `/product` | `OpportunitiesView` | All opportunities as cards, grouped by product or ranked by priority score, archived list at the bottom |
| `/product/:slug` | `ProductView` | One opportunity: lifecycle plus the Claude chat. `?next=<command>` runs that command once on open |
| `/product/:slug/present` | `PresentView` | Full-screen Present mode |
| `/meetings`, `/meetings/:id` | `MeetingsView` | Meetings rail (calendar and search), detail, chat |
| `/tasks`, `/tasks/:id` | `TasksView` | List-first tasks; detail and chat open as drawers |
| `/feedback` | `FeedbackView` | Local copy of the feedback tool: search, filters, themes, map, trend, chat. Says so when no tool is configured |
| `/analytics`, `/analytics/:slug` | `AnalyticsView` | Dashboard snapshots |
| `/competitor-watch`, `/competitor-watch/:domain` | `CompetitorWatchView` | One tab per configured domain |
| `*` | redirect to `/` | |

Until the workspace has a `lapis.yml`, every route except `/welcome` redirects there (`GET /api/context/status`). A `lapis.yml` that exists but is broken does not trigger onboarding: the app runs on defaults and the Context page shows the errors. The menu bar shows Analytics and Competitor watch only when `GET /api/profile` says those modules are configured. Search (Cmd/Ctrl+K) lives in `TopBar.tsx`.

## Frontend files (`.app/src/`)

| File | Responsibility |
|---|---|
| `App.tsx`, `main.tsx` | Router shell, onboarding redirect, root render |
| `TopBar.tsx` | Sidebar (a bottom bar on narrow screens) and the search palette (pages, opportunities, meetings including transcripts, tasks) |
| `ClaudeStatus.tsx` | `ClaudeStatusBanner` and `ClaudeStatusPanel`: install and sign-in instructions with a "Check again" button, fed by `/api/claude-status` |
| `WelcomeView.tsx` | Welcome screen: status step, then the onboarding `Chat` |
| `ContextView.tsx` | `/context`: summary, tool setup, errors, change chat, Redo onboarding |
| `profile.ts` | `useProfile()`: one shared fetch of `/api/profile` (names, products, segments, which modules exist, demo flag) |
| `connectors.ts` | `connectorMatchesTool`: whether a Claude Code connector matches a configured tool name (same rule as `deriveMcpTools` on the server) |
| `HomeView.tsx`, `PickUpPanel.tsx` | Home; Pick up shows the three most recently active opportunities with their next suggested command |
| `OpportunitiesView.tsx`, `NewOpportunityForm.tsx` | Overview and the create form |
| `ProductView.tsx` | Opportunity screen: Present, Thinking log, Export business case, menu (edit metadata, archive), collapsible Claude chat |
| `Timeline.tsx` | The lifecycle: phase pipeline, Next step box, phase sections, cards with priority score, card menu (edit, delete, link, Share as page), meeting-ref cards |
| `commands.ts` | The slash-command list used by the chat and the lifecycle (name, plain-language label, args, phase), plus `PHASE_NEXT_STEP` |
| `Chat.tsx` | Scoped chat (see below). Also used by onboarding |
| `PresentView.tsx` | Present mode |
| `MeetingsView.tsx`, `MeetingDetail.tsx` | Meetings |
| `TasksView.tsx` | Tasks |
| `FeedbackView.tsx`, `FeedbackMap.tsx`, `FeedbackTrend.tsx` | Feedback page |
| `MobilePaneTabs.tsx` | Content / chat switch at phone width |
| `AnalyticsView.tsx` | Dashboards, plus `HomeAnalyticsPanel` and `NeedsAttentionPanel` |
| `CompetitorWatchView.tsx` | Competitor watch |
| `index.css` | All styling. Theme tokens are `--lapis-*` at `:root` (light only) |

## Server modules (`.app/server/`)

| File | Responsibility |
|---|---|
| `index.ts` | Fastify app: every route, the chat and skill runners, the slash-command dispatcher, timeline and meeting readers, task logic, competitor-watch and analytics refresh, share, SSE |
| `paths.ts` | `APP_ROOT`, `WORKSPACE`, `SKILLS_DIR`, `TEMPLATES_DIR`, `BIN_DIR`, `IS_DEMO`, `isOpportunityDirName`, `scriptEnv` |
| `context.ts` | The context model: `parseLapisYml` (validates, never throws, falls back to defaults), `readContext`, `buildPmContext`, `writeContextFile`, and the onboarding marker parser and writer (`parseContextFileBlocks`, `applyOnboardingFiles`, `postOnboarding`) |
| `claude-status.ts` | `getClaudeStatus`: runs `claude --version`, then a cheap sign-in check (`claude -p` with "reply with the single word OK"), cached for five minutes |
| `competitor-sync.ts` | `syncCompetitorDomains`: makes `_data/competitor-watch/` match `lapis.yml` (see "Competitor watch") |
| `analytics.ts` | `deriveMcpTools`: turns the configured tool name into the connector allowlist entries used by the refresh script |
| `feedback.ts` | Feedback page: read-only sync, theme grouping and chat (`_data/feedback/`). `mcp_tools` must name single read tools (`isReadOnlyTool`) |
| `demo-seed.ts` | `seedDemo`: copies the demo workspace and shifts every date so the data looks current |

## Product lifecycle

Phases (`PHASES` in `server/index.ts`): Feedback, Opportunity, Research, Roadmap, Prototyping, Design, Development, Measurement, plus a standalone phase with the internal id `other`, labelled **Meetings** in the UI (it shows meeting-ref cards). `PHASE_PREREQS` decides what is unlocked: a phase opens when every prerequisite phase has at least one item. Opportunity, Feedback, Prototyping and Meetings have none; Research and Roadmap need Opportunity; Design needs Roadmap; Development needs Design; Measurement needs Roadmap. Locked and empty phases collapse to a compact strip.

A card's phase comes from `resolvePhase(frontmatter, type)`: the explicit `phase:` if present, otherwise the default for its `type` (`TYPE_TO_PHASE`). The Next step box and Home's Pick up panel use `PHASE_NEXT_STEP` to suggest the command for the first empty, unlocked phase.

Cards carry frontmatter (`type`, `title`, `phase`, `created`, optionally `revised`, `source`, `skill`, `url`). Opportunity cards add `ice: {business, users, effort, confidence, time}` (1 to 5 each; `time` is optional) and a derived **Priority Score** `(users + time) / effort * 10`, with a missing `time` counting as 1. `product:` on an opportunity is sticky: `/opportunity-writer` carries it over from the previous opportunity card, and replace-mode revisions preserve it through the frontmatter merge.

`meeting-ref` items are synthetic, read-only cards shown for every meeting whose `opportunities[]` includes the slug. With a tracker base URL in `lapis.yml`, the `jira_tickets` keys in `links.yml` become link cards (Design phase if the key starts with the configured `design_project_key`, otherwise Development). Status is not fetched; the card just opens the ticket.

## PM context and onboarding

**Files.** `<workspace>/_context/` holds exactly four files, enforced by the allowlist `CONTEXT_FILES` in `context.ts`: `lapis.yml` (name, company, products, spelling, segments, optional `models.default` and `models.heavy`, and `integrations`), `about-me.md`, `company.md` and `voice.md`. `parseLapisYml` validates field by field and collects errors instead of throwing, so a hand-edited file with, say, `products: "Web"` instead of a list leaves the app running on defaults while the Context page shows the error.

**Injection.** `buildPmContext` assembles a `<pm-context>` block from the identity line, an integrations line, products, and the three Markdown files, capped at 4000 characters (cut with a `[truncated]` marker; `GET /api/context` reports `truncated`). The server appends the block to every skill and chat prompt, so skills never hardcode a company, segment or voice.

**Onboarding.** `/welcome` first shows the Claude Code status (`WelcomeView`, `ClaudeStatusPanel`) and only continues when the CLI is installed and not known to be signed out. The interview is `POST /api/onboarding/chat`, running the `onboarding` skill with file tools and web access disabled: Claude only talks. When the PM confirms the summary, Claude emits the files as marker blocks:

```
<<<CONTEXT_FILE name="lapis.yml">>>
...file body...
<<<END_CONTEXT_FILE>>>
```

`parseContextFileBlocks` extracts them, `applyOnboardingFiles` validates and writes. It is all or nothing: every name must be on the allowlist (so `../x.md`, `notes.md` or `_context/../../evil` are rejected with nothing written, and the error goes back into the conversation), duplicates are refused, `lapis.yml` must parse without errors, and an unterminated block is never written. Files go through temp-file-and-rename, `lapis.yml` last so a partial failure still reads as "not set up". Afterwards `postOnboarding` creates `_config.yml` if absent and runs the competitor sync. While a reply streams, `visibleOnboardingText` hides marker text from the PM. Chat history is kept in `_context/_onboarding-chat.jsonl`.

**Redo.** Redo onboarding clears that history (`DELETE /api/onboarding/chat-history`) and opens `/welcome?redo=1`; the server feeds the current files into the new interview. Redoing never deletes data: see the competitor sync below.

After onboarding, the Context page chat is the only way the app changes these files; it runs the same handler as onboarding with the `context-update` skill, and is given the connectors' read-only tool names (from the CLI's init event) for `integrations.feedback.mcp_tools`.

## How the server talks to the CLI

Every chat and skill run spawns `claude` (`CLAUDE_BIN`) headlessly with `-p ... --output-format stream-json`, reads the JSON events from stdout, and relays them to the browser as **server-sent events** (`delta`, `started`, `tool`, `model`, `done`, `error`, plus `onboarding-complete` for onboarding). The API binds to `127.0.0.1`.

**Models** are fixed per command, with no switch in the UI. They are defined at the top of `server/index.ts`:

| Model | Used for |
|---|---|
| Heavy (`models.heavy` in `lapis.yml`, otherwise the Opus choice below) | `/llm-council` and `/business-case`. Set `models.heavy: claude-fable-5-1` to opt in to Fable (slow, needs usage credits) |
| Opus (`chatModel()`: `ANTHROPIC_MODEL`, then `models.default` in `lapis.yml`, then `claude-opus-5-5`) | Opportunity chat, onboarding, Present setup chat, brainstorm, and every skill without its own model |
| Sonnet (`claude-sonnet-5-5`) | Meetings inbox and meeting chats, tasks chat, `/meeting`, `/design-task-writer`, `/feedback-reply` |
| Haiku (`claude-haiku-5-5`) | Automatic phase summaries |

**Tools.** Chats are denied file and shell tools (`DISALLOWED_TOOLS_CHAT`: Bash, Edit, Write, NotebookEdit, Task, Agent, Glob, Grep, Read) and may use `WebSearch` and `WebFetch` (`ALLOWED_TOOLS_CHAT`). In `--print` mode a tool must be pre-approved or it is refused. Context reaches chats through the system prompt (`buildContextDigest`), not through file reads. Background summaries and onboarding also lose web access. Each skill has its own `allowedTools` in `SKILL_REGISTRY`. No headless run bypasses permissions: every `claude --print` call pre-approves only the tools it needs with `--allowedTools` and also passes `--disallowedTools` for shell and file-writing tools as a second guard, since several runs read untrusted content (web pages, workspace files). Connector tools must be allowlisted explicitly; `lapis.yml` can override the derived list with `mcp_tools`.

**Every route that spawns the CLI follows the same contract:**

- parse each stream event and call `noteRateLimit(event)`, `noteConnectors(event)` and `noteToolUse(event, send)`;
- kill the child on `reply.raw.on("close", ...)`. Use `reply.raw`, not `req.raw`: the request emits `close` as soon as its body has been read, which would kill the run immediately. Skill runs also get an `AbortSignal`;
- not save a stopped exchange server-side (the client keeps the partial text, marked as stopped).

What the three helpers do:

- `noteRateLimit` reads the `rate_limit_event` every run emits and stores the five-hour and seven-day windows in `_data/claude-usage.json` (`GET /api/claude-usage`), which the composer's usage bars show.
- `noteConnectors` reads the init event's `mcp_servers` and stores connector status in `_data/claude-connectors.json` (`GET /api/claude-connectors`). The chat shows a notice when a connector needs sign-in or failed; the Context page and onboarding use the same data to see whether the PM's analytics tool is connected.
- `noteToolUse` sends `{type: "model"}` from the init event and `{type: "tool", name, detail}` for each tool call, so the working line can say "Opus · Searching the web: ...". Only a query, a hostname or a file name is passed on, never contents.

**Without Claude Code.** If the CLI is missing or signed out, the server does not break. `GET /api/claude-status` returns `{ installed, version, authenticated, error, checked_at }` (`?refresh=1` bypasses the cache); `authenticated: null` means the check was inconclusive, for example a network error, and is not treated as signed out. The banner and the welcome screen show instructions.

## The marker pattern

AI-written files are never written by the model. Skills that make a document emit it between markers, and the server does the writing. Headless runs never get the Write tool (it is on every `--disallowedTools` list), so output-and-extract is the pattern everywhere: it also gives atomic writes and validation for free. If you add another headless-Claude-driven file write, use it too.

| Markers | Producer | Parsed by |
|---|---|---|
| `<<<ARTIFACT>>>` ... `<<<END_ARTIFACT>>>` | Every artifact-producing skill | `runSkillCommand` |
| `<<<CONTEXT_FILE name="...">>>` ... `<<<END_CONTEXT_FILE>>>` | `onboarding` | `context.ts` |
| `<<<COMPETITOR-WATCH-JSON>>>` ... `<<<END>>>` | `competitor-watch-refresh` | `_bin/refresh-competitor-watch.sh` |
| A JSON block between markers | analytics refresh | `_bin/refresh-analytics.sh` |
| HTML between markers | share-card, phase one | `_bin/share-card.sh` |

For `<<<ARTIFACT>>>` the output policy appended to each `SKILL.md` tells the model to emit a header (`filename:` and `title:`; or `mode: replace`, `target:` and `title:`), a blank line, then the Markdown body. The server adds frontmatter (`type`, `title`, `phase`, `created`, `source: skill`, `skill: <name>`) and saves to `YYYY-MM-DD_<title>.md` in the active opportunity. `/meeting` writes to `_meetings/<id>/` instead, and merges the model's `participants:` and `opportunities:` YAML into the meeting's frontmatter.

Some skills depend on exact text the server or Present mode parses: the `ice:` frontmatter in `opportunity-writer`, the section headings and `[Not in opportunity ...]` placeholders in `roadmap-item-writer`, the `<<<ARTIFACT>>>` header fields, and the "Required revisions to the opportunity" heading in `llm-council`. Keep them intact when editing a skill.

## `mode: replace` and `_revisions/`

A skill is a replace-skill when its `SKILL_REGISTRY` entry has `mode: "replace"` (today only `opportunity-revise`). The registry field, not the `SKILL.md`, decides which output policy is appended: the create policy tells the model to emit `filename:`, the replace policy tells it to emit `mode: replace` and `target:` and not `filename:`. A `SKILL.md` that asks for replace on its own loses to the policy and silently produces a new card instead.

When the model emits `mode: replace`:

1. `target` is resolved inside the opportunity folder. A path that escapes it (`..`, an absolute path, `sub/../../x.md`) is refused, with no filesystem change.
2. The target must exist, and its frontmatter `type:` must equal the skill's registry type, so `/opportunity-revise` can only overwrite an opportunity card.
3. `archivePriorVersion` moves the old file to `_revisions/<file>__<iso-stamp>.md`.
4. The new body is written to the original path. The **whole existing frontmatter** is kept as the base (`ice:`, `url:`, `product:`, hand-edited keys), and only the server-controlled fields are overridden: `type`, `title`, `phase`, `created`, `revised`, `source`, `skill`. `phase` goes through `resolvePhase` on the existing card, not the skill's workflow phase, so a revised opportunity stays in the Opportunity phase.

`/opportunity-revise` also receives the last twelve chat turns in a `<recent-chat>` block, so a refinement conversation followed by `/opportunity-revise` with no arguments applies what was discussed. The timeline shows `Updated <age>` from the `revised` field.

## Chat features

- **Scopes:** opportunity, meeting, meetings inbox, tasks inbox, onboarding, and an ephemeral Present setup chat. Each persistent scope has `_chat-history.jsonl`.
- **Cross-awareness:** `buildContextDigest` injects a bounded digest (other opportunities, recent meetings, open tasks, and recent competitor moves when configured) into every chat prompt. The tasks-inbox scope gets the full task inventory.
- **Slash commands:** the thinking-log commands (`/log`, `/forward`, `/park`, `/decision`), link commands (`/feedback`, `/prototype`, `/development`) and brainstorm are handled in the server's dispatcher; everything in `SKILL_REGISTRY` goes to `runSkillCommand`. `src/commands.ts` and `SKILL_REGISTRY` must be kept in sync by hand. A skill with a postscript (`SKILL_POSTSCRIPT`) appends a one-line next-step suggestion to its success reply; the keys must match the registry keys, and nothing checks that.
- **Auto-logging:** assistant turns can emit `[[log]]`, `[[log:forward]]` and `[[log:park]]` sentinels, which are appended to the thinking log and stripped from the stored text. There is deliberately no `[[log:decision]]`: decisions are logged through the human-in-the-loop "Log as decision" actions. In the tasks scope the sentinels are overridden and stripped.
- **Brainstorm mode:** `/brainstorm <topic>` writes `_chat-state.json` for that scope; while set, `buildBrainstormPreamble(scope)` prepends the brainstorm skill and topic to the system prompt. `/brainstorm-end` clears it with a static acknowledgement, with no closing Claude turn. Modes are isolated per scope.
- **Result cards:** `Wrote \`path.md\`` lines in a reply become clickable cards. `/command` mentions in the latest reply become buttons.

## Present mode

`/product/:slug/present` is a full-screen talk surface. `GET /api/opportunities/:slug/present` builds the model deterministically (`buildPresentModel`): job, who, impact, evidence, case, prototype, decisions and roadmap, with preflight warnings for gaps. A setup chat (`POST .../present-chat`, nothing persisted) proposes the audience, the point, the ask and per-section headlines as one JSON block. Presenting is a single scroll with keyboard pacing (space and arrows step, Enter reveals detail, 1 to 9 jump, `a` expands everything, double Escape exits). "Log as forward decision" appends a `[forward]` entry through `POST .../log-forward`. The parser is coupled to the writer skills' headings and to the roadmap-item placeholders, as noted above. No scores are shown.

## Meetings and tasks

- `/meeting <transcript>` runs the meeting skill from any opportunity chat or the meetings inbox and writes `meeting.md` plus `transcript.txt`.
- "Log as decision" on a meeting decision appends to the meeting's own thinking log and to every linked opportunity's log with a backreference. It is idempotent.
- **Next step to task:** each next step has an "Add as task" button. `POST /api/tasks` with `from_meeting` creates the task and inserts a hidden `<!-- task: <task-id> -->` marker into the meeting body. Afterwards `PUT /api/tasks/:id` mirrors title and done state back into that line (`syncTaskToMeeting`), and `DELETE` removes only the marker (`stripMeetingMarker`). `readTasks` reconciles dangling links on read: if the marker is gone, `from_meeting` is cleared. One-way auto-unlink, and the task always survives.
- A task is `YYYY-MM-DD_HHmm_<slug>.md` with frontmatter `created`, `title`, `done`, `done_at`, `due_by`, `owner`, `opportunity`, `from_meeting`, `parent_task` (one level only) and `tags`. Capture is one line that understands a due date, `#tags` and `@opportunity`.

## Competitor watch (optional module)

Enabled only when `integrations.competitor_watch` has domains in `lapis.yml`.

- **`lapis.yml` is the source of truth** for domains and companies; `_data/competitor-watch/<domain>.json` holds only history. `syncCompetitorDomains` runs on read and before every refresh: a new company or domain enters with `events: []`; a removed one leaves the view and its history is moved to `_data/competitor-watch/_archive/`, never deleted, and restored if the same name comes back. A corrupt data file is never overwritten, and redoing onboarding never deletes history. Company colours and initials are generated deterministically from the name when not given.
- **Data shape:** `{ domain: {id, title, subtitle}, refreshed, companies: [{id, color, initials, tag, latest, events[]}], top_changes: [{company, date, headline, url, why}], pricing: [...] }`. `top_changes[]` uses `headline`, not `title`; the view tolerates both, but the skill should emit `headline`.
- **Refresh:** `startCompetitorRefresh(domain)` spawns `_bin/refresh-competitor-watch.sh`, which runs headless Claude with `Read,WebSearch,WebFetch`, extracts the JSON between markers, validates it and writes atomically. Per company, an empty `events[]` triggers a 60-day scan to seed history; otherwise the window is seven days. State is in `competitorRefreshState` (409 if already running); the page polls `refresh-status`. In demo mode the refresh routes return 403.
- **Automatic weekly refresh** (`autoRefreshCompetitorWatch`): one minute after the server starts, then hourly, any domain whose `refreshed` date is seven or more days old is refreshed, one at a time; a domain that failed today waits until tomorrow. A domain that has never been refreshed (`refreshed: null`, for example one onboarding just created) is skipped: the PM starts the first run by hand, so no unattended web run happens before they have seen one. Unreadable data files are skipped too and listed as unreadable. It runs inside the server rather than an OS scheduler because background jobs started by the OS scheduler are blocked from user folders on macOS. The cost is that nothing refreshes while Lapis is closed; it catches up soon after the next start.
- **Domain ids** match `/^[a-z0-9][a-z0-9-]{0,30}$/`, which prevents path traversal. Routes: `GET /api/competitor-watch`, `GET /api/competitor-watch/:domain`, `.../meta`, `POST .../refresh`, `GET .../refresh-status`.
- **Skill link:** `/market-research` reads the stored data before searching, and the context digest lists recent moves.

## Analytics (optional module)

Enabled only when `integrations.analytics` is configured. A dashboard is one JSON snapshot, `_data/analytics/<slug>.json`, in the tool-independent format described in [analytics-snapshot.md](analytics-snapshot.md). `GET /api/analytics` lists dashboards, `GET /api/analytics/:slug` returns one (404 `{available: false}` if there is no snapshot yet), and `POST .../refresh` runs `_bin/refresh-analytics.sh`. That script is a headless Claude run built from the configuration: tool name, the `mcp_tools` allowlist, the dashboard's `instructions`, and the documented format. With no snapshot it runs in create mode and builds one from scratch; with one it refreshes the numbers. The model omits `playbook` fields, and the script re-attaches each playbook from the previous file by tile name, so an automated run can never change authored guidance. The script detects a signed-out CLI and returns a re-login message. Refresh is disabled (403) in demo mode.

## Share as page (experimental)

Research, council, positioning and measurement cards have "Share as page". `POST /api/opportunities/:slug/cards/share` runs `_bin/share-card.sh` in two phases: Claude (Read only) emits HTML between markers and the script writes it to `_data/share/`; a second run publishes it as a private claude.ai artifact and the URL is stored so re-sharing updates the same link. `_bin/share-page-style.md` holds the house style (outside `_templates/`, whose files are copied into every new opportunity). It depends on `CLAUDE_CODE_ENTRYPOINT=claude-desktop`, an undocumented CLI switch, so it may break after a CLI update.

## Attachments, roadmap chat, backup, Mac app

Files added to a chat are stored in that item's `attachments/` folder; the turn gets a `Read` rule for that folder only and loses `WebSearch` and `WebFetch`, because a file can carry instructions. The roadmap chat reads opportunity folders under the same no-web rule. The daily backup (`backup_dir` in `_config.yml`) never creates the folder and refuses one inside the workspace. `npm run app:build` bundles the server with esbuild into `.app/electron/build/`; the app sets `LAPIS_APP_ROOT` and `LAPIS_WEB_DIST`.

## Demo mode

`LAPIS_DEMO=1` (set by `npm run demo`) does three things: `GET /api/profile` reports `demo: true`; competitor-watch and analytics refresh return 403 and the weekly auto-refresh does not run; and background phase summaries are skipped, so the seeded summaries stay. Chat and skills still call the CLI. The fictional "Tandem" workspace lives in `examples/demo-workspace/` and is only ever read: `seedDemo` copies it to `.demo-run/` and shifts every date by the same offset so "due tomorrow" stays plausible.

## Theme

Light only. Solid tonal surfaces with a left sidebar (a bottom bar at phone width). Fonts come from a Google Fonts import. Tokens are `--lapis-*` at `:root`. Conventions: sentence case, no em dashes in UI text (use `·`), and the PM's own spelling preference comes from `lapis.yml`.

## Sharp edges

- The `/meeting` analyzer depends on the model emitting the `<<<ARTIFACT>>>` block with leading `participants:` and `opportunities:` YAML. If a meeting does not appear, check the raw reply and the parsing in `runSkillCommand`.
- There is no UI to unlog a meeting decision or to restore trashed cards or tasks; do it in your file manager.
- `/api/meetings` reads every transcript to build `search_text`, and `readTasks` reconciles meeting links on every read. Both are fine for tens of meetings and hundreds of tasks.
- Editing a card or task re-serializes its YAML, so key order or quoting may change, with the same meaning.
- The weekly competitor refresh only runs while the server is running.
- `mode: replace` archives before it writes: the old file is renamed into `_revisions/`, then the new body is written. If that write fails, the prior version is safe in `_revisions/` but is not put back automatically; the "Replace failed" message says so.
- Archived files are named `<original>.md__<stamp>.md`, with `.md` twice. Ugly but harmless.
- `SKILL_REGISTRY`, `SKILL_POSTSCRIPT` and `src/commands.ts` must agree by hand; a mismatch drops a postscript or a button without any error.
- `/positioning-ideas` is a soft dependency: the server does not check for a market-research card, the skill does, and answers "run `/market-research` first" without emitting a block.
- `/llm-council` can take one to three minutes because it starts five sub-advisors in parallel plus a peer-review pass. If some fail, the synthesis starts with a `## Council degraded: only N of 5 advisors completed` header instead of aborting.
- Testing chats costs usage and saves history for that scope. Stop a reply before it finishes to test without leaving a trace.
- Each chat route parses CLI events itself. A new route that spawns the CLI must call `noteRateLimit`, `noteConnectors` and `noteToolUse` at its parse site and kill the child on `reply.raw.on("close")`.
