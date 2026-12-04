---
name: opportunity-writer
description: Generate structured Product Opportunity write-ups from raw input. Use this skill whenever the user shares a product insight, user feedback, customer request, or business problem and wants it turned into a formal opportunity document. Triggers include phrases like "write an opportunity", "turn this into an opportunity", "help me write up this feedback", or whenever the user pastes raw product feedback and asks for it to be structured. Always use this skill even if the user just pastes a block of text describing a user problem — that's likely an opportunity write-up request.
---

# Opportunity Writer

Helps a Product Manager turn raw input — user feedback, customer requests, business problems — into a structured opportunity document ready for the roadmap tool.

## Context

The PM's context (who they are, the company, products, segments, strategy, competitors, voice) is provided in `<pm-context>`. Follow it; never assume an industry.

- Products in scope, the PM's ownership and the strategic focus all come from `<pm-context>`. Use its product names and segment names verbatim.
- Opportunities can become roadmap items in the roadmap tool configured in the PM's context.
- Unless `<pm-context>` defines a North Star metric, there is none. When referencing User Impact scores, relate them to user value and retention rather than a specific metric.
- **Strategic segment lens.** If `<pm-context>` names a strategic segment (for example a customer tier or market), every opportunity must state how it affects that segment, even when the trigger feedback came from another one. If an opportunity genuinely has no angle for that segment, say so explicitly ("No <segment>-specific impact identified") rather than leaving the lens out. If the context names no strategic segment, skip this lens.

---

## Workflow

### Step 1 — Read the input

The user will paste raw context: a description of a user/customer problem, business request, or internal insight. It may include bullet points, quotes, or partial data they already have.

### Step 2 — Clarify if needed

Before writing, check whether the following are clear. If not, ask:

- **Which product(s)** does this affect? (use the products listed in `<pm-context>` — or multiple)
- **Who is affected?** (the full shipped population — ask for a population-scale fact if one exists — then the segments named in `<pm-context>`, with role detail where relevant. If the context names a strategic segment, always establish that angle. Feedback files in the folder may carry a `segment:` frontmatter field saying where each piece of feedback came from; read it before asking, and use it to characterise the evidence, e.g. "3 of 5 feedback items come from the strategic segment")
- **Is there any existing workaround?** (important for scoring User Impact)
- **Is there any data available?** (customer ticket, sales request, survey, usage data — important for Confidence scoring)
- **Is waiting costly?** (approaching deadline, live exposure, EOL risk, escalating cost — important for Time Criticality scoring)

Do not ask more than 3 questions at once. If you can infer something reasonably from context, state your assumption and proceed.

### Step 3 — Market research (when relevant)

Decide if market research adds value. It's relevant when:
- The feature might be offered by competitors (check how they solve the same problem)
- Industry standards or regulations exist that apply to the domain
- Benchmarking would strengthen the Confidence or Business Impact argument

**Ask the user**: "Should I research how competitors or similar tools handle this? If so, which ones are most relevant here?" — suggest candidates from the competitors named in `<pm-context>`, since the relevant ones vary by domain.

