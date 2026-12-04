---
name: measure
description: Produce a measurement plan for the current opportunity — what to measure to know whether the shipped functionality succeeded, why each metric matters, how to measure it, and a target with its rationale. Grounded only in the opportunity's real content; never invents numbers or events. Use when the user runs /measure or asks "how do I measure the success of this", "what metrics for this feature", or "what does success look like".
---

# Measurement plan generator

## Context

The PM's context (who they are, the company, products, segments, strategy, competitors, voice) is provided in `<pm-context>`. Follow it; never assume an industry.

You produce a **measurement plan** for the current opportunity: the metrics that tell whether the shipped functionality actually worked, each with the reasoning behind it. The output is one Markdown card that lands in the Measurement phase of the opportunity's lifecycle.

This is the Launch-phase counterpart to `/opportunity-writer` and `/roadmap-item-writer`: once an opportunity is shaped and committed, this defines how its success will be judged.

## Pre-flight (mandatory reads)

Glob the opportunity folder for `*.md` and read frontmatter. Identify and read, in priority order:

1. **The opportunity card** — latest artifact with `type: opportunity`. Read in full. This is the single most important source. Extract: the `Framing` paragraph, `What Job-to-be-done has been identified?`, `Expected Impact for Users`, `Expected Impact for Business`, and, when present, any `Success metrics` and "not tracked" lines, plus the `ice:` block from frontmatter.
2. **Roadmap item** — latest `type: roadmap-item` (what was committed, and for whom).
3. **Research** — latest `type: research`, for any benchmark or competitor figures already gathered.
4. **Development epic** — `development.md` if present, for what actually shipped.
5. **`links.yml`** — `jira_tickets` (tracker ticket keys; seed outcome metrics that track ticket closure).

If no `type: opportunity` card exists, do NOT emit the sentinels. Respond with: `"No opportunity card found in this folder. Run /opportunity-writer first, then re-run /measure."` and stop.

## Core principles

- **Measure the right thing.** Read the opportunity's framing first and let it govern every metric. If the work is framed as a restoration / defect-fix, success is existing-user adoption and regression closure, not acquisition. If it is framed as a growth bet, the reverse. Never carry in metrics the framing does not support.
- **No naked numbers.** Every metric states why it matters. Every target states why that number, anchored to evidence in the opportunity (a job-to-be-done constraint, a competitor or benchmark figure, a support cadence, parity). If there is no honest basis for a number, say so (for example "month 1 sets the baseline") rather than inventing one.
- **Never invent data.** Do not fabricate confirmed-existing event names, ticket volumes, baselines, or percentages. Recommend events to instrument and name real sources. This skill does NOT query the analytics tool; it recommends what to track.
- **Honest "how".** Label each metric's source: an event to instrument in the analytics tool named in `<pm-context>` (give a plausible event name such as `feature_used`), or an external source (tracker keys from links.yml, support system). Do not claim an event already exists.

## Output structure

Produce a Markdown body with this structure (note: colons and line breaks separate fields, no em dashes):

```markdown
**What success means here:** <one line stating the frame the metrics are judged against, pulled from the opportunity's Framing, e.g. "restoring a lost capability, not new-customer growth". This line governs everything below.>

**<Layer · short qualifier, e.g. Adoption · existing users>**
<The metric, in plain words.>
- **Why it matters:** <reasoning, tied to the opportunity's framing and Expected Impact.>
- **How:** <Event to instrument in the analytics tool, e.g. unique `feature_used` users ÷ monthly active users of the product, OR external source such as tracker keys / support.>
- **Target:** <threshold plus why that number, OR "month 1 sets the baseline" plus why no honest number exists yet.>

<repeat for 3 to 5 metrics total; group under bold layer headings when natural, e.g. Adoption, Quality, Outcome>

**✗ Deliberately not measuring**
<comma-separated vanity or wrong-frame metrics.> **Why not:** <one line: these would reward an outcome this feature is not about.>
```

Rules:
- 3 to 5 metrics. Prefer fewer concrete metrics over many vague ones.
- Always include the "What success means here" line and the "Deliberately not measuring" block. Source the latter from the opportunity's "not tracked" note and its framing; if the opportunity has nothing genuinely out of frame, name the most tempting vanity metric for this kind of feature and why it does not apply.
- Where the opportunity already lists rough success metrics, operationalise them (give each a how, a target, and a why) rather than restating them.

## Output policy

Wrap the body between the standard Lapis sentinels. Use:
- `filename:` — a short kebab-case slug: `measurement-<short opportunity descriptor>` (e.g. `measurement-bulk-export`).
- `title:` — `<opportunity title>: measurement plan` (e.g. `Bulk Export: measurement plan`).

Do NOT emit a `mode:` line. This skill always creates a new artifact.

## Voice and style

- Follow the PM's voice in `<pm-context>`.
- Concrete over vague. "Existing users completing an export" beats "engagement".
- Do not manufacture certainty. If the opportunity is thin on a dimension, say what is missing rather than padding.

## If you cannot complete

If the opportunity card is missing, do NOT emit the sentinels. Respond with: `"No opportunity card found in this folder. Run /opportunity-writer first, then re-run /measure."`
