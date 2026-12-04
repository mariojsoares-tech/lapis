import { useEffect, useState } from "react";
import { useParams, NavLink, Link, Navigate } from "react-router-dom";
import { useProfile } from "./profile";

type Company = {
  id: string;
  name?: string;
  color: string;
  initials: string;
  tag: string;
  latest: { date: string; headline: string; url: string } | null;
  events: { date: string; title: string; summary: string; url: string }[];
};

type TopChange = {
  company: string;
  date: string;
  // Canonical field is `headline`. The refresh skill occasionally emits
  // `title` instead — accept both, prefer headline.
  headline?: string;
  title?: string;
  why: string;
  url: string;
};

type Pricing = {
  company: string;
  entry: string;
  top: string;
  note: string;
  url: string;
};

type CompetitorWatchData = {
  domain: { id: string; title: string; subtitle?: string };
  refreshed: string | null;
  companies: Company[];
  top_changes: TopChange[];
  pricing: Pricing[];
};

type DomainListEntry = {
  id: string;
  title: string;
  subtitle?: string;
  refreshed: string | null;
  mtime: string;
  unreadable?: true;
};

type RefreshState = {
  status: "idle" | "running" | "success" | "error";
  startedAt?: string;
  finishedAt?: string;
  exitCode?: number | null;
  error?: string;
};

const TIMELINE_DAYS = 60;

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

function datePct(iso: string, refreshed: Date): number {
  const t = new Date(iso + "T00:00:00Z").getTime();
  const start = refreshed.getTime() - TIMELINE_DAYS * 86400000;
  const span = refreshed.getTime() - start;
  return Math.max(0, Math.min(100, ((t - start) / span) * 100));
}

function startOfTimelineISO(refreshed: Date): string {
  const start = new Date(refreshed.getTime() - TIMELINE_DAYS * 86400000);
  return start.toISOString().slice(0, 10);
}

