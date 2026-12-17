import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { FeedbackMap, type MapArea } from "./FeedbackMap";
import { Chat, ClaudeMark } from "./Chat";
import { FeedbackTrend } from "./FeedbackTrend";

// The Feedback page: a local, searchable copy of what is in the feedback tool
// named in lapis.yml. Refresh reads it (everything the first time, later only
// what changed). Nothing is ever written to the tool.

type FeedbackItem = {
  id: string;
  title: string;
  text: string;
  status: string;
  created: string;
  updated: string;
  segments: string[];
  products: string[];
  platforms: string[];
  category: string;
  type: string;
  url: string;
  opportunities: { slug: string; title: string }[];
  // Theme id from the grouping, or null while the item is not sorted yet.
  theme: string | null;
};

type RunState = { running: boolean; done: number; total: number; error: string | null };

type FeedbackData = {
  // Name of the connected tool, or null when none is configured.
  tool: string | null;
  synced: string | null;
  items: FeedbackItem[];
  run: RunState;
  areas: MapArea[];
  themesBuilt: string | null;
  themeRun: RunState;
};

const VIEW_KEY = "lapis.feedback.view";
const CLOSED_KEY = "lapis.feedback.showClosed";
const CHAT_KEY = "lapis.feedback.chatOpen";

