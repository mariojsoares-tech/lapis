import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { NewOpportunityForm } from "./NewOpportunityForm";
import { Chat, ClaudeMark } from "./Chat";
import {
  priorityScore,
  iceTier,
  isMajorInitiative,
  type IceScores,
} from "./Timeline";

type Opportunity = {
  slug: string;
  title: string | null;
  product: string | null;
  roadmap_url: string | null;
  last_activity: number;
  ice?: IceScores | null;
  phase?: string | null;
  phase_label?: string | null;
  phases_done?: string[];
  phase_summaries?: Record<string, string>;
  discussed?: boolean;
};

// The lifecycle, in order, as shown on each opportunity's page.
const STAGES: { id: string; label: string }[] = [
  { id: "feedback", label: "Feedback" },
  { id: "opportunity", label: "Opportunity" },
  { id: "research", label: "Research" },
  { id: "roadmap", label: "Roadmap" },
  { id: "prototyping", label: "Prototyping" },
  { id: "design", label: "Design" },
  { id: "development", label: "Development" },
  { id: "measurement", label: "Measurement" },
];

type ViewMode = "cards" | "timeline";
const VIEW_MODE_KEY = "lapis.opportunities.view";

function readViewMode(): ViewMode {
  try {
    return window.localStorage.getItem(VIEW_MODE_KEY) === "timeline" ? "timeline" : "cards";
  } catch {
    return "cards";
  }
}

function formatRelative(ms: number): string {
  if (!ms) return "no activity";
  const delta = Date.now() - ms;
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (delta < minute) return "just now";
  if (delta < hour) return `${Math.floor(delta / minute)}m ago`;
  if (delta < day) return `${Math.floor(delta / hour)}h ago`;
  if (delta < 30 * day) return `${Math.floor(delta / day)}d ago`;
  return new Date(ms).toLocaleDateString();
}

