import { PHASE_NEXT_STEP, commandByName } from "./commands";
import { displayToolName, useProfile } from "./profile";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { marked } from "marked";

export type IceScores = {
  business?: number;
  users?: number;
  effort?: number;
  confidence?: number;
  time?: number;
};

export type TimelineItem = {
  name: string;
  path: string;
  type: string;
  phase: string;
  title: string;
  created: string;
  revised?: string;
  source: string | null;
  body: string;
  mtime: number;
  ice?: IceScores;
  url?: string | null;
  artifact?: string | null;
  segment?: string | null;
  meeting_id?: string;
  participant_count?: number;
};

// Card types that can be shared as a Claude artifact page from the ⋯ menu.
const SHAREABLE_TYPES = new Set(["research", "council", "positioning", "measurement"]);

// A story card's text for the ticket description: everything above the
// "Open questions" section, which is for the PM only.
function storyTextForTicket(body: string): string {
  const cut = body.search(/^#{1,3}\s*Open questions/im);
  return (cut >= 0 ? body.slice(0, cut) : body).trim().replaceAll("**", "");
}

// Which external tool a card links to, by card type.
function linkProviderForType(type: string, roadmapLabel: string): string {
  if (type === "opportunity" || type === "roadmap-item" || type === "feedback") {
    return roadmapLabel;
  }
  if (type === "research" || type === "shaping" || type === "business-case")
    return "Confluence";
  if (type === "prototype") return "Claude design";
  return "Jira";
}

// A short key to show in the link pill, or null (then show "Open in <provider>").
function linkKeyFromUrl(url: string, provider: string): string | null {
  if (provider === "Jira") return jiraKeyFromUrl(url);
  if (provider !== "Confluence" && provider !== "Claude design") {
    const m = url.match(/\/([A-Z][A-Z0-9]+-\d+)(?:[/?#]|$)/i);
    return m ? m[1].toUpperCase() : null;
  }
  return null; // Confluence URLs have no clean short key
}

function jiraKeyFromUrl(url: string): string | null {
  const m = url.match(/\/browse\/([A-Z][A-Z0-9]+-\d+)/i);
  return m ? m[1].toUpperCase() : null;
}

marked.setOptions({ gfm: true, breaks: false });

function feedbackSource(body: string): string | null {
  const m = body.match(/https?:\/\/([^/\s)]+)/);
  if (!m) return null;
  const host = m[1].replace(/^www\./, "");
  const parts = host.split(".");
  if (parts.length >= 2) return parts[parts.length - 2];
  return parts[0];
}

function relativeAge(iso: string): string {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const diffMs = Date.now() - t;
  if (diffMs < 0) return "now";
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) return "just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
  if (diffSec < 30 * 86400) return `${Math.floor(diffSec / 86400)}d`;
  return new Date(iso).toLocaleDateString();
}

function IcePipRow({ label, value }: { label: string; value?: number }) {
  if (value === undefined) {
    return (
      <div className="phase-ice-row">
        <span className="phase-ice-label">{label}</span>
        <span className="phase-ice-pips" aria-label="not scored">
          {[1, 2, 3, 4, 5].map((n) => (
            <span key={n} className="pip" />
          ))}
        </span>
      </div>
    );
  }
  const clamped = Math.max(1, Math.min(5, Math.round(value)));
  return (
    <div className="phase-ice-row">
      <span className="phase-ice-label">{label}</span>
      <span className="phase-ice-pips" aria-label={`${clamped} of 5`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} className={"pip" + (n <= clamped ? " filled" : "")} />
        ))}
      </span>
    </div>
  );
}

/**
 * Priority Score = (User Impact + Time Criticality) / Effort, scaled to 0-100
 * (max raw = (5 + 5) / 1 = 10, so we multiply by 10).
 * Confidence and Business Impact are deliberately not in the formula: Confidence
 * gates how much to trust the User Impact score, and Business Impact 4-5 gates
 * escalation to the decision room as a "major initiative".
 * A missing Time Criticality (older opportunities) counts as 1 — flat cost of delay.
 */
export function priorityScore(ice: { users: number; effort: number; time?: number }): number {
  const tc = ice.time ?? 1;
  const x = ice.effort > 0 ? ice.effort : 1;
  return Math.round(((ice.users + tc) / x) * 10);
}

export function iceTier(score: number): "S" | "A" | "B" | "C" {
  if (score >= 50) return "S";
  if (score >= 25) return "A";
  if (score >= 12) return "B";
  return "C";
}

// The decision-room gate: Effort 4-5 (or the doc's cross-squad / pricing / market /
// regulatory criteria, which scores can't see) or Business Impact 4-5.
export function isMajorInitiative(ice: { business: number; effort: number }): boolean {
  return ice.effort >= 4 || ice.business >= 4;
}

type PhaseNode = { id: string; label: string; children?: PhaseNode[] };

const PHASE_TREE: PhaseNode[] = [
  {
    id: "discovery",
    label: "Discovery",
    children: [
      { id: "feedback", label: "Feedback" },
      { id: "opportunity", label: "Opportunity" },
      { id: "research", label: "Research" },
      { id: "roadmap", label: "Roadmap" },
      { id: "prototyping", label: "Prototype" },
    ],
  },
  {
    id: "shaping",
    label: "Shaping",
    children: [
      { id: "design", label: "Design" },
      { id: "development", label: "Development" },
    ],
  },
  {
    id: "launch",
    label: "Launch",
    children: [{ id: "measurement", label: "Measure" }],
  },
  { id: "other", label: "Meetings" },
];

