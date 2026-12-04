import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { PHASE_NEXT_STEP, commandByName, type SlashCommand } from "./commands";

// Home: the opportunities touched most recently, each with its suggested
// next step, so the day starts from "what do I do next" rather than a list.

const HOW_MANY = 3;

type Opportunity = {
  slug: string;
  title: string | null;
  product: string | null;
  last_activity: number;
  phase_label?: string | null;
};

type Row = Opportunity & { next: SlashCommand | null };

type TimelineResponse = {
  items: { phase: string }[];
  phase_status: Record<string, { locked: boolean }>;
};

async function nextStepFor(slug: string): Promise<SlashCommand | null> {
  const r = await fetch(`/api/opportunities/${encodeURIComponent(slug)}/timeline`);
  if (!r.ok) return null;
  const data = (await r.json()) as TimelineResponse;
  const filled = new Set(data.items.map((i) => i.phase));
  const step = PHASE_NEXT_STEP.find(
    (n) => !filled.has(n.phase) && !data.phase_status?.[n.phase]?.locked,
  );
  return step ? commandByName(step.command) ?? null : null;
}

function formatRelative(ms: number): string {
  const day = 86_400_000;
  const delta = Date.now() - ms;
  if (delta < 3_600_000) return "just now";
  if (delta < day) return `${Math.floor(delta / 3_600_000)}h ago`;
  if (delta < 2 * day) return "yesterday";
  return `${Math.floor(delta / day)} days ago`;
}

export function PickUpPanel() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<Row[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const r = await fetch("/api/opportunities");
      const opps = (r.ok ? await r.json() : []) as Opportunity[];
      const recent = [...opps]
        .sort((a, b) => b.last_activity - a.last_activity)
        .slice(0, HOW_MANY);
      const withNext = await Promise.all(
        recent.map(async (o) => ({ ...o, next: await nextStepFor(o.slug).catch(() => null) })),
      );
      if (!cancelled) setRows(withNext);
    })().catch(() => {
      if (!cancelled) setRows([]);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (rows !== null && rows.length === 0) return null;

  return (
    <section className="home-pickup">
      <h2 className="home-activity-title">Pick up where you left off</h2>
      {rows === null ? (
        <div className="home-activity-loading">loading…</div>
      ) : (
        <div className="home-pickup-grid">
          {rows.map((o) => (
            <div key={o.slug} className="home-pickup-card">
              <Link to={`/product/${encodeURIComponent(o.slug)}`} className="home-pickup-title">
                {o.title ?? o.slug}
              </Link>
              <div className="home-pickup-meta">
                {[o.product, o.phase_label, formatRelative(o.last_activity)]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
              {o.next ? (
                <button
                  type="button"
                  className="home-pickup-next"
                  title={o.next.description}
                  onClick={() =>
                    navigate(
                      `/product/${encodeURIComponent(o.slug)}?next=${encodeURIComponent(o.next!.name)}`,
                    )
                  }
                >
                  {o.next.label}
                </button>
              ) : (
                <Link to={`/product/${encodeURIComponent(o.slug)}`} className="home-pickup-open">
                  Open
                </Link>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
