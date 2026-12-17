# Changelog

## 2.0.2 (2026-12-17)

- The automatic tests on GitHub now run on Intel Macs, because the Apple-chip ones were not picking them up. Nothing changes in the app.

## 2.0.1 (2026-12-17)

- A skill reply that is cut off or incomplete now says what happened. Nothing is saved, and the text stays in the chat.
- Lapis shows a notice when your Claude Code version is older than 2.1 or is 3.0 or newer.
- Node 20.19 or newer is now needed (was Node 20).
- Updated the underlying packages, which closes their known security warnings.
- Tests now run on GitHub for every push and pull request.

## 2.0.0 (2026-12-17)

Lapis 2: a new look, a Feedback page, and a Context page you change by talking to Claude.

### New look
- A sidebar replaces the top menu (a bottom bar on phones), with rounded tonal cards, larger headings and a new pencil icon.

### Context page, rebuilt
- It shows what Claude knows about you, your company and how you write, as readable text. The boxes where you edited files are gone.
- To change anything, tell Claude in the chat beside it. Claude says what will change and saves only after you say yes.
- A list of tools (feedback, analytics, tracker, roadmap, docs, help center, competitor watch) shows what is set up, with a button to set up or change each one.
- It says which tools must be connected to Claude first, and shows "Not connected to Claude" until they are.

### New
- Feedback page: search, filters, themes, a map and a chat over your feedback. It reads from your feedback tool and never writes to it. Without one, the page says so and points to the Context page.
- Attach files (PDF, images, text, Word) to a chat.
- `/epic-writer` and `/story-writer`.
- Plan roadmap: a chat across all opportunities that drafts Now / Next / Later.
- Meeting transcripts are checked for secrets and card numbers before they reach Claude, with optional stricter rules.
- Optional daily backup of the workspace.
- Optional Mac app (`npm run app:install`).

### Also
- README has a new "Using Lapis" section and new screenshots.
- New `CONTRIBUTING.md` and issue templates (bug report, idea), and a private route for security reports.

### If you are updating from 0.2
- Your files stay as they are. If you used to edit them on the Context page, ask Claude there instead, or edit them in any text editor.

## 0.2.1 (2026-12-11)

- The first-run install no longer prints npm's notice about install scripts. Real errors are still shown.

## 0.2.0 (2026-12-11)

Easier to try, start and customize, and clearer about cost.

### Starting Lapis
- New `lapis` command. Run `bin/lapis install-command` once, then type `lapis`, `lapis stop`, `lapis demo` or `lapis update` from any Terminal window. It adds a single link in `~/.local/bin` and never replaces a file that is not its own.
- `bin/lapis stop` now works too, and does not need Node or Claude Code to be present.

### Trying it
- `bin/lapis demo` starts the invented "Tandem" workspace and opens your browser in one step. It refuses to start if something is already using the ports, and never touches `~/Lapis`.

### Customizing
- `bin/lapis customize <skill>` copies a built-in skill into `~/Lapis/_skills/`. Lapis uses your copy instead of the built-in one, and updates never overwrite it. Delete the folder to go back to the built-in version. (Skills only; templates are not covered.)

### Cost
- `/llm-council` and `/business-case` now ask you to confirm before they run, because they take much longer and use far more of your Claude plan.
- The README groups skills by expected cost (light, medium, larger, heavy). It gives no exact numbers yet, because usage has not been measured per skill.

### Documentation
- The README now says up front that Lapis is for Mac users with Claude Code and a Claude plan, and that Windows and Linux are not supported yet.

## 0.1.1 (2026-12-11)

Security hardening and a clearer privacy story. No change to how you use Lapis.

### Security
- Every API route is now covered by a test that checks it refuses a foreign Host or Origin, so a new route cannot skip the local-only lock.
- Skill replies are parsed more strictly: an end marker quoted before the start marker is ignored, and titles and product names ending in a backslash no longer break a card's frontmatter. The file-name and replace-target checks are now tested helpers.
- "Open in Finder" opens only folders and document types (Markdown, text, JSON, YAML, CSV, HTML, PDF, images), never an app or script, and refuses links that lead outside the workspace.

### Documentation
- New "Data handling" section in the README: what stays on your machine, what is sent to Anthropic, what is not provided (backup, sync, multi-user), and four questions to check with your employer before using real work data.

## 0.1.0 (2026-12-04)

First public release.
