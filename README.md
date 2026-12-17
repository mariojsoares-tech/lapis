# Lapis

[![Tests](https://github.com/mariojsoares-tech/lapis/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/mariojsoares-tech/lapis/actions/workflows/tests.yml)

A local workspace for product managers: one folder per product opportunity, from raw feedback to a measured launch, with Claude Code as the thinking partner. Everything is plain Markdown, YAML and JSONL on your disk, and the web app is only a viewer and editor over those files.

![Home](docs/screenshots/home.png)

| | |
|---|---|
| ![An opportunity](docs/screenshots/opportunity.png) | ![Onboarding](docs/screenshots/onboarding.png) |
| ![Present mode](docs/screenshots/present.png) | ![Feedback](docs/screenshots/feedback.png) |
| ![Context](docs/screenshots/context.png) | |

**Who it is for:** product managers who use a Mac and already have, or are willing to set up, Claude Code and a Claude plan. Lapis is built and tested on macOS only: the launcher uses Terminal and macOS tools, and Windows and Linux are not supported yet.

## Install (Mac)

You need Terminal, about ten minutes and a Claude plan.

**1. Install two things, once.**

- **Node 20.19 or newer:** download the macOS installer from [nodejs.org](https://nodejs.org) and run it.
- **Claude Code:** follow the [official setup page](https://code.claude.com/docs/en/setup). Then open Terminal, type `claude`, and complete `/login`. Lapis is tested with versions 2.1 up to, not including, 3.0, and shows a notice outside that range.

**2. Get Lapis.** Either of these:

- **Download ZIP:** on GitHub choose **Code**, then **Download ZIP**, and unzip it. In Terminal, type `cd ` (with the space), drag the unzipped folder onto the window and press Return.
- **Git:**

```bash
git clone https://github.com/mariojsoares-tech/lapis.git lapis-app
```

```bash
cd lapis-app
```

**3. Start it.**

```bash
bin/lapis
```

The first run installs what Lapis needs, then opens your browser. Lapis walks you through a short interview about you and your product. If anything is missing, it says what to do.

**Stop it** with:

```bash
bin/lapis stop
```

**4. Optional: start it from any Terminal window.** Run this once:

```bash
bin/lapis install-command
```

After that you can open Terminal anywhere and type `lapis` to start Lapis, `lapis stop` to stop it, `lapis demo` to try the demo and `lapis update` to update. It adds one link, `~/.local/bin/lapis`. If Terminal does not find it yet, the command prints the one line to run. If you move the app folder, run `bin/lapis install-command` again from the new place. To remove the command, delete that link.

**Your work is saved in `~/Lapis`** (a folder called Lapis in your home folder), not inside the app folder. Back that folder up. `bin/lapis` prints the exact path when it starts. (If the app itself sits in `~/Lapis`, your work goes to `~/Lapis Workspace`.)

### Update

- **Git copy:** run `bin/lapis update`, then `bin/lapis` (or `lapis update`, then `lapis`). If you edited files that came with Lapis (a skill or a template), it stops and changes nothing.
- **ZIP copy:** run `bin/lapis stop`, download the ZIP again, unzip it and run `bin/lapis` in the new folder. Your work stays in `~/Lapis`.

### Changing a skill without losing the change

Do not edit the skill files inside the app folder: an update would stop (git copy) or replace them (ZIP). Make your own copy in your workspace instead:

```bash
bin/lapis customize opportunity-writer
```

This copies the built-in skill to `~/Lapis/_skills/opportunity-writer/SKILL.md`. Edit that file. Lapis uses your copy instead of the built-in one, and updates never touch it. To go back to the built-in version, delete that folder. Run `bin/lapis customize` with no name to see which skills you can copy.

### Try the demo first

You do not need to set anything up to look around. Run:

```bash
bin/lapis demo
```

The first time, it installs what it needs and then opens http://localhost:5173 with a fictional workspace ("Tandem", a shift-scheduling SaaS): three opportunities, meetings, tasks, a competitor watch and an analytics snapshot, all invented. Refresh buttons and automatic summaries are off; chat and skills still call Claude. The workspace is a fresh copy inside the app folder (`.demo-run/`), wiped on every run, and never touches `~/Lapis`. Press Ctrl+C in that window to stop it. (`cd .app && npm run demo` does the same without opening the browser.)

## Using Lapis

The menu is a sidebar on a computer and a bar at the bottom on a phone-sized window. **Search** (Cmd+K) jumps to any page, opportunity, meeting or task.

| Page | What you do there |
|---|---|
| Home | Pick up where you left off, see today's tasks and what needs attention |
| Product | Your opportunities, each moving from feedback to measurement, with Claude beside it. **Plan roadmap** drafts Now / Next / Later across all of them |
| Feedback | Search, filter and group the feedback from your feedback tool, or see it as a map |
| Meetings, Tasks | Turn transcripts into records and keep track of your own to-dos |
| Analytics, Competitor watch | Shown once set up |
| Context | What Claude knows about you and which tools are set up |

**First run.** Claude interviews you, shows a summary and saves it after you say yes.

**Changing something later.** Open **Context**. Press **Change** or **Set up**, finish the sentence in the chat, check what Claude says it will change, and answer yes. You never edit a settings file.

**Connecting a tool.** The tracker, roadmap, docs and help center are only names and links, so telling Claude on the Context page is enough. Feedback and analytics are read by Claude, so first connect the tool to Claude (claude.ai → Settings → Connectors, or `claude mcp add` in Terminal), then press **Set up** on the Context page. A tool shows **Not connected to Claude** until that first step is done.

## How Lapis uses Claude

Lapis does not call any AI API itself. Every chat and skill runs the `claude` command (Claude Code) as a headless child process and streams the answer to the browser, using your login, plan and connectors.

Start it from Terminal: the app uses the `claude` on the PATH of the shell that launched it. If Claude Code is missing or signed out, the welcome screen and a banner say so.

To let Feedback and Analytics read your tools, connect them to Claude Code first, with `claude mcp add ...` or a claude.ai connector. See [Integrations](#integrations).

The first time, every page sends you to `/welcome`. The **Context** page (`/context`) shows your answers later, lets you change them by telling Claude, and has **Redo onboarding**. Logs for the background run are in `.app/.lapis.log`.

## How it works

**Files are the source of truth.** A workspace is a folder: `_context/` holds who you are, `_meetings/` and `_tasks/` hold meetings and personal tasks, `_data/` holds generated data, and every other top-level folder is one opportunity, with dated Markdown cards that carry YAML frontmatter. Nothing lives in a database. If the app disappeared, the folders would still read fine, and you can edit them in any editor. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) has the full layout.

**Phases.** An opportunity moves through Feedback, Opportunity, Research, Roadmap, Prototyping, Design, Development and Measurement, with Meetings that mention it shown alongside. Later phases unlock when their prerequisites have at least one card, and a "Next step" box suggests the command for the first empty, unlocked phase.

**Skills.** Each chat command that produces a document is a `SKILL.md` prompt in `_skills/`. The server reads it at run time, appends an output policy and a `<pm-context>` block built from your context files, runs it through Claude Code, and saves the result as a card in the active opportunity. Skills never assume an industry; your company, segments, tools and writing voice come from `_context/`.

**Marker pattern.** The model never writes files itself. A skill emits its document between `<<<ARTIFACT>>>` markers (and onboarding emits context files between `<<<CONTEXT_FILE>>>` markers); the server parses the block, validates the name and path, and writes it atomically. A revision such as `/opportunity-revise` overwrites a card in place and first moves the old version to `_revisions/`.

## Skills

Type `/` in the chat to see them, or use the suggested buttons the lifecycle shows. Arguments follow the command.

| Command | What it does |
|---|---|
| `/opportunity-writer` | Turns raw feedback or an insight into a scored opportunity (ICE frontmatter plus the standard sections) |
| `/opportunity-revise` | Revises the latest opportunity in place, using the council verdict or the recent chat |
| `/market-research` | Competitive and market research with live web search, citations and a confidence rating |
| `/positioning-ideas` | Positioning statements built on the market-research card |
| `/llm-council` | Five advisors review a high-stakes question; a chairman returns a verdict with required revisions |
| `/roadmap-item-writer` | Turns an opportunity into a roadmap item |
| `/design-task-writer` | Writes a design task for your tracker |
| `/epic-writer` | Writes the description of a development epic from the opportunity folder |
| `/story-writer` | Reads a Figma design (needs the Figma connector) and proposes user stories, then writes one card per story |
| `/roadmap` | In the roadmap chat: drafts a Now / Next / Later document across all opportunities |
| `/business-case` | Assembles a business case from everything in the opportunity folder |
| `/measure` | Measurement plan for a shipped opportunity |
| `/feedback-reply` | Drafts a reply to user feedback, always behind a DRAFT banner |
| `/meeting` | Turns a transcript into a structured meeting record, with decisions and next steps |
| `/brainstorm` and `/brainstorm-end` | Persistent sparring-partner mode in the current chat |
| `/log`, `/forward`, `/park`, `/decision` | Append entries to the opportunity's thinking log |
| `/feedback`, `/prototype`, `/development` | Save a link as a feedback, prototype or development card |

Three more skills run without a slash command: `onboarding` (the first-run interview), `context-update` (the chat on the Context page) and `competitor-watch-refresh` (the weekly competitor refresh, also callable by hand). To add your own, see [`_skills/README.md`](_skills/README.md).

## Integrations

All are optional. A module you do not configure disappears from the menu and Home, and asking for its data returns an empty list or a clean 404 instead of an error.

| Integration | What Lapis does | What it needs |
|---|---|---|
| Tracker, roadmap, docs | Links on cards, a tracker base URL for ticket links, and the target tool named in the design-task, roadmap-item and business-case skills | Nothing. They are URLs and names you give Claude on the Context page; Lapis does not call those tools |
| Analytics | Renders dashboard snapshots (`_data/analytics/<slug>.json`). "Refresh now" has Claude read the dashboard and rewrite the snapshot | Your analytics tool connected to Claude Code through MCP. Lapis finds the connector by matching its name against `tool` in `lapis.yml`; set `mcp_tools` only to override that list. See [docs/analytics-snapshot.md](docs/analytics-snapshot.md) and `_bin/refresh-analytics.sh` |
| Competitor watch | Weekly digest per domain. You run the first refresh by hand; after that it refreshes weekly while the server is running, and on demand | Only the CLI's own `WebSearch` and `WebFetch`. No connector |
| Help center | `/feedback-reply` searches the URL you configure | Nothing beyond the URL |
| Feedback tool | The Feedback page: a searchable local copy of your feedback, filters, themes, a map and a chat. Lapis only reads from the tool | The tool connected to Claude Code, and `integrations.feedback` in `lapis.yml` (below) |

You do not edit any file for this: on the **Context** page press **Set up** and tell Claude in the chat. The Feedback page stays empty, and says so, until a tool is named. This is what Claude writes to `lapis.yml`:

```yaml
integrations:
  feedback:
    tool: Acme Feedback
    mcp_tools:            # only tools that read; anything that writes is refused
      - mcp__acme__list_items
      - mcp__acme__get_item
    instructions: All items in the "Product feedback" board
```

### Meeting transcripts

Before a transcript reaches Claude, a local script removes secrets and card numbers. To remove more, or to stop certain transcripts altogether, ask Claude on the Context page, which writes:

```yaml
redaction:
  sensitive_topics: true          # salary, health, pricing, legal, amounts and similar
  blocked_terms: [Project Falcon] # a transcript that mentions one is not sent
```

It is keyword based and will miss things, so it does not replace reading what you paste. It needs `python3`.

## Mac app (optional)

From `.app/`, `npm run app:install` builds `Lapis.app` and puts it in Applications. The first build downloads about 100 MB of build tools. The app is a snapshot of the code, so build again after an update; your work stays in the workspace.

## Data handling

What stays, what leaves, and what to check before you use real work data.

| | |
|---|---|
| **Stored on your machine** | Everything you create: opportunities, meetings, transcripts, tasks, chat history, your context files and generated data. All of it is plain files in `~/Lapis`. |
| **Sent to Anthropic** | The text of each chat turn and skill run, plus the context blocks Lapis adds (the contents of your `_context/` files and, for most skills, the cards in the active opportunity). It goes through your own Claude Code login and falls under that plan's terms. |
| **Sent elsewhere** | Only what a skill asks Claude Code to fetch: web pages for `/market-research` and competitor watch, and your analytics tool when you connect one. Lapis itself makes no network calls and has no telemetry. |
| **Backup** | Off by default. Set `backup_dir` in the workspace's `_config.yml` to a folder outside the workspace and Lapis zips the workspace there once a day, keeping the last 14. |
| **Not provided** | Sync, sharing or multi-user access. "Share as page" (experimental) publishes the chosen card to claude.ai. |

**Before using Lapis with customer or company data, check with your employer:**

1. Are you allowed to send this kind of data (customer feedback, call transcripts, roadmap details) to Claude under your current plan?
2. Is your Claude plan a personal one or a work one, and which data terms apply?
3. Do your context files (`about-me.md`, `company.md`) contain anything you should not send?
4. Who may read the files in `~/Lapis` on your computer and in your backups?

If unsure, try the [demo workspace](#try-the-demo-first) first. It uses only invented data.

## Privacy

Everything stays on your machine. Opportunities, meetings, tasks, data, chat history and context are files in `~/Lapis`, outside the app folder. The only network traffic is what Claude Code itself does: your prompts and the context blocks go to Anthropic through your own login, plus any web search or connector a skill uses. 

The local API is locked to this machine and to the Lapis UI:

- The server listens on `127.0.0.1` only, so other devices on your network cannot reach it.
- No CORS is enabled. The browser talks to the API through the Vite proxy on the same origin, so other websites you visit cannot read its responses.
- Requests whose `Host` header is not `localhost`, `127.0.0.1` or `[::1]` are refused. This blocks DNS-rebinding attacks.
- Requests that carry an `Origin` other than Lapis itself (`http://localhost:5173`, `http://127.0.0.1:5173`, or the API port) are refused. This stops other sites from sending writes or starting Claude runs.
- Headless Claude runs never bypass permissions. Each one pre-approves only the tools it needs and denies shell and file-writing tools. The model never writes files itself; the server or script does. The automatic competitor refresh reads web pages, so it only starts for a domain after you have refreshed that domain by hand once.

## Cost notes

Lapis runs on your own Claude plan, so every chat turn and skill run counts against your usage. The composer shows your session and weekly usage as the CLI reports it. I have not measured exact usage per skill yet, so the table groups skills by what they do, not by a number. Usage grows with the size of your opportunity folder, because skills read it.

| Group | Commands | What to expect |
|---|---|---|
| Light | Chat turns, and background summaries | One Claude call per message. Summaries use Haiku, the smallest model. `/log`, `/forward`, `/park` and `/decision` run no Claude call at all: they write a line to the thinking log. |
| Medium | `/meeting`, `/design-task-writer`, `/feedback-reply` | One run on Sonnet that writes one document. |
| Larger | `/opportunity-writer`, `/opportunity-revise`, `/roadmap-item-writer`, `/positioning-ideas`, `/measure`, `/market-research` | One run on Opus (your default model) that reads the folder and writes a document. `/market-research` also searches the web and takes the longest of these. |
| Heavy | `/llm-council`, `/business-case` | The slowest. `/llm-council` starts five advisors and a chairman. `/business-case` reads everything in the folder. Lapis asks you to confirm before it runs either. |

Models are fixed per command: Opus for core thinking (overridable with `ANTHROPIC_MODEL` or `models.default` in `lapis.yml`), Sonnet for meetings, design tasks and feedback replies, Haiku for background summaries. The heavy commands use your default model. To run them on Fable (slower still, needs usage credits), add this to `lapis.yml`:

```yaml
models:
  heavy: <model-id>   # an ID your plan can use, for example a Fable model
```

## Experimental: Share as page

Research, council, positioning and measurement cards have **Share as page** in their menu. It asks Claude Code to publish the card as a private claude.ai artifact (`_bin/share-card.sh`). This depends on `CLAUDE_CODE_ENTRYPOINT=claude-desktop`, an undocumented switch of the CLI, so it can break after a CLI update.

## Configuration

| Variable | Meaning |
|---|---|
| `LAPIS_WORKSPACE` | Path of your workspace (default `~/Lapis`) |
| `LAPIS_DEMO=1` | Demo mode, set by `npm run demo` |
| `CLAUDE_BIN` | The Claude Code executable (default `claude`) |
| `ANTHROPIC_MODEL` | Model for chat and most skills (default `claude-opus-5-5`) |
| `PORT` | API port (default `5174`; the web app is on `5173`) |

Run the tests and the type check from `.app/` with `npm test` and `npx tsc --noEmit`.

## Contributing

Ideas, bug reports and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT · Built by Mário Soares
