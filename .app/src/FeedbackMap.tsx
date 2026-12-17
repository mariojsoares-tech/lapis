// The Feedback map: a mind map with "Feedback" in the middle, the areas to
// its left and right, and each area's themes stacked beside it. A bubble's
// size shows how much feedback it holds (for the current search and filters).
// Clicking an area or a theme narrows the list below; clicking it again, or
// the middle, clears it.

export type MapArea = {
  id: string;
  name: string;
  themes: { id: string; name: string; description: string }[];
};

type Props = {
  areas: MapArea[];
  // Theme id → number of feedback items in the current selection.
  counts: Record<string, number>;
  // Theme id → how many of those were decided against ("Not planned").
  notPlanned: Record<string, number>;
  // Theme id → feedback created in the last 12 months and in the 12 before.
  trend: Record<string, { recent: number; prior: number }>;
  total: number;
  selectedArea: string | null;
  selectedTheme: string | null;
  onSelect: (pick: { area: string | null; theme: string | null }) => void;
};

const W = 1160;
const CX = W / 2;
const ROW = 27; // height of one theme row
const GROUP_GAP = 18; // space between two areas on the same side
const MIN_GROUP = 62; // an area with one theme still needs room for its name
const PAD = 26;
const AREA_X = 178; // distance of area bubbles from the middle
const THEME_X = 330; // distance of theme bubbles from the middle

type Side = 1 | -1;

// The brown part of a bubble: a pie slice as large as the not-planned share,
// starting at the top. Nothing for 0, a full circle for everything.
function Slice({ cx, cy, r, share }: { cx: number; cy: number; r: number; share: number }) {
  if (share <= 0) return null;
  if (share >= 0.999) return <circle className="fb-map-slice" cx={cx} cy={cy} r={r} />;
  const end = -Math.PI / 2 + share * Math.PI * 2;
  const x = cx + Math.cos(end) * r;
  const y = cy + Math.sin(end) * r;
  return (
    <path
      className="fb-map-slice"
      d={`M${cx},${cy} L${cx},${cy - r} A${r},${r} 0 ${share > 0.5 ? 1 : 0} 1 ${x},${y} Z`}
    />
  );
}

// A theme counts as growing or fading only on a clear difference: at least
// three items and half as much again, one year against the year before.
function direction(t: { recent: number; prior: number } | undefined): "up" | "down" | null {
  if (!t) return null;
  if (t.recent >= t.prior + 3 && t.recent >= t.prior * 1.5) return "up";
  if (t.prior >= t.recent + 3 && t.prior >= t.recent * 1.5) return "down";
  return null;
}

