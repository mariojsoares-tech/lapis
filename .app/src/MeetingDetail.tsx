import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { marked } from "marked";
import type { Meeting } from "./MeetingsView";

type DetailData = {
  meeting: Meeting;
  transcript: string;
  logged_decisions?: string[];
};

export function MeetingDetail({ meeting }: { meeting: Meeting }) {
  const [data, setData] = useState<DetailData | null>(null);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [logged, setLogged] = useState<Set<number>>(new Set());
  const [logging, setLogging] = useState<number | null>(null);
  const [logError, setLogError] = useState<string | null>(null);
  const [opps, setOpps] = useState<{ slug: string; title: string }[] | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [linkBusy, setLinkBusy] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/meetings/${encodeURIComponent(meeting.id)}`)
      .then((r) => r.json())
      .then((d: DetailData) => {
        if (!cancelled) {
          setData(d);
          // Persist logged state: mark any decision whose text already appears
          // in the meeting's thinking log as logged.
          const already = new Set(d.logged_decisions ?? []);
          const initial = new Set<number>();
          d.meeting.decisions.forEach((dec, i) => {
            if (already.has(dec)) initial.add(i);
          });
          setLogged(initial);
        }
      })
      .catch(() => {
        // non-fatal
      });
    return () => { cancelled = true; };
  }, [meeting.id]);

  const logDecision = async (idx: number, decision: string) => {
    setLogging(idx);
    setLogError(null);
    try {
      const res = await fetch(`/api/meetings/${encodeURIComponent(meeting.id)}/log-decision`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      const r = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        logged_to_opportunities?: string[];
        error?: string;
      };
      if (!res.ok || !r.ok) {
        setLogError(r.error ?? `HTTP ${res.status}`);
        return;
      }
      setLogged((s) => new Set(s).add(idx));
    } catch (err) {
      setLogError((err as Error).message);
    } finally {
      setLogging(null);
    }
  };

  const refreshMeeting = async () => {
    const refreshed = (await (
      await fetch(`/api/meetings/${encodeURIComponent(meeting.id)}`)
    ).json()) as DetailData;
    setData(refreshed);
  };

  const togglePicker = async () => {
    setPickerOpen((o) => !o);
    setLinkError(null);
    if (opps === null) {
      try {
        const list = (await (await fetch("/api/opportunities")).json()) as {
          slug: string;
          title: string;
        }[];
        setOpps(Array.isArray(list) ? list : []);
      } catch {
        setOpps([]);
      }
    }
  };

  const setLink = async (slug: string, op: "add" | "remove") => {
    setLinkBusy(slug);
    setLinkError(null);
    try {
      const res = await fetch(
        `/api/meetings/${encodeURIComponent(meeting.id)}/opportunities`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ slug, op }),
        },
      );
      const r = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !r.ok) {
        setLinkError(r.error ?? `HTTP ${res.status}`);
        return;
      }
      await refreshMeeting();
      if (op === "add") setPickerOpen(false);
    } catch (err) {
      setLinkError((err as Error).message);
    } finally {
      setLinkBusy(null);
    }
  };

  if (!data) {
    return <div className="pane-body"><em>Loading…</em></div>;
  }

  const linkable = (opps ?? []).filter(
    (o) => !data.meeting.opportunities.includes(o.slug),
  );

  return (
    <div className="meeting-detail">
      <header className="meeting-detail-head">
        <div className="meeting-detail-meta">
          <span className="meeting-detail-date">{data.meeting.date.slice(0, 10)}</span>
          {data.meeting.participants.length > 0 ? (
            <div className="meeting-detail-participants">
              {data.meeting.participants.map((p) => (
                <span key={p} className="meeting-detail-chip">{p}</span>
              ))}
            </div>
          ) : null}
        </div>
        <div className="meeting-detail-linked">
          <span className="meeting-detail-linked-label">Linked opportunities</span>
          <div className="meeting-detail-linked-chips">
            {data.meeting.opportunities.map((slug) => (
              <span key={slug} className="meeting-detail-linked-chip-wrap">
                <Link
                  to={`/product/${encodeURIComponent(slug)}`}
                  className="meeting-detail-linked-chip"
                >
                  {slug}
                </Link>
                <button
                  type="button"
                  className="meeting-detail-linked-remove"
                  title="Unlink this opportunity"
                  aria-label={`Unlink ${slug}`}
                  disabled={linkBusy === slug}
                  onClick={() => setLink(slug, "remove")}
                >
                  ×
                </button>
              </span>
            ))}
            <button
              type="button"
              className="meeting-detail-linked-add"
              onClick={togglePicker}
            >
              + Connect to opportunity
            </button>
          </div>
          {pickerOpen ? (
            <div className="meeting-detail-linked-picker">
              {opps === null ? (
                <em>Loading…</em>
              ) : linkable.length === 0 ? (
                <em>No other opportunities to link.</em>
              ) : (
                linkable.map((o) => (
                  <button
                    key={o.slug}
                    type="button"
                    className="meeting-detail-linked-pick"
                    disabled={linkBusy === o.slug}
                    onClick={() => setLink(o.slug, "add")}
                  >
                    {linkBusy === o.slug ? "Linking…" : o.title || o.slug}
                  </button>
                ))
              )}
            </div>
          ) : null}
          {linkError ? (
            <div className="meeting-detail-log-error">{linkError}</div>
          ) : null}
        </div>
      </header>

      {data.meeting.summary ? (
        <section className="meeting-detail-section">
          <h3>Summary</h3>
          <div
            className="meeting-detail-summary"
            dangerouslySetInnerHTML={{ __html: marked.parse(data.meeting.summary) as string }}
          />
        </section>
      ) : null}

      {data.meeting.decisions.length > 0 ? (
        <section className="meeting-detail-section">
          <h3>Decisions</h3>
          <ol className="meeting-detail-decisions">
            {data.meeting.decisions.map((d, i) => (
              <li key={i} className="meeting-detail-decision-row">
                <span className="meeting-detail-decision-text">{d}</span>
                {logged.has(i) ? (
                  <span className="meeting-detail-logged">Logged ✓</span>
                ) : (
                  <button
                    type="button"
                    className="meeting-detail-log-btn"
                    disabled={logging === i}
                    onClick={() => logDecision(i, d)}
                  >
                    {logging === i ? "Logging…" : "Log as decision"}
                  </button>
                )}
              </li>
            ))}
          </ol>
          {logError ? <div className="meeting-detail-log-error">{logError}</div> : null}
        </section>
      ) : null}

      {data.meeting.next_steps.length > 0 ? (
        <section className="meeting-detail-section">
          <h3>Next steps</h3>
          <ul className="meeting-detail-next-steps">
            {data.meeting.next_steps.map((s, i) => (
              <li key={i} className={"meeting-detail-step" + (s.done ? " done" : "")}>
                <input type="checkbox" disabled checked={s.done} readOnly />
                {s.owner ? <strong>{s.owner}</strong> : null}
                <span className="meeting-detail-step-text">{s.text}</span>
                {s.task_id ? (
                  <Link
                    className="meeting-detail-step-task-chip"
                    to={`/tasks/${encodeURIComponent(s.task_id)}`}
                  >
                    ✓ task
                  </Link>
                ) : (
                  <button
                    type="button"
                    className="meeting-detail-step-add-task"
                    onClick={async () => {
                      const res = await fetch("/api/tasks", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          title: s.text,
                          owner: s.owner ?? "me",
                          from_meeting: meeting.id,
                          _next_step_index: i,
                        }),
                      });
                      if (!res.ok) return;
                      // Refresh the meeting so task_id appears on the next-step row.
                      const refreshed = (await (await fetch(`/api/meetings/${encodeURIComponent(meeting.id)}`)).json()) as DetailData;
                      setData(refreshed);
                    }}
                  >
                    → Add as task
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {data.meeting.transcript_present ? (
        <section className="meeting-detail-section">
          <button
            type="button"
            className="meeting-detail-transcript-toggle"
            onClick={() => setTranscriptOpen((o) => !o)}
          >
            {transcriptOpen ? "Hide transcript" : "Show transcript"}
          </button>
          {transcriptOpen ? (
            <pre className="meeting-detail-transcript">{data.transcript}</pre>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
