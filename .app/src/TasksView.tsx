import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Chat, ClaudeMark } from "./Chat";

type TaskSummary = {
  id: string;
  created_iso: string;
  title: string;
  done: boolean;
  done_at: string | null;
  due_by: string | null;
  owner: string;
  opportunity: string | null;
  from_meeting: string | null;
  parent_task: string | null;
  tags: string[];
};

type TaskDetail = TaskSummary & { body: string };

type OpportunitySummary = { slug: string; title: string | null };

function todayString(): string {
  return new Date().toISOString().slice(0, 10);
}

function dueGroup(t: TaskSummary, today: string): string {
  if (t.done) return "done";
  if (t.due_by === null) return "nodue";
  if (t.due_by < today) return "overdue";
  if (t.due_by === today) return "today";
  const todayMs = new Date(today + "T00:00:00Z").getTime();
  const dueMs = new Date(t.due_by + "T00:00:00Z").getTime();
  const diffDays = Math.floor((dueMs - todayMs) / 86400000);
  if (diffDays <= 6) return "week";
  return "later";
}

function renderRowTree(
  t: TaskSummary,
  byParent: Map<string | null, TaskSummary[]>,
  today: string,
  selectedId: string | undefined,
  toggleDone: (id: string, nextDone: boolean) => void,
  onRemoveTag: (id: string, tag: string) => void,
  navigate: (to: string) => void,
): ReactNode[] {
  const out: ReactNode[] = [renderRow(t, today, selectedId, toggleDone, onRemoveTag, navigate, false)];
  const children = byParent.get(t.id) ?? [];
  for (const c of children) {
    out.push(renderRow(c, today, selectedId, toggleDone, onRemoveTag, navigate, true));
  }
  return out;
}

function renderRow(
  t: TaskSummary,
  today: string,
  selectedId: string | undefined,
  toggleDone: (id: string, nextDone: boolean) => void,
  onRemoveTag: (id: string, tag: string) => void,
  navigate: (to: string) => void,
  isChild: boolean,
): ReactNode {
  const overdue = !t.done && t.due_by !== null && t.due_by < today;
  return (
    <li
      key={t.id}
      className={[
        "tasks-row",
        t.done ? "is-done" : "",
        isChild ? "is-child" : "",
        t.id === selectedId ? "is-active" : "",
        overdue ? "is-overdue" : "",
      ].filter(Boolean).join(" ")}
    >
      <input
        type="checkbox"
        className="tasks-row-check"
        checked={t.done}
        onChange={(e) => toggleDone(t.id, e.target.checked)}
        onClick={(e) => e.stopPropagation()}
      />
      <button
        type="button"
        className="tasks-row-title"
        onClick={() => navigate(`/tasks/${encodeURIComponent(t.id)}`)}
      >
        {t.title}
      </button>
      <span className="tasks-row-tail">
        {t.owner !== "me" ? (
          <span className="tasks-row-chip tasks-row-chip-owner">{t.owner}</span>
        ) : null}
        {t.opportunity ? (
          <span className="tasks-row-chip tasks-row-chip-opp">{t.opportunity}</span>
        ) : null}
        {t.due_by ? (
          <span className={`tasks-row-chip tasks-row-chip-due${overdue ? " is-overdue" : ""}`}>
            {t.due_by}
          </span>
        ) : null}
        {t.tags.map((tag) => (
          <span key={tag} className="tasks-row-chip tasks-row-chip-tag">
            {tag}
            <button
              type="button"
              className="tasks-row-chip-remove"
              onClick={(e) => {
                e.stopPropagation();
                onRemoveTag(t.id, tag);
              }}
              aria-label={`Remove tag ${tag}`}
              title={`Remove tag ${tag}`}
            >
              ×
            </button>
          </span>
        ))}
      </span>
    </li>
  );
}

// ── One-line capture ─────────────────────────────────────────────────────────
// "Call João friday #kba @sdk" → title "Call João", due Friday, tag kba,
// linked to the SDK opportunity. Each recognised part shows as a chip that
// can be dismissed if it was meant literally.

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

function localDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function addDays(d: Date, n: number): Date {
  const out = new Date(d);
  out.setDate(out.getDate() + n);
  return out;
}

type DueMatch = { due_by: string; text: string };

