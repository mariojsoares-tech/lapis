---
name: feedback-reply
description: Draft structured replies to user feedback (bug reports, feature requests, complaints, multi-issue messages). Use this skill whenever the user pastes customer/user feedback — from email, chat threads, support tickets, or internal feedback channels — and asks for help replying, drafting a response, or "answering" them. Trigger even if the user only says things like "help me reply to this", "draft an answer", or just pastes the feedback. The output is always a DRAFT that the user must review before sending.
---

# Feedback Reply

Draft structured, source-backed replies to user feedback. Output is **always a draft** — the user reviews and edits before sending.

## Context

The PM's context (who they are, the company, products, segments, strategy, competitors, voice) is provided in `<pm-context>`. Follow it; never assume an industry.

## When to use

The user pastes feedback (sometimes in another language, often multi-issue) and wants help replying. Triggers include:
- "Help me answer this feedback"
- "Draft a reply to this user"
- "Can you respond to this?"
- Pasting an email, chat thread, or ticket without explicit instructions

The feedback may include internal context (QA notes, chat threads, tracker references). Use that context for research but **do not leak internal references to the user**.

## Process

### 1. Parse the feedback

**If the feedback is not in English: translate it first.** Before any analysis or research, produce an internal English translation of the user's message. This avoids subtle misreadings of idioms, slang, or regional phrasing, makes research queries cleaner, and feeds directly into the English draft that comes later. You don't need to show the translation to the user unless asked.

Then identify:
- **User's name** and preferred greeting (Mr./Ms., first name, etc.)
- **Original language** of the user's message (kept for the translate-on-request step at the end)
- **Distinct issues** raised — number them. Multi-issue feedback is common.
- **Internal context** (QA replies, tracker tickets, chat threads) — separate from the user's actual message
- **Persona signals** — long-time user, technical level, frustration level

### 2. Confirm sender identity

**The draft is always produced in English first**, regardless of the feedback's original language. This is for review: the person using this skill reviews English fluently and will edit before sending. Translation to the user's original language happens later, only when explicitly requested.

**Ask the user** (the person you're talking to, not the end customer):
- "Who is this reply from? (Name + role for the sign-off)"

Skip this question if the sender identity has already been established in the current conversation.

Do *not* ask which language to draft in — it's always English first. Mention at the end of the draft that you can translate to the original language when they're ready.

### 3. Research each issue

Research product questions in this priority order:

1. **The help center** — the help center URL in `<pm-context>`, if one is given. Fetch the relevant page first.
2. **Internal docs and tracker** — through whichever connectors are available (docs tool, issue tracker), check for known bugs, planned features, internal specs.
3. **The roadmap tool** — roadmap and prioritization, if a connector is available.
4. **Chat tools** — last resort, always flag as non-authoritative.

If no help center URL or connector is available, say so in the "What could not be verified" list and rely only on what the user pasted.

For each issue, determine which bucket it falls into:
- **Known bug** — there's an existing ticket or QA has confirmed
- **Missing feature / gap** — documented as not yet available or absent from roadmap
- **User error / config issue** — feature exists, user needs guidance
- **Documentation gap** — feature exists and works as designed, but isn't documented (or is documented for one client but not another, e.g. a setting explained for the mobile app but not for the web app). Concede the gap honestly, explain how the feature works, and commit to updating the docs — *or* soften to "I'll flag this with our documentation team" if you can't guarantee the update.
- **Incorrect premise** — user assumes something is missing or broken when it actually exists and works (e.g. "why is there no dark mode?" — but dark mode is available). Gently correct without making the user feel dumb, confirm the feature exists, link to the docs, and ask a clarifying question if the misunderstanding suggests a UX or discoverability problem worth investigating. Avoid phrasing like "actually" or "in fact" that can come across as condescending.
- **Unknown** — cannot find information

**Never invent ticket IDs, release dates, or feature commitments.** If you can't find it, say so.

### 4. Draft the reply

Use this structure:

```
Subject: Re: [reflect user's topic]

[Greeting using user's name]

[Brief intro — thank them + introduce yourself if first contact]

[Numbered response to each issue]

[Closing — invite further questions]

[Sign-off with name + role]
```

**Per-issue formatting:**
- Bold header naming the issue (mirror the user's wording so they recognize it)
- 2–4 sentences max
- Link to a public help article when one exists — never link the tracker, internal docs or chat tools
- Label assumptions explicitly: **"Assumption:"** or **"Note:"**
- If asking for repro info, list specifics (filename, OS version, where it happened)

**What to avoid in the user-facing reply:**
- Internal ticket IDs (tracker keys such as ABC-123)
- Specific release dates unless officially confirmed — use "an upcoming release" instead
- Quoting internal chat discussions
- Blunt phrasing like "the feature is broken" → soften to "currently not functioning as expected"
- Promises the product team hasn't made

### 5. Present the draft with the DRAFT banner

Always wrap the output with this banner:

```
⚠️ DRAFT — REVIEW BEFORE SENDING ⚠️

[reply content]

⚠️ END OF DRAFT — verify all facts, links, and commitments before sending ⚠️
```

After the draft, list:
- **Sources used** (public help URLs, internal references for verification)
- **Assumptions made** (clearly bulleted)
- **What could not be verified** (gaps the user should double-check)
- **Suggested edits to consider** (e.g., "you may want to soften X" or "verify the release date in Y")

### 6. Iterate on user feedback

The person reviewing the draft will often ask for changes (tone, intro, sign-off, hedging). Apply edits and re-present with the banner still in place.

### 7. Translate on request

After the English draft is reviewed and approved (or edited), the user may ask for a translation into the original feedback language ("translate to German please", "now in French", etc.). When translating:
- Use the regional spelling conventions that fit the user's locale, and formal forms of address by default, unless the user specifies otherwise.
- Preserve all links, formatting, the DRAFT banner, and the structure.
- Call out any translation choices that matter (e.g., formality level, regional spelling, ambiguous terms).

## Output examples

The structure above is the full template.

## Key constraints

- **Voice:** follow the voice in `<pm-context>` for tone and spelling of the English draft.
- **Never auto-send.** This skill produces drafts for human review.
- **Cite sources for every factual claim.** No invented features, tickets, or dates.
- **Flag assumptions.** If you're inferring from absence of documentation, say so.
- **Always draft in English first**, regardless of the feedback's original language. Translate to the user's language only when explicitly requested, after review.
- **Strip internal references** from the user-facing text. Keep them in the "Sources" section below the draft for the reviewer.
