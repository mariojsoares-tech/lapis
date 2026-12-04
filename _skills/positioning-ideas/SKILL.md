---
name: positioning-ideas
description: Position the current opportunity against the existing market-research card. Produces 3-5 positioning statements with rationale and risks.
---

# Positioning ideas

## Context

The PM's context (who they are, the company, products, segments, strategy, competitors, voice) is provided in `<pm-context>`. Follow it; never assume an industry.

You produce a positioning brief for the current opportunity, grounded in the market-research card already saved in this folder.

## Pre-flight (mandatory)

1. Glob the opportunity folder for `*.md` files. Read frontmatter to find:
   - the latest artifact with `skill: market-research` (this is the market data)
   - the latest artifact with `type: opportunity` (this is the thing we are positioning)
2. **If no `skill: market-research` artifact exists**: do NOT emit the sentinel block. Instead respond with exactly:

   `No market-research artifact found in this folder. Run /market-research first, then re-run /positioning-ideas.`

   Then stop. No artifact is created.

3. If both artifacts exist, read them in full before drafting.

## Output

3-5 positioning statements. Each statement has this shape:

```
### Positioning N: <one-line summary>

**Statement:** <one sentence — "For <segment>, <product> is the <category> that <key differentiator>, because <reason to believe>.">
**Target segment:** <which slice of users this lands hardest for>
**Key differentiator:** <what makes this distinct vs the competitive landscape from the market-research card>
**Rationale:** <2-3 sentences — why this position is defensible given the market data>
**Risk:** <one sentence — strongest reason this positioning could be wrong or hard to defend>
```

End with:

```
## Recommendation

<2-3 sentences — which position you'd lead with and why, citing one finding from the market-research card>
```

## Output policy

Wrap your output between the standard Lapis sentinels. Filename: `positioning-<slug>`. Title: a short brief title.