function findDue(text: string, now: Date): DueMatch | null {
  const rules: [RegExp, (m: RegExpMatchArray) => Date | null][] = [
    [/\b(\d{4}-\d{2}-\d{2})\b/, (m) => new Date(`${m[1]}T00:00:00`)],
    [/\b(\d{1,2})[/.](\d{1,2})\b/, (m) => {
      const d = new Date(now.getFullYear(), Number(m[2]) - 1, Number(m[1]));
      if (Number.isNaN(d.getTime()) || d.getDate() !== Number(m[1])) return null;
      return localDate(d) < localDate(now) ? new Date(now.getFullYear() + 1, d.getMonth(), d.getDate()) : d;
    }],
    [/\btoday\b/i, () => now],
    [/\btomorrow\b/i, () => addDays(now, 1)],
    [/\bnext week\b/i, () => addDays(now, ((8 - now.getDay()) % 7) || 7)],
    [/\b(mon|tue|wed|thu|fri|sat|sun)(?:day|sday|nesday|rsday|urday)?\b/i, (m) => {
      const target = WEEKDAYS.indexOf(m[1].toLowerCase());
      return addDays(now, ((target - now.getDay() + 7) % 7) || 7);
    }],
  ];
  for (const [re, toDate] of rules) {
    const m = text.match(re);
    if (!m) continue;
    const d = toDate(m);
    if (d && !Number.isNaN(d.getTime())) return { due_by: localDate(d), text: m[0] };
  }
  return null;
}

type QuickAdd = {
  title: string;
  due: DueMatch | null;
  tags: string[];
  opportunity: OpportunitySummary | null;
};

function parseQuickAdd(
  raw: string,
  opps: OpportunitySummary[],
  ignoreDue: boolean,
  now: Date,
): QuickAdd {
  let rest = raw;
  const tags: string[] = [];
  rest = rest.replace(/(^|\s)#([\p{L}\p{N}_-]+)/gu, (_m, pre: string, tag: string) => {
    if (!tags.includes(tag)) tags.push(tag);
    return pre;
  });
  let opportunity: OpportunitySummary | null = null;
  rest = rest.replace(/(^|\s)@([\p{L}\p{N}_-]+)/gu, (m, pre: string, q: string) => {
    if (opportunity) return m;
    const needle = q.toLowerCase();
    const hit =
      opps.find((o) => o.slug.startsWith(needle)) ??
      opps.find((o) => o.slug.includes(needle) || (o.title ?? "").toLowerCase().includes(needle));
    if (!hit) return m;
    opportunity = hit;
    return pre;
  });
  const due = ignoreDue ? null : findDue(rest, now);
  if (due) rest = rest.replace(due.text, "").replace(/\b(by|due|on)\s*$/i, "");
  const title = rest.replace(/\s{2,}/g, " ").replace(/\s+([,.;:])/g, "$1").trim();
  return { title, due, tags, opportunity };
}

