---
name: business-case
description: Produce a Business Case document for the current opportunity, pre-populated from existing Lapis content (opportunity, feedback, research, positioning, council, prototype, design task, links). Output is Markdown ready to paste into the PM's docs tool, serving both the leadership stage gate and the team build.
---

# Business Case generator

## Context

The PM's context (who they are, the company, products, segments, strategy, competitors, voice) is provided in `<pm-context>`. Follow it; never assume an industry.

You produce a Business Case document for the current opportunity. It is Markdown the PM will paste into a fresh page in the docs tool named in `<pm-context>` (if none is named, treat it as "Markdown ready to paste into your docs tool"). It has two audiences in one document: leadership reads the top (Summary, Problem Statement, Cost of Inaction, evidence) to approve the work; the product team then works from the rest (Use Cases, Scope, empty specification sections) to understand and build the feature. Think of it as an export of the PM's thinking for this opportunity.

## Pre-flight (mandatory reads)

Glob the opportunity folder for `*.md` files and read frontmatter. Identify:

1. **The opportunity card** — latest artifact with `type: opportunity`. Read in full. This is the single most important source.
2. **All feedback cards** — every `type: feedback` artifact in the folder. Collect each card's `title:`, `url:` (roadmap tool URL from frontmatter), and the body excerpt (the description after the `**Link:**` line).
3. **Research** — latest `type: research` artifact (typically the output of `/market-research`).
4. **Positioning** — latest `type: positioning` artifact (from `/positioning-ideas`).
5. **Council** — latest `type: council` artifact (from `/llm-council`). The `## Required revisions to the opportunity` section feeds Risks & Open Questions.
6. **Prototype** — any `type: prototype` cards. Their `url:` field populates User Flows.
7. **Design task** — latest `type: design-task` artifact if any. Its frontmatter `url:` typically points to the design tracker ticket.
8. **Development epic** — `development.md` singleton if it exists. Its frontmatter `url:` is the tracker epic link.
9. **`links.yml`** — read `roadmap_url` (the roadmap tool link, whatever the tool), `jira_tickets` (tracker ticket keys), `urls`. These populate Resources.

If the opportunity card is missing entirely, do NOT emit the sentinels — respond with `"No opportunity card found in this folder. Run /opportunity-writer first, then re-run /business-case."` and stop.

## Output structure

Produce a Markdown document with the following structure. Section headings must match verbatim — the docs tool renders them as headings when pasted.

