import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { marked } from "marked";
import { Link } from "react-router-dom";
import { SLASH_COMMANDS, commandsMentioned, heavyCommandOf, heavyCommandWarning, runsWithoutInput, type SlashCommand } from "./commands";

type ChatTurn = {
  role: "user" | "assistant";
  content: string;
  ts: string;
  logged_summary?: string;
  logged_verdict?: "forward" | "park" | "decision" | null;
};

type PhaseStatus = { locked: boolean; block_reason: string | null };

export type ChatScope =
  | { kind: "opportunity"; slug: string }
  | { kind: "meeting"; id: string }
  | { kind: "meetings-inbox" }
  | { kind: "tasks-inbox" }
  | { kind: "onboarding" }
  | { kind: "context" }
  | { kind: "roadmap" }
  | { kind: "feedback" };

function chatApiBase(scope: ChatScope): string {
  if (scope.kind === "opportunity") return `/api/opportunities/${encodeURIComponent(scope.slug)}`;
  if (scope.kind === "meeting") return `/api/meetings/${encodeURIComponent(scope.id)}`;
  if (scope.kind === "tasks-inbox") return `/api/tasks-inbox`;
  if (scope.kind === "onboarding") return `/api/onboarding`;
  if (scope.kind === "context") return `/api/context-chat`;
  if (scope.kind === "roadmap") return `/api/roadmap`;
  if (scope.kind === "feedback") return `/api/feedback`;
  return `/api/meetings-inbox`;
}

// The roadmap chat only understands these; /roadmap only works there.
const ROADMAP_COMMANDS = ["roadmap", "brainstorm", "brainstorm-end"];

function parseSlashPrefix(draft: string): string | null {
  if (!draft.startsWith("/")) return null;
  const rest = draft.slice(1);
  const m = rest.match(/^([a-z0-9-]*)$/i);
  if (!m) return null;
  return m[1].toLowerCase();
}

// Claude mark for Lapis: a rounded, orange petal flower inspired by Claude's
// asterisk. Not the official brand asset. It breathes gently, twirls on hover
// and ripples its petals while Claude is working (CSS).
export function ClaudeMark({ size = 24 }: { size?: number }) {
  // Eight soft, rounded petals around a round centre.
  const petals = 8;
  return (
    <svg
      className="claude-mark"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
    >
      {Array.from({ length: petals }, (_, i) => (
        <ellipse
          key={i}
          className="claude-petal"
          style={{ ["--i" as string]: i }}
          cx={12}
          cy={6.4}
          rx={2.5}
          ry={4.6}
          transform={`rotate(${(i * 360) / petals} 12 12)`}
        />
      ))}
      <circle className="claude-core" cx={12} cy={12} r={2.9} />
    </svg>
  );
}