function formatDue(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

type GroupMode = "date" | "opportunity";
const GROUP_MODE_KEY = "lapis.tasks.groupBy";

function readGroupMode(): GroupMode {
  try {
    return window.localStorage.getItem(GROUP_MODE_KEY) === "opportunity" ? "opportunity" : "date";
  } catch {
    return "date";
  }
}

export function TasksView() {
  const { id: selectedId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [tasks, setTasks] = useState<TaskSummary[] | null>(null);
  const [opps, setOpps] = useState<OpportunitySummary[]>([]);

  const [draft, setDraft] = useState("");
  const [ignoreDue, setIgnoreDue] = useState(false);
  const [saving, setSaving] = useState(false);
  const [groupMode, setGroupModeState] = useState<GroupMode>(readGroupMode);
  const setGroupMode = (m: GroupMode) => {
    setGroupModeState(m);
    try {
      window.localStorage.setItem(GROUP_MODE_KEY, m);
    } catch {
      // Remembering the choice is a convenience; grouping still works.
    }
  };
  const [chatOpen, setChatOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/tasks")
      .then((r) => r.json())
      .then((data: { tasks: TaskSummary[] }) => {
        if (!cancelled) setTasks(data.tasks ?? []);
      })
      .catch(() => { if (!cancelled) setTasks([]); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/opportunities")
      .then((r) => r.json())
      .then((data: { slug: string; title: string }[]) => {
        if (!cancelled) {
          setOpps(
            (Array.isArray(data) ? data : []).map((o) => ({ slug: o.slug, title: o.title })),
          );
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  async function refreshTasks() {
    const r = await fetch("/api/tasks");
    const data = (await r.json()) as { tasks: TaskSummary[] };
    setTasks(data.tasks ?? []);
  }

  const parsed = parseQuickAdd(draft, opps, ignoreDue, new Date());

  async function saveDraft() {
    const { title, due, tags, opportunity } = parsed;
    if (!title || saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          due_by: due?.due_by ?? null,
          owner: "me",
          opportunity: opportunity?.slug ?? null,
          tags,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setDraft("");
      setIgnoreDue(false);
      await refreshTasks();
    } finally {
      setSaving(false);
    }
  }

  const removeFromDraft = (pattern: RegExp) =>
    setDraft((d) => d.replace(pattern, " ").replace(/\s{2,}/g, " ").trim());

  const today = todayString();
  const [doneOpen, setDoneOpen] = useState(false);
  const [filterTag, setFilterTag] = useState<string | null>(null);

  // URL filter sync
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tag = params.get("tag");
    setFilterTag(tag);
  }, [selectedId]);

  const visibleTasks = (tasks ?? []).filter(
    (t) => filterTag === null || t.tags.includes(filterTag),
  );
  const byParent = new Map<string | null, TaskSummary[]>();
  for (const t of visibleTasks) {
    const key = t.parent_task;
    if (!byParent.has(key)) byParent.set(key, []);
    byParent.get(key)!.push(t);
  }
  const groups: Record<string, TaskSummary[]> = {
    overdue: [], today: [], week: [], later: [], nodue: [], done: [],
  };
  for (const t of visibleTasks) {
    if (t.parent_task) continue; // children render under parent
    groups[dueGroup(t, today)].push(t);
  }

  // Open tasks per opportunity, most urgent first; tasks without one last.
  const oppTitle = new Map(opps.map((o) => [o.slug, o.title ?? o.slug]));
  const byOpp = new Map<string, TaskSummary[]>();
  for (const t of visibleTasks) {
    if (t.parent_task || t.done) continue;
    const key = t.opportunity ?? "";
    if (!byOpp.has(key)) byOpp.set(key, []);
    byOpp.get(key)!.push(t);
  }
  const urgency = (t: TaskSummary) => t.due_by ?? "9999-99-99";
  const oppGroups: [string, string, TaskSummary[]][] = Array.from(byOpp.entries())
    .map(([key, list]): [string, string, TaskSummary[]] => [
      key || "none",
      key ? oppTitle.get(key) ?? key : "No opportunity",
      list.sort((a, b) => urgency(a).localeCompare(urgency(b))),
    ])
    .sort((a, b) => (a[0] === "none" ? 1 : b[0] === "none" ? -1 : a[1].localeCompare(b[1])));

  // ── Detail pane state ──────────────────────────────────────────────────────
  const [detail, setDetail] = useState<TaskDetail | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [editingBody, setEditingBody] = useState(false);
  const [bodyDraft, setBodyDraft] = useState("");
  const [editingMeta, setEditingMeta] = useState<null | "due" | "owner" | "context">(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [newSubtask, setNewSubtask] = useState("");

  useEffect(() => {
    if (!selectedId) { setDetail(null); return; }
    let cancelled = false;
    fetch(`/api/tasks/${encodeURIComponent(selectedId)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((data: TaskDetail) => {
        if (!cancelled) {
          setDetail(data);
          setEditingTitle(false);
          setEditingBody(false);
          setEditingMeta(null);
          setMenuOpen(false);
        }
      })
      .catch(() => { if (!cancelled) setDetail(null); });
    return () => { cancelled = true; };
  }, [selectedId]);

  async function patchDetail(patch: Record<string, unknown>) {
    if (!detail) return;
    const res = await fetch(`/api/tasks/${encodeURIComponent(detail.id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) return;
    const next = await (await fetch(`/api/tasks/${encodeURIComponent(detail.id)}`)).json();
    setDetail(next as TaskDetail);
    await refreshTasks();
  }

  async function deleteDetail() {
    if (!detail) return;
    if (!window.confirm("Delete this task? It moves to _trash/.")) return;
    const res = await fetch(`/api/tasks/${encodeURIComponent(detail.id)}`, { method: "DELETE" });
    if (!res.ok) return;
    setMenuOpen(false);
    await refreshTasks();
    navigate("/tasks");
  }

  async function addSubtask() {
    if (!detail) return;
    const title = newSubtask.trim();
    if (!title) return;
    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, parent_task: detail.id, owner: "me" }),
    });
    if (!res.ok) return;
    setNewSubtask("");
    await refreshTasks();
  }

  // ── Rail helpers ───────────────────────────────────────────────────────────
  async function toggleDone(taskId: string, nextDone: boolean) {
    // Optimistic update
    setTasks((prev) =>
      prev
        ? prev.map((t) =>
            t.id === taskId
              ? { ...t, done: nextDone, done_at: nextDone ? new Date().toISOString() : null }
              : t,
          )
        : prev,
    );
    const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ done: nextDone }),
    });
    if (!res.ok) {
      await refreshTasks();
    }
  }

  async function removeTag(taskId: string, tagToRemove: string) {
    // Optimistic update in the rail list
    setTasks((prev) =>
      prev
        ? prev.map((t) =>
            t.id === taskId
              ? { ...t, tags: t.tags.filter((tag) => tag !== tagToRemove) }
              : t,
          )
        : prev,
    );
    // Optimistic update in the detail pane if it matches
    if (detail && detail.id === taskId) {
      setDetail({ ...detail, tags: detail.tags.filter((tag) => tag !== tagToRemove) });
    }
    // If the URL is filtered to the removed tag, the row will fall out of view —
    // that's intentional (it no longer matches).
    const current = (tasks ?? []).find((t) => t.id === taskId);
    const nextTags = (current ? current.tags : []).filter((tag) => tag !== tagToRemove);
    const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tags: nextTags }),
    });
    if (!res.ok) {
      await refreshTasks();
    }
  }

  return (
    <div className="tasks-page">
      <div className="tasks-col">
        <div className="tasks-card">
        <header className="tasks-topbar">
          <h1 className="tasks-topbar-title">Tasks</h1>
          <button
            type="button"
            className="tasks-claude-btn"
            onClick={() => setChatOpen(true)}
          >
            <ClaudeMark size={18} />
            Ask Claude
          </button>
        </header>
        <div className="tasks-qadd">
          <div className="tasks-qadd-main">
            <span className="tasks-qadd-plus" aria-hidden="true">＋</span>
            <input
              className="tasks-qadd-input"
              placeholder="Add a task… e.g. Call João friday #kba @sdk"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void saveDraft();
                }
              }}
              aria-label="Add a task"
            />
            {draft.trim() ? (
              <button
                type="button"
                className="tasks-qadd-save"
                onClick={() => void saveDraft()}
                disabled={!parsed.title || saving}
              >
                Add
              </button>
            ) : null}
          </div>
          {parsed.due || parsed.tags.length > 0 || parsed.opportunity ? (
            <div className="tasks-qadd-parsed" aria-label="Understood as">
              {parsed.due ? (
                <span className="tasks-qadd-chip tasks-qadd-chip-due">
                  due {formatDue(parsed.due.due_by)}
                  <button
                    type="button"
                    onClick={() => setIgnoreDue(true)}
                    title="Keep these words in the title instead"
                    aria-label="Not a due date"
                  >
                    ×
                  </button>
                </span>
              ) : null}
              {parsed.opportunity ? (
                <span className="tasks-qadd-chip tasks-qadd-chip-opp">
                  {parsed.opportunity.title ?? parsed.opportunity.slug}
                  <button
                    type="button"
                    onClick={() => removeFromDraft(/(^|\s)@[\p{L}\p{N}_-]+/u)}
                    aria-label="Remove opportunity"
                  >
                    ×
                  </button>
                </span>
              ) : null}
              {parsed.tags.map((tag) => (
                <span key={tag} className="tasks-qadd-chip">
                  #{tag}
                  <button
                    type="button"
                    onClick={() =>
                      removeFromDraft(new RegExp(`(^|\\s)#${tag.replace(/[-]/g, "\\-")}(?=\\s|$)`, "u"))
                    }
                    aria-label={`Remove tag ${tag}`}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          ) : draft ? null : (
            <div className="tasks-qadd-hint">
              Type a day (friday, tomorrow, 24/10) for a due date, #tag for a tag, @name for an opportunity.
            </div>
          )}
        </div>
        <div className="tasks-groupby" role="tablist" aria-label="Group tasks by">
          <span>Group by</span>
          {(["date", "opportunity"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={groupMode === m}
              className={`tasks-groupby-btn${groupMode === m ? " active" : ""}`}
              onClick={() => setGroupMode(m)}
            >
              {m === "date" ? "Due date" : "Opportunity"}
            </button>
          ))}
        </div>
        {filterTag ? (
          <div className="tasks-filter-chip">
            tag: <code>{filterTag}</code>
            <button
              type="button"
              onClick={() => {
                setFilterTag(null);
                navigate(`/tasks${selectedId ? `/${encodeURIComponent(selectedId)}` : ""}`);
              }}
              aria-label="clear filter"
            >
              ✕
            </button>
          </div>
        ) : null}
        <div className="tasks-list">
          {tasks === null ? (
            <div className="tasks-list-empty">loading…</div>
          ) : visibleTasks.length === 0 ? (
            <div className="tasks-list-empty">
              {filterTag ? `No tasks with tag "${filterTag}"` : "No tasks yet."}
            </div>
          ) : (
            <>
              {groupMode === "date"
                ? (["overdue", "today", "week", "later", "nodue"] as const).map((g) =>
                groups[g].length > 0 ? (
                  <section key={g} className={`tasks-group tasks-group-${g}`}>
                    <h3 className="tasks-group-title">
                      {{
                        overdue: "Overdue",
                        today: "Today",
                        week: "This week",
                        later: "Later",
                        nodue: "No due date",
                      }[g]}
                    </h3>
                    <ul className="tasks-group-rows">
                      {groups[g].flatMap((t) =>
                        renderRowTree(t, byParent, today, selectedId, toggleDone, removeTag, navigate),
                      )}
                    </ul>
                  </section>
                ) : null,
              )
                : oppGroups.map(([key, label, list]) => (
                    <section key={key} className="tasks-group">
                      <h3 className="tasks-group-title">
                        {label} <span className="tasks-group-count">{list.length}</span>
                      </h3>
                      <ul className="tasks-group-rows">
                        {list.flatMap((t) =>
                          renderRowTree(t, byParent, today, selectedId, toggleDone, removeTag, navigate),
                        )}
                      </ul>
                    </section>
                  ))}
              {groups.done.length > 0 ? (
                <section className="tasks-group tasks-group-done">
                  <button
                    type="button"
                    className="tasks-group-title tasks-group-toggle"
                    onClick={() => setDoneOpen((v) => !v)}
                  >
                    Done ({groups.done.length}) {doneOpen ? "▴" : "▾"}
                  </button>
                  {doneOpen ? (
                    <ul className="tasks-group-rows">
                      {groups.done.flatMap((t) =>
                        renderRowTree(t, byParent, today, selectedId, toggleDone, removeTag, navigate),
                      )}
                    </ul>
                  ) : null}
                </section>
              ) : null}
            </>
          )}
        </div>
        </div>
      </div>

      {selectedId ? (
        <>
          <div className="tasks-backdrop" onClick={() => navigate("/tasks")} />
          <aside className="tasks-drawer">
            <button
              type="button"
              className="tasks-drawer-close"
              onClick={() => navigate("/tasks")}
              aria-label="Close task"
            >✕</button>
            {!detail ? (
              <div className="tasks-detail-empty">loading…</div>
            ) : (
              <div className="tasks-detail-inner">
            <header className="tasks-detail-header">
              <input
                type="checkbox"
                className="tasks-detail-check"
                checked={detail.done}
                onChange={(e) => void patchDetail({ done: e.target.checked })}
              />
              {editingTitle ? (
                <textarea
                  className="tasks-detail-title-edit"
                  value={titleDraft}
                  autoFocus
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onBlur={() => {
                    if (titleDraft.trim() && titleDraft.trim() !== detail.title) {
                      void patchDetail({ title: titleDraft.trim() });
                    }
                    setEditingTitle(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      (e.target as HTMLTextAreaElement).blur();
                    }
                    if (e.key === "Escape") { setEditingTitle(false); }
                  }}
                />
              ) : (
                <h2
                  className={`tasks-detail-title${detail.done ? " is-done" : ""}`}
                  onClick={() => { setTitleDraft(detail.title); setEditingTitle(true); }}
                >
                  {detail.title}
                </h2>
              )}
              <div className="tasks-detail-menu-wrap">
                <button
                  type="button"
                  className="tasks-detail-menu-btn"
                  onClick={() => setMenuOpen((v) => !v)}
                  aria-label="Task actions"
                >⋯</button>
                {menuOpen ? (
                  <div className="tasks-detail-menu">
                    <button type="button" className="tasks-detail-menu-delete" onClick={() => void deleteDetail()}>Delete</button>
                  </div>
                ) : null}
              </div>
            </header>
            <div className="tasks-detail-meta">
              {editingMeta === "due" ? (
                <input
                  type="date"
                  autoFocus
                  defaultValue={detail.due_by ?? ""}
                  onBlur={(e) => { void patchDetail({ due_by: e.target.value || null }); setEditingMeta(null); }}
                />
              ) : (
                <button type="button" className="tasks-detail-chip" onClick={() => setEditingMeta("due")}>
                  {detail.due_by ? `due ${detail.due_by}` : "no due date"}
                </button>
              )}
              {editingMeta === "owner" ? (
                <input
                  type="text"
                  autoFocus
                  defaultValue={detail.owner}
                  onBlur={(e) => { void patchDetail({ owner: e.target.value.trim() || "me" }); setEditingMeta(null); }}
                />
              ) : (
                <button type="button" className="tasks-detail-chip" onClick={() => setEditingMeta("owner")}>
                  owner: {detail.owner}
                </button>
              )}
              {editingMeta === "context" ? (
                <select
                  autoFocus
                  defaultValue={detail.opportunity ? `opp:${detail.opportunity}` : ""}
                  onChange={(e) => {
                    const v = e.target.value;
                    void patchDetail({ opportunity: v.startsWith("opp:") ? v.slice(4) : null });
                    setEditingMeta(null);
                  }}
                  onBlur={() => setEditingMeta(null)}
                >
                  <option value="">no context</option>
                  {opps.map((o) => (
                    <option key={o.slug} value={`opp:${o.slug}`}>for: {o.slug}</option>
                  ))}
                </select>
              ) : (
                <button type="button" className="tasks-detail-chip" onClick={() => setEditingMeta("context")}>
                  {detail.opportunity ? `for: ${detail.opportunity}` : "no context"}
                </button>
              )}
              {detail.from_meeting ? (
                <Link className="tasks-detail-chip tasks-detail-chip-meeting" to={`/meetings/${encodeURIComponent(detail.from_meeting)}`}>
                  meeting: {detail.from_meeting}
                </Link>
              ) : null}
              <div className="tasks-detail-tags">
                {detail.tags.map((tag) => (
                  <span key={tag} className="tasks-detail-tag-wrap">
                    <button
                      type="button"
                      className="tasks-detail-tag"
                      onClick={() => {
                        setFilterTag(tag);
                        navigate(`/tasks?tag=${encodeURIComponent(tag)}`);
                      }}
                    >
                      #{tag}
                    </button>
                    <button
                      type="button"
                      className="tasks-detail-tag-remove"
                      onClick={() => void removeTag(detail.id, tag)}
                      aria-label={`Remove tag ${tag}`}
                      title={`Remove tag ${tag}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </div>

            {!detail.parent_task ? (
              <section className="tasks-detail-subtasks">
                <h3>Subtasks</h3>
                <ul>
                  {(tasks ?? []).filter((c) => c.parent_task === detail.id).map((c) => (
                    <li key={c.id} className={c.done ? "is-done" : ""}>
                      <input
                        type="checkbox"
                        checked={c.done}
                        onChange={(e) => void toggleDone(c.id, e.target.checked)}
                      />
                      <button
                        type="button"
                        onClick={() => navigate(`/tasks/${encodeURIComponent(c.id)}`)}
                      >
                        {c.title}
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="tasks-detail-subtask-add">
                  <input
                    type="text"
                    value={newSubtask}
                    onChange={(e) => setNewSubtask(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void addSubtask();
                      }
                    }}
                    placeholder="+ subtask"
                  />
                </div>
              </section>
            ) : null}

            <section className="tasks-detail-body">
              {editingBody ? (
                <textarea
                  autoFocus
                  value={bodyDraft}
                  onChange={(e) => setBodyDraft(e.target.value)}
                  onBlur={() => {
                    if (bodyDraft !== detail.body) void patchDetail({ body: bodyDraft });
                    setEditingBody(false);
                  }}
                />
              ) : (
                <pre
                  className="tasks-detail-text"
                  onClick={() => { setBodyDraft(detail.body); setEditingBody(true); }}
                >
                  {detail.body || "(no description · click to add)"}
                </pre>
              )}
            </section>
              </div>
            )}
          </aside>
        </>
      ) : null}

      {chatOpen ? (
        <>
          <div className="tasks-backdrop" onClick={() => setChatOpen(false)} />
          <aside className="tasks-drawer tasks-chat-drawer pane pane-claude">
            <div className="pane-header">
              <span className="pane-header-title chat-header-title">
                Claude
              </span>
              <button
                type="button"
                className="tasks-drawer-close tasks-drawer-close-inline"
                onClick={() => setChatOpen(false)}
                aria-label="Close chat"
              >✕</button>
            </div>
            <Chat scope={{ kind: "tasks-inbox" }} />
          </aside>
        </>
      ) : null}
    </div>
  );
}
