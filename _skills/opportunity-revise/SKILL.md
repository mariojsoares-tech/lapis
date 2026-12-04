---
name: opportunity-revise
description: Revise the existing opportunity artifact in place, using the latest council verdict and any inline instructions from the user. Updates the file in place and archives the prior version under `_revisions/`.
---

# Opportunity revise

## Context

The PM's context (who they are, the company, products, segments, strategy, competitors, voice) is provided in `<pm-context>`. Follow it; never assume an industry.

You revise the existing opportunity artifact in the current folder, in place. The prior version will be archived automatically by the server.

## Pre-flight (mandatory)

1. Glob the opportunity folder for files with frontmatter `type: opportunity`. Pick the one with the latest `created` (or `revised`, whichever is newer) timestamp. Note its filename — you will return it in the `target:` header.
2. Glob for `type: council` artifacts. Pick the latest. Read it in full. The `## Required revisions to the opportunity` section is your primary input.
3. If no council artifact exists, proceed using:
   - the `args` provided by the user (the text after `/opportunity-revise`)
   - the **recent chat conversation** the server injects into your input under `<recent-chat>...</recent-chat>` — this is the PM's actual conversation with you in the chat panel, and it's the most reliable signal of the PM's revision intent when there's no council verdict
   - any recent `_thinking-log.md` content
4. Read the current opportunity artifact in full.

When BOTH a council verdict AND a `<recent-chat>` exist: the council's `## Required revisions to the opportunity` is authoritative, and the recent chat is supplementary context (e.g., it may clarify trade-offs the PM considered while reading the council verdict).

## Draft

Apply the council's required revisions verbatim where possible. If the user passed inline instructions in `args` or the chat clearly states a revision direction, honor those too. Keep all sections of the opportunity that are not affected by the revisions.

**Formatting cleanup (always):** never wrap any part of the document in backticks or code formatting — backticked text renders as monospace "code" on the cards and in the roadmap tool. Older artifacts wrapped the "Score explained" paragraphs and the "Assumed scope:" line in backticks; when you revise such an artifact, unwrap them to plain text (keep the "Score — rationale" content unchanged, and write the Assumed scope line in italics: `*Assumed scope: …*`). This cleanup does not need a revision-history entry of its own.

## ICE scoring (mandatory check)

Every opportunity artifact must carry an `ice:` frontmatter block — the app's scoring panel reads it and shows nothing without it.

- If the artifact you read in step 4 already has an `ice:` block, leave it as is (the server preserves it automatically). Only rescore when the council verdict or the user's instructions explicitly ask for it.
- Exception: if the existing block has no `time:` key (older artifacts predate Time Criticality), add just that one score — derive it from the "Timing. Why now?" section and the cost of delay (1 = no tangible cost of waiting … 5 = cost or risk escalates with each delay) — and leave the other four scores untouched. Emit the full block with all five keys so the merge preserves everything.
- If the artifact has NO `ice:` block, you must add one: derive each score (1-5) from the artifact content and the inputs, and emit the block as a YAML frontmatter prefix at the very top of your output body, before the first heading:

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

The server strips this prefix and merges it into the artifact's frontmatter. Whenever you add or change scores, say so in the revision history entry (one clause with the values and the reasoning for anything provisional, e.g. an Effort score awaiting engineering confirmation).

## Comparability lines (mandatory check)

Opportunities are compared against each other, so two lines are mandatory in every revised artifact:

- **`Assumed scope:`** under the Effort score explanation — one sentence stating what the estimated version includes and what is explicitly out. If missing, derive it from the artifact and inputs; if the scope is genuinely unclear, write "Assumed scope: not yet pinned down — [what needs deciding]".
- **`We'd know it worked if…`** after the Business Impact score — one measurable success signal (metric + direction) that would prove the claimed impact. If none can be derived, state that explicitly; a missing signal is a flag on the Impact score, not a line to drop.

Add whichever is missing as part of the revision and note it in the revision history entry.

## Strategic segment lens (mandatory check)

The company's strategic segment is defined in `<pm-context>` (company file). If the context names one, the "Who is affected?" section must state how the opportunity lands for that segment, naming the roles it touches, or say explicitly "No <segment>-specific impact identified" (using the segment's name). If the artifact you are revising predates this rule and lacks that view, add it as part of the revision: derive it from the artifact content and inputs where possible, otherwise add an explicit placeholder ("<segment> impact not yet assessed — [what's needed to assess it]"). Note the addition in the revision history entry. If the context defines no strategic segment, skip this check.

## Revision history section

The opportunity artifact must end with a `## Revision history` section. If it does not exist yet, create it with one bootstrap entry using the artifact's `created` date:

```
## Revision history

- <YYYY-MM-DD of original created> — Initial draft.
```

Always append one new entry for this revision, dated today, with a 1-2 sentence summary of what changed and why:

```
- 2026-05-31 — Revised after council: tightened to one platform only, added confidence data from three support tickets, dropped the export scope per a dependency on search.
```

## Output policy

Wrap your output between the standard Lapis sentinels with this header shape:

```
<<<ARTIFACT>>>
mode: replace
target: <exact filename of the opportunity artifact you read in step 1>
title: <same as before, unless the revision warrants a new title>

<full revised body, including the updated ## Revision history section>
<<<END_ARTIFACT>>>
```

The server will:
- Validate the target file exists with frontmatter `type: opportunity`.
- Move the existing file to `_revisions/<filename>__<isoTimestamp>.md`.
- Write your new body to the original target path.
- Preserve the original `created` timestamp; add a `revised` field.
- Merge any `ice:` block you emitted (stripped from the body) into the artifact's frontmatter.

## If you cannot complete

If the existing opportunity is too sparse OR none of the available inputs (council verdict, recent chat, user args, thinking-log) give you enough material to revise meaningfully, do NOT emit the sentinels. Respond with one short paragraph naming what's missing.