export function FeedbackMap({ areas, counts, notPlanned, trend, total, selectedArea, selectedTheme, onSelect }: Props) {
  const areaCount = (a: MapArea) => a.themes.reduce((n, t) => n + (counts[t.id] ?? 0), 0);
  const areaNotPlanned = (a: MapArea) => a.themes.reduce((n, t) => n + (notPlanned[t.id] ?? 0), 0);
  const maxTheme = Math.max(1, ...areas.flatMap((a) => a.themes.map((t) => counts[t.id] ?? 0)));
  const maxArea = Math.max(1, ...areas.map(areaCount));
  const groupHeight = (a: MapArea) => Math.max(a.themes.length * ROW, MIN_GROUP);

  // Fill the right side until it holds about half the rows, the rest go left.
  const allRows = areas.reduce((n, a) => n + groupHeight(a), 0);
  const sides: { side: Side; list: MapArea[] }[] = [
    { side: 1, list: [] },
    { side: -1, list: [] },
  ];
  let used = 0;
  for (const a of areas) {
    const right = used + groupHeight(a) / 2 <= allRows / 2;
    (right ? sides[0] : sides[1]).list.push(a);
    used += groupHeight(a);
  }
  const sideHeight = (list: MapArea[]) =>
    list.reduce((n, a) => n + groupHeight(a), 0) + Math.max(0, list.length - 1) * GROUP_GAP;
  const H = Math.max(sideHeight(sides[0].list), sideHeight(sides[1].list), 240) + PAD * 2;
  const CY = H / 2;

  const laid = sides.flatMap(({ side, list }) => {
    let y = (H - sideHeight(list)) / 2;
    return list.map((area) => {
      const height = groupHeight(area);
      const top = y + (height - area.themes.length * ROW) / 2;
      const placed = {
        area,
        side,
        count: areaCount(area),
        off: areaNotPlanned(area),
        ax: CX + side * AREA_X,
        ay: y + height / 2,
        themes: area.themes.map((theme, i) => ({
          theme,
          count: counts[theme.id] ?? 0,
          off: notPlanned[theme.id] ?? 0,
          tx: CX + side * THEME_X,
          ty: top + ROW * (i + 0.5),
        })),
      };
      y += height + GROUP_GAP;
      return placed;
    });
  });

  const anySelected = selectedArea !== null || selectedTheme !== null;
  const curve = (x1: number, y1: number, x2: number, y2: number) => {
    const mx = (x1 + x2) / 2;
    return `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
  };
  const press = (fn: () => void) => (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fn();
    }
  };

  return (
    <div className="fb-map-wrap">
      <svg className="fb-map" viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Feedback by area and theme">
        {/* Connecting lines first, so the bubbles sit on top. */}
        {laid.map(({ area, ax, ay, themes }) => {
          const dim = anySelected && selectedArea !== area.id && !themes.some((t) => t.theme.id === selectedTheme);
          return (
            <g key={`l-${area.id}`} className={`fb-map-links${dim ? " dim" : ""}`}>
              <path d={curve(CX, CY, ax, ay)} />
              {themes.map(({ theme, tx, ty }) => (
                <path key={theme.id} d={curve(ax, ay, tx, ty)} />
              ))}
            </g>
          );
        })}

        {laid.map(({ area, side, count, off: areaOff, ax, ay, themes }) => {
          const areaActive = selectedArea === area.id || themes.some((t) => t.theme.id === selectedTheme);
          const areaR = 15 + 13 * Math.sqrt(count / maxArea);
          const pickArea = () =>
            onSelect(selectedArea === area.id ? { area: null, theme: null } : { area: area.id, theme: null });
          return (
            <g key={area.id} className={anySelected && !areaActive ? "dim" : undefined}>
              {themes.map(({ theme, count: n, off, tx, ty }) => {
                const r = 3 + 9 * Math.sqrt(n / maxTheme);
                const active = selectedTheme === theme.id;
                const themeDim = selectedTheme !== null && !active && areaActive;
                const pickTheme = () => onSelect(active ? { area: null, theme: null } : { area: null, theme: theme.id });
                const dir = direction(trend[theme.id]);
                const t = trend[theme.id] ?? { recent: 0, prior: 0 };
                return (
                  <g
                    key={theme.id}
                    className={`fb-map-node fb-map-theme${active ? " active" : ""}${themeDim ? " dim" : ""}${n === 0 ? " empty" : ""}`}
                    role="button"
                    tabIndex={0}
                    aria-pressed={active}
                    aria-label={`${theme.name}: ${n} feedback items, ${off} not planned`}
                    onClick={pickTheme}
                    onKeyDown={press(pickTheme)}
                  >
                    <title>{`${theme.name} (${n}${off > 0 ? `, ${off} not planned` : ""})\n${t.recent} in the last 12 months, ${t.prior} in the 12 before\n${theme.description}`}</title>
                    {/* A wide invisible strip, so the whole row is easy to hit. */}
                    <rect
                      x={side === 1 ? tx - 14 : tx - 236}
                      y={ty - ROW / 2}
                      width={250}
                      height={ROW}
                      fill="transparent"
                    />
                    <circle cx={tx} cy={ty} r={r} />
                    <Slice cx={tx} cy={ty} r={r} share={n > 0 ? off / n : 0} />
                    <text x={tx + side * 18} y={ty} textAnchor={side === 1 ? "start" : "end"} dominantBaseline="central">
                      {theme.name} <tspan className="fb-map-count">{n}</tspan>
                      {off > 0 ? <tspan className="fb-map-off"> · {off}</tspan> : null}
                      {dir ? <tspan className="fb-map-trend"> {dir === "up" ? "↑" : "↓"}</tspan> : null}
                    </text>
                  </g>
                );
              })}
              <g
                className={`fb-map-node fb-map-area${selectedArea === area.id ? " active" : ""}`}
                role="button"
                tabIndex={0}
                aria-pressed={selectedArea === area.id}
                aria-label={`${area.name}: ${count} feedback items`}
                onClick={pickArea}
                onKeyDown={press(pickArea)}
              >
                <title>{`${area.name} (${count}${areaOff > 0 ? `, ${areaOff} not planned` : ""})`}</title>
                <circle cx={ax} cy={ay} r={areaR} />
                <Slice cx={ax} cy={ay} r={areaR} share={count > 0 ? areaOff / count : 0} />
                <text x={ax} y={ay} textAnchor="middle" dominantBaseline="central" className="fb-map-area-count">
                  {count}
                </text>
                <text x={ax} y={ay - areaR - 7} textAnchor="middle" className="fb-map-area-name">
                  {area.name}
                </text>
              </g>
            </g>
          );
        })}

        <g
          className="fb-map-node fb-map-center"
          role="button"
          tabIndex={0}
          aria-label="Show all feedback"
          onClick={() => onSelect({ area: null, theme: null })}
          onKeyDown={press(() => onSelect({ area: null, theme: null }))}
        >
          <circle cx={CX} cy={CY} r={44} />
          <text x={CX} y={CY - 7} textAnchor="middle" dominantBaseline="central" className="fb-map-center-count">
            {total}
          </text>
          <text x={CX} y={CY + 14} textAnchor="middle" dominantBaseline="central" className="fb-map-center-label">
            Feedback
          </text>
        </g>
      </svg>
    </div>
  );
}
