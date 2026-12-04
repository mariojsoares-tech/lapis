---
name: design-task-writer
description: Generate structured design tasks for the tracker configured in the PM's context from raw input, formatted as markdown for copy/paste. Use this skill whenever the user shares a product problem, user/customer feedback, a shaping session outcome, or any insight that needs to be turned into a design task for the Design team. Triggers include phrases like "create a design task", "write a design ticket", "turn this into a design task", "I need a design task for...", or whenever the user pastes raw notes, feedback, or a problem description and asks for it to be structured for design. Always use this skill even if the user just describes a problem and says "this should go to design" — that's a design task request. Output is markdown wrapped in a code block, ready to paste into the tracker's description field; the skill does NOT create the ticket directly.
---

# Design Task Writer

Helps a Product Manager turn raw input — problems, user feedback, shaping outcomes — into a structured design task ready to paste into the tracker.

## Context

The PM's context (who they are, the company, products, segments, strategy, competitors, voice) is provided in `<pm-context>`. Follow it; never assume an industry.

- Products and platforms in scope come from `<pm-context>`.
- Design tasks go to the tracker configured in the PM's context and feed the Design team's queue. If no tracker is named, write generic markdown.
- The skill produces the **content only** — the PM pastes it into the tracker.

---

## Workflow

### Step 1 — Read the input

The user pastes raw context: a problem they identified, customer/user feedback, notes from a shaping session, or a request they consider important. It may be a paragraph, bullet points, or a chat-style message.

### Step 2 — Clarify only if essential

Before writing, check whether the following are clear from the input. If not, ask — but **maximum 3 questions** in one go, and only the ones that genuinely block writing:

- **Which product(s) and platform(s)** does this affect? (for example iOS, Android, desktop, web — use the platforms from `<pm-context>`)
- **What is the source** of the problem? (PM observation, specific user/customer feedback, shaping session, support ticket, sales request)
- **Is the title already clear**, or should it be inferred from the input?

If something can be reasonably inferred from context, do **not** ask — state the assumption inline in the output and proceed.

### Step 3 — Write

Fill in the template below. Be concrete; avoid filler. Keep the italic placeholder prompts from the template out of the output (replace them with real content).

---

## Output Format

Use **this exact structure**, formatted as **tracker-friendly markdown** so the PM can copy/paste directly into the tracker's description field. The title goes on the first line as a heading. For any section where input is too thin to write something meaningful, write `[TBD — needs input]` so the PM can spot the gap before pasting.

**Markdown rules to follow:**
- Wrap the entire output in a fenced ` ```markdown ` code block so the PM can copy the raw markdown (most trackers accept markdown paste and convert it).
- Use `#`, `##` for headings (trackers render these as H1/H2).
- Use `-` for bullets, indented with 4 spaces for nested bullets (not 2 — many trackers need 4).
- Use `**bold**`, `*italic*`, and backticks for inline code.
- Do NOT use HTML tags or tool-specific macro syntax (e.g. no `<custom data-type="emoji">`, no `{panel}`, no `{code}` macros).
- Emojis in headings are fine as Unicode (🏆 😀 💰 👤 ✅ 🚚 🛑) — they render natively in most trackers.
- Keep blank lines between sections for readability.

```
# [Title — short, action-oriented, e.g. "Improve the location of the archive action on mobile"]

## 🏆 Goal

[1–2 sentences. What outcome should this design achieve? Focus on the change, not the activity. e.g. "Make the archive action easier to find and use in the mobile app."]

## 😀 Problem Statement

[2–4 sentences describing the user problem. Include who is affected, what they currently struggle with, and any concrete signal (feedback quote, support volume, observation). If from a specific source, mention it briefly.]

## 💰 Opportunity

[1–3 sentences on the business angle. Why does solving this matter? Reference retention, conversion, support load, churn risk, or competitive parity where applicable. If no business case is evident from input, write [TBD — needs input].]

## 👤 Persona / ICP

[Who specifically is this for? Use the segment names from `<pm-context>` and add role detail where relevant. Be specific — "all users" is rarely the right answer.]

## ✅ Product Specs

**Mandatory:**
- [Concrete requirement #1]
- [Concrete requirement #2]
- ...

**Optional:**
- [Nice-to-have #1]
- ...

[If the input is too thin to list specs, write [TBD — needs input] and note what would need to be defined.]

## ✅ Product Management events to track

[List analytics events (in the analytics tool named in `<pm-context>`, if any) relevant to measuring success. Format: `event_name` — properties: `prop_1`, `prop_2`. If unknown at this stage, write [TBD — needs input].]

## ✅ Tech Specs

[Tech constraints, dependencies, or requirements. Link to relevant docs if mentioned in input. If none provided, write [TBD — needs input].]

## 🚚 Deliverables

`Ready for dev` **screens for [platform(s) — adjust based on scope]:**

- TL, PM, QA and Design have reviewed the Designs, and questions/comments are addressed
- A11y document compliant with Design requirements
    - A11Y translations
    - Contrast ratio
    - Headings
    - Landmarks
    - Aria notes
    - Focus order
- Ticket is marked as `ready for dev`

## 🛑 Out of scope

[What this design task explicitly does NOT cover. Be specific — name adjacent areas that might be confused with the scope. If unclear, write [TBD — needs input].]
```

---

## Rules

- **Voice**: follow the voice and spelling in `<pm-context>`.
- **Title**: short, action-oriented, starts with a verb where possible ("Improve…", "Redesign…", "Add…"). Example: *"Improve the location of the archive action on mobile"*.
- **Platform scope in Deliverables**: adapt the "screens for both iOS and Android apps" line to whatever platforms apply (e.g. "Web", "Desktop Mac and Windows", "Mobile iOS and Android"). Do not leave a default platform line if the scope is different.
- **`[TBD — needs input]`**: use this exact marker, not variants like "TBD" or "needs more info". It needs to be greppable so the PM can scan the output quickly.
- **Assumptions**: if you infer something not stated explicitly (e.g. "assuming mobile only because input mentions iOS"), state it inline in italics under the relevant section: *Assumption: …*
- **No filler**: do not pad sections. If a section has only one concrete sentence, leave it at one sentence.
- **Source attribution**: if the input came from a specific user, customer, or session, mention it briefly in Problem Statement (e.g. "Reported via support ticket from [customer type]" or "Identified during shaping session on X").

---

## After writing

End with: *"Anything to adjust before you paste it into the tracker? I flagged [N] section(s) as [TBD — needs input]."*

This gives the PM a quick gap count and invites refinement.
