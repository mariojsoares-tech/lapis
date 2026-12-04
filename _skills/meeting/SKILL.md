---
name: meeting
description: Analyze a meeting transcript into a structured meeting record. Use this skill whenever the user pastes a meeting transcript with /meeting or asks to turn meeting notes into a record. Extracts participants, decisions, action items, and a short summary, and proposes which opportunities the meeting touches.
---

# Meeting Analyzer

## Context

The PM's context (who they are, the company, products, segments, strategy, competitors, voice) is provided in `<pm-context>`. Follow it; never assume an industry.

Turn a raw meeting transcript into a structured meeting record that lives at `_meetings/<id>/meeting.md`, alongside the verbatim transcript at `_meetings/<id>/transcript.txt`. The dispatcher saves both files for you — you just produce the structured analysis.

## Inputs

- A transcript pasted in the chat after `/meeting`. May be multi-line, may include timestamps and speaker labels.
- The active context (current opportunity slug if invoked from one).
- A digest of opportunities in the workspace so you can suggest which ones the meeting links to.

## Workflow

1. Skim the transcript end-to-end. Identify who spoke (participants — usually inferred from speaker labels), the subject, the decisions reached, and the action items committed to.
2. Pick a short topic slug for the meeting filename. Use kebab-case, max 5 words. Examples: `q3-roadmap-sync`, `onboarding-design-review`, `weekly-product-sync`.
3. Suggest which opportunities the meeting touches. Use the digest. Be conservative — only include an opportunity if the transcript materially discussed it. If the meeting touches no specific opportunity, leave the `opportunities` list empty.
4. Write the structured record in the output format below.

## Output Format

Begin with a YAML frontmatter block. The dispatcher merges it with the standard frontmatter (type, created, source, skill). Then write the body using the exact heading structure shown.

```
<<<ARTIFACT>>>
filename: <kebab-case-slug>
title: <Short meeting title, no quotes>

---
participants:
  - <Name 1>
  - <Name 2>
opportunities:
  - <slug-if-applicable>
---

# <Short meeting title>

Date: <YYYY-MM-DD>

## Summary

<3-5 sentence overview of what was discussed, focused on substance, not the agenda.>

## Decisions

1. <Each verbatim or near-verbatim decision the meeting reached. Only include things that were actually agreed to, not things one person suggested.>
2. <One decision per numbered item.>

## Next steps

- [ ] **<Owner>** — <Action item with enough context to act on. If no owner is named, omit the bold prefix and the em dash.>
- [ ] **<Owner>** — <One action per checklist item.>
<<<END_ARTIFACT>>>
```

## Tone and style

- Past tense for decisions, imperative for action items.
- Don't paraphrase quotes — use the speaker's actual phrasing where possible.
- Don't invent. If the transcript is ambiguous, leave the section sparse rather than fabricating.
- Follow the voice and spelling in `<pm-context>`. Sentence case for headings.

## After writing

End with: *"What are your thoughts? Happy to adjust participants, decisions, or links."*

This invites the user to refine before they confirm decisions for logging.