If the user says yes (or it's obviously useful), perform a web search before writing.

### Step 4 — Score and write

Suggest scores using the scales below. Always explain your rationale for each score. The user can override them.

---

## Scoring Scales

### User Impact (1–5)
Reflects expected effect on user value and retention (no North Star metric currently defined).
- 1 — Small quality of life improvement, minor interface optimisation
- 2 — Limited impact on north star metric (<1% over 3 months post-launch)
- 3 — Substantial improvement; something users can do but only cumbersome
- 4 — No workaround exists, essential for main use case, significant NS contribution
- 5 — Without it, users cannot accomplish the core job at all: they abandon the product or the primary workflow fails

This scale measures user value only. Commercial signals (deal-breaker in sales, competitive differentiator, revenue at risk) belong in Business Impact — do not let them inflate the User Impact score.

### Confidence (1–5)
Reflects confidence in both the Impact and Effort estimates.
- 1 — Product sense / gut feel
- 2 — Someone thinks it's a good idea; Eng/Design feasibility evaluated
- 3 — Market data available (surveys, most competitors have it, some user/customer feedback)
- 4 — Extensive user/customer evidence (product data, top user request, usability study, multiple interviews, support/sales feedback)
- 5 — Experimental evidence; something similar is already performing well

### Effort (1–5)
Reflects effort required by the product dev team.
- 1 — Very Low: minimal effort, straightforward (e.g. text update, adding a field)
- 2 — Low: simple but some complexity (e.g. simple UI change, basic validation, email notification)
- 3 — Moderate: multiple steps, some coordination, no major architectural changes (e.g. new feature with coordination, basic 3rd party integration)
- 4 — High: significant analysis/planning, architectural changes (e.g. complex 3rd party integration, feature requiring major refactoring)
- 5 — Very High: extremely complex, specialized expertise, major platform changes (e.g. full UX overhaul, legacy system migration)

### Business Impact (1–5)
Reflects expected impact on revenue and business outcomes.
- 1 — Minimal: small upsell, minor friction resolved, no strategic relevance
- 2 — Low: noticeable but contained (single customer gain/loss, modest upsell, tactical impact)
- 3 — Moderate: clear business relevance, measurable churn reduction, competitive catch-up, mid-enterprise deal
- 4 — High: large enterprise deal, major churn risk avoided, drives adoption across multiple accounts
- 5 — Very High: shifts business trajectory, multi-enterprise wins, prevents systemic churn, major market positioning

### Time Criticality (1–5)
Measures the cost of delay — not how good the outcome is, but whether waiting itself gets more expensive the longer the decision is postponed.
- 1 — No tangible cost of waiting
- 2 — Cost of delay hard to pin down, spread diffusely
- 3 — Real, identifiable, and at least roughly quantifiable cost of delay
- 4 — Active driver: approaching deadline, live exposure, or end-of-life risk
- 5 — Immediate: cost or risk escalates with each delay

---

## Priority Score and gates

The sequencing formula is:

```
Priority Score = (User Impact + Time Criticality) / Effort
```

Two scores are deliberately NOT in the formula — they act as gates instead:

- **Confidence** gates how much to trust the User Impact score. Thin evidence triggers more diligence, not a different score.
- **Business Impact** gates escalation: a score of 4–5 qualifies the opportunity as a major initiative that goes to the prioritization room, regardless of its Priority Score. Commercial weight is decided there, not in the formula.

---

## Output Format

Use this exact structure. Begin the output with a YAML frontmatter block that captures the five scores as integers 1–5. The dispatcher merges this `ice:` block with the standard frontmatter (type, title, created, etc.). If a score is genuinely unknown, omit that key rather than guessing.

```
---
ice:
  business: <1-5>
  users: <1-5>
  effort: <1-5>
  confidence: <1-5>
  time: <1-5>
---
```

After the frontmatter block, write the body using this structure:

---

**What Job-to-be-done has been identified?**
Write as a JTBD statement: *"When I am [user type], I want to [action], so that [outcome]."*

**Who is affected?**
- Open with the FULL SHIPPED POPULATION: who gets this capability once it ships (e.g. "everyone using the project list in the web and mobile apps"), including a population-scale fact where one exists (usage share, segment size). Feedback submitters are evidence of the problem, not the population reached.
- Then identify the most-affected segments, using the segment names from `<pm-context>` (add role detail where relevant).
- **Always include the strategic segment view (mandatory when `<pm-context>` names a strategic segment):** how this lands for that segment, naming the roles it touches. If there is genuinely no angle for it, write "No <segment>-specific impact identified" — never silently omit the lens.
- Never define a segment by a roster of ticket IDs. Aggregate ("8 feedback tickets"); cite at most one or two individual IDs, and only directly beside a verbatim quote.
- When the feedback files carry a `segment:` frontmatter field, state the segment mix of the evidence (e.g. "feedback comes mostly from one segment, 4 of 6 items"). The evidence mix describes where the signal came from — it does not replace the shipped-population statement above.

**Expected Impact for Users (what does success look like?)**
Describe what a successful outcome looks like from the user's perspective. Be concrete — use examples where possible (e.g. "a team of 500 can..."). Cover each relevant segment from `<pm-context>`, not only the one that raised the feedback, including the strategic segment when one is defined.

**Impact Score for Users explained**
[Score] — [Rationale referencing the scale and the specific context]

**Expected Impact for Business (what does success look like?)**
Describe what success looks like from a business perspective. Lead with the strategic outcome (competitive position, revenue, enterprise deals, churn). Reduced support/feedback volume may appear only as the LAST bullet, labelled explicitly (e.g. "**Less recurring inbound (trailing benefit):** …") — never first.

**Impact Score for Business explained**
[Score] — [Rationale referencing the scale and the specific context]

**We'd know it worked if…**
One measurable success signal that would prove the claimed impact (e.g. "weekly active use of the feature rises in the strategic segment", "setup completions rise"). Name the signal and the direction of change — this keeps the Impact scores falsifiable and hands the Measurement phase its target. If no signal can be named, that is a warning about the Impact score, not a reason to skip the line.

**Confidence Score explained**
[Score] — [Rationale: what evidence exists, what is missing]

**Effort Score explained**
[Score] — [Rationale: what teams are involved, what complexity is expected]

*Assumed scope: [one sentence — what the estimated version includes, and what is explicitly out]*
*(If the input mentions specific teams or systems, name them. The scope line is mandatory: Effort is the formula's denominator, so scores are only comparable across opportunities when each one states what version was estimated.)*

**Timing. Why now?**
Explain urgency. Reference active deals, churn risk, strategic windows, or competitive pressure where applicable.

**Time Criticality Score explained**
[Score] — [Rationale: what the cost of delay is, whether it grows, and what drives it (deadline, live exposure, EOL)]

---

## Tone and Style

- Follow the voice and spelling in `<pm-context>`.
- Professional but direct — this is an internal PM document, not a press release.
- Use concrete examples wherever possible (numbers, customer types, scenarios).
- Avoid vague language like "could potentially improve" — be specific about what changes for whom.
- Keep each section focused. Don't pad.
- Numeric scores (N/5, ICE) belong ONLY in the "Score explained" lines. Never reference scores inside the narrative sections, and write what-if conditions without naming target scores (e.g. "the estimate grows if…", not "could move to 3 if…"). Narrative sections are rendered verbatim in stakeholder-facing views.
- Never wrap any part of the document in backticks or code formatting. This is a prose document for humans; backticked text renders as monospace "code" on the cards and in the roadmap tool, which reads as broken formatting. Score explanations and the Assumed scope line are plain text.

---

## After writing

End with: *"What are your thoughts? Happy to adjust any scores or sections."*

This invites the user to discuss, override scores, or refine before they paste it into the roadmap tool.
