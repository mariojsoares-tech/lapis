# Lapis shared-page house style

This is the style guide for pages produced by "Share as page" (`_bin/share-card.sh`).
A headless Claude run reads this file plus one card markdown file and produces a
single self-contained HTML page. Follow it exactly so every shared page looks
like it came from the same product.

## Page anatomy (in order)

1. **Eyebrow** — mono uppercase line: `<company_name> · Product research` (or
   `Council verdict` / `Positioning` / `Measurement` per type), the card's
   date, and its phase if present in frontmatter.
2. **Title** — the card's `title` frontmatter, set large in the display face.
   Add a one-sentence kicker beneath it summarising what the page answers.
3. **TL;DR panel** — if the card has a TL;DR or summary section, render it in
   a bordered surface panel at the top. If it has a recommendation, set it off
   inside the panel with a dashed top border.
4. **Main sections** — keep the card's own structure. If sections are numbered
   findings, render `01`-style mono numerals in the accent color next to each
   heading. Preserve every fact, number, quote, and source attribution —
   do not summarise content away.
5. **Tables** — wrap every table in a `div` with `overflow-x: auto`, rounded
   border, surface background. Mono font at ~0.78rem. "Yes"/"No" cells:
   accent-colored bold for yes, muted for no.
6. **Confidence** — if the card marks confidence per claim (Strong/Moderate/
   Weak), render them as small mono uppercase chips, not bold prose:
   strong = accent-tinted, moderate = amber-tinted, weak = red/clay-tinted.
7. **Callouts** — for a highlighted implication or recommendation inside a
   section, use a left-accent-border callout with a mono uppercase label.
8. **Sources** — as a two-column linked list (single column under 640px).
9. **Footer** — always end with a mono footer:
   `<company_name> product research · <card title> · <date>` and on the next line
   `Internal work product — review before sharing externally.`
   This line is mandatory.

## Typography

Load exactly these Google Fonts (the only external host allowed):

```html
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400;12..96,600;12..96,700&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;1,8..60,400&family=IBM+Plex+Mono:wght@400;500;600&display=swap">
```

- Display (headings): `"Bricolage Grotesque", "Avenir Next", "Helvetica Neue", sans-serif`, `text-wrap: balance`.
- Body: `"Source Serif 4", Georgia, serif`, 1.05rem, line-height 1.65, column max-width 46rem.
- Utility (eyebrows, chips, tables, footer): `"IBM Plex Mono", ui-monospace, monospace`, uppercase labels with `letter-spacing: 0.12–0.14em`.

## Color tokens

Use CSS custom properties only; never hard-code a color on a component.
The **accent varies by card type**; everything else
is fixed. Neutrals are biased toward the accent hue (shift the greys of the
teal palette below toward the accent for other types).

| Card type     | Accent (light) | Accent (dark) |
|---------------|----------------|---------------|
| `research`    | `#0E6E63`      | `#4FBFAE`     |
| `council`     | `#6e4570`      | `#C99BCB`     |
| `positioning` | `#b84a56`      | `#EDA2AA`     |
| `measurement` | `#1e50a2`      | `#8FB2E8`     |

Reference palette (research/teal shown; derive the analogous set for other accents):

```css
:root {
  --ground: #F5F8F7; --surface: #FDFEFE; --surface-2: #ECF2F0;
  --ink: #16211F; --muted: #5A6B67; --line: #D5E0DD;
  --accent: #0E6E63; --accent-soft: #E0EEEB;
  --amber: #9A6200; --amber-soft: #F5EAD5;
  --weakc: #8C4A3E; --weak-soft: #F2E2DE;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --ground: #0F1715; --surface: #16211E; --surface-2: #1C2926;
    --ink: #E5EDEA; --muted: #93A5A0; --line: #2A3936;
    --accent: #4FBFAE; --accent-soft: #16332F;
    --amber: #E0A852; --amber-soft: #33290F;
    --weakc: #D99385; --weak-soft: #34211D;
  }
}
:root[data-theme="dark"] { /* repeat the dark block values verbatim here */ }
```

Theme rules (non-negotiable):
- The bare `:root` block holds the complete light palette.
- Dark redefines tokens under BOTH `@media (prefers-color-scheme: dark)`
  (guarded `:root:not([data-theme="light"])`) AND `:root[data-theme="dark"]`.
- `body` sets `background: var(--ground)` explicitly.
- No color may be defined only inside a media or `[data-theme]` block.

## Build constraints

- Self-contained single HTML file: no external scripts, stylesheets, or images
  (Google Fonts is the only exception). No `<!DOCTYPE>`, `<html>`, `<head>`,
  or `<body>` tags — start the file with `<title>` and the font `<link>`.
- `<title>` = a short distinctive name (2–4 words) derived from the card title,
  no explainer after a dash or colon.
- Page must never scroll horizontally; wide content scrolls in its own container.
- Links: `target` not needed; keep default styling via `--accent`.
- Keep all of the card's content. This is a faithful, better-dressed rendering,
  not a summary.
