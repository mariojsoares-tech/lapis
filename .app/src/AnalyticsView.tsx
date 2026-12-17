import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useParams } from "react-router-dom";
import { displayToolName, useProfile } from "./profile";

type BoldNumberTile = {
  type: "bold_number";
  name: string;
  description?: string;
  url?: string;
  current: number;
  // null when there is no fair earlier period to compare against (e.g. a
  // feature only just released); the card then shows period_label alone.
  previous: number | null;
  period_label?: string;
  // Appended to the number, e.g. "%" or "s". Omitted for plain counts.
  unit?: string;
};

type LineTile = {
  type: "line";
  name: string;
  description?: string;
  url?: string;
  series: { date: string; value: number; partial?: boolean }[];
};

type StickinessTile = {
  type: "stickiness";
  name: string;
  description?: string;
  url?: string;
  buckets: { interval: number; users: number }[];
};

type BarsTile = {
  type: "bars";
  name: string;
  description?: string;
  url?: string;
  display?: "absolute" | "percentage_stack";
  series_names: string[];
  weeks: { date: string; values: number[] }[];
  note?: string;
};

type FunnelTile = {
  type: "funnel";
  name: string;
  description?: string;
  url?: string;
  steps: { name: string; count: number; conversion: number }[];
  median_time_to_convert_seconds?: number;
};

type ShareTile = {
  type: "share";
  name: string;
  description?: string;
  url?: string;
  segments: { label: string; value: number }[];
  total_label?: string;
  note?: string;
};

type RankedBarsTile = {
  type: "ranked_bars";
  name: string;
  description?: string;
  url?: string;
  unit?: string;
  items: { label: string; value: number; sub?: string }[];
  note?: string;
};

// Authored PM guidance per tile. Directional tiles use rising/falling;
// funnels and descriptive tiles use watch. Preserved across data refreshes.
type Playbook = { rising?: string[]; falling?: string[]; watch?: string[] };

type Tile = (
  | BoldNumberTile
  | LineTile
  | StickinessTile
  | BarsTile
  | FunnelTile
  | ShareTile
  | RankedBarsTile
) & { playbook?: Playbook };

export type Section = { heading: string; tiles: Tile[] };

type DashboardData = {
  dashboard: {
    slug: string;
    id?: number | string;
    title: string;
    description?: string;
    url?: string;
    project?: string;
    window?: string;
  };
  refreshed: string;
  sections: Section[];
};

type DashboardListEntry = {
  slug: string;
  title: string;
  has_snapshot: boolean;
  refreshed?: string;
  mtime?: string;
};

// "Refresh now" runs the headless refresh script server-side (re-queries the
// analytics tool via its Claude Code connector). It takes a few minutes, so the button
// kicks it off and the view polls refresh-status, reloading data on success.
type RefreshState = {
  status: "idle" | "running" | "success" | "error";
  startedAt?: string;
  finishedAt?: string;
  error?: string;
};

function daysAgo(iso: string, today: Date): string {
  const t = new Date(iso + "T00:00:00Z").getTime();
  if (!Number.isFinite(t)) return "";
  const diffDays = Math.floor((today.getTime() - t) / 86400000);
  if (diffDays < 0) return "future";
  if (diffDays === 0) return "today";
  if (diffDays === 1) return "yesterday";
  if (diffDays < 14) return `${diffDays}d ago`;
  if (diffDays < 60) return `${Math.floor(diffDays / 7)}w ago`;
  if (diffDays < 365) return `${Math.floor(diffDays / 30)}mo ago`;
  return `${Math.floor(diffDays / 365)}y ago`;
}

function formatNumber(n: number): string {
  return n.toLocaleString("en-US");
}

// Below this earlier count a percentage misleads (106 vs 1 reads "+10500%"),
// so count tiles show the plain difference ("+105") instead.
const MIN_COUNT_BASE_FOR_PCT = 10;

type Change = { sign: 1 | -1 | 0; pct: number | null; label: string };

function percentChange(current: number, previous: number | null, unit?: string): Change {
  if (previous === null) return { sign: 0, pct: null, label: "" };
  const delta = current - previous;
  const sign = delta === 0 ? 0 : delta > 0 ? 1 : -1;
  if (previous === 0) {
    return current === 0 ? { sign: 0, pct: null, label: "0%" } : { sign: 1, pct: null, label: "new" };
  }
  if (!unit && previous < MIN_COUNT_BASE_FOR_PCT) {
    return { sign, pct: null, label: `${delta > 0 ? "+" : delta < 0 ? "−" : ""}${formatNumber(Math.abs(delta))}` };
  }
  const pct = (Math.abs(delta) / previous) * 100;
  return { sign, pct, label: `${pct.toFixed(1)}%` };
}

function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

// The north-star tile is the line tile whose description names it as such;
// falls back to the first line tile so the hero slot is never empty.
function isNorthStarTile(t: Tile): t is LineTile & { playbook?: Playbook } {
  return t.type === "line" && /north[-\s]?star/i.test(t.description ?? "");
}

function findNorthStar(sections: Section[]): (LineTile & { playbook?: Playbook }) | undefined {
  for (const s of sections) for (const t of s.tiles) if (isNorthStarTile(t)) return t;
  for (const s of sections) for (const t of s.tiles) if (t.type === "line") return t as LineTile & { playbook?: Playbook };
  return undefined;
}

function findTileByName<T extends Tile>(
  sections: Section[],
  type: Tile["type"],
  re: RegExp,
): T | undefined {
  for (const s of sections)
    for (const t of s.tiles) if (t.type === type && re.test(t.name)) return t as T;
  return undefined;
}

/** Section accent colors. Stable per section heading so adding/removing
 * sections doesn't shuffle the palette. Falls back to position-based cycle
 * for any heading not in the map. */
const SECTION_ACCENTS_BY_NAME: Record<string, { name: string; hex: string }> = {
  "Usage and Retention": { name: "blue", hex: "#1067ec" },
  "Reach": { name: "violet", hex: "#7a4cd6" },
  "Actions": { name: "coral", hex: "#e67c4a" },
};
const SECTION_ACCENTS_FALLBACK = [
  { name: "blue", hex: "#1067ec" },
  { name: "violet", hex: "#7a4cd6" },
  { name: "coral", hex: "#e67c4a" },
];

function accentFor(section: Section, sectionIndex: number) {
  return (
    SECTION_ACCENTS_BY_NAME[section.heading] ??
    SECTION_ACCENTS_FALLBACK[sectionIndex % SECTION_ACCENTS_FALLBACK.length]
  );
}

/** Palette for multi-segment tiles within a section. Anchored on the
 * section accent, with two harmonising siblings. */
const SEGMENT_PALETTES: Record<string, string[]> = {
  "#1067ec": ["#1067ec", "#647084", "#28b4c8"],
  "#7a4cd6": ["#7a4cd6", "#c54bb0", "#5a8fdc"],
  "#e67c4a": ["#e67c4a", "#647084", "#d04a4a"],
};

