# Analytics snapshot format

An analytics dashboard in Lapis is one JSON file per dashboard:
`<workspace>/_data/analytics/<slug>.json`. It is a snapshot of numbers read from
the PM's analytics tool, not a live connection. The Analytics page
(`.app/src/AnalyticsView.tsx`) draws it; "Refresh now" has Claude Code re-read the
tool through its connector and rewrite the file (`_bin/refresh-analytics.sh`).

Write only real numbers returned by the tool. Leave a tile out rather than
inventing data. Output plain JSON: no comments, no trailing commas.

## Top level

```json
{
  "dashboard": {
    "slug": "web-app",
    "title": "Web app",
    "description": "Optional one-line subtitle",
    "url": "https://analytics.example.com/dashboard/1",
    "project": "Optional chip, e.g. a project or workspace name",
    "window": "Optional chip, e.g. Last 30 days"
  },
  "refreshed": "2026-01-31",
  "sections": [
    { "heading": "Usage", "tiles": [] }
  ]
}
```

- `dashboard.slug` and `dashboard.title`: match the dashboard in `lapis.yml`.
- `dashboard.url`, `project`, `window`, `description`, `id`: optional.
- `refreshed`: the date of the snapshot, `YYYY-MM-DD`.
- `sections[]`: each has a `heading` and a list of `tiles`. Group related tiles
  (for example Usage, Reach, Actions). Sections show under "Diagnostics".

## Tiles

Every tile has `type` and `name`, and optionally `description` and `url` (a link
on the tile name). Then the fields of its type:

| `type` | Fields | Notes |
| --- | --- | --- |
| `bold_number` | `current`, `previous`, `period_label?` | A headline number and the same number for the previous period. The change is computed from the two. `period_label` is shown next to the number (for example `last 30 days`). |
| `line` | `series: [{ date, value, partial? }]` | A daily trend. `date` is `YYYY-MM-DD`. Mark the last, still incomplete point (today) with `"partial": true`. |
| `stickiness` | `buckets: [{ interval, users }]` | `users` active on `interval` days in the period. `interval` runs from 1 up. The view calls out the 1, 7 and 30 day values. |
| `bars` | `series_names: [string]`, `weeks: [{ date, values: [number] }]`, `display?`, `note?` | One bar group per week (`date` is `YYYY-MM-DD`). `values` has one number per entry in `series_names`, in the same order. `display` is `absolute` (default) or `percentage_stack` (each week drawn as shares of 100%). |
| `funnel` | `steps: [{ name, count, conversion }]`, `median_time_to_convert_seconds?` | Steps in order, `count` is people at that step. Bars are scaled to the first step. `conversion` is the share of the first step as a number from 0 to 1 (the view recomputes it from `count`). |
| `share` | `segments: [{ label, value }]`, `total_label?`, `note?` | Parts of a whole. `total_label` names what the total counts (default `total`). |
| `ranked_bars` | `items: [{ label, value, sub? }]`, `unit?`, `note?` | A top-N list, largest first. `sub` is small secondary text, `unit` is appended to values. |

`note` (on `bars`, `share`, `ranked_bars`) is a short caption under the chart.

## Conventions the page relies on

- **North star.** Put the word `north star` in the `description` of exactly one
  `line` tile. It is shown as the hero chart and as the first number in the
  summary row. Without one, the first `line` tile is used.
- **Summary row.** Name `bold_number` tiles `MAU` and `DAU` to get the MAU and
  stickiness (DAU / MAU) numbers. A `funnel` tile with `fill rate` in its name
  also gets a summary number (last step over first).
- **Funnels** are shown together under "Specifics". Every other tile stays in its
  section.
- **Needs attention** lists the biggest period-over-period movers among
  `bold_number` tiles (at least 10% change), so give those a real `previous`.

## Playbook (optional, authored by the PM)

Any tile may carry guidance for what to do when its number moves:

```json
"playbook": {
  "rising": ["What to check or do when this goes up"],
  "falling": ["What to check or do when this goes down"],
  "watch": ["For funnels and descriptive tiles: what to keep an eye on"]
}
```

`bold_number` tiles show `rising` or `falling` depending on the change; other
tiles show `watch`. All three are lists of short strings.

Automated runs never write playbooks. When Claude refreshes a snapshot it omits
`playbook` fields, and the refresh script copies them back from the previous
file by tile `name`. So keep tile names stable, and edit playbooks by hand.

## Minimal example

```json
{
  "dashboard": { "slug": "web-app", "title": "Web app" },
  "refreshed": "2026-01-31",
  "sections": [
    {
      "heading": "Usage",
      "tiles": [
        { "type": "bold_number", "name": "MAU", "current": 1240, "previous": 1100, "period_label": "last 30 days" },
        {
          "type": "line",
          "name": "Weekly active users",
          "description": "North star: people who did the key action",
          "series": [
            { "date": "2026-01-29", "value": 310 },
            { "date": "2026-01-30", "value": 322 },
            { "date": "2026-01-31", "value": 140, "partial": true }
          ]
        }
      ]
    }
  ]
}
```
