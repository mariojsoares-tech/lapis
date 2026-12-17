import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useProfile } from "./profile";
import { HomeAnalyticsPanel, NeedsAttentionPanel, type DashboardData } from "./AnalyticsView";
import { PickUpPanel } from "./PickUpPanel";

type ActivityEvent = {
  type:
    | "decision"
    | "forward"
    | "park"
    | "neutral"
    | "meeting"
    | "card"
    | "task-added"
    | "task-done";
  ts: string;
  summary: string;
  context:
    | { kind: "opportunity"; slug: string }
    | { kind: "meeting"; id: string }
    | { kind: "task"; id: string };
};

function relativeAge(iso: string | null): string {
  if (!iso) return "never";
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "never";
  const diffMs = Date.now() - t;
  if (diffMs < 0) return "now";
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) return "just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 30 * 86400) return `${Math.floor(diffSec / 86400)}d ago`;
  return new Date(iso).toLocaleDateString();
}

type TodayTask = {
  id: string;
  title: string;
  due_by: string | null;
  owner: string;
  opportunity: string | null;
  done: boolean;
};

function TodayPanel() {
  const [items, setItems] = useState<TodayTask[] | null>(null);
  const [quickTitle, setQuickTitle] = useState("");
  const [quickSaving, setQuickSaving] = useState(false);

  async function load() {
    const r = await fetch("/api/tasks");
    const data = (await r.json()) as { tasks: TodayTask[] };
    const today = new Date().toISOString().slice(0, 10);
    const filtered = (data.tasks ?? []).filter(
      (t) => !t.done && t.due_by !== null && t.due_by <= today,
    );
    // Overdue first (asc by due_by), then today
    filtered.sort((a, b) => {
      const ad = a.due_by ?? "";
      const bd = b.due_by ?? "";
      return ad < bd ? -1 : ad > bd ? 1 : 0;
    });
    setItems(filtered.slice(0, 10));
  }

  useEffect(() => { void load(); }, []);

  async function toggle(id: string) {
    setItems((prev) => (prev ? prev.filter((t) => t.id !== id) : prev));
    await fetch(`/api/tasks/${encodeURIComponent(id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ done: true }),
    });
  }

  // Quick capture straight from home: title-only task, due today so it lands
  // in this panel immediately. The full task page handles owner/tags/detail.
  async function quickAdd() {
    const title = quickTitle.trim();
    if (!title || quickSaving) return;
    setQuickSaving(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, due_by: today, owner: "me" }),
      });
      setQuickTitle("");
      await load();
      } finally {
      setQuickSaving(false);
    }
  }

  return (
    <section className="home-today">
      <h2 className="home-today-title">Today</h2>
      <div className="home-today-qadd">
        <span className="home-today-qadd-plus" aria-hidden="true">＋</span>
        <input
          className="home-today-qadd-input"
          placeholder="Add a task…"
          value={quickTitle}
          onChange={(e) => setQuickTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void quickAdd();
            }
          }}
        />
      </div>
      {items === null ? (
        <div className="home-today-empty">loading…</div>
      ) : items.length === 0 ? (
        <div className="home-today-empty">Nothing due today.</div>
      ) : (
        <ul className="home-today-list">
          {items.map((t) => {
            const today = new Date().toISOString().slice(0, 10);
            const overdue = t.due_by !== null && t.due_by < today;
            return (
              <li key={t.id} className={`home-today-row${overdue ? " is-overdue" : ""}`}>
                <input
                  type="checkbox"
                  checked={false}
                  onChange={() => void toggle(t.id)}
                  aria-label={`Mark "${t.title}" done`}
                />
                <Link to={`/tasks/${encodeURIComponent(t.id)}`} className="home-today-link">
                  <span className="home-today-title-text">{t.title}</span>
                  <span className="home-today-chips">
                    {t.opportunity ? (
                      <span className="home-today-chip home-today-chip-opp">{t.opportunity}</span>
                    ) : null}
                    {t.owner !== "me" ? (
                      <span className="home-today-chip">{t.owner}</span>
                    ) : null}
                    {t.due_by ? (
                      <span className={`home-today-chip home-today-chip-due${overdue ? " is-overdue" : ""}`}>
                        {t.due_by}
                      </span>
                    ) : null}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

type AnalyticsDashboard = {
  slug: string;
  title: string;
  refreshed: string;
  mtime: string;
};

function greetingForNow(name: string | null): string {
  const h = new Date().getHours();
  const part = h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  return name ? `${part}, ${name}` : part;
}

type BackupStatus = {
  dir: string | null;
  last: string | null;
  count: number;
  running: boolean;
  error: string | null;
};

// One quiet line at the foot of Home: when the work content was last backed
// up, and a button to back it up right now.
function BackupStatusLine() {
  const [status, setStatus] = useState<BackupStatus | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/backup")
      .then((r) => r.json())
      .then(setStatus)
      .catch(() => undefined);
  }, []);

  if (!status?.dir) return null;

  const backUpNow = async () => {
    setBusy(true);
    try {
      const r = await fetch("/api/backup", { method: "POST" });
      setStatus(await r.json());
    } finally {
      setBusy(false);
    }
  };

  const last = status.last
    ? new Date(status.last).toLocaleString("en-GB", {
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "never";

  return (
    <footer className={`home-backup${status.error ? " has-error" : ""}`}>
      <span>
        {status.error ? `Backup failed: ${status.error}` : `Last backup: ${last}`}
      </span>
      <button type="button" className="home-backup-button" onClick={backUpNow} disabled={busy}>
        {busy ? "Backing up…" : "Back up now"}
      </button>
    </footer>
  );
}

export function HomeView() {
  const profile = useProfile();
  const [activity, setActivity] = useState<ActivityEvent[] | null>(null);
  const [activityLimit, setActivityLimit] = useState(8);
  const [analyticsDashboards, setAnalyticsDashboards] = useState<AnalyticsDashboard[]>([]);
  const [analyticsData, setAnalyticsData] = useState<DashboardData | null>(null);
  const [opportunities, setOpportunities] = useState<{ slug: string; title?: string }[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/activity?limit=${activityLimit}`)
      .then((r) => r.json())
      .then((data: { events: ActivityEvent[] }) => {
        if (!cancelled) setActivity(data.events ?? []);
      })
      .catch(() => {
        // non-fatal
      });
    return () => {
      cancelled = true;
    };
  }, [activityLimit]);

  useEffect(() => {
    if (!profile?.modules.analytics) return;
    let cancelled = false;
    fetch("/api/analytics")
      .then((r) => (r.ok ? r.json() : { dashboards: [] }))
      .then((d: { dashboards: AnalyticsDashboard[] }) => {
        if (!cancelled) setAnalyticsDashboards(d.dashboards ?? []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [profile?.modules.analytics]);

  // Home shows the primary (first) dashboard: the same default the analytics
  // view lands on.
  useEffect(() => {
    const slug = analyticsDashboards[0]?.slug;
    if (!slug) return;
    let cancelled = false;
    fetch(`/api/analytics/${encodeURIComponent(slug)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: DashboardData | null) => {
        if (!cancelled && d?.sections) setAnalyticsData(d);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [analyticsDashboards]);

  useEffect(() => {
    // /api/opportunities returns a plain array of { slug, title, ... }
    fetch("/api/opportunities")
      .then((r) => (r.ok ? r.json() : []))
      .then((data: { slug: string; title?: string }[]) => {
        if (Array.isArray(data)) {
          setOpportunities(data.map((o) => ({ slug: o.slug, title: o.title })));
        }
      })
      .catch(() => {});
  }, []);

  const eventHref = (e: ActivityEvent): string =>
    e.context.kind === "opportunity"
      ? `/product/${encodeURIComponent(e.context.slug)}`
      : e.context.kind === "meeting"
        ? `/meetings/${encodeURIComponent(e.context.id)}`
        : `/tasks/${encodeURIComponent(e.context.id)}`;

  // Human context label: opportunity events show the opportunity's title
  // (falling back to a de-slugged name); meeting/task events carry enough in
  // their tag + summary, so no file-ish id is shown.
  const eventContext = (e: ActivityEvent): string | null => {
    if (e.context.kind !== "opportunity") return null;
    const slug = e.context.slug;
    const title = opportunities.find((o) => o.slug === slug)?.title;
    return `in ${title ?? slug.replace(/-/g, " ")}`;
  };

  return (
    <div className="home-view">
      <main className="home-main">
        <header className="home-greeting">
          <h1 className="home-greeting-text">{greetingForNow(profile?.pm_name ?? null)}</h1>
          <span className="home-greeting-date">
            {new Date().toLocaleDateString("en-GB", {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
          </span>
        </header>
        <PickUpPanel />
        <div className={`home-hero${analyticsData ? " has-attention" : ""}`}>
          <TodayPanel />
          {analyticsData ? (
            <NeedsAttentionPanel
              sections={analyticsData.sections}
              className="is-home is-embedded"
              dashboardHref={`/analytics/${encodeURIComponent(analyticsData.dashboard.slug)}`}
            />
          ) : null}
        </div>
        {analyticsData ? <HomeAnalyticsPanel data={analyticsData} /> : null}
        <div className="home-logs">
        <section className="home-activity">
          <h2 className="home-activity-title">Recent activity</h2>
          {activity === null ? (
            <div className="home-activity-loading">loading…</div>
          ) : activity.length === 0 ? (
            <div className="home-activity-empty">No recent activity yet.</div>
          ) : (
            <ol className="home-activity-list">
              {activity.map((e, i) => {
                const context = eventContext(e);
                return (
                  <li key={i} className="home-activity-row">
                    <Link to={eventHref(e)} className="home-activity-link">
                      <span className="home-activity-time">{relativeAge(e.ts)}</span>
                      <span className={`home-activity-tag tag-${e.type}`}>{e.type}</span>
                      <span className="home-activity-summary">{e.summary}</span>
                      {context ? (
                        <span className="home-activity-context">{context}</span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ol>
          )}
          {activity && activity.length >= activityLimit && activityLimit < 40 ? (
            <button
              type="button"
              className="home-activity-more"
              onClick={() => setActivityLimit(40)}
            >
              See more
            </button>
          ) : null}
        </section>
        {profile?.modules.analytics && analyticsData ? <HomeAnalyticsPanel data={analyticsData} /> : null}
        </div>
        <BackupStatusLine />
      </main>
    </div>
  );
}