// Flat list of leaf phase ids used for grouping items.
const LEAF_PHASES = [
  "feedback",
  "opportunity",
  "research",
  "roadmap",
  "prototyping",
  "design",
  "development",
  "measurement",
  "other",
];

const TYPE_LABELS: Record<string, string> = {
  opportunity: "opportunity",
  feedback: "feedback",
  research: "research",
  decision: "decision",
  prototype: "prototype",
  "design-task": "design task",
  "impl-task": "impl task",
  epic: "epic",
  story: "user story",
  "roadmap-item": "roadmap item",
  measurement: "measurement",
  spec: "spec",
  "jira-ticket": "jira",
  other: "other",
};

function typeClass(type: string): string {
  return `card card-${type.replace(/[^a-z0-9-]/gi, "")}`;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function bodyExcerpt(body: string, max = 240): string {
  const trimmed = body.trim();
  if (trimmed.length <= max) return trimmed;
  return trimmed.slice(0, max) + "…";
}

type ThinkingLog = { exists: boolean; body: string };

type LogVerdict = "forward" | "park" | "decision" | null;
type LogEntry = {
  ts: string;
  date: string;
  time: string;
  text: string;
  reason: string | null;
  verdict: LogVerdict;
};

function parseLogEntries(body: string): LogEntry[] {
  // Format: `### YYYY-MM-DD HH:MM [verdict]?\n<text>` repeated. Anything before
  // the first heading is preamble and ignored. The [verdict] is optional and
  // can be "forward" or "park". The body of an entry may contain a line
  // starting with "Reason: " which becomes a separate field.
  // End each entry at the next `### ` heading or true end-of-string. (JS regex
  // has no `\Z`; `(?![\s\S])` is the end-of-input assertion, otherwise the last
  // entry in the file would never match.)
  const re =
    /^###\s+(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})(?:\s+\[(forward|park|decision)\])?\n([\s\S]*?)(?=^###\s|(?![\s\S]))/gm;
  const entries: LogEntry[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(body)) !== null) {
    const raw = m[4].trim();
    // Split "Reason: ..." line out of the entry body, if present.
    const reasonMatch = raw.match(/^Reason:\s*([\s\S]*)$/m);
    let text = raw;
    let reason: string | null = null;
    if (reasonMatch) {
      reason = reasonMatch[1].trim();
      text = raw.slice(0, reasonMatch.index).replace(/\s+$/, "");
    }
    entries.push({
      ts: `${m[1]} ${m[2]}`,
      date: m[1],
      time: m[2],
      verdict: (m[3] as LogVerdict) ?? null,
      text,
      reason,
    });
  }
  // Newest first.
  entries.sort((a, b) => (a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0));
  return entries;
}

