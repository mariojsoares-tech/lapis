---
name: competitor-watch-refresh
description: Refresh a competitor-watch domain file with new events from the last 7 days. Used by the server's automatic weekly refresh and any manual `/competitor-watch-refresh <domain>` invocation. Performs web research per competitor, appends new events, prunes old ones, recomputes top_changes, and bumps `refreshed`.
---

# Competitor watch — weekly refresh

## Context

The PM's context (who they are, the company, products, segments, strategy, competitors, voice) is provided in `<pm-context>`. Follow it; never assume an industry.

## What this does

Update `_data/competitor-watch/<domain>.json` with everything material that happened to each tracked company in the **last 7 days**, then re-sort and re-rank.

This skill runs **non-interactively** — the server invokes it automatically each week. You get no human in the loop. Be conservative, cite sources, and never invent data.

## Inputs

- A domain id: the name of a `.json` file under `_data/competitor-watch/` (the domains are configured by the PM).
- The current JSON file at `_data/competitor-watch/<domain>.json`. Read it first — it has the canonical list of `companies[]` (with `id`, `color`, `tag`, `latest`, `events`) and the previous `top_changes` and `pricing`.

## Workflow

1. **Read the current file.** Get the list of companies and existing events. Note the most recent event date per company — you'll use this to dedupe.
2. **For each company**, do focused web research:
   - **Window selection (important):**
     - If the company's existing `events[]` array is **empty** (first refresh, or pruned to nothing after a long silent stretch), broaden the window to the **last 60 days** to seed initial history. Aim for 3-6 events covering meaningful product / leadership / pricing / strategy moves over that window.
     - Otherwise (weekly steady-state), use the **last 7 days**.
   - Look for news, blog posts, press releases, product launches, leadership changes, pricing changes, and security incidents.
   - Prefer official sources (company blog, press release, regulatory filing) over third-party reporting. If only third-party exists, that's acceptable — link the third party.
   - **Do not** invent or guess. If you can't verify a fact at a real URL, omit it.
3. **Append new events** to `companies[].events`:
   ```json
   { "date": "YYYY-MM-DD", "title": "Short headline (<= 60 chars)", "summary": "1-2 sentences with the substance.", "url": "https://..." }
   ```
   - Dedupe by URL: if a URL is already in the array, skip it.
   - Use the actual event date, not today's date.
4. **Update `companies[].latest`** to point to the newest event (by date) after the append.
5. **Prune** events older than **90 days** from each company's `events` array. Keep the array sorted descending by date.
6. **Rebuild `top_changes`** — pick the 3–5 most strategically significant new entries across all companies. Each entry MUST use these exact field names (matching what's already in the file): `company`, `date`, `headline`, `why`, `url`. Do NOT rename `headline` to `title`. Do NOT add a `summary` field. The `why` field is 1–3 sentences explaining why this matters competitively to the PM's company, using `<pm-context>` (its products, segments, strategy and positioning). If fewer than 3 new significant items exist, keep top_changes shorter; do not pad.
7. **Pricing**: only update `pricing[]` if a company's public pricing page changed materially. Otherwise leave it alone. When updating, set the `entry`, `top`, `note` fields and verify the `url` still loads.
8. **Bump `refreshed`** to today's date in `YYYY-MM-DD` format.
9. **Emit the updated JSON to stdout.** Do NOT use the Write tool — headless Claude can't reliably write into the workspace. The wrapper script will capture your stdout and write the file. Preserve the existing key order: `domain`, `refreshed`, `companies`, `top_changes`, `pricing`.

## Output format

**Strict format** — the wrapper script greps for these markers and parses between them. Anything outside the markers is ignored (treat it as your "scratch" area, fine for short reasoning).

```
<<<COMPETITOR-WATCH-JSON>>>
{ ...the entire updated JSON file content, valid JSON only, no comments, no markdown fences... }
<<<END>>>

Refreshed <domain>:
- <Company A>: <N> new events
- <Company B>: 0 new events
- top_changes: <M> items
```

Rules:
- The JSON between markers must be a complete, valid JSON document. Test it parses before printing.
- No markdown code fences inside the markers, just raw JSON.
- The markers must appear EXACTLY as shown (caps, dashes, angle brackets).
- If you decide there's nothing to update (no new events anywhere), still emit the full JSON with `refreshed` bumped to today's date.
- If you cannot safely produce updated JSON (e.g. file missing, web research unavailable), emit NEITHER marker. Print just an error line so the wrapper knows to skip.

## Constraints

- **Sources are mandatory.** Every event needs a real URL that you've fetched and confirmed renders. No URL → no event.
- **Dates are facts.** Use the actual publication or event date, not "around the week of …".
- **Tone**: factual, concise, no marketing copy. Match the existing style in the file (look at events already there).
- **Currency**: keep prices in their original currency (USD, EUR, GBP, ...). Do not convert.
- **Layout fidelity**: do not rename, remove, or reorder top-level keys. Do not change `companies[].id`, `color`, `initials`, `tag`. Those are stable identifiers.
- **If a competitor has no news**: leave their array alone. An empty refresh for one company is fine.
- **If the file is missing or malformed**: stop, print an error to stdout, do not create a new file from scratch.

## Failure modes

| Situation | Action |
|---|---|
| Web search unavailable | Print "Web research unavailable — refresh skipped." Do not write the file. |
| All companies returned 0 hits | Still bump `refreshed` (no-op refresh is valid). |
| A URL you found 404s | Skip that event. Note in summary: "skipped N events with dead links". |
| File schema doesn't match expectation | Stop and print the mismatch. Do not write. |

## Invocation patterns

**Automatic (weekly, inside the server):** the server runs this skill for each configured domain that has been refreshed at least once. A brand-new domain waits for its first manual refresh.

**Manual (from a Lapis chat):**
```
/competitor-watch-refresh <domain-id>
```

Both end up running this same workflow.
