# Lapis skills

Each subfolder holds a `SKILL.md`, the canonical prompt for one PM skill used by the chat pane. The server reads them from disk at invocation time, so edits take effect on the next chat turn.

Skills are industry-neutral. The PM's context (about-me, company, voice, and the company and integration settings from `lapis.yml`) reaches every skill through a `<pm-context>` block that the server appends. Each skill starts with a short Context paragraph telling it to follow that block and never assume an industry, and voice and spelling rules live in the PM's `voice.md`, not in the skills.

## Skills

| Skill | What it does |
|---|---|
| `opportunity-writer` | Turns raw feedback or an insight into a scored opportunity (ICE frontmatter plus the standard sections) |
| `opportunity-revise` | Revises the latest opportunity in place, using the council verdict or the chat |
| `roadmap-item-writer` | Turns an opportunity into a three-section roadmap item with `[Not in opportunity — …]` placeholders |
| `design-task-writer` | Writes a design task for the PM's tracker, with `[TBD — needs input]` markers |
| `feedback-reply` | Drafts a reply to user feedback, always behind a DRAFT banner |
| `business-case` | Assembles a business case from everything in the opportunity folder |
| `market-research` | Competitive and market research with citations and a confidence rating |
| `positioning-ideas` | Positioning statements built on the market-research card |
| `measure` | Measurement plan for a shipped opportunity |
| `llm-council` | Five-advisor review with required revisions to the opportunity |
| `brainstorm` | Persistent brainstorm mode in chat |
| `meeting` | Turns a transcript into a structured meeting record |
| `competitor-watch-refresh` | Weekly refresh of the competitor-watch data files |
| `onboarding` | First-run interview that writes the PM's context files (used by the welcome screen, not a slash command) |
| `context-update` | The chat on the Context page: changes the context files when the PM asks (not a slash command) |
| `epic-writer` | Writes a development epic description from the opportunity folder |
| `story-writer` | Proposes user stories from a Figma design, one card per story |

## Using a skill

Type `/skill-name` followed by your input in the chat, for example:

- `/opportunity-writer Customers keep asking for shared project templates.`
- `/design-task-writer Improve the share dialog on mobile.`
- `/feedback-reply [paste the support ticket]`
- `/roadmap-item-writer Turn the templates opportunity into a roadmap item.`

## Output policy

The server appends an output policy to each SKILL.md at runtime that:

1. Replaces the skill's "Output Format" instructions with a write-through-the-server requirement.
2. Sets the output location to the active opportunity's folder as `YYYY-MM-DD_{title}.md`.
3. Adds the right frontmatter (`type`, `title`, `phase`, `created`, `source: skill`, `skill: <name>`).
4. Tells the skill to skip clarifying questions and flag assumptions inline.
5. Includes the `<pm-context>` block.

Some skills depend on exact text that the server or the Present mode parses: the `ice:` frontmatter in `opportunity-writer`, the section headings and `[Not in opportunity — …]` placeholders in `roadmap-item-writer`, the `<<<ARTIFACT>>>` header fields (`mode`, `target`, `filename`, `title`), the competitor-watch JSON markers, and the "Required revisions to the opportunity" heading in `llm-council`. Keep those intact when editing.

## Adding a skill

1. Create `_skills/<name>/SKILL.md` with frontmatter `name:` (identical to the folder name) and `description:`. Start the body with a Context paragraph pointing at `<pm-context>`.
2. Register it in `SKILL_REGISTRY` in `.app/server/index.ts` (artifact `type`, `phase`, `allowedTools`, optional `mode` and `model`).
3. Add it to the slash-command list in `.app/src/commands.ts` so it shows up in the chat autocomplete.

`.app/tests/skills.test.ts` checks that every skill's `name:` matches its folder and that no company-specific text creeps back in.