function formatLogDate(dateStr: string): string {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function ThinkingLogDrawer({
  slug,
  open,
  onClose,
}: {
  slug: string;
  open: boolean;
  onClose: () => void;
}) {
  const [data, setData] = useState<ThinkingLog | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetch(`/api/opportunities/${encodeURIComponent(slug)}/thinking-log`)
      .then((r) => r.json())
      .then((d: ThinkingLog) => {
        if (!cancelled) setData(d);
      })
      .catch(() => {
        if (!cancelled) setData({ exists: false, body: "" });
      });
    return () => {
      cancelled = true;
    };
  }, [open, slug]);

  const entries = useMemo(
    () => (data?.body ? parseLogEntries(data.body) : []),
    [data?.body],
  );

  return (
    <div className={`drawer${open ? " drawer-open" : ""}`} aria-hidden={!open}>
      <div className="drawer-head">
        <span>Thinking log</span>
        <button type="button" className="drawer-close" onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>
      <div className="drawer-body">
        {data === null ? (
          <em>Loading…</em>
        ) : !data.exists || entries.length === 0 ? (
          <em>
            Empty. Claude appends a timestamped entry whenever a chat turn contains a
            decision, new fact, or changed mind. You can also force one with{" "}
            <code>/log &lt;text&gt;</code>.
          </em>
        ) : (
          <ol className="log-timeline">
            {entries.map((e, i) => {
              const html = marked.parse(e.text) as string;
              const reasonHtml = e.reason ? (marked.parseInline(e.reason) as string) : "";
              const showDateLabel =
                i === 0 || entries[i - 1].date !== e.date;
              return (
                <li key={e.ts + ":" + i} className="log-entry">
                  {showDateLabel ? (
                    <div className="log-date-label">{formatLogDate(e.date)}</div>
                  ) : null}
                  <div className={`log-entry-row log-${e.verdict ?? "neutral"}`}>
                    <div className="log-dot" aria-hidden="true">
                      {e.verdict === "forward" ? (
                        <span className="icon icon-sm log-dot-icon">check</span>
                      ) : e.verdict === "park" ? (
                        <span className="icon icon-sm log-dot-icon">close</span>
                      ) : e.verdict === "decision" ? (
                        <span className="icon icon-sm log-dot-icon">gavel</span>
                      ) : null}
                    </div>
                    <div className="log-card">
                      <div className="log-time">
                        {e.time}
                        {e.verdict === "forward" ? (
                          <span className="log-verdict-tag forward">moving forward</span>
                        ) : e.verdict === "park" ? (
                          <span className="log-verdict-tag park">parked</span>
                        ) : e.verdict === "decision" ? (
                          <span className="log-verdict-tag decision">decision</span>
                        ) : null}
                      </div>
                      <div
                        className="log-text"
                        dangerouslySetInnerHTML={{ __html: html }}
                      />
                      {e.reason ? (
                        <div className="log-reason">
                          <span className="log-reason-label">Reason</span>
                          <span
                            className="log-reason-text"
                            dangerouslySetInnerHTML={{ __html: reasonHtml }}
                          />
                        </div>
                      ) : e.verdict === "forward" || e.verdict === "park" ? (
                        <div className="log-reason log-reason-missing">
                          Reason not recorded. Edit the file to add one.
                        </div>
                      ) : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}

type PhaseStatus = { locked: boolean; block_reason: string | null };

type TimelineResponse = {
  items: TimelineItem[];
  phase_summaries: Record<string, string>;
  phase_status: Record<string, PhaseStatus>;
};

export function Timeline({
  slug,
  onRunCommand,
}: {
  slug: string;
  /** Runs a chat command (e.g. "market-research") from a next-step button. */
  onRunCommand?: (name: string) => void;
}) {
  const navigate = useNavigate();
  // Customer segments a feedback item can come from (frontmatter `segment:`).
  const profile = useProfile();
  const SEGMENTS = profile?.segments ?? [];
  const roadmapLabel = profile?.roadmap?.kind ? displayToolName(profile.roadmap.kind) : "Roadmap";
  const [items, setItems] = useState<TimelineItem[] | null>(null);
  const [phaseStatus, setPhaseStatus] = useState<Record<string, PhaseStatus>>({});
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [activePhase, setActivePhase] = useState<string>(LEAF_PHASES[0]);
  const sectionRefs = useRef<Map<string, HTMLElement>>(new Map());
  const sectionsScrollRef = useRef<HTMLDivElement | null>(null);
  const [menuPath, setMenuPath] = useState<string | null>(null);
  // Which story copy button was just used, to show "Copied" for a moment.
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copyStory = (key: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((k) => (k === key ? null : k)), 1500);
  };
  const [editingPath, setEditingPath] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [urlEditPath, setUrlEditPath] = useState<string | null>(null);
  const [urlDraft, setUrlDraft] = useState("");
  const [urlSaving, setUrlSaving] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);
  // Share-as-page state per card path. Sharing runs a headless Claude job on
  // the server (1–3 min); we poll share-status until it settles.
  const [shareRunning, setShareRunning] = useState<Set<string>>(new Set());
  const [shareErrors, setShareErrors] = useState<Record<string, string>>({});
  const load = useCallback(async (s: string) => {
    try {
      const res = await fetch(`/api/opportunities/${encodeURIComponent(s)}/timeline`);
      if (!res.ok) throw new Error(`timeline HTTP ${res.status}`);
      const data: TimelineResponse = await res.json();
      setItems(data.items);
      setPhaseStatus(data.phase_status ?? {});
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    setItems(null);
    setExpanded(new Set());
    setActivePhase(LEAF_PHASES[0]);
    load(slug);
  }, [slug, load]);

  useEffect(() => {
    const es = new EventSource("/api/events");
    es.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === "fs" && msg.slug === slug) {
          load(slug);
        }
      } catch {
        // ignore malformed events
      }
    };
    return () => es.close();
  }, [slug, load]);

  // Auto-summarize phases whenever their card content changes. The server is
  // idempotent (it only regenerates stale phases), so this is safe to call on
  // every content change. A content fingerprint guards against re-firing on
  // summary-only updates (which do not change item mtimes).
  const contentKey = useMemo(
    () =>
      items
        ? items
            .filter((i) => i.type !== "jira-ticket" && i.type !== "meeting-ref")
            .map((i) => `${i.phase}:${i.name}:${i.mtime}`)
            .sort()
            .join("|")
        : "",
    [items],
  );
  useEffect(() => {
    if (contentKey === "") return;
    const ac = new AbortController();
    fetch(`/api/opportunities/${encodeURIComponent(slug)}/summarize`, {
      method: "POST",
      signal: ac.signal,
    }).catch(() => {
      // non-fatal; summaries just stay as they were
    });
    return () => ac.abort();
  }, [slug, contentKey]);

  const grouped = useMemo(() => {
    const m = new Map<string, TimelineItem[]>();
    for (const p of LEAF_PHASES) m.set(p, []);
    if (items) {
      for (const it of items) {
        const target = m.get(it.phase) ?? m.get("other")!;
        target.push(it);
      }
    }
    return m;
  }, [items]);

  // Track active phase via IntersectionObserver on each section.
  useEffect(() => {
    if (!items) return;
    const root = sectionsScrollRef.current;
    if (!root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) {
          const id = visible[0].target.getAttribute("data-phase");
          if (id) setActivePhase(id);
        }
      },
      { root, threshold: 0, rootMargin: "-40% 0px -55% 0px" },
    );
    for (const el of sectionRefs.current.values()) observer.observe(el);
    return () => observer.disconnect();
  }, [items]);

  const toggle = useCallback((path: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }, []);

  const openInEditor = useCallback(async (path: string) => {
    await fetch("/api/files/open", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path }),
    });
  }, []);

  const startShare = useCallback(
    async (it: TimelineItem) => {
      setShareErrors((prev) => {
        const next = { ...prev };
        delete next[it.path];
        return next;
      });
      setShareRunning((prev) => new Set(prev).add(it.path));
      const finish = (error?: string) => {
        setShareRunning((prev) => {
          const next = new Set(prev);
          next.delete(it.path);
          return next;
        });
        if (error) setShareErrors((prev) => ({ ...prev, [it.path]: error }));
      };
      try {
        const res = await fetch(
          `/api/opportunities/${encodeURIComponent(slug)}/cards/share`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ name: it.name }),
          },
        );
        const data = await res.json();
        if (!res.ok && res.status !== 409) {
          finish(data?.error ?? `share failed (HTTP ${res.status})`);
          return;
        }
        // Poll until the background job settles. The job normally takes 1–3
        // minutes; poll every 3s with a 10-minute safety cap.
        for (let i = 0; i < 200; i++) {
          await new Promise((r) => setTimeout(r, 3000));
          const sres = await fetch(
            `/api/opportunities/${encodeURIComponent(slug)}/cards/share-status?name=${encodeURIComponent(it.name)}`,
          );
          if (!sres.ok) continue;
          const { state } = await sres.json();
          if (state?.status === "success") {
            finish();
            load(slug);
            return;
          }
          if (state?.status === "error" || state?.status === "idle") {
            finish(state?.error ?? "share failed, try again");
            return;
          }
        }
        finish("share timed out, try again");
      } catch (err) {
        finish((err as Error).message);
      }
    },
    [slug, load],
  );

  const jumpToPhase = useCallback((id: string) => {
    const el = sectionRefs.current.get(id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    setActivePhase(id);
  }, []);

  const startEdit = useCallback((it: TimelineItem) => {
    setMenuPath(null);
    setEditingPath(it.path);
    setEditTitle(it.title);
    setEditBody(it.body);
  }, []);

  const cancelEdit = useCallback(() => {
    setEditingPath(null);
    setEditTitle("");
    setEditBody("");
  }, []);

  const startUrlEdit = useCallback((it: TimelineItem) => {
    setMenuPath(null);
    setUrlEditPath(it.path);
    setUrlDraft(it.url ?? "");
    setUrlError(null);
  }, []);

  const cancelUrlEdit = useCallback(() => {
    setUrlEditPath(null);
    setUrlDraft("");
    setUrlError(null);
  }, []);

  const saveUrl = useCallback(
    async (it: TimelineItem, urlValue: string) => {
      setUrlSaving(true);
      setUrlError(null);
      try {
        const res = await fetch(
          `/api/opportunities/${encodeURIComponent(slug)}/cards/set-url`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ name: it.name, url: urlValue }),
          },
        );
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          url?: string | null;
          error?: string;
        };
        if (!res.ok || !data.ok) {
          setUrlError(data.error ?? `HTTP ${res.status}`);
          return;
        }
        setUrlEditPath(null);
        setUrlDraft("");
        await load(slug);
      } catch (err) {
        setUrlError((err as Error).message);
      } finally {
        setUrlSaving(false);
      }
    },
    [slug, load],
  );

  const saveSegment = useCallback(
    async (it: TimelineItem, segment: string) => {
      setMenuPath(null);
      try {
        const res = await fetch(
          `/api/opportunities/${encodeURIComponent(slug)}/cards/set-segment`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ name: it.name, segment }),
          },
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        await load(slug);
      } catch (err) {
        setError((err as Error).message);
      }
    },
    [slug, load],
  );

  const saveEdit = useCallback(
    async (it: TimelineItem) => {
      setSavingEdit(true);
      try {
        const res = await fetch(
          `/api/opportunities/${encodeURIComponent(slug)}/cards/update`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ name: it.name, title: editTitle, body: editBody }),
          },
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        setEditingPath(null);
        await load(slug);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setSavingEdit(false);
      }
    },
    [slug, editTitle, editBody, load],
  );

  const deleteCard = useCallback(
    async (it: TimelineItem) => {
      const ok = window.confirm(
        `Move "${it.title}" to trash? The file moves to ${slug}/_trash/ and the card leaves the Lifecycle. You can restore it from there.`,
      );
      if (!ok) return;
      setMenuPath(null);
      try {
        const res = await fetch(
          `/api/opportunities/${encodeURIComponent(slug)}/cards/delete`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ name: it.name }),
          },
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        await load(slug);
      } catch (err) {
        setError((err as Error).message);
      }
    },
    [slug, load],
  );

  // Close the per-card actions menu on any outside click.
  useEffect(() => {
    if (!menuPath) return;
    const close = () => setMenuPath(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [menuPath]);

  if (error) return <div className="pane-body error">timeline error: {error}</div>;

  const renderPipelineNode = (node: PhaseNode) => {
    const status = phaseStatus[node.id];
    const locked = !!status?.locked;
    const count = grouped.get(node.id)?.length ?? 0;
    const isActive = activePhase === node.id;
    return (
      <button
        key={node.id}
        type="button"
        className={
          "pipeline-node" +
          (isActive ? " active" : "") +
          (count === 0 ? " empty" : "") +
          (locked ? " locked" : "")
        }
        onClick={() => jumpToPhase(node.id)}
        title={locked ? status?.block_reason ?? "Locked" : node.label}
      >
        <span className="pipeline-dot" aria-hidden="true">
          {locked ? <span className="icon pipeline-lock">lock</span> : null}
        </span>
        <span className="pipeline-label">{node.label}</span>
        {count > 0 ? <span className="pipeline-count">{count}</span> : null}
      </button>
    );
  };

  // Sections are only rendered for phases that have content; empty and
  // locked phases collapse into the "Further down the road" strip below.
  const renderPhaseSection = (node: PhaseNode, isChild = false) => {
    const list = grouped.get(node.id) ?? [];
    const status = phaseStatus[node.id];
    const locked = !!status?.locked;
    const iceCard =
      node.id === "opportunity"
        ? list.find(
            (it) =>
              it.type === "opportunity" &&
              it.ice !== undefined &&
              typeof it.ice.business === "number" &&
              typeof it.ice.users === "number" &&
              typeof it.ice.effort === "number" &&
              typeof it.ice.confidence === "number",
          )
        : undefined;
    const ice = iceCard?.ice;
    return (
      <section
        key={node.id}
        className={`phase-section${locked ? " locked" : ""}${isChild ? " child" : ""}${node.id === "feedback" ? " feedback-grid" : ""}`}
        data-phase={node.id}
        ref={(el) => {
          if (el) sectionRefs.current.set(node.id, el);
          else sectionRefs.current.delete(node.id);
        }}
      >
        <h3>
          {locked ? <span className="phase-section-lock">🔒 </span> : null}
          {node.label}
          {list.length > 0 ? (
            <span className="phase-section-count">{list.length}</span>
          ) : null}
        </h3>
        {ice ? (
          <div className="phase-ice" aria-label="Priority scoring">
            <div className="phase-ice-pips-grid">
              <IcePipRow label="Users" value={ice.users as number} />
              <IcePipRow label="Time crit." value={ice.time} />
              <IcePipRow label="Effort" value={ice.effort as number} />
              <IcePipRow label="Confidence" value={ice.confidence as number} />
              <IcePipRow label="Business" value={ice.business as number} />
            </div>
            {(() => {
              const score = priorityScore({
                users: ice.users as number,
                effort: ice.effort as number,
                time: ice.time,
              });
              const tier = iceTier(score);
              const major = isMajorInitiative({
                business: ice.business as number,
                effort: ice.effort as number,
              });
              return (
                <div className="phase-ice-score">
                  <span className="phase-ice-score-label">Priority</span>
                  <div className="phase-ice-score-row">
                    <span className="phase-ice-score-value">{score}</span>
                    <span className={`phase-ice-tier phase-ice-tier-${tier.toLowerCase()}`}>
                      {tier}
                    </span>
                  </div>
                  <span className="phase-ice-score-formula">
                    (users + time crit.) ÷ effort
                  </span>
                  {major ? (
                    <span className="phase-ice-gate">Major initiative · decision room</span>
                  ) : null}
                </div>
              );
            })()}
          </div>
        ) : null}
        {locked ? (
          <div className="phase-section-locked-msg">
            {status?.block_reason ?? "Locked."}
          </div>
        ) : null}
        {list.map((it) => {
            const isJira = it.type === "jira-ticket";
            const isExpanded = expanded.has(it.path);
            const isEditing = editingPath === it.path;

            if (isEditing) {
              return (
                <article
                  key={it.path}
                  className={`${typeClass(it.type)} card-editing`}
                  onClick={(e) => e.stopPropagation()}
                >
                  <header className="card-head">
                    <span className="card-type">
                      {TYPE_LABELS[it.type] ?? it.type}
                    </span>
                    <input
                      className="card-edit-title"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      placeholder="Title"
                      aria-label="Card title"
                    />
                  </header>
                  <textarea
                    className="card-edit-body"
                    value={editBody}
                    onChange={(e) => setEditBody(e.target.value)}
                    rows={Math.min(24, Math.max(6, editBody.split("\n").length + 1))}
                    aria-label="Card body"
                  />
                  <footer className="card-edit-actions">
                    <button
                      type="button"
                      className="header-button"
                      onClick={cancelEdit}
                      disabled={savingEdit}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="rail-create"
                      onClick={() => saveEdit(it)}
                      disabled={savingEdit}
                    >
                      {savingEdit ? "Saving…" : "Save"}
                    </button>
                  </footer>
                </article>
              );
            }

            if (it.type === "feedback") {
              // The body usually starts with a "**Link:** [url](url)" line that
              // the roadmap template inserts. The card header already shows the
              // URL as a clickable "<ticket> ↗" pill, so the inline Link: row is
              // redundant — strip it to free the space for actual context/notes.
              const stripped = it.body
                .split("\n")
                .filter((line) => !/^\s*\*\*Link:\*\*/i.test(line))
                .join("\n")
                .replace(/^\n+/, "")
                .replace(/\n{3,}/g, "\n\n");
              // Long descriptions (from `/feedback URL -- title -- description`)
              // can be many lines; truncate the rendered body unless the user
              // expands the card. `isExpanded` is the same state used for other
              // card types via `toggle(it.path)` on click.
              const displayBody = isExpanded ? stripped : bodyExcerpt(stripped, 120);
              const fbHtml = marked.parse(displayBody) as string;
              const source = feedbackSource(it.body);
              const age = relativeAge(it.created);
              return (
                <article
                  key={it.path}
                  className={`${typeClass(it.type)} card-feedback-compact`}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).tagName === "A") return;
                    toggle(it.path);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    openInEditor(it.path);
                  }}
                >
                  <div className="card-feedback-head">
                    <span className="icon icon-sm card-feedback-bulb" aria-hidden="true">
                      lightbulb
                    </span>
                    <span className="card-title">{it.title}</span>
                    <div className="card-menu-wrap" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="card-menu-button"
                        aria-label="Card actions"
                        onClick={(e) => {
                          e.stopPropagation();
                          setMenuPath((p) => (p === it.path ? null : it.path));
                        }}
                      >
                        ⋯
                      </button>
                      {menuPath === it.path ? (
                        <div className="card-menu">
                          <button type="button" onClick={() => startEdit(it)}>
                            Edit
                          </button>
                          <button type="button" onClick={() => startUrlEdit(it)}>
                            {it.url ? `Edit ${roadmapLabel} link` : `Add ${roadmapLabel} link`}
                          </button>
                          {it.url ? (
                            <button type="button" onClick={() => saveUrl(it, "")}>
                              Remove {roadmapLabel} link
                            </button>
                          ) : null}
                          <div className="card-menu-segment" role="group" aria-label="Segment">
                            <span className="card-menu-segment-label">Segment</span>
                            <div className="card-menu-segment-chips">
                              {SEGMENTS.map((s) => (
                                <button
                                  key={s}
                                  type="button"
                                  className={
                                    "card-menu-segment-chip" +
                                    (it.segment === s ? " active" : "")
                                  }
                                  title={
                                    it.segment === s
                                      ? `Clear ${s}`
                                      : `Mark this feedback as coming from ${s}`
                                  }
                                  onClick={() =>
                                    saveSegment(it, it.segment === s ? "" : s)
                                  }
                                >
                                  {s}
                                </button>
                              ))}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="danger"
                            onClick={() => deleteCard(it)}
                          >
                            Delete
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                  <div className="card-feedback-meta">
                    {it.segment ? (
                      <span className="card-feedback-segment">{it.segment}</span>
                    ) : null}
                    {source ? <span className="card-feedback-source">{source}</span> : null}
                    {it.url ? (
                      <a
                        className="card-ticket-pill"
                        href={it.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        title={it.url}
                      >
                        {linkKeyFromUrl(it.url, roadmapLabel) ?? `Open in ${roadmapLabel}`} ↗
                      </a>
                    ) : null}
                    {age ? <span className="card-feedback-age">{age}</span> : null}
                  </div>
                  {urlEditPath === it.path ? (
                    <div
                      className="card-url-editor"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        className="card-url-input"
                        type="url"
                        placeholder="https://your-roadmap-tool/item"
                        value={urlDraft}
                        onChange={(e) => setUrlDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            saveUrl(it, urlDraft);
                          } else if (e.key === "Escape") {
                            e.preventDefault();
                            cancelUrlEdit();
                          }
                        }}
                        disabled={urlSaving}
                        autoFocus
                      />
                      {urlError ? <div className="card-url-error">{urlError}</div> : null}
                      <div className="card-url-actions">
                        <button
                          type="button"
                          className="card-url-cancel"
                          onClick={cancelUrlEdit}
                          disabled={urlSaving}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          className="card-url-save"
                          onClick={() => saveUrl(it, urlDraft)}
                          disabled={urlSaving || urlDraft.trim().length === 0}
                        >
                          {urlSaving ? "Saving…" : "Save link"}
                        </button>
                      </div>
                    </div>
                  ) : null}
                  <div
                    className="card-body card-feedback-body"
                    dangerouslySetInnerHTML={{ __html: fbHtml }}
                  />
                </article>
              );
            }

            if (it.type === "meeting-ref") {
              return (
                <article
                  key={it.path}
                  className="card card-meeting-ref"
                  onClick={() =>
                    it.meeting_id && navigate(`/meetings/${encodeURIComponent(it.meeting_id)}`)
                  }
                >
                  <div className="card-meeting-ref-main">
                    <span className="card-type">meeting</span>
                    <span className="card-meeting-ref-title">{it.title}</span>
                  </div>
                  <div className="card-meeting-ref-meta">
                    <span className="card-meeting-ref-date">
                      {relativeAge(it.created)}
                    </span>
                    {typeof it.participant_count === "number" ? (
                      <span className="card-meeting-ref-participants">
                        {it.participant_count} participant
                        {it.participant_count === 1 ? "" : "s"}
                      </span>
                    ) : null}
                    <span className="card-meeting-ref-arrow" aria-hidden="true">→</span>
                  </div>
                </article>
              );
            }

            const html = marked.parse(
              isJira || isExpanded ? it.body : bodyExcerpt(it.body),
            ) as string;
            return (
              <article
                key={it.path}
                className={`${typeClass(it.type)}${isExpanded ? " card-expanded" : ""}`}
                onClick={(e) => {
                  if ((e.target as HTMLElement).tagName === "A") return;
                  if (isJira) {
                    window.open(it.path, "_blank", "noopener,noreferrer");
                    return;
                  }
                  toggle(it.path);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (isJira) return;
                  openInEditor(it.path);
                }}
              >
                <header className="card-head">
                  <span className="card-type">
                    {TYPE_LABELS[it.type] ?? it.type}
                  </span>
                  <span className="card-title">
                    {it.title}
                    {isJira ? <span className="card-external"> ↗</span> : null}
                  </span>
                  {!isJira && it.url ? (
                    <a
                      className="card-ticket-pill"
                      href={it.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      title={it.url}
                    >
                      {linkKeyFromUrl(it.url, linkProviderForType(it.type, roadmapLabel)) ??
                        `Open in ${linkProviderForType(it.type, roadmapLabel)}`}{" "}
                      ↗
                    </a>
                  ) : null}
                  {it.type === "story" ? (
                    <>
                      <button
                        type="button"
                        className="card-copy-pill"
                        title="Copy the story title"
                        onClick={(e) => {
                          e.stopPropagation();
                          copyStory(it.path + "#title", it.title);
                        }}
                      >
                        {copiedKey === it.path + "#title" ? "Copied" : "Copy title"}
                      </button>
                      <button
                        type="button"
                        className="card-copy-pill"
                        title="Copy Why, Acceptance Criteria and Telemetrics for the ticket description. Open questions stay in Lapis."
                        onClick={(e) => {
                          e.stopPropagation();
                          copyStory(it.path, storyTextForTicket(it.body));
                        }}
                      >
                        {copiedKey === it.path ? "Copied" : "Copy for Jira"}
                      </button>
                    </>
                  ) : null}
                  {isJira ? null : (
                    <>
                      {it.revised ? (
                        <span
                          className="card-revised-pill"
                          title={`Updated ${formatDate(it.revised)}`}
                        >
                          Updated
                        </span>
                      ) : null}
                      <span
                        className="card-date"
                        title={
                          it.revised
                            ? `Created ${formatDate(it.created)} · Updated ${formatDate(it.revised)}`
                            : formatDate(it.created)
                        }
                      >
                        {relativeAge(it.revised ?? it.created)}
                      </span>
                    </>
                  )}
                  {isJira ? null : (
                    <div
                      className="card-menu-wrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="card-menu-button"
                        aria-label="Card actions"
                        onClick={(e) => {
                          e.stopPropagation();
                          setMenuPath((p) => (p === it.path ? null : it.path));
                        }}
                      >
                        ⋯
                      </button>
                      {menuPath === it.path ? (
                        <div className="card-menu">
                          <button type="button" onClick={() => startEdit(it)}>
                            Edit
                          </button>
                          <button type="button" onClick={() => startUrlEdit(it)}>
                            {it.url
                              ? `Edit ${linkProviderForType(it.type, roadmapLabel)} link`
                              : `Add ${linkProviderForType(it.type, roadmapLabel)} link`}
                          </button>
                          {it.url ? (
                            <button
                              type="button"
                              onClick={() => saveUrl(it, "")}
                            >
                              Remove {linkProviderForType(it.type, roadmapLabel)} link
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => {
                              // Many tools paste Markdown bold markers literally, so drop them.
                              void navigator.clipboard.writeText(
                                it.body.trim().replaceAll("**", ""),
                              );
                              setMenuPath(null);
                            }}
                            title="Copy the card's full text, ready to paste (e.g. into your roadmap tool)"
                          >
                            Copy text
                          </button>
                          {SHAREABLE_TYPES.has(it.type) ? (
                            <>
                              {it.artifact ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      window.open(it.artifact!, "_blank", "noopener,noreferrer");
                                      setMenuPath(null);
                                    }}
                                  >
                                    Open shared page
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void navigator.clipboard.writeText(it.artifact!);
                                      setMenuPath(null);
                                    }}
                                  >
                                    Copy share link
                                  </button>
                                </>
                              ) : null}
                              <button
                                type="button"
                                disabled={shareRunning.has(it.path)}
                                onClick={() => void startShare(it)}
                              >
                                {shareRunning.has(it.path)
                                  ? "Sharing…"
                                  : it.artifact
                                    ? "Update shared page"
                                    : "Share as page"}
                              </button>
                              {shareErrors[it.path] ? (
                                <div className="card-menu-error">
                                  {shareErrors[it.path]}
                                </div>
                              ) : null}
                            </>
                          ) : null}
                          <button
                            type="button"
                            className="danger"
                            onClick={() => deleteCard(it)}
                          >
                            Delete
                          </button>
                        </div>
                      ) : null}
                    </div>
                  )}
                </header>
                {urlEditPath === it.path ? (
                  <div
                    className="card-url-editor"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      className="card-url-input"
                      type="url"
                      placeholder={
                        linkProviderForType(it.type, roadmapLabel) === roadmapLabel
                          ? "https://your-roadmap-tool/item"
                          : linkProviderForType(it.type, roadmapLabel) === "Confluence"
                            ? "https://your-docs/wiki/spaces/…"
                            : "https://your-tracker/browse/KEY-123"
                      }
                      value={urlDraft}
                      onChange={(e) => setUrlDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          saveUrl(it, urlDraft);
                        } else if (e.key === "Escape") {
                          e.preventDefault();
                          cancelUrlEdit();
                        }
                      }}
                      disabled={urlSaving}
                      autoFocus
                    />
                    {urlError ? (
                      <div className="card-url-error">{urlError}</div>
                    ) : null}
                    <div className="card-url-actions">
                      <button
                        type="button"
                        className="card-url-cancel"
                        onClick={cancelUrlEdit}
                        disabled={urlSaving}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="card-url-save"
                        onClick={() => saveUrl(it, urlDraft)}
                        disabled={urlSaving || urlDraft.trim().length === 0}
                      >
                        {urlSaving ? "Saving…" : "Save link"}
                      </button>
                    </div>
                  </div>
                ) : null}
                <div
                  className="card-body"
                  dangerouslySetInnerHTML={{ __html: html }}
                />
              </article>
            );
          })}
      </section>
    );
  };

  return (
    <div className="timeline-layout">
      <nav className="phase-pipeline" aria-label="Phases">
        {PHASE_TREE.map((node) => {
          if (!node.children) {
            return (
              <div key={node.id} className="pipeline-group pipeline-group-standalone">
                <div className="pipeline-group-row">{renderPipelineNode(node)}</div>
              </div>
            );
          }
          return (
            <div key={node.id} className="pipeline-group">
              <span className="pipeline-group-label">{node.label}</span>
              <div className="pipeline-group-row">
                {node.children.map((c) => renderPipelineNode(c))}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="phase-sections" ref={sectionsScrollRef}>
        {items === null ? (
          <div className="pane-body">
            <em>Loading…</em>
          </div>
        ) : items.length === 0 ? (
          <div className="pane-body">
            <em>
              This opportunity has no markdown files yet. Each card lands in a phase
              based on its frontmatter `type`, or an explicit `phase:` field.
            </em>
          </div>
        ) : (
          (() => {
            // Phases without content collapse into one "Further down the
            // road" strip at the end instead of a run of empty sections.
            const road: PhaseNode[] = [];
            const hasContent = (n: PhaseNode) =>
              (grouped.get(n.id)?.length ?? 0) > 0;
            const sections = PHASE_TREE.flatMap((node) => {
              const leaves = node.children ?? [node];
              road.push(...leaves.filter((c) => !hasContent(c)));
              const visible = leaves.filter(hasContent);
              if (visible.length === 0) return [];
              if (!node.children) {
                return [renderPhaseSection(node, false)];
              }
              return [
                <div key={`${node.id}-group`} className="phase-group-header">
                  {node.label}
                </div>,
                ...visible.map((c) => renderPhaseSection(c, true)),
              ];
            });
            const next = PHASE_NEXT_STEP.find(
              (n) =>
                !(grouped.get(n.phase)?.length) && !phaseStatus[n.phase]?.locked,
            );
            const nextCmd = next ? commandByName(next.command) : undefined;
            return (
              <>
                {nextCmd && onRunCommand ? (
                  <div className="next-step">
                    <div className="next-step-text">
                      <span className="next-step-eyebrow">Next step</span>
                      <span className="next-step-desc">{nextCmd.description}</span>
                    </div>
                    <button
                      type="button"
                      className="next-step-button"
                      onClick={() => onRunCommand(nextCmd.name)}
                    >
                      {nextCmd.label}
                    </button>
                  </div>
                ) : null}
                {sections}
                {road.length > 0 ? (
                  <section
                    className="phase-section road-section"
                    data-phase={road[0].id}
                    ref={(el) => {
                      // The strip stands in for every phase it holds, so the
                      // pipeline dots can still scroll-jump to them.
                      for (const n of road) {
                        if (el) sectionRefs.current.set(n.id, el);
                        else sectionRefs.current.delete(n.id);
                      }
                    }}
                  >
                    <h3 className="road-title">Further down the road</h3>
                    <div className="road-pills">
                      {road.map((n) => {
                        const st = phaseStatus[n.id];
                        const locked = !!st?.locked;
                        return (
                          <span
                            key={n.id}
                            className={`road-pill${locked ? " locked" : ""}`}
                            title={locked ? st?.block_reason ?? "Locked" : undefined}
                          >
                            {locked ? (
                              <span className="road-pill-lock" aria-hidden="true">🔒</span>
                            ) : null}
                            <b>{n.label}</b>
                            <span className="road-pill-status">
                              {locked ? "locked for now" : "nothing here yet"}
                            </span>
                            {(() => {
                              const step = PHASE_NEXT_STEP.find((x) => x.phase === n.id);
                              const cmd = step ? commandByName(step.command) : undefined;
                              if (locked || !cmd || !onRunCommand) return null;
                              return (
                                <button
                                  type="button"
                                  className="road-pill-action"
                                  onClick={() => onRunCommand(cmd.name)}
                                  title={cmd.description}
                                >
                                  {cmd.label}
                                </button>
                              );
                            })()}
                          </span>
                        );
                      })}
                    </div>
                    <p className="road-note">
                      These grow back into full sections as soon as they have content.
                    </p>
                  </section>
                ) : null}
              </>
            );
          })()
        )}
      </div>
    </div>
  );
}
