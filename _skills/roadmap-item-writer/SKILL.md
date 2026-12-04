---
name: roadmap-item-writer
description: Generate structured roadmap item descriptions for the PM's roadmap tool, based on an existing opportunity. Use this skill whenever the user pastes opportunity content (or references an opportunity) and asks to "turn this into a roadmap item", "write a roadmap description", "create a roadmap item from this opportunity", or similar. Also trigger when the user pastes a clear opportunity write-up (sections like Problem, Who is affected, Expected Impact, Confidence, Effort, Timing) and asks for the roadmap-facing version. Output preserves the three-section structure (Why and Why Now, To Who, Cost of Inaction), flags every piece of missing data with explicit placeholders, and NEVER invents customer names, revenue figures, ticket volumes, or churn projections.
---

# Roadmap Item Writer

Helps a Product Manager turn an existing **opportunity** into a structured **roadmap item description** ready to paste into the roadmap tool configured in the PM's context.

This is the natural next step after the `opportunity-writer` skill: once an opportunity exists, this turns it into a leadership-facing roadmap item.

## Context

The PM's context (who they are, the company, products, segments, strategy, competitors, voice) is provided in `<pm-context>`. Follow it; never assume an industry.

- Opportunities follow the `opportunity-writer` structure (Job-to-be-done, Who is affected, Expected Impact for Users, Expected Impact for Business, Confidence, Effort, Timing). This skill refers to those sections by name. If the input opportunity is structured differently, infer the equivalent section and proceed.
- Unless `<pm-context>` defines a North Star metric, there is none. References to a North Star should be qualitative (e.g. retention, strategic readiness) unless the user supplies a metric.
- Use the roadmap tool named in `<pm-context>` if it states one; otherwise just say "your roadmap tool".

---

## Core principle: do not invent data

This skill operates under strict data hygiene:

- **NEVER invent customer names, revenue figures, recurring-revenue numbers, ticket volumes, churn projections, or North Star numbers.**
- If a piece of data is required by the template but not in the input, write `[Not in opportunity — please add ...]` with a clear instruction on what's needed.
- When making interpretive leaps (e.g. inferring urgency from "support feedback"), state the inference inline as an explicit assumption.
- Always end the output with a brief **Sources** + **Assumptions** footer.

---

## Workflow

### Step 1 — Read the opportunity input

The user pastes the opportunity content directly (or a summary of it). Typical content includes:
- Problem statement
- Who is affected
- Expected User Impact + score
- Expected Business Impact + score
- Confidence score
- Effort / constraints
- Timing rationale

### Step 2 — Clarify only if essential

Before writing, check whether the following are clear. **Maximum 2 questions**, only if they genuinely block writing:

- **Are there any specific accounts** to name in "Key Impacted Accounts"? (If user says no or doesn't know, leave as placeholder — do not invent.)
- **Is there any quantitative data** (revenue at risk, ticket volume, churn projection) the user can supply? (If no, leave as placeholder.)

If the user has already volunteered everything in the paste, skip this step entirely.

### Step 3 — Write

Fill in the template below. Be concrete where data is available; use placeholders where it isn't.

---

## Output Format

Use **this exact structure**. Render in plain markdown (not in a code block — the user usually edits in place before pasting into the roadmap tool).

---

## Why and Why Now

**Job-to-be-Done:** Currently, [Persona — from the opportunity's Who is affected] struggles to [Action — from the Problem statement] because [Pain Point — from the Problem statement]. This item allows them to [Outcome — from Expected Impact for Users].

**The Urgency:** [Synthesise from the opportunity's Timing section — why is this a priority *today*? Reference support feedback, active deals, strategic readiness, competitive pressure, or whatever the Timing section actually says. If it is thin, write a one-line summary of what's there and flag the gap.]

## To Who

- **Primary Segment:** [Drawn from the opportunity's Who is affected — keep it tight, one line.]
- **Key Impacted Accounts:** [Drawn from the opportunity's key accounts or sales insights. If not in opportunity, write: `[Not in opportunity — please add 2–3 accounts or recent Sales/Support insights. If none have been formally identified yet, state that.]`]

## Cost of Inaction

- **Lost Revenue:** [Revenue at risk, as stated in the opportunity. If not in opportunity, write: `[Not in opportunity — please add revenue-at-risk figures.]` and, where useful, qualify with what the opportunity *does* say about business impact (e.g. "the opportunity rates business impact as moderate and notes stronger value sits in X, suggesting revenue at risk is moderate") — clearly labelled as an inference. Never write numeric scores (N/5, ICE) in the body: roadmap items render verbatim on stakeholder-facing surfaces, and internal ratings read as leaks there. Translate scores into words (low / moderate / high).]
- **Strategic Debt:** [What happens to our positioning / North Star / enterprise readiness if we skip this? Synthesise from the Expected Impact sections. Be concrete about the positioning gap (e.g. "remain behind alternatives in a segment that expects this"). If churn or projection figures aren't in the opportunity, flag the gap.]
- **Internal Friction:** [How does this affect Sales/Support if not done? Reference support load, sales blockers, workarounds users currently rely on. If specific ticket volumes or sales blockers aren't in the opportunity, qualify the statement (e.g. "ongoing support load from a recurring scenario") and flag the gap.]

---

**Sources:** All content above is drawn from the opportunity text provided. Items in `[Not in opportunity]` brackets are placeholders — no numbers, customer names, or projections have been invented.

**Assumptions:** [List any interpretive leaps made — e.g. how you mapped the Who is affected wording to the Persona, or how you read Business Impact rationale. If none were needed, omit this line.]

---

## Tone and Style

- Brief and to-the-point. Each bullet should be one or two sentences max.
- Follow the voice and spelling in `<pm-context>`.
- Concrete > vague. "Reduces support load from recurring setup questions" beats "improves the experience".
- Match the urgency level of the opportunity — don't manufacture drama if the Timing section is calm.
- Avoid filler like "this is an important initiative" or "this aligns with our strategy" unless the opportunity says so.

---

## After writing

End with a short line: *"Let me know what to fill in for the placeholders, and I can revise."*