function roadmapKey(url: string): string | null {
  const m = url.match(/\/([A-Z][A-Z0-9]+-\d+)(?:[/?#]|$)/i);
  return m ? m[1].toUpperCase() : null;
}

type SortMode = "recent" | "priority";
const SORT_MODE_KEY = "lapis.opportunities.sort";

function readSortMode(): SortMode {
  try {
    return window.localStorage.getItem(SORT_MODE_KEY) === "priority" ? "priority" : "recent";
  } catch {
    return "recent";
  }
}

function scoreOf(o: Opportunity): number | null {
  const ice = o.ice;
  if (!ice || typeof ice.users !== "number" || typeof ice.effort !== "number") return null;
  return priorityScore({ users: ice.users, effort: ice.effort, time: ice.time });
}

export function OpportunitiesView() {
  const navigate = useNavigate();
  const [opportunities, setOpportunities] = useState<Opportunity[] | null>(null);
  const [products, setProducts] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [newOpen, setNewOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [archived, setArchived] = useState<Opportunity[]>([]);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [sortMode, setSortModeState] = useState<SortMode>(readSortMode);
  const [viewMode, setViewModeState] = useState<ViewMode>(readViewMode);
  const setViewMode = (m: ViewMode) => {
    setViewModeState(m);
    try {
      window.localStorage.setItem(VIEW_MODE_KEY, m);
    } catch {
      // Remembering the choice is a convenience; the switch still works.
    }
  };
  const setSortMode = (m: SortMode) => {
    setSortModeState(m);
    try {
      window.localStorage.setItem(SORT_MODE_KEY, m);
    } catch {
      // Remembering the choice is a convenience; sorting still works.
    }
  };

  const loadOpportunities = useCallback(() => {
    fetch("/api/opportunities")
      .then((r) => {
        if (!r.ok) throw new Error(`opportunities HTTP ${r.status}`);
        return r.json();
      })
      .then(setOpportunities)
      .catch((err) => setError((err as Error).message));
    fetch("/api/archive")
      .then((r) => (r.ok ? r.json() : []))
      .then(setArchived)
      .catch(() => {
        // Non-fatal: the archived list just stays empty.
      });
  }, []);

  const restore = useCallback(
    async (slug: string) => {
      try {
        const r = await fetch(`/api/archive/${encodeURIComponent(slug)}/restore`, {
          method: "POST",
        });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        loadOpportunities();
      } catch (err) {
        setError((err as Error).message);
      }
    },
    [loadOpportunities],
  );

  useEffect(() => {
    loadOpportunities();
    fetch("/api/products")
      .then((r) => r.json())
      .then((data: { products: string[] }) => setProducts(data.products))
      .catch(() => {
        // Non-fatal: groups fall back to whatever products the rows carry.
      });
  }, [loadOpportunities]);

  const filtered = useMemo(() => {
    if (!opportunities) return [];
    const q = search.trim().toLowerCase();
    if (!q) return opportunities;
    return opportunities.filter((o) => {
      const haystack = [o.title ?? "", o.slug, o.product ?? "", o.phase_label ?? ""]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [opportunities, search]);

  const grouped = useMemo(() => {
    const order =
      products.length > 0
        ? products
        : ["Passwords", "Files", "Platform", "Mobile", "Desktop", "Browser"];
    const groups = new Map<string, Opportunity[]>();
    for (const p of order) groups.set(p, []);
    groups.set("No product", []);
    for (const o of filtered) {
      const key = o.product && groups.has(o.product) ? o.product : "No product";
      groups.get(key)!.push(o);
    }
    for (const list of groups.values()) {
      list.sort((a, b) => b.last_activity - a.last_activity);
    }
    return groups;
  }, [filtered, products]);

  // rank: a number in the priority list, null for unscored ones there,
  // undefined in the product view (where the product is the group heading).
  const renderCard = (o: Opportunity, rank?: number | null) => {
    const ice = o.ice ?? null;
    const scorable =
      ice &&
      typeof ice.users === "number" &&
      typeof ice.effort === "number";
    const score = scorable
      ? priorityScore({
          users: ice.users as number,
          effort: ice.effort as number,
          time: ice.time,
        })
      : null;
    const major =
      ice &&
      typeof ice.business === "number" &&
      typeof ice.effort === "number" &&
      isMajorInitiative({
        business: ice.business,
        effort: ice.effort,
      });
    const afKey = o.roadmap_url ? roadmapKey(o.roadmap_url) : null;
    return (
      <button
        key={o.slug}
        type="button"
        className="ovw-card"
        onClick={() => navigate(`/product/${encodeURIComponent(o.slug)}`)}
      >
        <div className="ovw-card-head">
        </div>
        <div className="ovw-card-title">
          {rank != null ? <span className="ovw-rank">{rank}</span> : null}
          {o.title ?? o.slug}
        </div>
        <div className="ovw-card-foot">
          <span>
            {rank !== undefined && o.product ? `${o.product} · ` : ""}
            {o.phase_label ? `${o.phase_label} · ` : ""}
            {afKey ? <span className="ovw-card-key">{afKey}</span> : null}
            {afKey ? " · " : ""}
            {formatRelative(o.last_activity)}
          </span>
          {major ? <span className="ovw-major">Major initiative</span> : null}
        </div>
      </button>
    );
  };

  // Timeline: one row per opportunity across the lifecycle stages. A stage is
  // done when it has content; "now" is the furthest stage with content; an
  // empty stage before it was skipped.
  const renderTimeline = (opps: Opportunity[], ranks?: (number | null)[]) => (
    <div className="ovw-tl" role="table" aria-label="Opportunity stages">
      <div className="ovw-tl-row ovw-tl-head" role="row">
        <span role="columnheader" />
        {STAGES.map((st) => (
          <span key={st.id} role="columnheader" className="ovw-tl-stage-name">
            {st.label}
          </span>
        ))}
      </div>
      {opps.map((o, i) => {
        const done = new Set(o.phases_done ?? []);
        const nowIdx = STAGES.findIndex((st) => st.id === o.phase);
        const rank = ranks?.[i];
        return (
          <button
            key={o.slug}
            type="button"
            role="row"
            className="ovw-tl-row ovw-tl-item"
            onClick={() => navigate(`/product/${encodeURIComponent(o.slug)}`)}
          >
            <span className="ovw-tl-title" role="cell">
              <span className="ovw-tl-name">
                {rank != null ? <span className="ovw-rank">{rank}</span> : null}
                {o.title ?? o.slug}
              </span>
              <span className="ovw-tl-sub">
                {ranks && o.product ? `${o.product} · ` : ""}
                {o.discussed === false ? "Not started" : formatRelative(o.last_activity)}
              </span>
            </span>
            {STAGES.map((st, idx) => {
              const state =
                idx === nowIdx
                  ? "now"
                  : done.has(st.id)
                    ? "done"
                    : idx < nowIdx
                      ? "skipped"
                      : "todo";
              const summary = o.phase_summaries?.[st.id];
              const stateText =
                state === "now"
                  ? "Current stage"
                  : state === "done"
                    ? "Done"
                    : state === "skipped"
                      ? "Skipped"
                      : "Not started";
              return (
                <span
                  key={st.id}
                  role="cell"
                  className={`ovw-tl-cell ovw-tl-${state}${idx < nowIdx ? " ovw-tl-reached" : ""}`}
                  title={`${st.label}: ${stateText}${summary ? `\n${summary}` : ""}`}
                >
                  <span className="ovw-tl-dot" />
                  {state === "now" ? <span className="ovw-tl-now-label">{st.label}</span> : null}
                </span>
              );
            })}
          </button>
        );
      })}
    </div>
  );

  // One list across products, highest priority first; unscored ones last.
  const ranked = useMemo(
    () =>
      [...filtered].sort((a, b) => {
        const sa = scoreOf(a);
        const sb = scoreOf(b);
        if (sa === null || sb === null) return sa === null ? (sb === null ? 0 : 1) : -1;
        return sb - sa || b.last_activity - a.last_activity;
      }),
    [filtered],
  );

  const total = opportunities?.length ?? 0;

  return (
    <div className="ovw-view">
      <div className="ovw-container">
        <header className="ovw-header">
          <div className="ovw-header-left">
            <h1 className="ovw-title">
              Opportunities
              {total > 0 ? <span className="ovw-count">{total}</span> : null}
            </h1>
          </div>
          <div className="ovw-header-right">
            <input
              type="search"
              className="ovw-search"
              placeholder="Search opportunities…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search opportunities"
            />
            <button
              type="button"
              className="tasks-claude-btn"
              onClick={() => setChatOpen(true)}
            >
              <ClaudeMark size={18} />
              Plan roadmap
            </button>
            <button
              type="button"
              className="rail-new ovw-new"
              onClick={() => setNewOpen(true)}
            >
              + New
            </button>
          </div>
        </header>

        {error ? <div className="ovw-error">{error}</div> : null}

        <div className="tasks-groupby ovw-sort" role="tablist" aria-label="Sort opportunities">
          <span>Sort by</span>
          {(["recent", "priority"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={sortMode === m}
              className={`tasks-groupby-btn${sortMode === m ? " active" : ""}`}
              onClick={() => setSortMode(m)}
            >
              {m === "recent" ? "Product, recent first" : "Priority score"}
            </button>
          ))}
          <span className="ovw-view-label">View</span>
          {(["cards", "timeline"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={viewMode === m}
              className={`tasks-groupby-btn${viewMode === m ? " active" : ""}`}
              onClick={() => setViewMode(m)}
            >
              {m === "cards" ? "Cards" : "Timeline"}
            </button>
          ))}
        </div>

        {viewMode === "timeline" ? (
          <div className="ovw-tl-legend" aria-hidden="true">
            {[
              ["now", "Current stage"],
              ["done", "Done"],
              ["skipped", "Skipped"],
              ["todo", "Not started"],
            ].map(([state, label]) => (
              <span key={state} className={`ovw-tl-legend-item ovw-tl-${state}`}>
                <span className="ovw-tl-dot" />
                {label}
              </span>
            ))}
          </div>
        ) : null}

        {newOpen ? (
          <div className="ovw-modal-backdrop" onClick={() => setNewOpen(false)}>
            <div
              className="ovw-modal"
              role="dialog"
              aria-label="New opportunity"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="ovw-modal-head">
                <span>New opportunity</span>
                <button
                  type="button"
                  className="ovw-modal-close"
                  aria-label="Close"
                  onClick={() => setNewOpen(false)}
                >
                  ×
                </button>
              </div>
              <NewOpportunityForm
                products={products}
                onCreated={(slug) => navigate(`/product/${encodeURIComponent(slug)}`)}
                onError={setError}
              />
            </div>
          </div>
        ) : null}

        {opportunities === null && !error ? (
          <div className="ovw-empty"><em>Loading…</em></div>
        ) : total === 0 ? (
          <div className="ovw-empty">
            <em>No opportunities yet. Click "+ New" to start.</em>
          </div>
        ) : filtered.length === 0 ? (
          <div className="ovw-empty">
            <em>No opportunities match "{search.trim()}".</em>
          </div>
        ) : sortMode === "priority" ? (
          <section className="ovw-group">
            {viewMode === "timeline" ? (
              renderTimeline(
                ranked,
                ranked.map((o, i) => (scoreOf(o) === null ? null : i + 1)),
              )
            ) : (
              <div className="ovw-grid">
                {ranked.map((o, i) => renderCard(o, scoreOf(o) === null ? null : i + 1))}
              </div>
            )}
          </section>
        ) : (
          Array.from(grouped.entries()).map(([product, opps]) => {
            if (opps.length === 0) return null;
            return (
              <section key={product} className="ovw-group">
                <h2 className="ovw-group-header">
                  {product}
                  <span className="ovw-group-count">{opps.length}</span>
                </h2>
                {viewMode === "timeline" ? (
                  renderTimeline(opps)
                ) : (
                  <div className="ovw-grid">
                    {opps.map((o) => renderCard(o))}
                  </div>
                )}
              </section>
            );
          })
        )}

        {archived.length > 0 ? (
          <section className="ovw-archive">
            <button
              type="button"
              className="ovw-archive-toggle"
              aria-expanded={archiveOpen}
              onClick={() => setArchiveOpen((v) => !v)}
            >
              {archiveOpen ? "▾" : "▸"} Archived <span className="ovw-group-count">{archived.length}</span>
            </button>
            {archiveOpen ? (
              <ul className="ovw-archive-list">
                {archived.map((o) => (
                  <li key={o.slug} className="ovw-archive-row">
                    <span className="ovw-archive-title">{o.title ?? o.slug}</span>
                    <span className="ovw-archive-meta">
                      {o.product ?? "No product"} · {formatRelative(o.last_activity)}
                    </span>
                    <button
                      type="button"
                      className="rail-new"
                      onClick={() => restore(o.slug)}
                    >
                      Restore
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ) : null}
      </div>
      {chatOpen ? (
        <>
          <div className="tasks-backdrop" onClick={() => setChatOpen(false)} />
          <aside className="tasks-drawer tasks-chat-drawer roadmap-chat-drawer pane pane-claude">
            <div className="pane-header">
              <span className="pane-header-title chat-header-title">
                Roadmap with Claude
              </span>
              <button
                type="button"
                className="tasks-drawer-close tasks-drawer-close-inline"
                onClick={() => setChatOpen(false)}
                aria-label="Close chat"
              >✕</button>
            </div>
            <Chat scope={{ kind: "roadmap" }} />
          </aside>
        </>
      ) : null}
    </div>
  );
}