// Pixel critter mascot — a blocky coral creature with two eyes, arms, and legs.
// Drawn on a 14x12 grid with crisp edges.
export function CritterMark({ size = 48 }: { size?: number }) {
  return (
    <svg
      className="critter-mark"
      viewBox="0 0 14 12"
      width={size}
      height={(size * 12) / 14}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {/* arms */}
      <rect x="1" y="5" width="2" height="2" />
      <rect x="11" y="5" width="2" height="2" />
      {/* top tuft */}
      <rect x="6" y="1" width="2" height="1" />
      {/* body */}
      <rect x="3" y="2" width="8" height="7" />
      {/* legs */}
      <rect x="3" y="9" width="2" height="2" />
      <rect x="6" y="9" width="2" height="2" />
      <rect x="9" y="9" width="2" height="2" />
      {/* eyes */}
      <rect className="critter-eye" x="5" y="4" width="1" height="2" />
      <rect className="critter-eye" x="8" y="4" width="1" height="2" />
    </svg>
  );
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

type UsageWindow = { utilization: number; resets_at: number };
type ClaudeUsage = {
  status: string;
  five_hour: UsageWindow | null;
  seven_day: UsageWindow | null;
};

function formatReset(epochSeconds: number): string {
  const d = new Date(epochSeconds * 1000);
  const time = d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay ? time : `${d.toLocaleDateString(undefined, { weekday: "short" })} ${time}`;
}

function UsageRow({ label, w }: { label: string; w: UsageWindow }) {
  const pct = Math.min(100, Math.round(w.utilization * 100));
  const level = pct >= 100 ? " full" : pct >= 80 ? " high" : "";
  return (
    <div
      className={`usage-row${level}`}
      title={`${pct}% of your ${label.toLowerCase()} limit used · resets ${formatReset(w.resets_at)}`}
    >
      <span className="usage-label">{label}</span>
      <span className="usage-bar" aria-hidden="true">
        <span className="usage-fill" style={{ width: `${pct}%` }} />
      </span>
      <span className="usage-pct">{pct}%</span>
      <span className="usage-reset">↻ {formatReset(w.resets_at)}</span>
    </div>
  );
}

// Plan usage, as last reported by a Claude run: the 5-hour session limit and
// the weekly limit, like the bars in the Claude app.
function UsageMeter({ refreshKey }: { refreshKey: number }) {
  const [usage, setUsage] = useState<ClaudeUsage | null>(null);
  useEffect(() => {
    const load = () =>
      fetch("/api/claude-usage")
        .then((r) => (r.ok ? r.json() : null))
        .then(setUsage)
        .catch(() => undefined);
    load();
    const t = window.setInterval(load, 60_000);
    return () => window.clearInterval(t);
  }, [refreshKey]);
  if (!usage || (!usage.five_hour && !usage.seven_day)) return null;
  return (
    <div className="usage-meter" aria-label="Claude usage limits">
      {usage.five_hour ? <UsageRow label="Session" w={usage.five_hour} /> : null}
      {usage.seven_day ? <UsageRow label="Week" w={usage.seven_day} /> : null}
    </div>
  );
}

// "Wrote `slug/2026-10-16_shift-swap-approvals.md`." → a clickable card.
const WROTE_RE = /Wrote `([^`]+\.md)`\.?/g;

function prettyCardName(file: string): string {
  const base = file.split("/").pop()!.replace(/\.md$/, "");
  if (base === "meeting") return "Meeting notes";
  const name = base.replace(/^\d{4}-\d{2}-\d{2}_/, "").replace(/[-_]+/g, " ").trim();
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function cardHref(file: string): string {
  const parts = file.split("/");
  if (parts[0] === "_meetings" && parts[1]) return `/meetings/${encodeURIComponent(parts[1])}`;
  return `/product/${encodeURIComponent(parts[0])}`;
}

// A /roadmap reply starts with this marker, naming the saved Markdown file.
const ROADMAP_DOC_RE = /^\[\[roadmap-doc:([^\]]+)\]\]\s*/;

function RoadmapDocActions({ file, markdown }: { file: string; markdown: string }) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const copyForWiki = async () => {
    // Rich HTML pastes into a wiki editor as a real table with links;
    // plain Markdown is the fallback for other apps.
    const html = marked.parse(markdown) as string;
    let ok = false;
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([markdown], { type: "text/plain" }),
        }),
      ]);
      ok = true;
    } catch {
      // Some browsers refuse the async clipboard; copy a selection instead.
      const holder = document.createElement("div");
      holder.innerHTML = html;
      holder.style.position = "fixed";
      holder.style.left = "-10000px";
      document.body.appendChild(holder);
      const range = document.createRange();
      range.selectNodeContents(holder);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
      ok = document.execCommand("copy");
      sel?.removeAllRanges();
      holder.remove();
    }
    setCopyState(ok ? "copied" : "failed");
    window.setTimeout(() => setCopyState("idle"), 2500);
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = file.split("/").pop() ?? "roadmap.md";
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="roadmap-doc-actions">
      <span className="roadmap-doc-file" title={file}>Saved as {file}</span>
      <button type="button" className="roadmap-doc-btn primary" onClick={() => void copyForWiki()}>
        {copyState === "copied"
          ? "Copied, paste in your wiki"
          : copyState === "failed"
            ? "Couldn't copy, use Download"
            : "Copy for your wiki"}
      </button>
      <button type="button" className="roadmap-doc-btn" onClick={download}>
        Download .md
      </button>
    </div>
  );
}

function AssistantContent({ content }: { content: string }) {
  const doc = content.match(ROADMAP_DOC_RE);
  if (doc) {
    const markdown = content.slice(doc[0].length);
    return (
      <>
        <RoadmapDocActions file={doc[1]} markdown={markdown} />
        <div
          className="chat-bubble roadmap-doc"
          dangerouslySetInnerHTML={{ __html: marked.parse(markdown) as string }}
        />
      </>
    );
  }
  const files = [...content.matchAll(WROTE_RE)].map((m) => m[1]);
  const text = content.replace(WROTE_RE, "").trim();
  return (
    <>
      {files.map((f) => (
        <Link key={f} to={cardHref(f)} className="chat-result" title={f}>
          <span className="chat-result-icon" aria-hidden="true">✓</span>
          <span className="chat-result-text">
            <span className="chat-result-name">{prettyCardName(f)}</span>
            <span className="chat-result-sub">
              {f.startsWith("_meetings/") ? "Saved to Meetings" : "Added to the lifecycle"}
            </span>
          </span>
          <span className="chat-result-open">View</span>
        </Link>
      ))}
      {text ? (
        <div
          className="chat-bubble"
          dangerouslySetInnerHTML={{ __html: marked.parse(text) as string }}
        />
      ) : null}
    </>
  );
}

// What Claude is doing, in plain words, from the tool it just called.
function describeStep(name: string, detail: string): string {
  const d = detail ? `: ${detail}` : "";
  switch (name) {
    case "WebSearch":
      return `Searching the web${d}`;
    case "WebFetch":
      return `Reading a web page${d ? ` on ${detail}` : ""}`;
    case "Read":
      return `Reading${d ? ` ${detail}` : " a file"}`;
    case "Glob":
    case "Grep":
      return "Looking through the files";
    case "Write":
    case "Edit":
      return `Writing${d ? ` ${detail}` : ""}`;
    case "Bash":
      return "Running a step";
    case "ToolSearch":
      return "Getting its tools ready";
    case "Task":
    case "Agent":
      return "Asking a helper to dig in";
    default:
      return name.startsWith("mcp__") ? "Checking a connected tool" : `Working (${name})`;
  }
}

// Connectors (Atlassian, PostHog, your roadmap tool…) that need sign-in or failed in the
// last Claude run, with a way to fix each. Company connectors are signed into
// from Claude Code's /mcp screen; claude.ai ones from claude.ai settings.
type ConnectorServer = { name: string; status: string; source: string };

const CONNECTOR_NAMES: Record<string, string> = {
  "atlassian-rovo": "Atlassian",
  posthog: "PostHog",
  canva: "Canva",
  webflow: "Webflow",
  slack: "Slack",
  figma: "Figma",
};

type ConnectorProblem = { key: string; label: string; kind: "needs-auth" | "failed"; viaClaudeAi: boolean };

function connectorProblems(servers: ConnectorServer[]): ConnectorProblem[] {
  const groups = new Map<string, ConnectorServer[]>();
  for (const sv of servers) {
    const key = sv.name.replace(/^claude\.ai\s+/i, "").toLowerCase();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(sv);
  }
  const out: ConnectorProblem[] = [];
  for (const [key, list] of groups) {
    // Working through either route (company or claude.ai) is good enough.
    if (list.some((v) => v.status === "connected")) continue;
    const auth = list.filter((v) => v.status === "needs-auth");
    const failed = list.some((v) => v.status === "failed");
    if (auth.length === 0 && !failed) continue;
    out.push({
      key,
      label: CONNECTOR_NAMES[key] ?? key.charAt(0).toUpperCase() + key.slice(1),
      kind: auth.length > 0 ? "needs-auth" : "failed",
      viaClaudeAi: auth.some((v) => v.source === "claudeai"),
    });
  }
  return out.sort((a, b) => a.label.localeCompare(b.label));
}

function listNames(names: string[]): string {
  return names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

const CONNECTOR_DISMISS_KEY = "lapis.connectors.dismissed";

function ConnectorNotice({ refreshKey }: { refreshKey: number }) {
  const [problems, setProblems] = useState<ConnectorProblem[]>([]);
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(CONNECTOR_DISMISS_KEY);
    } catch {
      return null;
    }
  });
  const [terminalOpened, setTerminalOpened] = useState(false);

  useEffect(() => {
    fetch("/api/claude-connectors")
      .then((r) => (r.ok ? r.json() : { servers: [] }))
      .then((d: { servers: ConnectorServer[] }) => setProblems(connectorProblems(d.servers ?? [])))
      .catch(() => undefined);
  }, [refreshKey]);

  const signature = problems.map((p) => `${p.key}:${p.kind}`).join("|");
  if (problems.length === 0 || dismissed === signature) return null;

  const needAuth = problems.filter((p) => p.kind === "needs-auth").map((p) => p.label);
  const failed = problems.filter((p) => p.kind === "failed").map((p) => p.label);
  const summary = [
    needAuth.length ? `${listNames(needAuth)} ${needAuth.length === 1 ? "needs" : "need"} sign-in` : "",
    failed.length ? `${listNames(failed)} can't connect` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const openTerminal = () => {
    void fetch("/api/claude-connectors/open-terminal", { method: "POST" });
    setTerminalOpened(true);
  };

  return (
    <div className="connector-notice" role="status">
      <div className="connector-notice-bar">
        <span className="connector-notice-icon" aria-hidden="true">!</span>
        <span className="connector-notice-text">{summary}</span>
        <button type="button" className="connector-notice-fix" onClick={() => setOpen((v) => !v)}>
          {open ? "Hide" : "Fix"}
        </button>
        <button
          type="button"
          className="connector-notice-close"
          aria-label="Dismiss"
          title="Hide until something changes"
          onClick={() => {
            setDismissed(signature);
            try {
              window.localStorage.setItem(CONNECTOR_DISMISS_KEY, signature);
            } catch {
              // Dismissal just won't be remembered.
            }
          }}
        >
          ×
        </button>
      </div>
      {open ? (
        <ul className="connector-notice-list">
          {problems.map((p) => (
            <li key={p.key}>
              <span className="connector-notice-name">{p.label}</span>
              {p.viaClaudeAi ? (
                <a
                  className="connector-notice-action"
                  href="https://claude.ai/settings/connectors"
                  target="_blank"
                  rel="noreferrer"
                >
                  Sign in on claude.ai
                </a>
              ) : (
                <button type="button" className="connector-notice-action" onClick={openTerminal}>
                  {p.kind === "failed" ? "Check in Terminal" : "Sign in via Terminal"}
                </button>
              )}
            </li>
          ))}
          <li className="connector-notice-help">
            {terminalOpened
              ? "In the Terminal window, pick the connector and choose Authenticate (or Reconnect). "
              : ""}
            Company connectors sign in through Terminal; personal ones on claude.ai. If one keeps
            failing, it may need the company network or VPN. This updates after your next message.
          </li>
        </ul>
      ) : null}
    </div>
  );
}

