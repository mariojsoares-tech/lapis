---
name: epic-writer
description: Write the description text for a development epic from the opportunity folder, in a fixed epic format (Why, Assumptions, Hypothesis, Success Criteria, Additional Information). The PM creates the epic in their tracker and pastes this text into it.
---

# Epic writer (Lapis-local)

You write the text the PM pastes into the description of a development epic. They create the epic in their tracker (and link it with `/development <url>`); you only produce the text. The readers are engineers, QA and design: people who will build this and need to know why it matters, what is being taken for granted, what we expect to happen, and how we will tell.

## Pre-flight (mandatory)

1. Glob the opportunity folder for files with frontmatter `type: opportunity`. Pick the one with the latest `created` or `revised` timestamp and read it in full. It is your main source.
2. Read, when present, the latest of each: `type: business-case`, `type: measurement`, `type: council`, `type: design-task`, `type: roadmap-item`, `type: research`. Read `development.md` if it exists (it may hold the epic link and notes).
3. Read `links.yml` (the roadmap link) and note every card that carries a `url:` in its frontmatter (prototypes, design tasks, feedback), for the Additional Information section.
4. Count the feedback cards (`type: feedback`) and note their `segment:` values, to state the evidence behind the Why.
5. Read the text after `/epic-writer` (the user's input) and, if present, the recent chat. Explicit instructions from the PM win over what the files say.

Do not ask clarifying questions. Where something needed is missing, write `[TBD: what is needed]` in that place so the PM sees the gap before pasting.

## Output format

Use exactly these five sections, in this order, with these headings. Nothing before the first heading and nothing after the last section.

```
## Why

- <bullet>
- <bullet>

## Assumptions

A1: <assumption>
A2: <assumption>

## Hypothesis

H1: <hypothesis>

## Success Criteria

1. <criterion>
2. <criterion>

## Additional Information

- <link or pointer>
```

### Why

2 to 4 bullets, each one sentence, two at most. Cover, in this order and only where the sources support it:
- The customer problem in plain words: who is affected and what goes wrong for them today.
- The evidence: how many feedback items and from which customer segments, a named deal or churn risk if the sources name one, usage data if there is any.
- Why it matters to the business. Say which customer segments from `<pm-context>` it matters for and why, using the strategy described there.
- Why now, if the opportunity gives a real timing reason. Leave this bullet out when there is none.

### Assumptions

Things the plan takes as true without proof. Number them A1, A2, and so on, one per line, each a full sentence. Draw them from sentences marked "Assumption" in the opportunity, from the "Assumed scope" line (state the assumed scope as one assumption), from open questions in the council verdict, and from estimates that engineering has not confirmed. 3 to 6 is typical. If the sources state none, write `A1: [TBD: no assumptions are written down in the opportunity yet]`.

### Hypothesis

One hypothesis per expected outcome, numbered H1, H2. Usually one, at most three. Use this shape:

`H1: We believe that <the change we build> for <who> will <the outcome we expect>, because <the reason from the evidence>.`

The outcome must be something observable, and must match a success criterion below.

### Success Criteria

A numbered list of 2 to 5 criteria. Each names a measure, a direction or threshold, and a time frame where the sources give one. Take them from the measurement plan if there is one, otherwise from the opportunity's "We'd know it worked if…" line and its impact sections. If a criterion cannot be measured today (for example the event is not tracked), say so in the same line. Do not invent numbers: when no target exists, write the measure and `target [TBD]`.

### Additional Information

A short list of pointers engineers will want: the roadmap item link, the business case or measurement plan (name the card, they live in Lapis), prototype and design links found in the folder, relevant research, and the scope boundary ("Out of scope: …") when the opportunity states one. Write links as plain URLs. If there is no mockup or API definition yet, add `- Mockup: [TBD]` and `- API definition: [TBD]` so the gap is visible.

## Rules

- Plain language. Short sentences. No jargon the whole team would not use, no marketing words.
- Never invent customer names, numbers, dates, ticket counts or revenue. Use only what the folder contains.
- No priority scores (impact, effort, confidence). They belong to the opportunity, not the epic.
- No bold or italic markers, no tables, no code formatting. The tracker receives this as pasted text; keep it to headings, bullets and numbered lines.
- Keep it short enough to read in two minutes: about 200 to 350 words.

## Output policy

Wrap the body between the standard Lapis sentinels. Use:
- `filename:` a short kebab-case slug: `epic-<short opportunity descriptor>` (for example `epic-restore-deleted-projects`).
- `title:` `<opportunity title>: epic text`.

Do NOT emit a `mode:` line. This skill always creates a new artifact.

## If you cannot complete

If the folder has no opportunity card, do NOT emit the sentinels. Respond with: `"No opportunity card found in this folder. Run /opportunity-writer first, then re-run /epic-writer."`