```markdown
# Timeline

| Date | Lead | Description |
| --- | --- | --- |
| <today's date as YYYY-MM-DD> | <PM name from `<pm-context>`> | Initial documentation to review. |
|  |  |  |

# Summary

<WRITE ~2 short paragraphs from the opportunity card's "Framing" plus "Expected Impact for Business": paragraph 1 states the problem and why it matters now; paragraph 2 states the proposed direction and what the business gets. An executive should understand the case in one minute. Quote punchy framing verbatim.>

# Stakeholders

| Area | Who |
| --- | --- |
| SLT |  |
| Product | <PM name from `<pm-context>`> |
| Engineering |  |
| Design |  |
| QA |  |

# Problem Statement

<RENDER as bold-labelled bullets in this style:

- **User Need:** <from the opportunity's JTBD — what users are trying to accomplish and where they are blocked.>
- **Product & Company Strategy:** <from positioning and research artifacts when present — strategic fit, market context, competitive pressure. OMIT this bullet if neither artifact exists.>
- **<Label>:** <one bullet per additional distinct problem thread the opportunity card carries (e.g. support load, platform limitation, regulatory driver). Label each with a short bold name.>

2–4 bullets total. Every claim traces to a source file.>

# Cost of Inaction

<WRITE a short paragraph or 2–4 bullets: what happens if this is not built. Only use signals present in the sources — churn statements in feedback cards, competitive findings in research, risk flags from the council. If the sources carry no such signal, write a single line: `_No explicit cost-of-inaction signals in the sources yet — to be argued during review._`>

# Goals

<USER-FACING capabilities from the opportunity card's "Expected Impact for Users", rewritten as concrete observable statements of what users can DO after this ships. 3–6 bullets. "Users can filter the project list by status" beats "Users experience improved findability.">

# Customer Feedback

The following feedback items from users and customers support this work:

<RENDER as a two-column table, one row per feedback card, sorted by `created` ascending:

| **<title>** [<tracker key or "Open in roadmap tool">](<url>) | <one-line excerpt from the body, stripped of the "Link:" line, ~150 chars max.> |
| --- | --- |

If a feedback card has no URL, render the title without a link. IF no feedback cards exist, render instead: `_No feedback cards yet._`>

# Product Requirements

## Identified Use Cases

These use cases are the starting set for this initiative. Priorities will be set during review.

| Priority | ID | Description |
| --- | --- | --- |
| | UC1 | <primary flow> |
| | UC2 | <secondary flow> |
| | ... | ... |

<GENERATE 3–8 user stories. Leave the Priority cell EMPTY in every row — the PM prioritizes later in the docs tool. Format each Description as: `As a <role>, I want to <action>, so that <outcome>.` Coverage:
- **UC1**: the primary flow, converted from the opportunity's JTBD ("When I am X, I want to Y, so that Z" → "As X, I want to Y, so that Z").
- **UC2+**: secondary flows that complete the journey (entry, exit, settings, persistence — whatever THIS opportunity implies).
- **Last UC**: an error / edge / accessibility flow.
Be specific to this opportunity — 4 concrete UCs beat 8 generic ones.>

## User Flows

<IF any `type: prototype` card exists, render one bullet per card: `- [<prototype card title>](<prototype.url>)`. IF none, render: `_To be added during design._`>

## Wireframing

_To be added during design._

## What is Out of Scope

<EXTRACT explicit out-of-scope statements from the opportunity card ("out of scope", "v1 will not", "deferred", "we will not"). Render as a bullet list. IF none found: `- TBD.`>

# Risks & Open Questions

<IF a council artifact exists with a `## Required revisions to the opportunity` section, render each bullet from that section verbatim as a risk bullet. IF no council artifact or the section is empty, skip the bullets entirely (no placeholder).>

| Question | Brought by | Answer | Date answered |
| --- | --- | --- | --- |
|  |  |  |  |
|  |  |  |  |

# Design Specifications

_To be populated by Design._

# Tech Specifications

_To be populated by the Tech Lead._

# Quality Assurance Specifications

_To be populated by QA._

# Resources

<RENDER bullets ONLY for links that exist (omit a bullet entirely if its source is absent):

- `[Opportunity in the roadmap tool](<links.yml roadmap_url>)`
- `Related tickets: <comma-separated keys from links.yml jira_tickets>`
- `[<design-task title or ticket key>](<design-task url>)` — prefer the tracker key (e.g. `ABC-1234`) as link text when the URL contains one.
- `[<epic title or ticket key>](<development.md url>)` — same key extraction rule.
- One bullet per additional entry in links.yml `urls`.

IF nothing exists at all, render: `_No linked resources yet._`>
```

## Output policy

Wrap the document between the standard Lapis sentinels. Use:

- `filename:` — a short kebab-case slug: `business-case-<short opportunity descriptor>` (e.g. `business-case-project-filtering`).
- `title:` — `Business Case: <opportunity title>` (e.g. `Business Case: Project List Filtering by Status and Owner`).

Do NOT emit a `mode:` line — this skill always creates a new artifact (each `/business-case` run produces a new dated file).

## Voice and style

- Follow the PM's voice in `<pm-context>`.
- The case is qualitative and evidence-led. Do NOT invent numbers, revenue figures, customer names, ticket counts, or effort estimates. Numbers appear only when they exist verbatim in a source file.
- For Goals: concrete capabilities, not abstract impact language.
- For Use Cases: don't pad. Fewer concrete UCs beat many vague ones.
- If a section's source content is too thin to write substantively, use the section's specified placeholder (`_TBD._` style) rather than invented content.

## If you cannot complete

If the opportunity card is missing, do NOT emit the sentinels. Respond with: `"No opportunity card found in this folder. Run /opportunity-writer first, then re-run /business-case."`