// "claude-fable-5-1" → "Fable", for the working line.
function modelName(id: string): string {
  const m = id.match(/claude-([a-z]+)/i);
  return m ? m[1].charAt(0).toUpperCase() + m[1].slice(1) : "Claude";
}

const LONG_MESSAGE = 800;

// Files added to a chat. The server keeps them with the item; a sent message
// names its files in a trailing "[Attached: a.pdf, b.png]" line.
const ATTACH_MAX_BYTES = 20 * 1024 * 1024;
const ATTACH_ACCEPT = ".pdf,.png,.jpg,.jpeg,.gif,.webp,.txt,.md,.csv,.html,.htm,.json,.docx,.doc,.rtf";
const ATTACHED_RE = /\n*\[Attached: ([^\]\n]+)\]$/;

function splitAttached(content: string): { text: string; files: string[] } {
  const m = content.match(ATTACHED_RE);
  if (!m) return { text: content, files: [] };
  return { text: content.slice(0, m.index), files: m[1].split(", ") };
}

function PaperclipIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 11.5l-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.5 8.5a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9" />
    </svg>
  );
}
const FOLDED_PREVIEW = 240;

export function Chat({
  scope,
  initialDraft,
  onTurnComplete,
  command,
  onCommandHandled,
  disabled = false,
  onOnboardingComplete,
  prefill,
}: {
  scope: ChatScope;
  initialDraft?: string;
  onTurnComplete?: () => void;
  /** A command picked elsewhere (e.g. a lifecycle next-step button); a new
   *  nonce runs it again. */
  command?: { name: string; nonce: number };
  onCommandHandled?: () => void;
  /** Blocks sending (e.g. until Claude Code is installed and signed in). */
  disabled?: boolean;
  /** Onboarding scope: the context files were saved. */
  onOnboardingComplete?: (written: string[]) => void;
  /** Puts a ready-made message in the box for the PM to send or change. */
  prefill?: { text: string; nonce: number };
}) {
  // The Context page's chat behaves like onboarding (no commands, no files),
  // except that the PM speaks first.
  const onboarding = scope.kind === "onboarding" || scope.kind === "context";
  const apiBase = chatApiBase(scope);
  const logDecisionUrl =
    scope.kind === "opportunity"
      ? `${apiBase}/chat-turn-log-decision`
      : `${apiBase}/log-decision`;
  // Only a single opportunity or meeting has a log to save decisions into.
  const canLogDecision = scope.kind === "opportunity" || scope.kind === "meeting";

  const [history, setHistory] = useState<ChatTurn[]>([]);
  const [draft, setDraft] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phaseStatus, setPhaseStatus] = useState<Record<string, PhaseStatus>>({});
  const [menuIndex, setMenuIndex] = useState(0);
  const [editingTurnIdx, setEditingTurnIdx] = useState<number | null>(null);
  const [decisionDraft, setDecisionDraft] = useState("");
  const [reasonDraft, setReasonDraft] = useState("");
  const [logging, setLogging] = useState(false);
  const [logError, setLogError] = useState<string | null>(null);
  const [chatState, setChatState] = useState<{ mode: "brainstorm" | "stories" | null; topic?: string }>({ mode: null });
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  // Names of files already uploaded and waiting to go with the next message.
  const [attachments, setAttachments] = useState<string[]>([]);
  const [uploading, setUploading] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const stoppedRef = useRef(false);
  const [activeModel, setActiveModel] = useState<string | null>(null);
  const [expandedTurns, setExpandedTurns] = useState<Set<number>>(new Set());
  const [usageKey, setUsageKey] = useState(0);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const autoStartedRef = useRef(false);

  // Stop Claude mid-reply. Closing the stream makes the server end the Claude
  // run, so it stops thinking and using tokens.
  const stop = useCallback(() => {
    if (!abortRef.current) return;
    stoppedRef.current = true;
    abortRef.current.abort();
  }, []);

  useEffect(() => {
    if (initialDraft && initialDraft.length > 0) {
      setDraft(initialDraft);
      requestAnimationFrame(() => {
        const ta = inputRef.current;
        if (ta) {
          ta.focus();
          ta.setSelectionRange(initialDraft.length, initialDraft.length);
        }
      });
    }
  }, [initialDraft]);

  const fetchPhaseStatus = useCallback(async () => {
    if (scope.kind !== "opportunity") {
      setPhaseStatus({});
      return;
    }
    try {
      const r = await fetch(`${apiBase}/timeline`);
      if (!r.ok) return;
      const data = await r.json();
      setPhaseStatus(data.phase_status ?? {});
    } catch {
      // non-fatal
    }
  }, [scope.kind, apiBase]);

  const chatStateUrl = useMemo(() => {
    if (scope.kind === "opportunity") return `/api/opportunities/${encodeURIComponent(scope.slug)}/chat-state`;
    if (scope.kind === "meeting") return `/api/meetings/${encodeURIComponent(scope.id)}/chat-state`;
    if (scope.kind === "tasks-inbox") return `/api/tasks-inbox/chat-state`;
    if (scope.kind === "onboarding" || scope.kind === "context") return null;
    if (scope.kind === "roadmap") return `/api/roadmap/chat-state`;
    if (scope.kind === "feedback") return `/api/feedback/chat-state`;
    return `/api/meetings-inbox/chat-state`;
  }, [scope]);

  const refreshChatState = useCallback(async () => {
    if (!chatStateUrl) return;
    try {
      const r = await fetch(chatStateUrl);
      if (!r.ok) return;
      const json = await r.json();
      setChatState({ mode: json.mode ?? null, topic: json.topic });
    } catch {}
  }, [chatStateUrl]);

  useEffect(() => {
    setHistory([]);
    setHistoryLoaded(false);
    setStreamingText("");
    setError(null);
    fetch(`${apiBase}/chat-history`)
      .then((r) => r.json())
      .then((data: ChatTurn[]) => {
        setHistory(Array.isArray(data) ? data : []);
        setHistoryLoaded(true);
      })
      .catch((err: Error) => setError(err.message));
    fetchPhaseStatus();
    void refreshChatState();
    return () => {
      abortRef.current?.abort();
    };
    // Keyed on apiBase only: fetchPhaseStatus/refreshChatState are stable per
    // apiBase, and including them would let an unrelated re-render re-run this
    // effect and abort() an in-flight chat stream mid-reply.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiBase]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [history, streamingText]);

  const addFiles = useCallback(
    async (files: File[]) => {
      setError(null);
      for (const file of files) {
        if (file.size > ATTACH_MAX_BYTES) {
          setError(`${file.name} is larger than 20 MB.`);
          continue;
        }
        setUploading((n) => n + 1);
        try {
          const res = await fetch(`${apiBase}/attachments`, {
            method: "POST",
            headers: {
              "content-type": "application/octet-stream",
              "x-file-name": encodeURIComponent(file.name),
            },
            body: file,
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || typeof data.name !== "string") {
            setError(`${file.name}: ${data.error ?? `upload failed (${res.status})`}`);
          } else {
            setAttachments((a) => [...a, data.name]);
          }
        } catch (err) {
          setError(`${file.name}: ${(err as Error).message}`);
        } finally {
          setUploading((n) => n - 1);
        }
      }
    },
    [apiBase],
  );

  const doSend = useCallback(
    async (rawMessage: string, opts?: { start?: boolean }) => {
      const text = rawMessage.trim();
      const start = opts?.start === true;
      if ((!text && attachments.length === 0 && !start) || streaming || uploading > 0 || disabled) return;
      const heavy = start ? null : heavyCommandOf(text);
      if (heavy && !window.confirm(heavyCommandWarning(heavy))) return;
      const note = attachments.length > 0 ? `[Attached: ${attachments.join(", ")}]` : "";
      const message = [text, note].filter(Boolean).join("\n\n");
      setAttachments([]);

      setDraft("");
      setError(null);
      setStreaming(true);
      setStreamingText("");
      setStep(null);
      setActiveModel(null);

      const optimisticUser: ChatTurn = {
        role: "user",
        content: message,
        ts: new Date().toISOString(),
      };
      if (!start) setHistory((h) => [...h, optimisticUser]);

    const ac = new AbortController();
    abortRef.current = ac;
    let assembled = "";

    // The server persists the full answer before it sends the terminal "done"
    // event, so the saved chat-history is the source of truth. Pulling it after
    // a stream ends means a live stream that was cut short (proxy hiccup, the
    // CLI ending early, a mid-reply re-render) is replaced by the complete
    // saved reply instead of showing a half-finished sentence.
    const reconcileFromServer = async (): Promise<boolean> => {
      if (ac.signal.aborted) return false;
      try {
        const r = await fetch(`${apiBase}/chat-history`, { signal: ac.signal });
        if (!r.ok) return false;
        const data = await r.json();
        if (ac.signal.aborted) return false;
        if (Array.isArray(data)) {
          setHistory(data);
          return true;
        }
      } catch {
        // ignore; caller falls back to the streamed text
      }
      return false;
    };

    let sawDone = false;

    try {
      const res = await fetch(`${apiBase}/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(start ? { start: true } : { message }),
        signal: ac.signal,
      });
      if (!res.ok || !res.body) {
        throw new Error(`chat HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";
        for (const ev of events) {
          const line = ev.split("\n").find((l) => l.startsWith("data: "));
          if (!line) continue;
          try {
            const data = JSON.parse(line.slice(6));
            if (data.type === "model" && typeof data.model === "string") {
              setActiveModel(modelName(data.model));
            } else if (data.type === "tool" && typeof data.name === "string") {
              setStep(describeStep(data.name, typeof data.detail === "string" ? data.detail : ""));
            } else if ((data.type === "delta" || data.type === "text") && typeof data.text === "string") {
              assembled += data.text;
              setStreamingText(assembled);
            } else if (data.type === "error") {
              setError(data.message ?? "unknown error");
            } else if (data.type === "onboarding-complete") {
              onOnboardingComplete?.(Array.isArray(data.written) ? data.written : []);
            } else if (data.type === "done") {
              sawDone = true;
              const reconciled = await reconcileFromServer();
              if (!reconciled && assembled.length > 0) {
                const assistantTurn: ChatTurn = {
                  role: "assistant",
                  content: assembled,
                  ts: new Date().toISOString(),
                  ...(typeof data.logged_summary === "string"
                    ? { logged_summary: data.logged_summary }
                    : {}),
                };
                setHistory((h) => [...h, assistantTurn]);
              }
              setStreamingText("");
              void refreshChatState();
            }
          } catch {
            // ignore
          }
        }
      }

      // Stream ended without a terminal "done" (connection cut mid-reply). The
      // server usually still saved the full answer, so recover it from disk.
      if (!sawDone && !ac.signal.aborted) {
        const reconciled = await reconcileFromServer();
        if (reconciled) setStreamingText("");
        void refreshChatState();
      }
    } catch (err) {
      if ((err as Error).name === "AbortError" && stoppedRef.current) {
        // The PM pressed Stop: keep what Claude had written so far, marked.
        const partial = assembled.trim();
        setHistory((h) => [
          ...h,
          {
            role: "assistant",
            content: partial ? `${partial}\n\n*Stopped.*` : "*Stopped.*",
            ts: new Date().toISOString(),
          },
        ]);
        setStreamingText("");
      } else if ((err as Error).name !== "AbortError") {
        // A mid-stream network error can still leave a fully-saved answer on the
        // server; prefer that over surfacing an error for a reply that landed.
        const recovered = await reconcileFromServer();
        if (recovered) setStreamingText("");
        else setError((err as Error).message);
      }
    } finally {
      setStreaming(false);
      setStep(null);
      abortRef.current = null;
      stoppedRef.current = false;
      setUsageKey((k) => k + 1);
      inputRef.current?.focus();
      // Refresh phase status in case a turn unlocked a phase.
      fetchPhaseStatus();
      // Let the host refresh dependent views (e.g. the meetings list after
      // /meeting created a new meeting).
      onTurnComplete?.();
    }
  }, [apiBase, streaming, disabled, attachments, uploading, fetchPhaseStatus, onTurnComplete, refreshChatState, onOnboardingComplete]);

  useEffect(() => {
    if (!prefill) return;
    setDraft(prefill.text);
    inputRef.current?.focus();
  }, [prefill]);

  // Onboarding opens with Claude's first question, once Claude is usable.
  useEffect(() => {
    if (scope.kind !== "onboarding" || !historyLoaded || disabled || autoStartedRef.current) return;
    if (history.length > 0) return;
    autoStartedRef.current = true;
    void doSend("", { start: true });
  }, [scope.kind, historyLoaded, disabled, history.length, doSend]);

  const send = useCallback(() => doSend(draft), [doSend, draft]);

  const openDecisionEditor = useCallback((idx: number, content: string) => {
    setEditingTurnIdx(idx);
    setDecisionDraft(content);
    setReasonDraft("");
    setLogError(null);
  }, []);

  const closeDecisionEditor = useCallback(() => {
    setEditingTurnIdx(null);
    setDecisionDraft("");
    setReasonDraft("");
    setLogError(null);
  }, []);

  const submitDecision = useCallback(
    async (idx: number, turnTs: string) => {
      const decision = decisionDraft.trim();
      const reason = reasonDraft.trim();
      if (!decision || !reason) {
        setLogError("Both decision and reason are required.");
        return;
      }
      setLogging(true);
      setLogError(null);
      try {
        const res = await fetch(
          logDecisionUrl,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ turn_ts: turnTs, decision, reason }),
          },
        );
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          logged_summary?: string;
          warning?: string;
          error?: string;
        };
        if (!res.ok || !data.ok) {
          setLogError(data.error ?? `HTTP ${res.status}`);
          return;
        }
        setHistory((h) =>
          h.map((turn, i) =>
            i === idx
              ? {
                  ...turn,
                  logged_summary: data.logged_summary ?? decision,
                  logged_verdict: "decision",
                }
              : turn,
          ),
        );
        closeDecisionEditor();
      } catch (err) {
        setLogError((err as Error).message);
      } finally {
        setLogging(false);
      }
    },
    [logDecisionUrl, decisionDraft, reasonDraft, closeDecisionEditor],
  );

  const slashFilter = useMemo(() => (onboarding ? null : parseSlashPrefix(draft)), [draft, onboarding]);

  const filteredCommands = useMemo(() => {
    // The Feedback chat is plain conversation: no slash commands.
    if (slashFilter === null || scope.kind === "feedback") return [];
    return SLASH_COMMANDS.filter(
      (c) =>
        c.name.startsWith(slashFilter) &&
        (scope.kind === "roadmap" ? ROADMAP_COMMANDS.includes(c.name) : c.name !== "roadmap"),
    );
  }, [slashFilter, scope.kind]);

  // Clamp selected index when the list changes.
  useEffect(() => {
    if (menuIndex >= filteredCommands.length) {
      setMenuIndex(0);
    }
  }, [filteredCommands.length, menuIndex]);

  const isCommandLocked = useCallback(
    (cmd: SlashCommand): boolean => {
      if (!cmd.phase) return false;
      return phaseStatus[cmd.phase]?.locked === true;
    },
    [phaseStatus],
  );

  const insertCommand = useCallback(
    (cmd: SlashCommand) => {
      if (isCommandLocked(cmd)) return;
      const next = cmd.args ? `/${cmd.name} ` : `/${cmd.name}`;
      setDraft(next);
      // Move caret to end after the next render.
      requestAnimationFrame(() => {
        const ta = inputRef.current;
        if (ta) {
          ta.focus();
          ta.setSelectionRange(next.length, next.length);
        }
      });
    },
    [isCommandLocked],
  );
  // Buttons call this: commands that need no input run at once, the rest are
  // put in the box so the PM can add what they need.
  const runCommand = useCallback(
    (cmd: SlashCommand) => {
      if (isCommandLocked(cmd) || streaming) return;
      if (runsWithoutInput(cmd)) void doSend(`/${cmd.name}`);
      else insertCommand(cmd);
    },
    [isCommandLocked, streaming, doSend, insertCommand],
  );

  const lastCommandNonce = useRef<number | null>(null);
  useEffect(() => {
    if (!command || command.nonce === lastCommandNonce.current) return;
    lastCommandNonce.current = command.nonce;
    const cmd = SLASH_COMMANDS.find((c) => c.name === command.name);
    if (cmd) runCommand(cmd);
    onCommandHandled?.();
  }, [command, runCommand, onCommandHandled]);


  useEffect(() => {
    if (!streaming) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") stop();
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [streaming, stop]);

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      const menuOpen = filteredCommands.length > 0;
      if (menuOpen && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
        e.preventDefault();
        setMenuIndex((i) => {
          const n = filteredCommands.length;
          if (n === 0) return 0;
          return e.key === "ArrowDown" ? (i + 1) % n : (i - 1 + n) % n;
        });
        return;
      }
      if (menuOpen && (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey))) {
        const cmd = filteredCommands[menuIndex];
        if (cmd && !isCommandLocked(cmd)) {
          e.preventDefault();
          // Enter on a zero-arg command sends right away.
          if (e.key === "Enter" && cmd.args === "") {
            doSend(`/${cmd.name}`);
            return;
          }
          insertCommand(cmd);
          return;
        }
      }
      if (menuOpen && e.key === "Escape") {
        e.preventDefault();
        setDraft("");
        return;
      }
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        send();
      }
    },
    [filteredCommands, menuIndex, insertCommand, isCommandLocked, doSend, send],
  );

  return (
    <div className="chat">
      {chatState.mode === "brainstorm" && (
        <div className="chat-brainstorm-badge">
          <span>Brainstorm: <span className="chat-brainstorm-topic">{chatState.topic ?? "not set"}</span></span>
          <button
            type="button"
            className="chat-brainstorm-end-link"
            onClick={() => {
              void doSend("/brainstorm-end");
            }}
          >
            End
          </button>
        </div>
      )}
      {chatState.mode === "stories" && (
        <div className="chat-brainstorm-badge">
          <span>
            <span className="chat-brainstorm-topic">Writing user stories.</span> Your messages go to the story writer.
          </span>
          <button
            type="button"
            className="chat-stories-close"
            disabled={streaming}
            onClick={() => {
              void doSend("/story-writer-end");
            }}
          >
            Close discussion
          </button>
        </div>
      )}
      <div className="chat-log" ref={scrollRef}>
        {history.length === 0 && !streaming ? (
          <div className="chat-empty">
            <CritterMark size={72} />
            <p>
              {scope.kind === "context"
                ? "Tell Claude what to change."
                : onboarding
                ? disabled
                  ? "Claude joins as soon as Claude Code is ready."
                  : "Claude is getting ready…"
                : scope.kind === "opportunity"
                ? "Ask Claude about this opportunity."
                : scope.kind === "meeting"
                  ? "Ask Claude about this meeting."
                  : scope.kind === "tasks-inbox"
                    ? "Ask Claude about your tasks."
                    : scope.kind === "roadmap"
                      ? "Plan your roadmap with Claude."
                      : scope.kind === "feedback"
                        ? "Ask Claude about the feedback."
                        : "Add a meeting or ask across all of them."}
            </p>
            <span className="chat-empty-sub">
              {scope.kind === "context"
                ? "For example: “I moved to another product” or “Connect our feedback tool”."
                : onboarding
                ? "About ten short questions. Skip any you like."
                : scope.kind === "meetings-inbox"
                ? "Type /meeting then paste a transcript. Claude can see every meeting."
                : scope.kind === "tasks-inbox"
                  ? "Claude can see all your tasks."
                  : scope.kind === "roadmap"
                    ? "Claude sees every opportunity and can open its files. Type /roadmap for a Now / Next / Later doc."
                    : scope.kind === "feedback"
                      ? "Claude can read all feedback, its themes and your opportunities. Try: “What is growing this year?” or “Which themes have no opportunity yet?”"
                      : "Claude sees the whole folder. Type / for commands."}
            </span>
            {scope.kind === "roadmap" ? (
              <button
                type="button"
                className="roadmap-doc-btn primary"
                onClick={() => {
                  const cmd = SLASH_COMMANDS.find((c) => c.name === "roadmap");
                  if (cmd) runCommand(cmd);
                }}
              >
                Draft Now / Next / Later
              </button>
            ) : null}
          </div>
        ) : null}

        {history.map((turn, idx) =>
          turn.role === "assistant" ? (
            <div key={idx} className="chat-turn chat-assistant">
              <div className="chat-turn-content">
                <AssistantContent content={turn.content} />
                <div className="chat-actions">
                  <span className="chat-time">{formatTime(turn.ts)}</span>
                  {!onboarding && canLogDecision && !turn.logged_summary && editingTurnIdx !== idx ? (
                    <button
                      type="button"
                      className="chat-decision-pill"
                      onClick={() => openDecisionEditor(idx, turn.content)}
                    >
                      Log as decision
                    </button>
                  ) : null}
                </div>
                {editingTurnIdx === idx ? (
                  <div className="chat-decision-editor">
                    <label className="chat-decision-label">
                      Decision
                      <textarea
                        className="chat-decision-input"
                        value={decisionDraft}
                        onChange={(e) => setDecisionDraft(e.target.value)}
                        rows={4}
                        disabled={logging}
                      />
                    </label>
                    <label className="chat-decision-label">
                      Reason
                      <textarea
                        className="chat-decision-input"
                        placeholder="Why? (required)"
                        value={reasonDraft}
                        onChange={(e) => setReasonDraft(e.target.value)}
                        rows={2}
                        disabled={logging}
                      />
                    </label>
                    {logError ? (
                      <div className="chat-decision-error">{logError}</div>
                    ) : null}
                    <div className="chat-decision-actions">
                      <button
                        type="button"
                        className="chat-decision-cancel"
                        onClick={closeDecisionEditor}
                        disabled={logging}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="chat-decision-submit"
                        onClick={() => submitDecision(idx, turn.ts)}
                        disabled={
                          logging ||
                          !decisionDraft.trim() ||
                          !reasonDraft.trim()
                        }
                      >
                        {logging ? "Logging…" : "Log decision"}
                      </button>
                    </div>
                  </div>
                ) : null}
                {turn.logged_summary ? (
                  <div
                    className={
                      "chat-logged" +
                      (turn.logged_verdict === "decision" ? " decision" : "")
                    }
                    title={turn.logged_summary}
                  >
                    {turn.logged_verdict === "decision" ? "logged as decision" : "logged"}: {turn.logged_summary}
                  </div>
                ) : null}
                {idx === history.length - 1 && !streaming && !onboarding
                  ? (() => {
                      const suggested = commandsMentioned(turn.content).filter(
                        (c) => !isCommandLocked(c),
                      );
                      if (suggested.length === 0) return null;
                      return (
                        <div className="chat-suggestions" aria-label="Suggested next steps">
                          {suggested.map((c) => (
                            <button
                              key={c.name}
                              type="button"
                              className="chat-suggestion"
                              onClick={() => runCommand(c)}
                              title={c.description}
                            >
                              {c.label}
                            </button>
                          ))}
                        </div>
                      );
                    })()
                  : null}
              </div>
            </div>
          ) : (
            <div key={idx} className="chat-turn chat-user">
              {turn.content.length > LONG_MESSAGE && !expandedTurns.has(idx) ? (
                // Long pastes (e.g. a meeting transcript) stay folded.
                <div className="chat-bubble chat-bubble-folded">
                  <p>{turn.content.slice(0, FOLDED_PREVIEW).trimEnd()}…</p>
                  <button
                    type="button"
                    className="chat-unfold"
                    onClick={() => setExpandedTurns((s) => new Set(s).add(idx))}
                  >
                    Show all ({turn.content.split(/\s+/).length.toLocaleString()} words)
                  </button>
                </div>
              ) : splitAttached(turn.content).text ? (
                <div
                  className="chat-bubble"
                  dangerouslySetInnerHTML={{
                    __html: marked.parse(splitAttached(turn.content).text) as string,
                  }}
                />
              ) : null}
              {splitAttached(turn.content).files.length > 0 ? (
                <div className="chat-attached">
                  {splitAttached(turn.content).files.map((name) => (
                    <span key={name} className="chat-file-chip">
                      <PaperclipIcon />
                      {name}
                    </span>
                  ))}
                </div>
              ) : null}
              <span className="chat-time chat-user-time">{formatTime(turn.ts)}</span>
            </div>
          ),
        )}

        {streaming ? (
          <div className="chat-turn chat-assistant chat-streaming">
            <div className="chat-turn-content">
              {streamingText.length > 0 ? (
                <div
                  className="chat-bubble"
                  dangerouslySetInnerHTML={{
                    __html: marked.parse(streamingText.replace(ROADMAP_DOC_RE, "")) as string,
                  }}
                />
              ) : null}
              <div className="chat-step" aria-live="polite">
                <ClaudeMark size={16} />
                <span>
                  {step
                    ? `${activeModel ? `${activeModel} · ` : ""}${step}`
                    : `${activeModel ?? "Claude"} is ${streamingText ? "writing" : "thinking"}…`}
                </span>
              </div>
            </div>
          </div>
        ) : null}

        {error ? <div className="chat-error">error: {error}</div> : null}
      </div>

      <div className="chat-input-row">
        {filteredCommands.length > 0 ? (
          <ul className="command-menu" role="listbox" aria-label="Slash commands">
            {filteredCommands.map((cmd, idx) => {
              const locked = isCommandLocked(cmd);
              const selected = idx === menuIndex;
              return (
                <li
                  key={cmd.name}
                  role="option"
                  aria-selected={selected}
                  className={
                    "command-menu-item" +
                    (selected ? " selected" : "") +
                    (locked ? " locked" : "")
                  }
                  onMouseDown={(e) => {
                    e.preventDefault();
                    if (!locked) insertCommand(cmd);
                  }}
                  onMouseEnter={() => setMenuIndex(idx)}
                  title={
                    locked
                      ? (phaseStatus[cmd.phase ?? ""]?.block_reason ?? "Locked")
                      : undefined
                  }
                >
                  <div className="command-menu-line">
                    <span className="command-menu-name">/{cmd.name}</span>
                    {cmd.args ? (
                      <span className="command-menu-args">{cmd.args}</span>
                    ) : null}
                    {locked ? <span className="command-menu-lock">locked</span> : null}
                  </div>
                  <div className="command-menu-desc">{cmd.description}</div>
                  {locked ? (
                    <div className="command-menu-reason">
                      {phaseStatus[cmd.phase ?? ""]?.block_reason ?? ""}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}
        {onboarding ? null : <ConnectorNotice refreshKey={usageKey} />}
        <div
          className="chat-composer"
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes("Files")) e.preventDefault();
          }}
          onDrop={(e) => {
            if (e.dataTransfer.files.length === 0) return;
            e.preventDefault();
            void addFiles([...e.dataTransfer.files]);
          }}
        >
          {attachments.length > 0 || uploading > 0 ? (
            <div className="chat-attach-row">
              {attachments.map((name) => (
                <span key={name} className="chat-file-chip">
                  <PaperclipIcon />
                  {name}
                  <button
                    type="button"
                    className="chat-file-remove"
                    aria-label={`Remove ${name}`}
                    title="Do not send with this message"
                    onClick={() => setAttachments((a) => a.filter((n) => n !== name))}
                  >
                    ×
                  </button>
                </span>
              ))}
              {uploading > 0 ? <span className="chat-attach-note">Adding file…</span> : null}
              <span className="chat-attach-note">
                Files are sent to Claude: no secrets, no restricted-customer data.
              </span>
            </div>
          ) : null}
          <textarea
            ref={inputRef}
            className="chat-input"
            placeholder={
              streaming ? "Claude is working…" : scope.kind === "onboarding" ? "Type your answer, or skip…" : "Message Claude…"
            }
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKeyDown}
            onPaste={(e) => {
              if (e.clipboardData.files.length === 0) return;
              e.preventDefault();
              void addFiles([...e.clipboardData.files]);
            }}
            rows={2}
            disabled={streaming || disabled}
          />
          <input
            ref={fileInputRef}
            type="file"
            multiple
            hidden
            accept={ATTACH_ACCEPT}
            onChange={(e) => {
              void addFiles([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
          <div className="chat-input-actions">
            {onboarding ? null : <button
              type="button"
              className="chat-tool-btn chat-attach-btn"
              title="Add files (PDF, images, text, HTML, Word). You can also drop or paste them."
              aria-label="Add files"
              disabled={streaming}
              onClick={() => fileInputRef.current?.click()}
            >
              <PaperclipIcon />
            </button>}
            {onboarding || scope.kind === "feedback" ? null : <button
              type="button"
              className="chat-tool-btn"
              title="Commands"
              aria-label="Show commands"
              disabled={streaming}
              onClick={() => {
                setDraft("/");
                inputRef.current?.focus();
              }}
            >
              /
            </button>}
            <UsageMeter refreshKey={usageKey} />
            {streaming ? (
              <button
                type="button"
                className="chat-send chat-stop"
                onClick={stop}
                title="Stop Claude (Esc)"
                aria-label="Stop Claude"
              >
                <span className="chat-stop-square" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                className="chat-send"
                onClick={send}
                disabled={(!draft.trim() && attachments.length === 0) || uploading > 0 || disabled}
                title="Send (Enter)"
                aria-label="Send"
              >
                ↑
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