function paletteFor(accent: string): string[] {
  return SEGMENT_PALETTES[accent] ?? [accent, "#647084", "#28b4c8"];
}

function BoldNumberCard({ tile, accent, footer }: { tile: BoldNumberTile; accent: string; footer?: ReactNode }) {
  const { sign, label: pctStr } = percentChange(tile.current, tile.previous, tile.unit);
  const cls = sign === 1 ? "is-up" : sign === -1 ? "is-down" : "is-flat";
  const arrow = sign === 1 ? "↑" : sign === -1 ? "↓" : "→";
  return (
    <article className="an-tile an-tile-bold" style={{ ["--an-accent" as string]: accent }}>
      <div className="an-tile-accent" aria-hidden="true" />
      <header className="an-tile-head">
        <h3 className="an-tile-name">
          {tile.url ? (
            <a href={tile.url} target="_blank" rel="noopener">{tile.name}</a>
          ) : (
            tile.name
          )}
        </h3>
        {tile.description ? <p className="an-tile-desc">{tile.description}</p> : null}
      </header>
      <div className="an-bold-num">{formatNumber(tile.current)}{tile.unit ?? ""}</div>
      {tile.previous === null ? (
        <div className="an-bold-delta is-flat">
          <span className="an-bold-prev">{tile.period_label}</span>
        </div>
      ) : (
      <div className={`an-bold-delta ${cls}`}>
        <span className="an-bold-arrow" aria-hidden="true">{arrow}</span>
        <span className="an-bold-pct">{pctStr}</span>
        <span className="an-bold-prev">
          from {formatNumber(tile.previous)}{tile.unit ?? ""}
          {tile.period_label ? ` · ${tile.period_label}` : ""}
        </span>
      </div>
      )}
      {footer}
    </article>
  );
}

function LineCard({
  tile,
  accent,
  footer,
  rollingAverage,
}: {
  tile: LineTile;
  accent: string;
  footer?: ReactNode;
  rollingAverage?: boolean;
}) {
  const W = 600;
  const H = 180;
  const PAD_L = 40;
  const PAD_R = 16;
  const PAD_T = 14;
  const PAD_B = 24;
  const series = tile.series;
  const max = Math.max(...series.map((p) => p.value), 1);
  const min = 0;
  const xStep = (W - PAD_L - PAD_R) / Math.max(series.length - 1, 1);
  const yScale = (v: number) => PAD_T + (H - PAD_T - PAD_B) * (1 - (v - min) / (max - min));
  const xAt = (i: number) => PAD_L + i * xStep;
  const path = series
    .map((p, i) => `${i === 0 ? "M" : "L"} ${xAt(i).toFixed(1)} ${yScale(p.value).toFixed(1)}`)
    .join(" ");
  const areaPath =
    `${path} L ${xAt(series.length - 1).toFixed(1)} ${(H - PAD_B).toFixed(1)} L ${PAD_L.toFixed(1)} ${(H - PAD_B).toFixed(1)} Z`;
  const recent = series[series.length - 1];
  const yTicks = [0, max / 2, max];
  const gradId = `an-line-grad-${tile.name.replace(/\W+/g, "")}`;
  // Optional 7-day trailing average overlay — smooths weekend dips so the
  // north-star reads as a rhythm, not a cliff.
  const rollPath = rollingAverage
    ? series
        .map((_, i) => mean(series.slice(Math.max(0, i - 6), i + 1).map((p) => p.value)))
        .map((v, i) => `${i === 0 ? "M" : "L"} ${xAt(i).toFixed(1)} ${yScale(v).toFixed(1)}`)
        .join(" ")
    : null;

  const svgRef = useRef<SVGSVGElement>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  function handleMove(e: React.MouseEvent<SVGSVGElement>) {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const xInSvg = ((e.clientX - rect.left) / rect.width) * W;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < series.length; i++) {
      const d = Math.abs(xAt(i) - xInSvg);
      if (d < bestDist) { bestDist = d; bestIdx = i; }
    }
    setHoverIdx(bestIdx);
  }

  const hovered = hoverIdx !== null ? series[hoverIdx] : null;
  const hoverLeftPct = hoverIdx !== null ? (xAt(hoverIdx) / W) * 100 : 0;
  const hoverTopPct = hovered ? (yScale(hovered.value) / H) * 100 : 0;
  // Flip the tooltip below the point if it would clip above
  const tooltipBelow = hoverTopPct < 28;

  return (
    <article className="an-tile an-tile-line" style={{ ["--an-accent" as string]: accent }}>
      <div className="an-tile-accent" aria-hidden="true" />
      <header className="an-tile-head">
        <h3 className="an-tile-name">
          {tile.url ? (
            <a href={tile.url} target="_blank" rel="noopener">{tile.name}</a>
          ) : (
            tile.name
          )}
        </h3>
        {tile.description ? <p className="an-tile-desc">{tile.description}</p> : null}
        {rollingAverage ? (
          <div className="an-line-legend">
            <span><i style={{ background: accent }} />daily</span>
            <span><i style={{ background: "var(--lapis-peach)" }} />7-day average</span>
          </div>
        ) : null}
      </header>
      <div className="an-chart-wrap">
        <svg
          ref={svgRef}
          className="an-line-svg"
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`${tile.name} trend`}
          onMouseMove={handleMove}
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={accent} stopOpacity="0.35" />
              <stop offset="100%" stopColor={accent} stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {yTicks.map((t, i) => (
            <g key={i}>
              <line
                className="an-line-grid"
                x1={PAD_L}
                x2={W - PAD_R}
                y1={yScale(t)}
                y2={yScale(t)}
              />
              <text className="an-line-ytick" x={PAD_L - 6} y={yScale(t) + 3} textAnchor="end">
                {Math.round(t)}
              </text>
            </g>
          ))}
          <path className="an-line-area" d={areaPath} fill={`url(#${gradId})`} />
          <path className="an-line-path" d={path} stroke={accent} />
          {rollPath ? (
            <path
              className="an-line-roll"
              d={rollPath}
              fill="none"
              stroke="var(--lapis-peach)"
              strokeWidth="3"
              strokeLinecap="round"
            />
          ) : null}
          {series.map((p, i) => (
            <circle
              key={i}
              className={`an-line-dot${p.partial ? " is-partial" : ""}`}
              cx={xAt(i)}
              cy={yScale(p.value)}
              r={p.partial ? 2 : 2.5}
              fill={p.partial ? "var(--lapis-neutral-variant-40)" : accent}
            />
          ))}
          {hovered && hoverIdx !== null ? (
            <g pointerEvents="none">
              <line
                className="an-chart-cursor"
                x1={xAt(hoverIdx)}
                x2={xAt(hoverIdx)}
                y1={PAD_T}
                y2={H - PAD_B}
                stroke={accent}
              />
              <circle
                className="an-chart-cursor-dot"
                cx={xAt(hoverIdx)}
                cy={yScale(hovered.value)}
                r={5}
                fill={accent}
              />
            </g>
          ) : null}
          <text className="an-line-xtick" x={PAD_L} y={H - 8} textAnchor="start">
            {series[0]?.date ?? ""}
          </text>
          <text className="an-line-xtick" x={W - PAD_R} y={H - 8} textAnchor="end">
            {series[series.length - 1]?.date ?? ""}
          </text>
        </svg>
        {hovered ? (
          <div
            className={`an-tooltip${tooltipBelow ? " is-below" : ""}`}
            style={{ left: `${hoverLeftPct}%`, top: `${hoverTopPct}%` }}
          >
            <div className="an-tooltip-label">{hovered.date}</div>
            <div className="an-tooltip-value" style={{ color: accent }}>
              {formatNumber(hovered.value)}
              {hovered.partial ? <span className="an-tooltip-meta"> partial</span> : null}
            </div>
          </div>
        ) : null}
      </div>
      <div className="an-line-foot">
        Latest: <strong>{recent ? formatNumber(recent.value) : "n/a"}</strong>
        {recent?.partial ? " (partial day)" : ""} · range {Math.min(...series.map((p) => p.value))}
        –{Math.max(...series.map((p) => p.value))}
      </div>
      {footer}
    </article>
  );
}