export function CompetitorWatchView() {
  const { domain: routeDomain } = useParams<{ domain: string }>();
  const profile = useProfile();
  const demo = profile?.demo ?? false;

  const [data, setData] = useState<CompetitorWatchData | null>(null);
  // null until the list has loaded.
  const [domains, setDomains] = useState<DomainListEntry[] | null>(null);
  const domainId = routeDomain ?? domains?.[0]?.id ?? "";
  const [error, setError] = useState<string | null>(null);
  const [refreshState, setRefreshState] = useState<RefreshState>({
    status: "idle",
  });
  const [reloadKey, setReloadKey] = useState(0);

  // Fetch list of domains for the header tabs.
  useEffect(() => {
    let cancelled = false;
    fetch("/api/competitor-watch")
      // A 404 means the module is not configured: same as no domains.
      .then((r) => (r.ok ? r.json() : { domains: [] }))
      .then((d: { domains: DomainListEntry[] }) => {
        if (!cancelled) setDomains(d.domains ?? []);
      })
      .catch(() => {
        if (!cancelled) setDomains([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Fetch the active domain's data. Re-runs when the user clicks "Refresh now"
  // and the run completes (reloadKey bumps).
  useEffect(() => {
    if (!domainId) return;
    let cancelled = false;
    setError(null);
    setData(null);
    fetch(`/api/competitor-watch/${encodeURIComponent(domainId)}`)
      .then(async (r) => {
        if (!r.ok) {
          // The server explains an unreadable data file in `error`.
          const body = (await r.json().catch(() => null)) as { error?: string } | null;
          throw new Error(body?.error ?? `HTTP ${r.status}`);
        }
        return r.json();
      })
      .then((d: CompetitorWatchData) => {
        if (cancelled) return;
        setData(d);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [domainId, reloadKey]);

  // Fetch current refresh state on mount and on domain change so the button
  // reflects an in-flight run started earlier (e.g. user navigated away and back).
  useEffect(() => {
    if (!domainId) return;
    let cancelled = false;
    fetch(`/api/competitor-watch/${encodeURIComponent(domainId)}/refresh-status`)
      .then((r) => r.json())
      .then((d: { state: RefreshState }) => {
        if (!cancelled && d.state) setRefreshState(d.state);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [domainId]);

  // Poll while running. Stops as soon as status flips to success/error/idle.
  useEffect(() => {
    if (refreshState.status !== "running") return;
    let cancelled = false;
    const interval = setInterval(() => {
      fetch(`/api/competitor-watch/${encodeURIComponent(domainId)}/refresh-status`)
        .then((r) => r.json())
        .then((d: { state: RefreshState }) => {
          if (cancelled || !d.state) return;
          setRefreshState(d.state);
          if (d.state.status === "success") {
            setReloadKey((k) => k + 1);
          }
        })
        .catch(() => {});
    }, 3000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [refreshState.status, domainId]);

  async function triggerRefresh() {
    if (demo) return;
    setRefreshState({ status: "running", startedAt: new Date().toISOString() });
    try {
      const r = await fetch(
        `/api/competitor-watch/${encodeURIComponent(domainId)}/refresh`,
        { method: "POST" },
      );
      const j = (await r.json()) as { state?: RefreshState; error?: string };
      if (j.state) setRefreshState(j.state);
      else if (j.error) {
        setRefreshState({ status: "error", error: j.error });
      }
    } catch (e) {
      setRefreshState({
        status: "error",
        error: (e as Error).message,
      });
    }
  }

  const tabs = (
    <nav className="cw-tabs" aria-label="Competitor watch domains">
      {(domains ?? []).map((d) => (
        <NavLink
          key={d.id}
          to={`/competitor-watch/${encodeURIComponent(d.id)}`}
          className={({ isActive }) =>
            "cw-tab" + (isActive ? " is-active" : "")
          }
        >
          {d.title}
        </NavLink>
      ))}
    </nav>
  );

  // /competitor-watch goes to the first configured domain.
  if (!routeDomain && domains && domains.length > 0) {
    return <Navigate to={`/competitor-watch/${encodeURIComponent(domains[0].id)}`} replace />;
  }

  if (domains !== null && domains.length === 0) {
    return (
      <div className="cw-view">
        <div className="cw-empty">
          No competitors configured. Add them on the <Link to="/context">Context page</Link>.
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="cw-view">
        {tabs}
        <div className="cw-error">Could not load competitor watch: {error}</div>
      </div>
    );
  }

  if (!data || domains === null) {
    return (
      <div className="cw-view">
        {tabs}
        <div className="cw-loading">Loading…</div>
      </div>
    );
  }

  const refreshedDate = data.refreshed ? new Date(data.refreshed + "T00:00:00Z") : new Date();
  const refreshedLabel = data.refreshed ?? "never";
  const today = new Date();
  // Entries may point at a company by id or by name.
  const brandById = new Map<string, Company>();
  for (const c of data.companies) {
    brandById.set(c.id, c);
    if (c.name) brandById.set(c.name, c);
  }
  const hasTopChanges = data.top_changes.length > 0;
  const hasPricing = data.pricing.length > 0;
  const totalEvents = data.companies.reduce(
    (n, co) => n + co.events.length,
    0,
  );

  return (
    <div className="cw-view">
      {tabs}

      <header className="cw-hero">
        <div className="cw-hero-row">
          <div className="cw-hero-text">
            <h1 className="cw-title">{data.domain.title}</h1>
            <p className="cw-subtitle">
              {data.domain.subtitle ? data.domain.subtitle + " · " : ""}Last
              refreshed <strong>{refreshedLabel}</strong>
              {data.refreshed ? <> · {daysAgo(data.refreshed, today)}</> : null}
              {demo || !data.refreshed ? "" : " · updates automatically every week"}
            </p>
          </div>
          <div className="cw-hero-actions">
            <button
              type="button"
              className="cw-refresh-btn"
              onClick={() => void triggerRefresh()}
              disabled={demo || refreshState.status === "running"}
              aria-busy={refreshState.status === "running"}
              title={demo ? "Refresh is disabled in demo mode" : undefined}
            >
              {demo ? "Demo data" : refreshState.status === "running" ? "Refreshing…" : "Refresh now"}
            </button>
            {refreshState.status === "running" ? (
              <span className="cw-refresh-meta">
                Web research in progress · usually 3–6 min
              </span>
            ) : refreshState.status === "error" ? (
              <span className="cw-refresh-meta cw-refresh-error">
                Last run failed
                {refreshState.error ? ` · ${refreshState.error.slice(0, 120)}` : ""}
              </span>
            ) : refreshState.status === "success" && refreshState.finishedAt ? (
              <span className="cw-refresh-meta">
                Last run succeeded {daysAgo(refreshState.finishedAt.slice(0, 10), today)}
              </span>
            ) : null}
          </div>
        </div>
      </header>

      {!data.refreshed && !demo && refreshState.status !== "running" ? (
        <div className="cw-empty cw-not-refreshed">
          <strong>Not refreshed yet</strong> ·{" "}
          <button type="button" className="cw-link-btn" onClick={() => void triggerRefresh()}>
            Refresh now
          </button>
          <p>
            The first refresh runs only when you start it. After that, Lapis refreshes this domain
            every week while it is running. Each run does web research on your Claude plan.
          </p>
        </div>
      ) : null}

      {hasTopChanges ? (
        <section className="cw-section">
          <h2 className="cw-section-title">What changed this week</h2>
          <div className="cw-changes">
            {data.top_changes.map((c, i) => {
              const brand = brandById.get(c.company);
              const color = brand?.color ?? "var(--lapis-prime-blue)";
              return (
                <article
                  key={i}
                  className="cw-change-card"
                  style={{ borderLeftColor: color }}
                >
                  <div className="cw-change-co" style={{ color }}>
                    {c.company}
                  </div>
                  <div className="cw-change-headline">{c.headline ?? c.title ?? "(no headline)"}</div>
                  <div className="cw-change-date">
                    {c.date} · {daysAgo(c.date, today)}
                  </div>
                  <div className="cw-change-why">{c.why}</div>
                  <a
                    href={c.url}
                    target="_blank"
                    rel="noopener"
                    className="cw-source"
                  >
                    Source ↗
                  </a>
                </article>
              );
            })}
          </div>
        </section>
      ) : (
        <section className="cw-section">
          <div className="cw-empty">
            No top changes yet. The next refresh will populate this.
          </div>
        </section>
      )}

      <section className="cw-section">
        <h2 className="cw-section-title">
          60-day timelines · {totalEvents} events tracked
        </h2>
        <div className="cw-companies">
          {data.companies.map((co) => (
            <article key={co.id} className="cw-co-card">
              <header className="cw-co-head">
                <span
                  className="cw-co-logo"
                  style={{ background: co.color }}
                  aria-hidden="true"
                >
                  {co.initials}
                </span>
                <div className="cw-co-id">
                  <div className="cw-co-name">{co.name ?? co.id}</div>
                  <div className="cw-co-tag">{co.tag}</div>
                </div>
              </header>

              <div className="cw-co-latest">
                <div className="cw-co-lab">Latest move</div>
                {co.events.length === 0 || !co.latest ? (
                  <div className="cw-co-latest-empty">
                    No new activity in the last 7 days.
                  </div>
                ) : (
                  <a
                    href={co.latest.url}
                    target="_blank"
                    rel="noopener"
                    className="cw-co-latest-link"
                  >
                    <div className="cw-co-latest-h">{co.latest.headline}</div>
                    <div className="cw-co-latest-d">
                      {co.latest.date} · {daysAgo(co.latest.date, today)}
                    </div>
                  </a>
                )}
              </div>

              <div className="cw-co-timeline">
                <div className="cw-co-lab">60-day timeline</div>
                <div
                  className="cw-tl"
                  role="img"
                  aria-label={`Timeline for ${co.name ?? co.id}`}
                >
                  <div className="cw-tl-axis" />
                  <span className="cw-tl-tick" style={{ left: "0%" }} />
                  <span className="cw-tl-tick" style={{ left: "50%" }} />
                  <span className="cw-tl-tick" style={{ left: "100%" }} />
                  {co.events
                    .filter((e) => {
                      const days =
                        (refreshedDate.getTime() -
                          new Date(e.date + "T00:00:00Z").getTime()) /
                        86400000;
                      return days >= 0 && days <= TIMELINE_DAYS;
                    })
                    .map((e, i) => (
                      <span
                        key={i}
                        className="cw-tl-dot"
                        title={`${e.date} · ${e.title}`}
                        style={{
                          left: `${datePct(e.date, refreshedDate)}%`,
                          background: co.color,
                        }}
                      />
                    ))}
                </div>
                <div className="cw-tl-labels">
                  <span>{startOfTimelineISO(refreshedDate)}</span>
                  <span>{data.refreshed}</span>
                </div>
              </div>

              <div className="cw-co-events">
                <div className="cw-co-lab">Events</div>
                {co.events.length === 0 ? (
                  <div className="cw-empty cw-empty-inline">
                    No events in the last 60 days.
                  </div>
                ) : (
                  <ul className="cw-co-event-list">
                    {[...co.events]
                      .sort((a, b) => b.date.localeCompare(a.date))
                      .map((e, i) => (
                        <li key={i} className="cw-co-event">
                          <div className="cw-co-event-date">{e.date}</div>
                          <div className="cw-co-event-main">
                            <div className="cw-co-event-title">{e.title}</div>
                            <div className="cw-co-event-summary">
                              {e.summary}{" "}
                              <a
                                href={e.url}
                                target="_blank"
                                rel="noopener"
                                className="cw-source"
                              >
                                ↗
                              </a>
                            </div>
                          </div>
                        </li>
                      ))}
                  </ul>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>

      {hasPricing ? (
        <section className="cw-section">
          <h2 className="cw-section-title">Pricing snapshot</h2>
          <div className="cw-pricing-wrap">
            <table className="cw-pricing">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Entry tier</th>
                  <th>Top tier (public)</th>
                  <th>Notes</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {data.pricing.map((p, i) => {
                  const brand = brandById.get(p.company);
                  const color = brand?.color ?? "var(--lapis-slate)";
                  return (
                    <tr key={i}>
                      <td className="cw-pricing-co" style={{ color }}>
                        {p.company}
                      </td>
                      <td className="cw-pricing-mono">{p.entry}</td>
                      <td className="cw-pricing-mono">{p.top}</td>
                      <td>{p.note}</td>
                      <td>
                        <a
                          href={p.url}
                          target="_blank"
                          rel="noopener"
                          className="cw-source"
                        >
                          Pricing page ↗
                        </a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <footer className="cw-foot">
        Data lives at <code>_data/competitor-watch/{data.domain.id}.json</code>.
        Pricing in this view is a snapshot: verify on each company's pricing
        page before quoting.
      </footer>
    </div>
  );
}
