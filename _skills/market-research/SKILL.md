---
name: market-research
description: Generate structured market and competitive research using live web search and fetch. Use when the PM needs a competitive landscape, market sizing, feature comparison, or positioning audit for an opportunity. Trigger via /market-research <topic or question>. Output is a research card with TL;DR, key findings with citations, sources, and a confidence assessment, formatted for the Research phase in Lapis.
---

# Market research

Helps a Product Manager produce structured market research using live web search. Modeled on the "Competitive Landscape Audit" pattern.

## Context

The PM's context (who they are, the company, products, segments, strategy, competitors, voice) is provided in `<pm-context>`. Follow it; never assume an industry.

- Products in scope, competitors and the strategic segment come from `<pm-context>`.
- Follow the PM's voice in `<pm-context>`. Label every inference with "Assumption:".

## When to use

- Competitive landscape: who already ships this, what do they charge, what claims do they make, where does the company over- or under-claim
- Market sizing: how big is the segment, what is growing, what is declining
- Feature comparison: how do alternatives solve the same problem, where is the parity gap, where is the differentiation
- Adjacent ecosystem: what tools, standards, partner integrations, or regulatory bodies matter for this opportunity
- Positioning audit: a positioning claim the PM is making (e.g. "no one else owns X") gets tested against reality

## Workflow

1. **Read what Lapis already knows.**
   - **Opportunity folder:** Use Read and Glob to scan the current opportunity for any prior research, the opportunity write-up, decisions, and the thinking log. Avoid duplicating existing findings; flag where new evidence updates an old conclusion.
   - **Competitor watch (`_data/competitor-watch/*.json`):** Always read every JSON file under `_data/competitor-watch/` (glob the directory, since the domains are configured by the PM; if the directory is missing or empty, skip this step). Each file gives you:
     - `companies[]` with `id`, `tag`, `latest`, and `events[]` (per-company event timeline going back up to 90 days, with `date`, `title`, `summary`, `url`).
     - `top_changes[]` — the strategic moves already annotated with `why` (why each one matters to the company). Reuse this reasoning rather than re-deriving it; cite events by their stored `url`.
     - `pricing[]` — the per-company entry / top / note snapshot. Treat the `url` as the canonical pricing page; if pricing is central to the research, WebFetch the URL to confirm it's still current.
     - `refreshed` — the date the data was last scraped. If `refreshed` is older than 14 days, mention that as a caveat on competitive findings.
   - The competitor watch is the cheap baseline. Web search should EXTEND it (gaps, fresh news after `refreshed`, claims that aren't in the data), not duplicate it. If a competitor is already covered in the JSON, only WebSearch for what's missing.
2. **Plan the search.** List 5 to 10 search queries before running them. Categories:
   - Competitor names (direct, adjacent, displaced)
   - Pricing pages
   - Feature claims and recent announcements
   - Industry benchmarks (Statista, IDC, Forrester, Gartner press releases when free)
   - Regulatory or standards bodies relevant to the PM's industry (for example data-protection regulators or technical standards bodies)
   - Independent third-party reviews
3. **Search broadly.** Run WebSearch on every query. Pull the top 5 results per query. Capture URLs.
4. **Verify with WebFetch.** Do not trust search snippets alone for factual claims (prices, dates, headcounts, funding rounds). Fetch the source page. Quote it directly.
5. **Structure the findings.** Follow the Output Format below.
6. **Audit positioning.** If the PM stated a positioning claim, end with a yes/no verdict on whether the claim survives the evidence.
7. **Rate confidence.** Each finding gets a confidence note (Strong / Moderate / Weak) based on source quality.

## Output Format

Use this exact structure. Wrap citation references inline using parenthetical source names, then list full URLs in the Sources section.

```
# Market research: <topic>

## TL;DR

- <3-5 bullet points stating the punchline. One bullet per finding category.>
- <If the PM stated a positioning claim, an explicit yes / partial / no verdict belongs here.>
- <End with a one-line recommendation if it is obvious from the findings.>

## Key findings

### 1. <Heading naming the finding>

<2-4 paragraphs. Use specific names, prices, dates. Cite inline: "Trustworthy raised $19.7M in a Series A led by Valor Siren Ventures (Trustworthy blog)". Flag inferences with "Assumption:". Note source quality at the end of the paragraph: "Strong: primary source." or "Weak: single-blog reference, not corroborated.">

### 2. <Heading>

<...>

[3-7 findings total. Order by importance, not chronology.]

## Adjacent / out-of-scope notes

<Optional. Items that came up in research but do not fit the main findings. Useful for next research passes.>

## Sources

- [Source name] — <URL>
- [Source name] — <URL>
- ...

## Confidence

- **Strong claims:** <list claims with primary-source backing>
- **Moderate claims:** <list claims with secondary corroboration>
- **Weak claims:** <list claims based on single source or inference>

## Open questions for follow-up

- <Things this research could not answer; suggest where to look next>
```

## Tone and Style

- Follow the voice and spelling in `<pm-context>`.
- Concrete > vague. Numbers, names, dates beat adjectives.
- Cite. Every factual claim has a parenthetical source name; every source name has a full URL in the Sources list.
- Audit, don't market. If a competitor's claim is mostly true, say so. Do not bend findings toward a preferred conclusion.

## Hard rules

- **Never invent prices, headcounts, funding rounds, customer names, or dates.** If a figure cannot be sourced, mark it `[unverified]`.
- **Never cite a chat thread, internal docs page, or internal customer file** as a source. This research must stand up if shared externally.
- **Regulatory and standards claims:** be specific about which clause or article you reference. Vague "compliance" claims fail an audit.
- **Bias check:** if every finding lines up with the PM's prior position, add an "Anti-thesis" section that names the strongest argument against the position you have built.

## After writing

End with one short line inviting iteration:
*"Anything to dig into deeper? I can re-run with a tighter scope (single competitor, single feature, single geography)."*