// Feedback that is done with. Hidden unless asked for.
const isClosed = (status: string) => /^(released|shipped|done|closed|completed)$/i.test(status);
// Decided against: stays visible, marked in brown.
const isNotPlanned = (status: string) => /^(not planned|declined|rejected|won'?t (do|fix))$/i.test(status);

// How many rows to draw at once; "Show more" adds another page.
const PAGE = 60;

function counts(items: FeedbackItem[], pick: (it: FeedbackItem) => string[]): [string, number][] {
  const map = new Map<string, number>();
  for (const it of items) for (const v of pick(it)) map.set(v, (map.get(v) ?? 0) + 1);
  return [...map.entries()].sort((a, b) => b[1] - a[1]);
}

const DISMISSED_KEY = "lapis.feedback.dismissedError";

export function FeedbackView() {
  const [data, setData] = useState<FeedbackData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [product, setProduct] = useState("");
  const [segment, setSegment] = useState("");
  const [status, setStatus] = useState("");
  const [linked, setLinked] = useState<"" | "yes" | "no">("");
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const [view, setView] = useState<"list" | "map">(() => {
    try {
      return window.localStorage.getItem(VIEW_KEY) === "map" ? "map" : "list";
    } catch {
      return "list";
    }
  });
  const [dismissed, setDismissed] = useState<string | null>(() => {
    try {
      return localStorage.getItem(DISMISSED_KEY);
    } catch {
      return null;
    }
  });
  useEffect(() => {
    if (!data || data.run.error || data.themeRun.error) return;
    setDismissed(null);
    try {
      localStorage.removeItem(DISMISSED_KEY);
    } catch {
      /* nothing stored */
    }
  }, [data]);
  const [area, setArea] = useState<string | null>(null);
  const [theme, setTheme] = useState<string | null>(null);
  const [showClosed, setShowClosed] = useState(() => {
    try {
      return window.localStorage.getItem(CLOSED_KEY) === "1";
    } catch {
      return false;
    }
  });
  const toggleClosed = (v: boolean) => {
    setShowClosed(v);
    try {
      window.localStorage.setItem(CLOSED_KEY, v ? "1" : "0");
    } catch {
      // The choice just won't be remembered.
    }
  };

  // The Claude chat about the feedback, in a panel on the right.
  const [chatOpen, setChatOpen] = useState(() => {
    try {
      return window.localStorage.getItem(CHAT_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [chatVersion, setChatVersion] = useState(0);
  const toggleChat = (open: boolean) => {
    setChatOpen(open);
    try {
      window.localStorage.setItem(CHAT_KEY, open ? "1" : "0");
    } catch {
      // The choice just won't be remembered.
    }
  };
  const clearChat = async () => {
    if (!window.confirm("Clear the conversation with Claude about the feedback?")) return;
    await fetch("/api/feedback/chat-history", { method: "DELETE" });
    setChatVersion((v) => v + 1);
  };

  const switchView = (v: "list" | "map") => {
    setView(v);
    try {
      window.localStorage.setItem(VIEW_KEY, v);
    } catch {
      // The choice just won't be remembered.
    }
  };

  const load = useCallback(async () => {
    const r = await fetch("/api/feedback");
    if (r.ok) setData(await r.json());
  }, []);

  useEffect(() => {
    void load().catch(() => undefined);
  }, [load]);

  // While a refresh runs, pick up new batches as they land.
  const running = data?.run.running ?? false;
  const grouping = data?.themeRun.running ?? false;
  useEffect(() => {
    if (!running && !grouping) return;
    const t = window.setInterval(() => void load().catch(() => undefined), 5000);
    return () => window.clearInterval(t);
  }, [running, grouping, load]);

  // Sort the feedback into themes (first run also names the themes).
  const group = async (rebuild: boolean) => {
    if (
      rebuild &&
      !window.confirm(
        "Start the grouping from scratch? Claude names new areas and themes and sorts all feedback again. The current map is replaced.",
      )
    ) {
      return;
    }
    setError(null);
    const r = await fetch("/api/feedback/themes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ rebuild }),
    });
    if (!r.ok) {
      const d = await r.json().catch(() => ({}));
      setError(d?.error ?? `HTTP ${r.status}`);
      return;
    }
    await load();
  };

  const refresh = async () => {
    setError(null);
    const r = await fetch("/api/feedback/sync", { method: "POST" });
    if (!r.ok) {
      const d = await r.json().catch(() => ({}));
      setError(d?.error ?? `HTTP ${r.status}`);
      return;
    }
    await load();
  };

  const allItems = data?.items ?? [];
  const closedCount = useMemo(() => allItems.filter((it) => isClosed(it.status)).length, [allItems]);
  // Everything below (search, filters, map) works on the open feedback only,
  // unless closed feedback is switched on.
  const items = useMemo(
    () => (showClosed ? allItems : allItems.filter((it) => !isClosed(it.status))),
    [allItems, showClosed],
  );

  const areas = data?.areas ?? [];
  const themeInfo = useMemo(() => {
    const map = new Map<string, { name: string; area: string; areaName: string }>();
    for (const a of areas) for (const t of a.themes) map.set(t.id, { name: t.name, area: a.id, areaName: a.name });
    return map;
  }, [areas]);

  // Search and filters first; the map counts these, then area/theme narrows.
  const matches = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return (it: FeedbackItem) => {
      if (product && !it.products.includes(product)) return false;
      if (segment && !it.segments.includes(segment)) return false;
      if (status && it.status !== status) return false;
      if (linked === "yes" && it.opportunities.length === 0) return false;
      if (linked === "no" && it.opportunities.length > 0) return false;
      if (words.length === 0) return true;
      const hay = `${it.title} ${it.text} ${it.id}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    };
  }, [query, product, segment, status, linked]);

  const matching = useMemo(
    () => items.filter(matches).sort((a, b) => b.created.localeCompare(a.created)),
    [items, matches],
  );
  // The same search and filters, but with closed feedback always counted:
  // what customers asked for over time, whether or not it has shipped since.
  const demand = useMemo(() => allItems.filter(matches), [allItems, matches]);

  const themeCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const it of matching) if (it.theme) c[it.theme] = (c[it.theme] ?? 0) + 1;
    return c;
  }, [matching]);

  const themeNotPlanned = useMemo(() => {
    const c: Record<string, number> = {};
    for (const it of matching) if (it.theme && isNotPlanned(it.status)) c[it.theme] = (c[it.theme] ?? 0) + 1;
    return c;
  }, [matching]);

  // Per theme: feedback created in the last 12 months against the 12 before.
  const themeTrend = useMemo(() => {
    const day = (monthsAgo: number) => {
      const d = new Date();
      d.setMonth(d.getMonth() - monthsAgo);
      return d.toISOString().slice(0, 10);
    };
    const yearAgo = day(12);
    const twoYearsAgo = day(24);
    const c: Record<string, { recent: number; prior: number }> = {};
    for (const it of demand) {
      if (!it.theme) continue;
      const t = (c[it.theme] ??= { recent: 0, prior: 0 });
      if (it.created >= yearAgo) t.recent += 1;
      else if (it.created >= twoYearsAgo) t.prior += 1;
    }
    return c;
  }, [demand]);

  // Corrections to the grouping, saved on the server, then reloaded.
  const editThemes = async (body: Record<string, string>) => {
    setError(null);
    const r = await fetch("/api/feedback/themes/edit", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!r.ok) {
      const d = await r.json().catch(() => ({}));
      setError(d?.error ?? `HTTP ${r.status}`);
      return false;
    }
    await load();
    return true;
  };
  const renamePicked = async () => {
    const current = theme ? themeInfo.get(theme)?.name : areas.find((a) => a.id === area)?.name;
    const name = window.prompt(theme ? "New name for this theme:" : "New name for this area:", current ?? "");
    if (!name?.trim() || name.trim() === current) return;
    await editThemes(
      theme ? { action: "rename-theme", theme, name: name.trim() } : { action: "rename-area", area: area!, name: name.trim() },
    );
  };
  const mergePicked = async (into: string) => {
    if (!theme || !into) return;
    const ok = window.confirm(
      `Merge "${themeInfo.get(theme)?.name}" into "${themeInfo.get(into)?.name}"? All its feedback moves there and the theme disappears. This cannot be undone.`,
    );
    if (ok && (await editThemes({ action: "merge", theme, into }))) setTheme(into);
  };
  const addTheme = async () => {
    if (!area) return;
    const name = window.prompt(`Name of the new theme in "${areas.find((a) => a.id === area)?.name}":`);
    if (!name?.trim()) return;
    await editThemes({ action: "add-theme", area, name: name.trim() });
  };

  const filtered = useMemo(
    () =>
      matching.filter((it) => {
        if (theme) return it.theme === theme;
        if (area) return !!it.theme && themeInfo.get(it.theme)?.area === area;
        return true;
      }),
    [matching, theme, area, themeInfo],
  );
  const unsorted = items.filter((it) => !it.theme).length;
  const picked = theme
    ? themeInfo.get(theme)?.name
    : area
      ? areas.find((a) => a.id === area)?.name
      : null;
  // Feedback over time for whatever is picked; shown in both the list and the map.
  const trendChart = (
    <FeedbackTrend
      dates={demand
        .filter((it) =>
          theme ? it.theme === theme : area ? !!it.theme && themeInfo.get(it.theme)?.area === area : true,
        )
        .map((it) => it.created)}
      title={picked ?? "all feedback"}
    />
  );

  // A new search or filter starts again from the top of the list.
  useEffect(() => {
    setShown(PAGE);
  }, [query, product, segment, status, linked, area, theme]);

  const products = useMemo(() => counts(items, (it) => it.products), [items]);
  const segments = useMemo(() => counts(items, (it) => it.segments), [items]);
  const statuses = useMemo(() => counts(items, (it) => (it.status ? [it.status] : [])), [items]);

  const tool = data?.tool ?? "";
  const run = data?.run;
  // A failed refresh or grouping stays on the server until the next run, so
  // closing the message is remembered here until the error is gone.
  const problem = error ?? run?.error ?? data?.themeRun.error ?? null;
  const dismissProblem = () => {
    if (error) return setError(null);
    setDismissed(problem);
    try {
      if (problem) localStorage.setItem(DISMISSED_KEY, problem);
    } catch {
      /* closing still works for this visit */
    }
  };
  const syncedLabel = data?.synced
    ? `Last refreshed ${new Date(data.synced).toLocaleString("en-GB", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })}`
    : items.length > 0
      ? "First refresh not finished yet"
      : "Not refreshed yet";

  if (!data) return <div className="ovw-view fb-view" />;

  if (!data.tool) {
    return (
      <div className="ovw-view fb-view">
        <div className="ovw-container">
          <div className="ovw-header">
            <div className="ovw-header-left">
              <h1 className="ovw-title">Feedback</h1>
            </div>
          </div>
          <div className="fb-empty">
            <p>No feedback tool is connected to Lapis, so there is nothing to show here yet.</p>
            <p>
              To use this page, connect your feedback tool to Claude, then name it in <code>lapis.yml</code> under{" "}
              <code>integrations.feedback</code>, together with the read tools Lapis may use:
            </p>
            <pre>{`integrations:
  feedback:
    tool: Acme Feedback
    mcp_tools:
      - mcp__acme__list_items
      - mcp__acme__get_item
    instructions: All items in the "Product feedback" board`}</pre>
            <p>Lapis only reads from the tool. It never creates or changes anything there.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`ovw-view fb-view${chatOpen ? " with-chat" : ""}`}>
      <div className="ovw-container">
        <div className="ovw-header">
          <div className="ovw-header-left">
            <h1 className="ovw-title">
              Feedback <span className="ovw-count">{items.length}</span>
            </h1>
            <span className="fb-synced">
              {running
                ? run && run.total > 0
                  ? `Reading from ${tool}: ${run.done} so far…`
                  : `Reading from ${tool}…`
                : syncedLabel}
            </span>
          </div>
          <div className="ovw-header-right">
            <input
              className="ovw-search"
              type="search"
              placeholder="Search all feedback…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {items.length > 0 ? (
              <div className="fb-view-switch" role="group" aria-label="View">
                <button
                  type="button"
                  className={view === "list" ? "active" : ""}
                  aria-pressed={view === "list"}
                  onClick={() => switchView("list")}
                >
                  List
                </button>
                <button
                  type="button"
                  className={view === "map" ? "active" : ""}
                  aria-pressed={view === "map"}
                  onClick={() => switchView("map")}
                >
                  Map
                </button>
              </div>
            ) : null}
            <button type="button" className="header-button" onClick={() => void refresh()} disabled={running}>
              {running ? "Refreshing…" : `Refresh from ${tool}`}
            </button>
          </div>
        </div>

        {problem && problem !== dismissed ? (
          <div className="ovw-error fb-error">
            <span>Something went wrong: {problem}</span>
            <span className="fb-error-actions">
              {!error && !running && !grouping ? (
                <button type="button" onClick={() => void (run?.error ? refresh() : group(false))}>
                  {run?.error ? "Retry refresh" : "Retry grouping"}
                </button>
              ) : null}
              <button type="button" onClick={dismissProblem} aria-label="Close this message" title="Close">
                ✕
              </button>
            </span>
          </div>
        ) : null}

        {data && allItems.length === 0 ? (
          <div className="fb-empty">
            {running
              ? `Reading all feedback from ${tool} for the first time. This takes a while; items appear here as they arrive, and you can leave this page.`
              : `No feedback here yet. Click “Refresh from ${tool}” to bring it in. The first time takes a while; after that only changes are fetched.`}
          </div>
        ) : null}

        {allItems.length > 0 ? (
          <>
            <div className="fb-filters">
              <select value={product} onChange={(e) => setProduct(e.target.value)} aria-label="Product">
                <option value="">All products</option>
                {products.map(([p, n]) => (
                  <option key={p} value={p}>
                    {p} ({n})
                  </option>
                ))}
              </select>
              <select value={segment} onChange={(e) => setSegment(e.target.value)} aria-label="Customer segment">
                <option value="">All customer segments</option>
                {segments.map(([s, n]) => (
                  <option key={s} value={s}>
                    {s} ({n})
                  </option>
                ))}
              </select>
              <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
                <option value="">All statuses</option>
                {statuses.map(([s, n]) => (
                  <option key={s} value={s}>
                    {s} ({n})
                  </option>
                ))}
              </select>
              <select
                value={linked}
                onChange={(e) => setLinked(e.target.value as "" | "yes" | "no")}
                aria-label="Used in an opportunity"
              >
                <option value="">In an opportunity or not</option>
                <option value="yes">Already in an opportunity</option>
                <option value="no">Not in any opportunity</option>
              </select>
              {closedCount > 0 ? (
                <label className="fb-closed-toggle" title="Feedback that is shipped or closed">
                  <input type="checkbox" checked={showClosed} onChange={(e) => toggleClosed(e.target.checked)} />
                  Include closed ({closedCount})
                </label>
              ) : null}
              <span className="fb-result-count">
                {filtered.length === items.length ? `${items.length} items` : `${filtered.length} of ${items.length}`}
              </span>
            </div>

            {view === "map" ? (
              areas.length === 0 ? (
                <div className="fb-map-empty">
                  <p>
                    The map groups all feedback by area and theme. Claude reads every item once to name the
                    themes and sort the feedback into them. This takes a few minutes and does not touch your feedback tool.
                  </p>
                  <button type="button" className="rail-create" onClick={() => void group(false)} disabled={grouping}>
                    {grouping
                      ? data && data.themeRun.total > 0
                        ? `Grouping: ${data.themeRun.done} of ${data.themeRun.total}…`
                        : "Naming the themes…"
                      : "Group feedback by theme"}
                  </button>
                </div>
              ) : (
                <>
                  <FeedbackMap
                    areas={areas}
                    counts={themeCounts}
                    notPlanned={themeNotPlanned}
                    trend={themeTrend}
                    total={matching.length}
                    selectedArea={area}
                    selectedTheme={theme}
                    onSelect={(pick) => {
                      setArea(pick.area);
                      setTheme(pick.theme);
                    }}
                  />
                  <div className="fb-map-bar">
                    <span>
                      {grouping
                        ? `Grouping: ${data?.themeRun.done ?? 0} of ${data?.themeRun.total ?? 0}…`
                        : picked
                          ? `Showing: ${picked} (${filtered.length})`
                          : "Click an area or a theme to see its feedback below."}
                      <span className="fb-map-legend">
                        <span className="fb-map-legend-dot" aria-hidden="true" /> brown = not planned
                      </span>
                      <span className="fb-map-legend">↑ ↓ = clearly more or less than the year before</span>
                    </span>
                    <span className="fb-map-bar-actions">
                      {picked ? (
                        <button
                          type="button"
                          className="home-backup-button"
                          onClick={() => {
                            setArea(null);
                            setTheme(null);
                          }}
                        >
                          Show all
                        </button>
                      ) : null}
                      {picked && !grouping ? (
                        <button type="button" className="home-backup-button" onClick={() => void renamePicked()}>
                          Rename
                        </button>
                      ) : null}
                      {theme && theme !== "other" && !grouping ? (
                        <select
                          className="fb-merge"
                          value=""
                          onChange={(e) => void mergePicked(e.target.value)}
                          aria-label="Merge this theme into another"
                        >
                          <option value="">Merge into…</option>
                          {areas.map((a) => (
                            <optgroup key={a.id} label={a.name}>
                              {a.themes
                                .filter((t) => t.id !== theme)
                                .map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.name}
                                  </option>
                                ))}
                            </optgroup>
                          ))}
                        </select>
                      ) : null}
                      {area && !theme && !grouping ? (
                        <button type="button" className="home-backup-button" onClick={() => void addTheme()}>
                          New theme here
                        </button>
                      ) : null}
                      {unsorted > 0 && !grouping ? (
                        <button type="button" className="home-backup-button" onClick={() => void group(false)}>
                          Sort {unsorted} new item{unsorted === 1 ? "" : "s"}
                        </button>
                      ) : null}
                      {!grouping ? (
                        <button type="button" className="home-backup-button" onClick={() => void group(true)}>
                          Regroup from scratch
                        </button>
                      ) : null}
                    </span>
                  </div>
                  {trendChart}
                </>
              )
            ) : picked ? (
              <>
                <div className="fb-map-bar">
                  <span>{`Showing: ${picked} (${filtered.length})`}</span>
                  <span className="fb-map-bar-actions">
                    <button
                      type="button"
                      className="home-backup-button"
                      onClick={() => {
                        setArea(null);
                        setTheme(null);
                      }}
                    >
                      Show all
                    </button>
                  </span>
                </div>
                {trendChart}
              </>
            ) : null}

            <ul className="fb-list">
              {filtered.slice(0, shown).map((it) => {
                const isOpen = open === it.id;
                return (
                  <li
                    key={it.id}
                    className={`fb-row${isOpen ? " open" : ""}${isNotPlanned(it.status) ? " not-planned" : ""}`}
                  >
                    <button
                      type="button"
                      className="fb-row-head"
                      aria-expanded={isOpen}
                      onClick={() => setOpen(isOpen ? null : it.id)}
                    >
                      <span className="fb-row-title">{it.title}</span>
                      <span className="fb-row-meta">
                        <span className="fb-row-key">{it.id}</span>
                        <span>{it.created}</span>
                        {it.status ? (
                          <span className={isNotPlanned(it.status) ? "fb-status-not-planned" : undefined}>
                            {it.status}
                          </span>
                        ) : null}
                      </span>
                    </button>
                    <div className="fb-row-chips">
                      {it.theme && themeInfo.get(it.theme) ? (
                        <button
                          type="button"
                          className="ovw-chip fb-chip-theme"
                          title={`Theme in ${themeInfo.get(it.theme)!.areaName}. Click to show only this theme.`}
                          onClick={() => {
                            setArea(null);
                            setTheme(it.theme);
                          }}
                        >
                          {themeInfo.get(it.theme)!.name}
                        </button>
                      ) : null}
                      {it.products.map((p) => (
                        <span key={p} className="ovw-chip ovw-chip-phase">
                          {p}
                        </span>
                      ))}
                      {it.segments.map((s) => (
                        <span key={s} className="ovw-chip fb-chip-segment">
                          {s}
                        </span>
                      ))}
                      {it.opportunities.map((o) => (
                        <Link key={o.slug} to={`/product/${encodeURIComponent(o.slug)}`} className="ovw-chip fb-chip-opp">
                          In: {o.title}
                        </Link>
                      ))}
                    </div>
                    {it.text ? (
                      <p className={`fb-row-text${isOpen ? "" : " clamp"}`}>{it.text}</p>
                    ) : null}
                    {isOpen && areas.length > 0 ? (
                      <label className="fb-move">
                        Theme
                        <select
                          value={it.theme ?? ""}
                          onChange={(e) => void editThemes({ action: "move", item: it.id, theme: e.target.value })}
                        >
                          {it.theme ? null : <option value="">Not sorted yet</option>}
                          {areas.map((a) => (
                            <optgroup key={a.id} label={a.name}>
                              {a.themes.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.name}
                                </option>
                              ))}
                            </optgroup>
                          ))}
                        </select>
                      </label>
                    ) : null}
                    {isOpen ? (
                      <div className="fb-row-foot">
                        {it.url ? (
                          <a href={it.url} target="_blank" rel="noreferrer">
                            Open {it.id} in {tool} ↗
                          </a>
                        ) : (
                          <span>{it.id}</span>
                        )}
                        {[it.category, it.type, ...it.platforms].filter(Boolean).map((x) => (
                          <span key={x}>{x}</span>
                        ))}
                        <span>updated {it.updated}</span>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>

            {filtered.length === 0 ? <div className="fb-empty">Nothing matches.</div> : null}
            {filtered.length > shown ? (
              <button type="button" className="home-activity-more" onClick={() => setShown((n) => n + PAGE)}>
                Show more ({filtered.length - shown} left)
              </button>
            ) : null}
          </>
        ) : null}
      </div>
      {chatOpen ? (
        <aside className="pane pane-claude fb-chat">
          <div className="pane-header">
            <span className="pane-header-title chat-header-title">Claude</span>
            <div className="pane-header-actions">
              <button
                type="button"
                className="header-button"
                onClick={() => void clearChat()}
                title="Clear the conversation"
              >
                Clear
              </button>
              <button
                type="button"
                className="header-button chat-hide"
                onClick={() => toggleChat(false)}
                aria-label="Hide Claude"
              >
                Hide →
              </button>
            </div>
          </div>
          <Chat key={chatVersion} scope={{ kind: "feedback" }} />
        </aside>
      ) : allItems.length > 0 ? (
        <button type="button" className="chat-tab fb-chat-tab" onClick={() => toggleChat(true)} title="Open Claude">
          <ClaudeMark size={28} />
          <span className="chat-tab-label">Ask Claude</span>
        </button>
      ) : null}

    </div>
  );
}
