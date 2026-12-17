import { useState } from "react";

// "Feedback per quarter": a line with one point per quarter for the last three years, for
// whatever feedback is currently shown (everything, an area or a theme).
// One series, so one colour and no legend; the heading names it.

const QUARTERS = 12;
const W = 720;
const H = 150;
const PAD = { top: 22, right: 8, bottom: 24, left: 8 };

type Bucket = { key: string; label: string; year: number; q: number; count: number };

function buckets(dates: string[]): Bucket[] {
  const now = new Date();
  let year = now.getFullYear();
  let q = Math.floor(now.getMonth() / 3) + 1;
  const list: Bucket[] = [];
  for (let i = 0; i < QUARTERS; i++) {
    list.unshift({ key: `${year}-Q${q}`, label: `Q${q}`, year, q, count: 0 });
    q -= 1;
    if (q === 0) {
      q = 4;
      year -= 1;
    }
  }
  const index = new Map(list.map((b) => [b.key, b]));
  for (const d of dates) {
    const month = Number(d.slice(5, 7));
    const b = index.get(`${d.slice(0, 4)}-Q${Math.floor((month - 1) / 3) + 1}`);
    if (b) b.count += 1;
  }
  return list;
}

export function FeedbackTrend({ dates, title }: { dates: string[]; title: string }) {
  const [hover, setHover] = useState<string | null>(null);
  const data = buckets(dates);
  const max = Math.max(1, ...data.map((b) => b.count));
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const slot = plotW / data.length;
  const base = H - PAD.bottom;
  const pts = data.map((b, i) => ({ x: PAD.left + slot * (i + 0.5), y: base - (b.count / max) * plotH }));
  const peak = data.reduce((a, b) => (b.count > a.count ? b : a), data[0]);
  const last = data[data.length - 1];
  const older = dates.length - data.reduce((n, b) => n + b.count, 0);

  // The headline: the last 12 months against the 12 before.
  const day = (monthsAgo: number) => {
    const d = new Date();
    d.setMonth(d.getMonth() - monthsAgo);
    return d.toISOString().slice(0, 10);
  };
  const yearAgo = day(12);
  const twoYearsAgo = day(24);
  const recent = dates.filter((d) => d >= yearAgo).length;
  const prior = dates.filter((d) => d < yearAgo && d >= twoYearsAgo).length;
  const dir = recent > prior ? "up" : recent < prior ? "down" : "flat";

  return (
    <figure className="fb-trend">
      <figcaption>
        <strong>Feedback per quarter</strong> · {title}
        <span className={`fb-trend-change ${dir}`}>
          {dir === "up" ? "↑ Growing" : dir === "down" ? "↓ Slowing" : "→ Steady"}: {recent} in the last 12 months,{" "}
          {prior} the year before
        </span>
        <span className="fb-trend-note">
          {" "}
          by the date it was created, released feedback included{older > 0 ? `; ${older} older item${older === 1 ? "" : "s"} not shown` : ""}
          . The current quarter is still filling up.
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Feedback per quarter for ${title}`}>
        <line className="fb-trend-axis" x1={PAD.left} x2={W - PAD.right} y1={H - PAD.bottom} y2={H - PAD.bottom} />
        <path className="fb-trend-area" d={`M${pts[0].x},${base} ${pts.map((p) => `L${p.x},${p.y}`).join(" ")} L${pts[pts.length - 1].x},${base} Z`} />
        {/* Solid up to the last full quarter, dashed into the one still filling up. */}
        <polyline className="fb-trend-line" points={pts.slice(0, -1).map((p) => `${p.x},${p.y}`).join(" ")} />
        <polyline className="fb-trend-line current" points={pts.slice(-2).map((p) => `${p.x},${p.y}`).join(" ")} />
        {data.map((b, i) => {
          const { x, y } = pts[i];
          // Label the peak, the latest quarter and whatever is under the pointer.
          const labelled = hover === b.key || (hover === null && (b.key === peak.key || b.key === last.key));
          return (
            <g
              key={b.key}
              className={`fb-trend-point${hover === b.key ? " hover" : ""}${b.key === last.key ? " current" : ""}`}
              onMouseEnter={() => setHover(b.key)}
              onMouseLeave={() => setHover(null)}
            >
              <title>{`${b.label} ${b.year}: ${b.count} feedback item${b.count === 1 ? "" : "s"}`}</title>
              {/* The whole column reacts, not just the dot. */}
              <rect x={PAD.left + slot * i} y={0} width={slot} height={H} fill="transparent" />
              <circle cx={x} cy={y} r={labelled ? 4 : 3} />
              {labelled ? (
                <text className="fb-trend-value" x={x} y={y - 9} textAnchor="middle">
                  {b.count}
                </text>
              ) : null}
              <text className="fb-trend-tick" x={x} y={H - 8} textAnchor="middle">
                {b.q === 1 || i === 0 ? `${b.label} ${String(b.year).slice(2)}` : b.label}
              </text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
