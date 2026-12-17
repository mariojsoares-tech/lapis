import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Chat } from "./Chat";
import { MobilePaneTabs } from "./MobilePaneTabs";
import { MeetingDetail, downloadMeetingMarkdown } from "./MeetingDetail";

export type Meeting = {
  id: string;
  title: string;
  date: string;
  participants: string[];
  opportunities: string[];
  summary: string;
  decisions: string[];
  next_steps: { text: string; owner: string | null; done: boolean; task_id: string | null }[];
  transcript_present: boolean;
  policy_redacted?: string[];
  created: string;
  mtime: number;
  search_text?: string;
};

function relativeDate(iso: string): string {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const diffMs = Date.now() - t;
  if (diffMs < 0) return "now";
  const sec = Math.floor(diffMs / 1000);
  if (sec < 3600) return `${Math.max(1, Math.floor(sec / 60))}m`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h`;
  if (sec < 30 * 86400) return `${Math.floor(sec / 86400)}d`;
  return new Date(iso).toLocaleDateString();
}

function groupByMonth(meetings: Meeting[]): { label: string; items: Meeting[] }[] {
  const map = new Map<string, Meeting[]>();
  for (const m of meetings) {
    const d = new Date(m.date);
    const label = d.toLocaleDateString(undefined, { year: "numeric", month: "long" });
    const arr = map.get(label) ?? [];
    arr.push(m);
    map.set(label, arr);
  }
  return [...map.entries()].map(([label, items]) => ({ label, items }));
}

// Local-time YYYY-MM-DD key, used to match meetings to calendar cells.
function dayKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

function MeetingCalendar({
  monthDate,
  meetingDays,
  selectedDay,
  onSelectDay,
  onShiftMonth,
}: {
  monthDate: Date;
  meetingDays: Set<string>;
  selectedDay: string | null;
  onSelectDay: (day: string) => void;
  onShiftMonth: (delta: number) => void;
}) {
  const year = monthDate.getFullYear();
  const month = monthDate.getMonth();
  const first = new Date(year, month, 1);
  // Convert JS Sunday-first (0) to Monday-first offset.
  const offset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [];
  for (let i = 0; i < offset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  const monthLabel = first.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });

  return (
    <div className="meeting-calendar">
      <div className="meeting-calendar-head">
        <button
          type="button"
          className="meeting-calendar-nav"
          aria-label="Previous month"
          onClick={() => onShiftMonth(-1)}
        >
          ‹
        </button>
        <span className="meeting-calendar-month">{monthLabel}</span>
        <button
          type="button"
          className="meeting-calendar-nav"
          aria-label="Next month"
          onClick={() => onShiftMonth(1)}
        >
          ›
        </button>
      </div>
      <div className="meeting-calendar-grid">
        {WEEKDAYS.map((w) => (
          <span key={w} className="meeting-calendar-weekday">{w}</span>
        ))}
        {cells.map((d, i) => {
          if (d === null) return <span key={`b${i}`} className="meeting-calendar-cell empty" />;
          const key = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
          const hasMeeting = meetingDays.has(key);
          const isSelected = selectedDay === key;
          return (
            <button
              key={key}
              type="button"
              className={
                "meeting-calendar-cell" +
                (hasMeeting ? " has-meeting" : "") +
                (isSelected ? " selected" : "")
              }
              onClick={() => onSelectDay(key)}
            >
              {d}
              {hasMeeting ? <span className="meeting-calendar-dot" /> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function MeetingsView() {
  const { id: routeId } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const [meetings, setMeetings] = useState<Meeting[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadMeetings = useCallback(async () => {
    try {
      const r = await fetch("/api/meetings");
      const data = (await r.json()) as { meetings: Meeting[] };
      setMeetings(data.meetings ?? []);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    loadMeetings();
  }, [loadMeetings]);

  const [pendingDraft, setPendingDraft] = useState("");
  const [search, setSearch] = useState("");
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [calShift, setCalShift] = useState(0);
  // Phone width shows one pane at a time. Opening a meeting link lands on the
  // meeting; the Meetings menu item lands on the list.
  const [mobilePane, setMobilePane] = useState<"list" | "main" | "chat">(
    routeId ? "main" : "list",
  );

  const selected = meetings?.find((m) => m.id === routeId) ?? null;

  // Open the latest meeting instead of an empty page. "+ New meeting" stays on
  // /meetings (with the /meeting draft) so a new transcript can be pasted.
  useEffect(() => {
    if (!routeId && !pendingDraft && meetings && meetings.length > 0) {
      navigate(`/meetings/${meetings[0].id}`, { replace: true });
    }
  }, [routeId, pendingDraft, meetings, navigate]);

  const all = meetings ?? [];
  const meetingDays = new Set(all.map((m) => dayKey(m.date)));

  // The displayed calendar month: most recent meeting's month (or today),
  // shifted by the prev/next chevrons.
  const baseMonth = all.length > 0 ? new Date(all[0].date) : new Date();
  const calMonth = new Date(baseMonth.getFullYear(), baseMonth.getMonth() + calShift, 1);

  const q = search.trim().toLowerCase();
  const filtered = all.filter((m) => {
    if (selectedDay && dayKey(m.date) !== selectedDay) return false;
    if (q) {
      const haystack = m.search_text ?? m.title.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
  const groups = groupByMonth(filtered);

  const clearDay = () => setSelectedDay(null);
  const selectDay = (day: string) =>
    setSelectedDay((cur) => (cur === day ? null : day));

  const renderMeetingRow = (m: Meeting) => (
    <button
      key={m.id}
      type="button"
      className={"meeting-row" + (m.id === routeId ? " meeting-row-active" : "")}
      onClick={() => {
        navigate(`/meetings/${m.id}`);
        setMobilePane("main");
      }}
    >
      <div className="meeting-row-title">{m.title}</div>
      <div className="meeting-row-meta">
        <span className="meeting-row-date">{relativeDate(m.date)}</span>
        {m.opportunities.length > 0 ? (
          <span className="meeting-row-linked">
            {m.opportunities.slice(0, 2).join(", ")}
            {m.opportunities.length > 2 ? ` +${m.opportunities.length - 2}` : ""}
          </span>
        ) : null}
      </div>
      {m.participants.length > 0 ? (
        <div className="meeting-row-participants">
          {m.participants.slice(0, 3).map((p) => (
            <span key={p} className="meeting-row-chip">{p}</span>
          ))}
          {m.participants.length > 3 ? (
            <span className="meeting-row-chip-more">+{m.participants.length - 3}</span>
          ) : null}
        </div>
      ) : null}
    </button>
  );

  return (
    <div className="app app-meetings" data-mobile-pane={mobilePane}>
      <MobilePaneTabs
        tabs={[
          { id: "list", label: "All meetings" },
          { id: "main", label: selected ? "Meeting" : "New meeting" },
          { id: "chat", label: "Claude" },
        ]}
        value={mobilePane}
        onChange={setMobilePane}
      />
      <aside className="pane meetings-rail">
        <div className="pane-header">
          <span className="pane-header-title">Meetings</span>
          <button
            type="button"
            className="rail-new"
            onClick={() => {
              setMobilePane("chat");
              navigate("/meetings");
              setPendingDraft("/meeting ");
            }}
          >
            + New meeting
          </button>
        </div>
        {meetings && meetings.length > 0 ? (
          <div className="meetings-filters">
            <input
              className="meetings-search"
              type="search"
              placeholder="Search meeting topics…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <MeetingCalendar
              monthDate={calMonth}
              meetingDays={meetingDays}
              selectedDay={selectedDay}
              onSelectDay={selectDay}
              onShiftMonth={(delta) => setCalShift((s) => s + delta)}
            />
            {selectedDay ? (
              <button type="button" className="meetings-day-chip" onClick={clearDay}>
                {new Date(selectedDay + "T00:00:00").toLocaleDateString(undefined, {
                  day: "numeric",
                  month: "short",
                })}
                <span className="meetings-day-chip-x" aria-hidden="true">✕</span>
              </button>
            ) : null}
          </div>
        ) : null}
        <div className="rail-list meetings-rail-list">
          {meetings === null ? (
            <div className="pane-body"><em>Loading…</em></div>
          ) : meetings.length === 0 ? (
            <div className="pane-body">
              <em>
                No meetings yet. Open an opportunity and run /meeting &lt;transcript&gt; in chat to add one.
              </em>
            </div>
          ) : filtered.length === 0 ? (
            <div className="pane-body">
              <em>{selectedDay ? "No meetings on this day." : "No meetings match."}</em>
            </div>
          ) : selectedDay ? (
            <div className="meetings-group">
              {filtered.map((m) => renderMeetingRow(m))}
            </div>
          ) : (
            groups.map((g) => (
              <div key={g.label} className="meetings-group">
                <div className="meetings-group-label">{g.label}</div>
                {g.items.map((m) => renderMeetingRow(m))}
              </div>
            ))
          )}
        </div>
        {error ? <div className="status error">{error}</div> : null}
      </aside>

      <main className="pane">
        <div className="pane-header">
          <span className="pane-header-title">
            {selected ? selected.title : "New meeting"}
          </span>
          {selected ? (
            <div className="pane-header-actions">
              <button
                type="button"
                className="header-button"
                title="Download the summary, decisions and next steps as Markdown"
                onClick={() =>
                  downloadMeetingMarkdown(selected.id).catch((err) =>
                    window.alert(`Export failed: ${(err as Error).message}`),
                  )
                }
              >
                Export ↓
              </button>
            </div>
          ) : null}
        </div>
        {selected ? (
          <MeetingDetail meeting={selected} />
        ) : (
          <div className="pane-body">
            <em>Paste the meeting transcript after /meeting in the chat on the right, then send it.</em>
          </div>
        )}
      </main>

      <aside className="pane pane-claude">
        <div className="pane-header">
          <span className="pane-header-title chat-header-title">
            Claude
          </span>
        </div>
        {selected ? (
          <Chat
            scope={{ kind: "meeting", id: selected.id }}
            onTurnComplete={loadMeetings}
            key={selected.id}
          />
        ) : (
          <Chat
            scope={{ kind: "meetings-inbox" }}
            initialDraft={pendingDraft}
            onTurnComplete={loadMeetings}
            key="inbox"
          />
        )}
      </aside>
    </div>
  );
}