function StickinessCard({ tile, accent, footer }: { tile: StickinessTile; accent: string; footer?: ReactNode }) {
  const W = 600;
  const H = 200;
  const PAD_L = 44;
  const PAD_R = 16;
  const PAD_T = 14;
  const PAD_B = 28;
  const buckets = tile.buckets;
  const max = Math.max(...buckets.map((b) => b.users), 1);
  const xMin = Math.min(...buckets.map((b) => b.interval));
  const xMax = Math.max(...buckets.map((b) => b.interval));
  const xScale = (i: number) =>
    PAD_L + ((i - xMin) / Math.max(xMax - xMin, 1)) * (W - PAD_L - PAD_R);
  const yScale = (v: number) => PAD_T + (H - PAD_T - PAD_B) * (1 - v / max);
  const path = buckets
    .map((b, i) => `${i === 0 ? "M" : "L"} ${xScale(b.interval).toFixed(1)} ${yScale(b.users).toFixed(1)}`)
    .join(" ");
  const areaPath =
    `${path} L ${xScale(xMax).toFixed(1)} ${(H - PAD_B).toFixed(1)} L ${xScale(xMin).toFixed(1)} ${(H - PAD_B).toFixed(1)} Z`;
  const yTicks = [0, max / 2, max];
  const xMarkers = [1, 7, 14, 30].filter((d) => d >= xMin && d <= xMax);
  const gradId = `an-sk-grad-${tile.name.replace(/\W+/g, "")}`;

  // Pull a few headline numbers for the foot.
  const day7 = buckets.find((b) => b.interval === 7);
  const day30 = buckets.find((b) => b.interval === 30);

  const svgRef = useRef<SVGSVGElement>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  function handleMove(e: React.MouseEvent<SVGSVGElement>) {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const xInSvg = ((e.clientX - rect.left) / rect.width) * W;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < buckets.length; i++) {
      const d = Math.abs(xScale(buckets[i].interval) - xInSvg);
      if (d < bestDist) { bestDist = d; bestIdx = i; }
    }
    setHoverIdx(bestIdx);
  }

  const hovered = hoverIdx !== null ? buckets[hoverIdx] : null;
  const hoverLeftPct = hovered ? (xScale(hovered.interval) / W) * 100 : 0;
  const hoverTopPct = hovered ? (yScale(hovered.users) / H) * 100 : 0;
  const tooltipBelow = hoverTopPct < 28;
  // % of the day-1 cohort returning on that interval
  const retentionPct = hovered && buckets[0]?.users
    ? (hovered.users / buckets[0].users) * 100
    : null;

  return (
    <article className="an-tile an-tile-stickiness" style={{ ["--an-accent" as string]: accent }}>
      <div className="an-tile-accent" aria-hidden="true" />
      <header className="an-tile-head">
        <h3 className="an-tile-name">
          {tile.url ? (
            <a href={tile.url} target="_blank" rel="noopener">{tile.name}</a>
          ) : (
            tile.name
          )}
        </h3>
        {tile.description ? <p className="an-tile-desc">{tile.description}</p> : null}
      </header>
      <div className="an-chart-wrap">
        <svg
          ref={svgRef}
          className="an-sk-svg"
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`${tile.name} curve`}
          onMouseMove={handleMove}
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={accent} stopOpacity="0.45" />
              <stop offset="100%" stopColor={accent} stopOpacity="0.04" />
            </linearGradient>
          </defs>
          {yTicks.map((t, i) => (
            <g key={i}>
              <line
                className="an-line-grid"
                x1={PAD_L}
                x2={W - PAD_R}
                y1={yScale(t)}
                y2={yScale(t)}
              />
              <text className="an-line-ytick" x={PAD_L - 6} y={yScale(t) + 3} textAnchor="end">
                {Math.round(t)}
              </text>
            </g>
          ))}
          {xMarkers.map((d) => (
            <g key={d}>
              <line
                className="an-sk-marker"
                x1={xScale(d)}
                x2={xScale(d)}
                y1={PAD_T}
                y2={H - PAD_B}
              />
              <text className="an-line-xtick" x={xScale(d)} y={H - 10} textAnchor="middle">
                {d}d
              </text>
            </g>
          ))}
          <path d={areaPath} fill={`url(#${gradId})`} />
          <path className="an-line-path" d={path} stroke={accent} />
          {buckets.map((b) => (
            <circle
              key={b.interval}
              cx={xScale(b.interval)}
              cy={yScale(b.users)}
              r={2.2}
              fill={accent}
            />
          ))}
          {hovered && hoverIdx !== null ? (
            <g pointerEvents="none">
              <line
                className="an-chart-cursor"
                x1={xScale(hovered.interval)}
                x2={xScale(hovered.interval)}
                y1={PAD_T}
                y2={H - PAD_B}
                stroke={accent}
              />
              <circle
                className="an-chart-cursor-dot"
                cx={xScale(hovered.interval)}
                cy={yScale(hovered.users)}
                r={5}
                fill={accent}
              />
            </g>
          ) : null}
        </svg>
        {hovered ? (
          <div
            className={`an-tooltip${tooltipBelow ? " is-below" : ""}`}
            style={{ left: `${hoverLeftPct}%`, top: `${hoverTopPct}%` }}
          >
            <div className="an-tooltip-label">Active on {hovered.interval} {hovered.interval === 1 ? "day" : "days"}</div>
            <div className="an-tooltip-value" style={{ color: accent }}>
              {formatNumber(hovered.users)} <span className="an-tooltip-meta">users</span>
            </div>
            {retentionPct !== null ? (
              <div className="an-tooltip-meta">{retentionPct.toFixed(1)}% of day-1 cohort</div>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="an-line-foot">
        <strong>{formatNumber(buckets[0]?.users ?? 0)}</strong> on 1 day
        {day7 ? <> · <strong>{formatNumber(day7.users)}</strong> on 7 days</> : null}
        {day30 ? <> · <strong>{formatNumber(day30.users)}</strong> on 30 days</> : null}
      </div>
      {footer}
    </article>
  );
}

function BarsCard({ tile, accent, footer }: { tile: BarsTile; accent: string; footer?: ReactNode }) {
  const palette = [accent, "#647084"];
  const isPctStack = tile.display === "percentage_stack";

  // Precompute per-week totals + shares.
  const weeksWithMeta = tile.weeks.map((w) => {
    const total = w.values.reduce((a, b) => a + b, 0);
    const shares = w.values.map((v) => (total > 0 ? v / total : 0));
    return { ...w, total, shares };
  });

  // Absolute mode: y axis is global max. Stack mode: y axis is always 100%.
  const absMax = Math.max(...weeksWithMeta.flatMap((w) => w.values), 1);

  const [hover, setHover] = useState<{ weekIdx: number; seriesIdx: number } | null>(null);
  const hoveredWeek = hover ? weeksWithMeta[hover.weekIdx] : null;
  const hoveredValue = hover && hoveredWeek ? hoveredWeek.values[hover.seriesIdx] : null;
  const hoveredShare = hover && hoveredWeek ? hoveredWeek.shares[hover.seriesIdx] : null;
  const hoveredColor = hover ? palette[hover.seriesIdx % palette.length] : accent;

  return (
    <article className="an-tile an-tile-bars" style={{ ["--an-accent" as string]: accent }}>
      <div className="an-tile-accent" aria-hidden="true" />
      <header className="an-tile-head">
        <h3 className="an-tile-name">
          {tile.url ? (
            <a href={tile.url} target="_blank" rel="noopener">{tile.name}</a>
          ) : (
            tile.name
          )}
        </h3>
        {tile.description ? <p className="an-tile-desc">{tile.description}</p> : null}
      </header>
      <div className="an-bars-legend">
        {tile.series_names.map((name, i) => (
          <span key={name} className="an-bars-legend-item">
            <span className="an-bars-legend-swatch" style={{ background: palette[i % palette.length] }} />
            {name}
          </span>
        ))}
        {isPctStack ? <span className="an-bars-legend-mode">100% stacked</span> : null}
      </div>
      <div className="an-chart-wrap">
        <div className={`an-bars-grid${isPctStack ? " is-pct" : ""}`}>
          {weeksWithMeta.map((w, weekIdx) => {
            const isEmptyWeek = w.total === 0;
            return (
              <div key={w.date} className="an-bars-week">
                {isPctStack ? (
                  // 100% stacked: one full-height bar with proportional segments
                  <div
                    className={`an-bars-pct-stack${isEmptyWeek ? " is-empty" : ""}`}
                  >
                    {isEmptyWeek ? (
                      <div className="an-bars-pct-empty" title={`${w.date}: no data recorded`} />
                    ) : (
                      w.values.map((v, i) => {
                        const share = w.shares[i];
                        if (share === 0) return null;
                        const isHover = hover?.weekIdx === weekIdx && hover.seriesIdx === i;
                        return (
                          <div
                            key={i}
                            className={`an-bars-pct-seg${isHover ? " is-hover" : ""}`}
                            style={{
                              height: `${share * 100}%`,
                              background: palette[i % palette.length],
                            }}
                            onMouseEnter={() => setHover({ weekIdx, seriesIdx: i })}
                            onMouseLeave={() => setHover(null)}
                          >
                            {share >= 0.18 ? (
                              <span className="an-bars-pct-label">{(share * 100).toFixed(0)}%</span>
                            ) : null}
                          </div>
                        );
                      })
                    )}
                  </div>
                ) : (
                  // Absolute: side-by-side bars with height = value/max
                  <div className="an-bars-stack">
                    {w.values.map((v, i) => (
                      <div
                        key={i}
                        className={`an-bars-bar${hover?.weekIdx === weekIdx && hover.seriesIdx === i ? " is-hover" : ""}`}
                        style={{
                          height: `${(v / absMax) * 100}%`,
                          background: palette[i % palette.length],
                        }}
                        onMouseEnter={() => setHover({ weekIdx, seriesIdx: i })}
                        onMouseLeave={() => setHover(null)}
                      />
                    ))}
                  </div>
                )}
                <div className="an-bars-week-label">{w.date.slice(5)}</div>
              </div>
            );
          })}
        </div>
        {hover && hoveredWeek && hoveredValue !== null ? (
          <div
            className="an-tooltip is-static"
            style={{
              left: `${((hover.weekIdx + 0.5) / weeksWithMeta.length) * 100}%`,
              top: "0%",
            }}
          >
            <div className="an-tooltip-label">
              <span className="an-tooltip-swatch" style={{ background: hoveredColor }} />
              {tile.series_names[hover.seriesIdx]} · {hoveredWeek.date}
            </div>
            <div className="an-tooltip-value" style={{ color: hoveredColor }}>
              {isPctStack && hoveredShare !== null
                ? `${(hoveredShare * 100).toFixed(1)}%`
                : formatNumber(hoveredValue)}
            </div>
            {isPctStack ? (
              <div className="an-tooltip-meta">
                {formatNumber(hoveredValue)} of {formatNumber(hoveredWeek.total)}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      {tile.note ? <p className="an-tile-note">{tile.note}</p> : null}
      {footer}
    </article>
  );
}

function FunnelCard({ tile, accent, footer }: { tile: FunnelTile; accent: string; footer?: ReactNode }) {
  const first = tile.steps[0]?.count ?? 0;
  const last = tile.steps[tile.steps.length - 1]?.count ?? 0;
  const overallConversion = first > 0 ? (last / first) * 100 : 0;
  const dropped = first - last;

  return (
    <article className="an-tile an-tile-funnel" style={{ ["--an-accent" as string]: accent }}>
      <div className="an-tile-accent" aria-hidden="true" />
      <header className="an-tile-head an-funnel-head">
        <h3 className="an-tile-name">
          {tile.url ? (
            <a href={tile.url} target="_blank" rel="noopener">{tile.name}</a>
          ) : (
            tile.name
          )}
        </h3>
        <span className="an-funnel-conv" style={{ color: accent }}>
          {overallConversion.toFixed(0)}%
        </span>
      </header>
      {tile.description ? <p className="an-tile-desc">{tile.description}</p> : null}

      {/* Vertical funnel: one column per step, height scaled to the first
          step so the drop-off reads as shrinking columns left to right. */}
      <div className="an-vfunnel">
        {tile.steps.map((s, i) => {
          const pct = first > 0 ? (s.count / first) * 100 : 0;
          return (
            <div key={i} className="an-vcol">
              <div className="an-vcol-plot">
                <span className="an-vcol-pct">{Math.round(pct)}%</span>
                <div
                  className="an-vcol-bar"
                  style={{
                    height: `${Math.max(pct, 3)}%`,
                    background: `linear-gradient(180deg, ${accent}, color-mix(in srgb, ${accent} 45%, white))`,
                  }}
                />
              </div>
              <span className="an-vcol-name">{s.name}</span>
              <span className="an-vcol-count">{formatNumber(s.count)}</span>
            </div>
          );
        })}
      </div>
      {tile.steps.length > 1 && dropped > 0 ? (
        <p className="an-vfunnel-drop">
          ▼ {formatNumber(dropped)} dropped between steps (
          {first > 0 ? Math.round((dropped / first) * 100) : 0}%)
        </p>
      ) : null}

      {footer}
    </article>
  );
}

function ShareCard({ tile, accent, footer }: { tile: ShareTile; accent: string; footer?: ReactNode }) {
  const palette = paletteFor(accent);
  const total = tile.segments.reduce((a, s) => a + s.value, 0);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  return (
    <article className="an-tile an-tile-share" style={{ ["--an-accent" as string]: accent }}>
      <div className="an-tile-accent" aria-hidden="true" />
      <header className="an-tile-head">
        <h3 className="an-tile-name">
          {tile.url ? (
            <a href={tile.url} target="_blank" rel="noopener">{tile.name}</a>
          ) : (
            tile.name
          )}
        </h3>
        {tile.description ? <p className="an-tile-desc">{tile.description}</p> : null}
      </header>
      <div className="an-share-total">
        <strong>{formatNumber(total)}</strong> {tile.total_label ?? "total"}
      </div>
      <div className="an-share-bar" role="img" aria-label={`${tile.name} share`}>
        {tile.segments.map((seg, i) => {
          const share = total > 0 ? seg.value / total : 0;
          if (share === 0) return null;
          const color = palette[i % palette.length];
          const isHover = hoverIdx === i;
          return (
            <div
              key={i}
              className={`an-share-seg${isHover ? " is-hover" : ""}`}
              style={{ width: `${share * 100}%`, background: color }}
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
            >
              {share >= 0.12 ? (
                <span className="an-share-seg-label">{(share * 100).toFixed(0)}%</span>
              ) : null}
            </div>
          );
        })}
      </div>
      <ul className="an-share-legend">
        {tile.segments.map((seg, i) => {
          const share = total > 0 ? seg.value / total : 0;
          const color = palette[i % palette.length];
          const isHover = hoverIdx === i;
          return (
            <li
              key={i}
              className={`an-share-legend-item${isHover ? " is-hover" : ""}`}
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
            >
              <span className="an-share-legend-swatch" style={{ background: color }} />
              <span className="an-share-legend-label">{seg.label}</span>
              <span className="an-share-legend-pct" style={{ color }}>
                {(share * 100).toFixed(1)}%
              </span>
              <span className="an-share-legend-val">{formatNumber(seg.value)}</span>
            </li>
          );
        })}
      </ul>
      {tile.note ? <p className="an-tile-note">{tile.note}</p> : null}
      {footer}
    </article>
  );
}

function RankedBarsCard({ tile, accent, footer }: { tile: RankedBarsTile; accent: string; footer?: ReactNode }) {
  const items = [...tile.items].sort((a, b) => b.value - a.value);
  const max = Math.max(...items.map((i) => i.value), 1);
  const total = items.reduce((a, i) => a + i.value, 0);
  const unit = tile.unit ?? "";
  return (
    <article className="an-tile an-tile-ranked" style={{ ["--an-accent" as string]: accent }}>
      <div className="an-tile-accent" aria-hidden="true" />
      <header className="an-tile-head">
        <h3 className="an-tile-name">
          {tile.url ? (
            <a href={tile.url} target="_blank" rel="noopener">{tile.name}</a>
          ) : (
            tile.name
          )}
        </h3>
        {tile.description ? <p className="an-tile-desc">{tile.description}</p> : null}
      </header>
      <ol className="an-ranked-list">
        {items.map((it, i) => {
          const share = total > 0 ? it.value / total : 0;
          const width = (it.value / max) * 100;
          return (
            <li key={i} className="an-ranked-row">
              <div className="an-ranked-label">
                <span className="an-ranked-rank">{i + 1}</span>
                <span className="an-ranked-name" title={it.label}>{it.label}</span>
              </div>
              <div className="an-ranked-bar-track">
                <div
                  className="an-ranked-bar-fill"
                  style={{
                    width: `${width}%`,
                    background: `linear-gradient(90deg, ${accent}, color-mix(in srgb, ${accent} 65%, white))`,
                  }}
                />
              </div>
              <div className="an-ranked-value">
                <strong>{formatNumber(it.value)}</strong>
                {unit ? <span className="an-ranked-unit"> {unit}</span> : null}
                {total > 0 ? (
                  <span className="an-ranked-pct"> · {(share * 100).toFixed(1)}%</span>
                ) : null}
                {it.sub ? <span className="an-ranked-sub"> · {it.sub}</span> : null}
              </div>
            </li>
          );
        })}
      </ol>
      {tile.note ? <p className="an-tile-note">{tile.note}</p> : null}
      {footer}
    </article>
  );
}

// ---- Scorecard: the "state of the app" summary row ----

function Sparkline({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return null;
  const W = 200;
  const H = 34;
  const P = 3;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const x = (i: number) => P + (i * (W - 2 * P)) / (values.length - 1);
  const y = (v: number) => (max === min ? H / 2 : H - P - ((v - min) / (max - min)) * (H - 2 * P));
  const d = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  return (
    <svg className="an-kpi-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={d} fill="none" stroke={color} strokeWidth="1.5" />
    </svg>
  );
}

type Kpi = {
  key: string;
  label: string;
  value: string;
  sub?: string;
  delta?: Change;
  spark?: number[];
  hero?: boolean;
};

// Pull the five "is the app healthy?" numbers out of whatever tiles exist.
// Every KPI is optional — a dashboard missing a metric just shows fewer.
function buildScorecard(sections: Section[]): Kpi[] {
  const kpis: Kpi[] = [];
  const ns = findNorthStar(sections);
  if (ns) {
    const full = ns.series.filter((p) => !p.partial);
    const last7 = full.slice(-7).map((p) => p.value);
    kpis.push({
      key: "northstar",
      label: ns.name,
      hero: true,
      value: formatNumber(Math.round(mean(last7))),
      sub: "per day · 7-day avg",
      spark: full.map((p) => p.value),
    });
  }
  const mau = findTileByName<BoldNumberTile>(sections, "bold_number", /^mau$/i);
  if (mau)
    kpis.push({
      key: "mau",
      label: "MAU",
      value: formatNumber(mau.current),
      delta: percentChange(mau.current, mau.previous, mau.unit),
    });
  const dau = findTileByName<BoldNumberTile>(sections, "bold_number", /^dau$/i);
  if (dau && mau && mau.current > 0)
    kpis.push({
      key: "stickiness",
      label: "Stickiness",
      value: `${((dau.current / mau.current) * 100).toFixed(1)}%`,
      sub: "DAU / MAU",
    });
  const fill = findTileByName<FunnelTile>(sections, "funnel", /fill rate/i);
  if (fill) {
    const f = fill.steps[0]?.count ?? 0;
    const l = fill.steps[fill.steps.length - 1]?.count ?? 0;
    kpis.push({
      key: "fill",
      label: fill.name,
      value: `${Math.round(f > 0 ? (l / f) * 100 : 0)}%`,
      sub: `${formatNumber(l)} of ${formatNumber(f)}`,
    });
  }
  return kpis;
}

function Scorecard({ kpis, accent }: { kpis: Kpi[]; accent: string }) {
  if (kpis.length === 0) return null;
  return (
    <div className="an-scorecard">
      {kpis.map((k) => {
        const cls = k.delta
          ? k.delta.sign === 1
            ? "is-up"
            : k.delta.sign === -1
              ? "is-down"
              : "is-flat"
          : "is-flat";
        const arrow = k.delta ? (k.delta.sign === 1 ? "▲" : k.delta.sign === -1 ? "▼" : "→") : "";
        const pctStr = k.delta ? k.delta.label : "";
        return (
          <div
            key={k.key}
            className={`an-kpi${k.hero ? " is-hero" : ""}`}
            style={{ ["--an-accent" as string]: accent }}
          >
            <span className="an-kpi-label">{k.label}</span>
            <span className="an-kpi-value">{k.value}</span>
            {k.delta ? (
              <span className={`an-kpi-delta ${cls}`}>
                {arrow} {pctStr}
              </span>
            ) : k.sub ? (
              <span className="an-kpi-delta is-flat">{k.sub}</span>
            ) : null}
            {k.spark ? <Sparkline values={k.spark} color={accent} /> : null}
          </div>
        );
      })}
    </div>
  );
}

// Direction of a tile's current movement, used to pick the playbook branch.
// Only bold-number tiles have a clean period-over-period delta; everything
// else is "none" and falls back to the watch list.
function tileDirection(tile: Tile): "up" | "down" | "none" {
  if (tile.type === "bold_number" && tile.previous !== null) {
    if (tile.current > tile.previous) return "up";
    if (tile.current < tile.previous) return "down";
  }
  return "none";
}

// "DAU is up 71.7%" / "Files Sent is up (new)" — labels the active branch.
function playbookNote(tile: Tile): string | undefined {
  if (tile.type !== "bold_number") return undefined;
  const { sign, pct, label } = percentChange(tile.current, tile.previous, tile.unit);
  if (sign === 0) return undefined;
  const dir = sign === 1 ? "up" : "down";
  const amt = pct === null && label === "new" ? "(new)" : label;
  return `${tile.name} is ${dir} ${amt}`;
}

function TilePlaybook({
  playbook,
  direction,
  note,
}: {
  playbook?: Playbook;
  direction: "up" | "down" | "none";
  note?: string;
}) {
  if (!playbook) return null;
  const bullets =
    direction === "up"
      ? playbook.rising ?? playbook.watch
      : direction === "down"
        ? playbook.falling ?? playbook.watch
        : playbook.watch ?? playbook.rising;
  if (!bullets || bullets.length === 0) return null;
  return (
    <details className="an-playbook">
      <summary className="an-playbook-summary">
        <span className="an-playbook-title">PM playbook</span>
        {note ? <span className="an-playbook-note">{note}</span> : null}
      </summary>
      <ul className="an-playbook-list">
        {bullets.map((b, i) => (
          <li key={i}>{b}</li>
        ))}
      </ul>
    </details>
  );
}

function renderTile(tile: Tile, idx: number, accent: string, opts?: { rollingAverage?: boolean }) {
  const footer = (
    <TilePlaybook
      playbook={tile.playbook}
      direction={tileDirection(tile)}
      note={playbookNote(tile)}
    />
  );
  switch (tile.type) {
    case "bold_number":
      return <BoldNumberCard key={idx} tile={tile} accent={accent} footer={footer} />;
    case "line":
      return (
        <LineCard
          key={idx}
          tile={tile}
          accent={accent}
          footer={footer}
          rollingAverage={opts?.rollingAverage}
        />
      );
    case "stickiness":
      return <StickinessCard key={idx} tile={tile} accent={accent} footer={footer} />;
    case "bars":
      return <BarsCard key={idx} tile={tile} accent={accent} footer={footer} />;
    case "funnel":
      return <FunnelCard key={idx} tile={tile} accent={accent} footer={footer} />;
    case "share":
      return <ShareCard key={idx} tile={tile} accent={accent} footer={footer} />;
    case "ranked_bars":
      return <RankedBarsCard key={idx} tile={tile} accent={accent} footer={footer} />;
    default:
      return null;
  }
}

// "Needs attention this period" — auto-ranks the biggest movers among tiles
// that have a real period-over-period delta (bold numbers). Funnels/trends/
// breakdowns have no prior period and are excluded so the panel never invents
// movement. Shows up to 3 movers with |Δ| ≥ 10% (from-zero "new" movers get a
// fixed mid rank so they surface without dominating a big percentage swing).
export function NeedsAttentionPanel({
  sections,
  className,
  dashboardHref,
}: {
  sections: Section[];
  className?: string;
  dashboardHref?: string;
}) {
  const NEW_RANK = 50;
  const THRESHOLD = 10;
  const movers = sections
    .flatMap((s) => s.tiles)
    .filter((t): t is Extract<Tile, { type: "bold_number" }> => t.type === "bold_number")
    .map((t) => {
      const { sign, pct, label } = percentChange(t.current, t.previous, t.unit);
      // Tiles whose earlier value is too small for a percentage are not ranked.
      const isNew = label === "new";
      const action = (sign === 1 ? t.playbook?.rising : t.playbook?.falling)?.[0];
      return {
        name: t.name,
        sign,
        pct,
        isNew,
        label,
        periodLabel: t.period_label,
        action,
        rank: isNew ? NEW_RANK : pct ?? 0,
      };
    })
    .filter((m) => m.sign !== 0 && (m.isNew || (m.pct ?? 0) >= THRESHOLD))
    .sort((a, b) => b.rank - a.rank)
    .slice(0, 3);
  // The comparison window is shared context, not a per-row fact, so it moves
  // to a single footer line where it stays aligned regardless of delta width.
  const periodLabels = [...new Set(movers.map((m) => m.periodLabel).filter(Boolean))];

  return (
    <section className={"an-attention" + (className ? ` ${className}` : "")}>
      <h2 className="an-attention-title">
        <span className="an-attention-icon" aria-hidden="true">⚠</span>
        Needs attention this period
        {dashboardHref ? (
          <Link
            to={dashboardHref}
            className="an-attention-open"
            title="Open Analytics"
            aria-label="Open Analytics dashboard"
          >
            <span className="icon icon-sm" aria-hidden="true">monitoring</span>
          </Link>
        ) : null}
      </h2>
      {movers.length === 0 ? (
        <p className="an-attention-empty">Metrics are steady. Nothing flagged this period.</p>
      ) : (
        <>
          <ol className="an-attention-list">
            {movers.map((m, i) => {
              const up = m.sign === 1;
              const delta = m.isNew ? "new" : `${up ? "↑" : "↓"} ${m.label}`;
              return (
                <li key={i} className="an-attention-row">
                  <span className="an-attention-rank">{i + 1}</span>
                  <span className="an-attention-metric">{m.name}</span>
                  <span className={`an-attention-delta ${up ? "is-up" : "is-down"}`}>{delta}</span>
                  <span className="an-attention-arrow" aria-hidden="true">→</span>
                  <span className="an-attention-action">{m.action ?? "Review this metric"}</span>
                </li>
              );
            })}
          </ol>
          {periodLabels.length > 0 ? (
            <p className="an-attention-period">{periodLabels.join(" · ")}</p>
          ) : null}
        </>
      )}
    </section>
  );
}

// Home's analytics card: the dashboard's state-of-the-app numbers. The movers
// that need attention sit beside Today (see HomeView).
export function HomeAnalyticsPanel({ data }: { data: DashboardData }) {
  const kpis = buildScorecard(data.sections);
  const accent = accentFor(data.sections[0] ?? { heading: "", tiles: [] }, 0).hex;
  const slug = data.dashboard.slug;
  return (
    <section className="home-analytics">
      <header className="home-analytics-head">
        <h2 className="home-activity-title">{data.dashboard.title}</h2>
        <span className="home-analytics-meta">
          {data.dashboard.window ? `${data.dashboard.window} · ` : ""}updated{" "}
          {daysAgo(data.refreshed.slice(0, 10), new Date())}
        </span>
        <Link to={`/analytics/${encodeURIComponent(slug)}`} className="home-analytics-open">
          Open dashboard
        </Link>
      </header>
      <Scorecard kpis={kpis} accent={accent} />
    </section>
  );
}

export type { DashboardData };

export function AnalyticsView() {
  const { slug: routeSlug } = useParams<{ slug: string }>();
  const profile = useProfile();
  const demo = profile?.demo ?? false;
  const [list, setList] = useState<DashboardListEntry[]>([]);
  const [listLoaded, setListLoaded] = useState(false);
  const activeSlug = routeSlug ?? list[0]?.slug ?? "";
  const activeEntry = list.find((d) => d.slug === activeSlug);
  const toolName = profile?.analytics?.tool ? displayToolName(profile.analytics.tool) : "your analytics tool";
  const toolUrl = profile?.analytics?.dashboards.find((d) => d.slug === activeSlug)?.url;
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshState, setRefreshState] = useState<RefreshState>({ status: "idle" });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/analytics")
      .then((r) => r.json())
      .then((d: { dashboards: DashboardListEntry[] }) => {
        if (!cancelled) {
          setList(d.dashboards ?? []);
          setListLoaded(true);
        }
      })
      .catch(() => {
        if (!cancelled) setListLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setData(null);
    if (!activeSlug || !listLoaded || activeEntry?.has_snapshot === false) return;
    fetch(`/api/analytics/${encodeURIComponent(activeSlug)}`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((d: DashboardData) => {
        if (!cancelled) setData(d);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [activeSlug, reloadKey, listLoaded, activeEntry?.has_snapshot]);

  // Reset refresh state and pick up any in-flight run when switching dashboards.
  useEffect(() => {
    setRefreshState({ status: "idle" });
    // No dashboard picked yet (the list is still loading): nothing to ask for.
    if (!activeSlug) return;
    let cancelled = false;
    fetch(`/api/analytics/${encodeURIComponent(activeSlug)}/refresh-status`)
      .then((r) => r.json())
      .then((d: { state: RefreshState }) => {
        if (!cancelled && d.state) setRefreshState(d.state);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeSlug]);

  // While a refresh runs, poll status; reload the data once it succeeds.
  useEffect(() => {
    if (refreshState.status !== "running") return;
    let cancelled = false;
    const interval = setInterval(() => {
      fetch(`/api/analytics/${encodeURIComponent(activeSlug)}/refresh-status`)
        .then((r) => r.json())
        .then((d: { state: RefreshState }) => {
          if (cancelled || !d.state) return;
          setRefreshState(d.state);
          if (d.state.status === "success") {
            void fetch("/api/analytics")
              .then((r) => r.json())
              .then((l: { dashboards: DashboardListEntry[] }) => {
                setList(l.dashboards ?? []);
                setReloadKey((k) => k + 1);
              })
              .catch(() => setReloadKey((k) => k + 1));
          }
        })
        .catch(() => {});
    }, 3000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [refreshState.status, activeSlug]);

  async function triggerRefresh() {
    if (demo) return;
    setRefreshState({ status: "running", startedAt: new Date().toISOString() });
    try {
      const r = await fetch(
        `/api/analytics/${encodeURIComponent(activeSlug)}/refresh`,
        { method: "POST" },
      );
      const j = (await r.json()) as { state?: RefreshState; error?: string };
      if (j.state) setRefreshState(j.state);
      else setRefreshState({ status: "error", error: j.error ?? `HTTP ${r.status}` });
    } catch (e) {
      setRefreshState({ status: "error", error: (e as Error).message });
    }
  }

  // A single dashboard needs no tab bar.
  const tabs = useMemo(
    () => list.length <= 1 ? null : (
      <nav className="an-tabs" aria-label="Analytics dashboards">
        {list.map((d) => (
          <NavLink
            key={d.slug}
            to={`/analytics/${encodeURIComponent(d.slug)}`}
            className={({ isActive }) =>
              "an-tab" + (isActive || d.slug === activeSlug ? " is-active" : "")
            }
          >
            {d.title}
          </NavLink>
        ))}
      </nav>
    ),
    [list, activeSlug],
  );

  if (listLoaded && list.length === 0) {
    return (
      <div className="an-view">
        <div className="an-error">
          No dashboards are configured. Add one under integrations.analytics in lapis.yml.
        </div>
      </div>
    );
  }

  if (listLoaded && activeEntry?.has_snapshot === false) {
    const running = refreshState.status === "running";
    return (
      <div className="an-view">
        {tabs}
        <header className="an-hero">
          <div className="an-hero-text">
            <h1 className="an-title">{activeEntry.title}</h1>
            <p className="an-subtitle">No snapshot yet</p>
            <p className="an-subtitle">
              Claude reads the numbers from {toolName} through its Claude Code connector and saves a
              snapshot here. It takes a few minutes.
            </p>
          </div>
          <div className="an-hero-actions">
            <button
              type="button"
              className="an-refresh-btn"
              onClick={() => void triggerRefresh()}
              disabled={demo || running}
              aria-busy={running}
              title={demo ? "Refresh is disabled in demo mode" : undefined}
            >
              {demo ? "Demo data" : running ? "Creating…" : "Create first snapshot"}
            </button>
            {toolUrl ? (
              <a className="an-tool-link" href={toolUrl} target="_blank" rel="noopener">
                Open in {toolName} ↗
              </a>
            ) : null}
            {running ? (
              <span className="an-refresh-meta">Reading {toolName} via Claude · usually 3–5 min</span>
            ) : refreshState.status === "error" ? (
              <span className="an-refresh-meta an-refresh-error">
                Could not create the snapshot
                {refreshState.error ? ` · ${refreshState.error.slice(0, 160)}` : ""}
              </span>
            ) : null}
          </div>
        </header>
      </div>
    );
  }

  if (error) {
    return (
      <div className="an-view">
        {tabs}
        <div className="an-error">Could not load analytics: {error}</div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="an-view">
        {tabs}
        <div className="an-loading">Loading…</div>
      </div>
    );
  }

  const today = new Date();
  const primaryAccent = accentFor(data.sections[0] ?? { heading: "", tiles: [] }, 0).hex;

  // Classify tiles into the new layout. The north-star line and all funnels are
  // relocated into dedicated slots; everything else
  // stays in its section, now collapsible under "Diagnostics".
  const scorecard = buildScorecard(data.sections);
  const northStar = findNorthStar(data.sections);
  const funnelTiles: Tile[] = [];
  for (const s of data.sections)
    for (const t of s.tiles) {
      if (t.type === "funnel") funnelTiles.push(t);
    }
  const specificsTiles = funnelTiles;
  const relocated = new Set<Tile>([...(northStar ? [northStar] : []), ...specificsTiles]);

  return (
    <div className="an-view">
      {tabs}

      <header className="an-hero">
        <div className="an-hero-text">
          <h1 className="an-title">{data.dashboard.title}</h1>
          {data.dashboard.description ? (
            <p className="an-subtitle">{data.dashboard.description}</p>
          ) : null}
          <p className="an-meta">
            {data.dashboard.project ? (
              <span className="an-meta-chip">{data.dashboard.project}</span>
            ) : null}
            {data.dashboard.window ? (
              <span className="an-meta-chip">{data.dashboard.window}</span>
            ) : null}
            <span className="an-meta-refreshed">
              Snapshot from <strong>{data.refreshed}</strong> · {daysAgo(data.refreshed, today)}
            </span>
          </p>
        </div>
        <div className="an-hero-actions">
          <button
            type="button"
            className="an-refresh-btn"
            onClick={() => void triggerRefresh()}
            disabled={demo || refreshState.status === "running"}
            aria-busy={refreshState.status === "running"}
            title={demo ? "Refresh is disabled in demo mode" : undefined}
          >
            {demo ? "Demo data" : refreshState.status === "running" ? "Refreshing…" : "Refresh now"}
          </button>
          {(data.dashboard.url ?? toolUrl) ? (
            <a
              className="an-tool-link"
              href={data.dashboard.url ?? toolUrl}
              target="_blank"
              rel="noopener"
            >
              Open in {toolName} ↗
            </a>
          ) : null}
          {refreshState.status === "running" ? (
            <span className="an-refresh-meta">
              Re-querying {toolName} via Claude · usually 3–5 min
            </span>
          ) : refreshState.status === "success" ? (
            <span className="an-refresh-meta">Refreshed · data updated.</span>
          ) : refreshState.status === "error" ? (
            <span className="an-refresh-meta an-refresh-error">
              Refresh failed
              {refreshState.error ? ` · ${refreshState.error.slice(0, 160)}` : ""} · see _data/analytics/_logs
            </span>
          ) : null}
        </div>
      </header>

      {scorecard.length > 0 ? (
        <section className="an-section">
          <h2 className="an-section-title">
            <span className="an-section-dot" aria-hidden="true" />
            At a glance
          </h2>
          <Scorecard kpis={scorecard} accent={primaryAccent} />
        </section>
      ) : null}

      <section className="an-section an-attention-section">
        <NeedsAttentionPanel sections={data.sections} className="is-home is-embedded" />
      </section>

      {northStar ? (
        <section
          className="an-section"
          style={{ ["--an-section-accent" as string]: primaryAccent }}
        >
          <h2 className="an-section-title">
            <span className="an-section-dot" aria-hidden="true" />
            North star
          </h2>
          <div className="an-tile-grid an-northstar-grid">
            {renderTile(northStar, 0, primaryAccent, { rollingAverage: true })}
          </div>
        </section>
      ) : null}

      {specificsTiles.length > 0 ? (
        <section
          className="an-section"
          style={{ ["--an-section-accent" as string]: primaryAccent }}
        >
          <h2 className="an-section-title">
            <span className="an-section-dot" aria-hidden="true" />
            Specifics
          </h2>
          <div className="an-tile-grid an-specifics-grid">
            {specificsTiles.map((t, ti) => renderTile(t, ti, primaryAccent))}
          </div>
        </section>
      ) : null}

      <section className="an-section an-diag-section">
        <h2 className="an-section-title">
          <span className="an-section-dot" aria-hidden="true" />
          Diagnostics
        </h2>
        {data.sections.map((section, si) => {
          const accent = accentFor(section, si);
          const remaining = section.tiles.filter((t) => !relocated.has(t));
          if (remaining.length === 0) return null;
          const bolds = remaining.filter(
            (t): t is BoldNumberTile & { playbook?: Playbook } => t.type === "bold_number",
          );
          const summary =
            bolds.length > 0
              ? bolds.slice(0, 4).map((t) => `${t.name} ${formatNumber(t.current)}${t.unit ?? ""}`).join(" · ")
              : `${remaining.length} chart${remaining.length > 1 ? "s" : ""}`;
          return (
            <details
              key={si}
              className="an-diag"
              style={{ ["--an-section-accent" as string]: accent.hex }}
            >
              <summary className="an-diag-head">
                <span className="an-diag-chev" aria-hidden="true">▶</span>
                <span className="an-diag-name">{section.heading}</span>
                <span className="an-diag-summary">{summary}</span>
              </summary>
              <div className="an-tile-grid an-diag-grid">
                {remaining.map((t, ti) => renderTile(t, ti, accent.hex))}
              </div>
            </details>
          );
        })}
      </section>

      <footer className="an-foot">
        Data lives at <code>_data/analytics/{data.dashboard.slug}.json</code>.{" "}
        <strong>Refresh now</strong> runs <code>_bin/refresh-analytics.sh</code>, which
        re-queries {toolName} via its Claude Code connector and rewrites this file (~3–5 min);
        authored playbook guidance is preserved across refreshes.
      </footer>
    </div>
  );
}
