import { useEffect, useRef, useState } from "react";
import { displayToolName, useProfile } from "./profile";
import { Link, useParams } from "react-router-dom";
import { marked } from "marked";

type PresentDecision = { verdict: "forward" | "decision"; text: string; reason: string | null; date: string };
// Mirrors PresentRoadmap in server/index.ts — keep identical.
type PresentRoadmap = {
  title: string;
  url: string | null;
  roadmapId: string | null;
  urgency: string | null;
  toWho: string | null;
  costOfInaction: string | null;
  gaps: string[];
};
type PresentModel = {
  title: string;
  product: string | null;
  roadmapUrl: string | null;
  roadmapId: string | null;
  sections: {
    job: string | null;
    who: string | null;
    evidence: {
      feedback: { title: string; url: string | null; source: string | null; body: string }[];
      research: { title: string; bullets: string[] } | null;
    };
    impact_users: string | null;
    impact_business: string | null;
    confidence: string | null;
    effort: string | null;
    timing: string | null;
  };
  decisions: PresentDecision[];
  prototypes: { title: string; url: string }[];
  roadmap: PresentRoadmap | null;
  warnings: string[];
};

const md = (text: string) => ({ __html: marked.parse(text) as string });
const mdInline = (text: string) => ({ __html: marked.parseInline(text) as string });

function Collapsible({ children, maxHeight = 180, forceExpanded = false }: { children: React.ReactNode; maxHeight?: number; forceExpanded?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);
  // The user's explicit per-card choice; cleared whenever the section-level
  // expand (Enter / Reader view) flips so the outer state wins again.
  const [override, setOverride] = useState<boolean | null>(null);
  useEffect(() => { setOverride(null); }, [forceExpanded]);
  useEffect(() => {
    if (!ref.current) return;
    const measure = () => {
      if (ref.current) setOverflows(ref.current.scrollHeight > maxHeight + 8);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [maxHeight]);
  const expanded = override ?? forceExpanded;
  const collapsed = overflows && !expanded;
  return (
    <div className={`present-collapsible${collapsed ? " is-collapsed" : ""}`}>
      <div ref={ref} className="present-collapsible-content" style={collapsed ? { maxHeight: `${maxHeight}px` } : undefined}>
        {children}
      </div>
      {overflows ? (
        <button type="button" className="present-collapsible-toggle" onClick={() => {
          const next = !expanded;
          setOverride(next);
          if (!next) requestAnimationFrame(() => {
            ref.current?.closest("section")?.scrollIntoView({ behavior: "smooth", block: "start" });
          });
        }}>
          {expanded ? "Show less" : "Show more"}
        </button>
      ) : null}
    </div>
  );
}

type SectionId = "job" | "who" | "impact" | "evidence" | "case" | "prototype" | "decisions" | "roadmap";
const KNOWN_SECTION_IDS: SectionId[] = ["job", "who", "impact", "evidence", "case", "prototype", "decisions", "roadmap"];

const SECTION_META: Record<SectionId, { kicker: string; label: string | null }> = {
  job: { kicker: "The job to be done", label: null },
  who: { kicker: "Who it affects", label: null },
  impact: { kicker: "Expected impact", label: "What success looks like" },
  evidence: { kicker: "Why we believe it's real", label: "Evidence" },
  case: { kicker: "The case", label: "Confidence · effort · timing" },
  prototype: { kicker: "Prototype", label: "What it looks like" },
  decisions: { kicker: "Decisions so far", label: "What's already settled" },
  roadmap: { kicker: "The proposal", label: "What we're proposing to build" },
};

// `feature` is consumed only on the "evidence" entry (names the spotlighted card).
type TailorSection = { id: SectionId; angle: string | null; headline: string | null; feature: string | null };

type PresentBlock = {
  audience?: string;
  point?: string;
  ask?: string;
  sections?: { id: string; angle: string | null; headline: string | null; feature: string | null }[];
};

// Claude emits one ```present fenced block containing a JSON object. Parse the
// LAST such block. Returns null if there is no block or the JSON is invalid
// (so partial/streaming text never clobbers existing fields).
function parsePresentBlock(text: string): PresentBlock | null {
  const re = /```present\s*\n([\s\S]*?)```/g;
  let m: RegExpExecArray | null;
  let last: string | null = null;
  while ((m = re.exec(text)) !== null) last = m[1];
  if (last === null) return null;
  let obj: any;
  try {
    obj = JSON.parse(last);
  } catch {
    return null;
  }
  const out: PresentBlock = {};
  if (typeof obj.audience === "string") out.audience = obj.audience.trim();
  if (typeof obj.point === "string") out.point = obj.point.trim();
  if (typeof obj.ask === "string") out.ask = obj.ask.trim();
  if (Array.isArray(obj.sections)) {
    out.sections = obj.sections
      .filter((s: any) => s && typeof s.id === "string")
      .map((s: any) => ({
        id: s.id,
        angle: typeof s.angle === "string" && s.angle.trim() ? s.angle.trim() : null,
        headline: typeof s.headline === "string" && s.headline.trim() ? s.headline.trim() : null,
        feature: typeof s.feature === "string" && s.feature.trim() ? s.feature.trim() : null,
      }));
  }
  return out;
}
const stripPresentBlock = (text: string) => text.replace(/```present\s*\n[\s\S]*?```/g, "").trim();

export function PresentView() {
  const roadmapKind = useProfile()?.roadmap?.kind;
  const roadmapLabel = roadmapKind ? displayToolName(roadmapKind) : "Roadmap";
  const { slug } = useParams<{ slug: string }>();
  const [stage, setStage] = useState<"setup" | "presenting">("setup");
  const [audience, setAudience] = useState("");
  const [point, setPoint] = useState("");
  const [ask, setAsk] = useState("");
  const [model, setModel] = useState<PresentModel | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [logState, setLogState] = useState<"idle" | "confirming" | "logging" | "logged">("idle");
  const [logReason, setLogReason] = useState("");
  const [messages, setMessages] = useState<{ role: "user" | "assistant"; content: string }[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [chatError, setChatError] = useState<string | null>(null);
  const [tailorPlan, setTailorPlan] = useState<TailorSection[] | null>(null);
  const [researchOpen, setResearchOpen] = useState(false);
  const logRef = useRef<HTMLDivElement | null>(null);
  const [activeStep, setActiveStep] = useState(0);
  const [paced, setPaced] = useState(false);
  const [openSections, setOpenSections] = useState<Set<SectionId>>(new Set());
  // Sections whose clamped prose (Collapsibles) is force-expanded — the second
  // beat of Enter; distinct from openSections, which reveals a glanced body.
  const [detailSections, setDetailSections] = useState<Set<SectionId>>(new Set());
  const [readerView, setReaderView] = useState(false);
  // Featured evidence card: null = no user choice yet, "none" = user dismissed.
  const [openFeedback, setOpenFeedback] = useState<number | "none" | null>(null);
  const [escArmed, setEscArmed] = useState(false);
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const escAtRef = useRef(0);
  const stepsRef = useRef<string[]>([]);
  const activeRef = useRef(0);
  const openRef = useRef<Set<SectionId>>(new Set());
  const headlinedRef = useRef<Set<SectionId>>(new Set());

  // Safe to define before the setup early-return: these only touch refs and
  // setState, never render-derived values.
  const gotoStep = (i: number) => {
    const clamped = Math.max(0, Math.min(stepsRef.current.length - 1, i));
    setPaced(true);
    setActiveStep(clamped);
    sectionRefs.current[stepsRef.current[clamped]]?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const toggleSection = (id: SectionId) =>
    setOpenSections((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  const toggleDetail = (id: SectionId) =>
    setDetailSections((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });

  useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    setError(null);
    fetch(`/api/opportunities/${encodeURIComponent(slug)}/present`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((data: PresentModel) => { if (!cancelled) setModel(data); })
      .catch((e) => { if (!cancelled) setError(String(e.message ?? e)); });
    return () => { cancelled = true; };
  }, [stage, slug]);

  useEffect(() => {
    if (stage !== "presenting") return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape") {
        // Double-Esc guard: a stray Esc must not dump the private tailoring
        // chat onto the shared screen.
        const now = Date.now();
        if (now - escAtRef.current < 1500) { setEscArmed(false); setStage("setup"); }
        else { escAtRef.current = now; setEscArmed(true); window.setTimeout(() => setEscArmed(false), 1500); }
        return;
      }
      if (e.key === " " || e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === "PageDown") {
        if (e.key === " " && t && t.tagName === "BUTTON") return; // let a focused button win, same as Enter
        e.preventDefault(); gotoStep(activeRef.current + 1);
      } else if (e.key === "ArrowLeft" || e.key === "ArrowUp" || e.key === "PageUp") {
        e.preventDefault(); gotoStep(activeRef.current - 1);
      } else if (e.key === "Enter") {
        if (t && t.tagName === "BUTTON") return;
        const id = stepsRef.current[activeRef.current];
        if (id === "cover" || id === "ask") return;
        const sid = id as SectionId;
        // Beat 2 for headlined sections: reveal the glanced body first.
        // Beat 3 (or beat 2 without a headline): expand/collapse the clamped prose.
        if (headlinedRef.current.has(sid) && !openRef.current.has(sid)) { toggleSection(sid); return; }
        toggleDetail(sid);
      } else if (e.key === "a") {
        setReaderView((v) => !v);
      } else if (/^[1-9]$/.test(e.key)) {
        gotoStep(Number(e.key));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stage]);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, streamingText]);

  if (!slug) return null;

  const applyPresentBlock = (text: string) => {
    const parsed = parsePresentBlock(text);
    if (!parsed) return;
    if (parsed.audience) setAudience(parsed.audience);
    if (parsed.point) setPoint(parsed.point);
    if (parsed.ask) setAsk(parsed.ask);
    if (parsed.sections && parsed.sections.length > 0) {
      const valid = parsed.sections.filter(
        (s): s is TailorSection => KNOWN_SECTION_IDS.includes(s.id as SectionId),
      );
      const seen = new Set<string>();
      const deduped = valid.filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true)));
      if (deduped.length > 0) setTailorPlan(deduped);
    }
  };

  const sendPresentChat = async () => {
    const text = chatInput.trim();
    if (!text || streaming) return;
    const next = [...messages, { role: "user" as const, content: text }];
    setMessages(next);
    setChatInput("");
    setStreaming(true);
    setStreamingText("");
    setChatError(null);
    try {
      const res = await fetch(`/api/opportunities/${encodeURIComponent(slug)}/present-chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (!res.body) throw new Error("no stream");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let acc = "";
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const events = buf.split("\n\n");
        buf = events.pop() ?? "";
        for (const ev of events) {
          const line = ev.split("\n").find((l) => l.startsWith("data: "));
          if (!line) continue;
          try {
            const data = JSON.parse(line.slice(6));
            if (data.type === "delta" && typeof data.text === "string") {
              acc += data.text;
              setStreamingText(acc);
            } else if (data.type === "error") {
              setChatError(String(data.message ?? "stream error"));
            }
          } catch { /* ignore keepalive / partial frames */ }
        }
      }
      setMessages((m) => [...m, { role: "assistant", content: acc }]);
      applyPresentBlock(acc);
    } catch (e) {
      setChatError(String((e as Error).message ?? e));
    } finally {
      setStreaming(false);
      setStreamingText("");
    }
  };

  const startPresenting = () => {
    setLogState("idle"); setResearchOpen(false);
    setActiveStep(0); setPaced(false); setOpenSections(new Set()); setDetailSections(new Set()); setReaderView(false);
    setOpenFeedback(null);
    escAtRef.current = 0;
    setStage("presenting");
  };
  const skipAndPresent = () => { setAudience(""); setPoint(""); setAsk(""); startPresenting(); };
  const decisionText = model?.roadmap
    ? `Stakeholders approved ${model.roadmap.title}${model.roadmap.roadmapId ? ` (${model.roadmap.roadmapId})` : ""} to proceed`
    : `Stakeholders approved ${model?.title ?? slug} to proceed`;

  const submitForward = async () => {
    setError(null);
    setLogState("logging");
    try {
      const res = await fetch(`/api/opportunities/${encodeURIComponent(slug)}/log-forward`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision: decisionText, reason: logReason.trim() }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setLogState("logged");
    } catch (e) {
      setError(String((e as Error).message ?? e));
      setLogState("confirming");
    }
  };

  if (stage === "setup") {
    return (
      <div className="present-setup">
        <Link to={`/product/${slug}`} className="rail-home-bar">← back to cockpit</Link>
        <div className="present-setup-inner">
          <h1 className="present-setup-title">Prepare to present</h1>
          <p className="present-setup-sub">Shape the close for this call. Not saved, so set it fresh each time.</p>
          <div className="present-chat">
            <div className="present-chat-log" ref={logRef}>
              {messages.length === 0 && !streaming ? (
                <p className="present-chat-hint">Tell Claude who you're presenting to and what you want from the call. It'll draft the close and fill the fields below.</p>
              ) : null}
              {messages.map((m, i) =>
                m.role === "assistant" ? (
                  <div key={i} className="present-chat-turn present-chat-assistant"
                    dangerouslySetInnerHTML={md(stripPresentBlock(m.content) || "…")} />
                ) : (
                  <div key={i} className="present-chat-turn present-chat-user">{m.content}</div>
                )
              )}
              {streaming ? (
                <div className="present-chat-turn present-chat-assistant"
                  dangerouslySetInnerHTML={md(stripPresentBlock(streamingText) || "…")} />
              ) : null}
            </div>
            {chatError ? <p className="present-chat-error">{chatError}</p> : null}
            <div className="present-chat-input">
              <textarea value={chatInput} onChange={(e) => setChatInput(e.target.value)} rows={2}
                placeholder="e.g. I'm presenting to our CPO and an eng lead; I want sign-off to build v1."
                onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); sendPresentChat(); } }} />
              <button type="button" className="present-start" disabled={!chatInput.trim() || streaming} onClick={sendPresentChat}>
                {streaming ? "…" : "Ask Claude"}
              </button>
            </div>
          </div>
          {model && model.warnings.length > 0 ? (
            <div className="present-warnings">
              <p className="present-warnings-title">Preflight · what will (and won't) render</p>
              <ul>
                {model.warnings.map((w) => <li key={w}>{w}</li>)}
              </ul>
            </div>
          ) : null}
          <label className="present-field"><span>Audience</span>
            <input value={audience} onChange={(e) => setAudience(e.target.value)} placeholder="e.g. CPO + eng lead" /></label>
          <label className="present-field"><span>The point</span>
            <input value={point} onChange={(e) => setPoint(e.target.value)} placeholder="e.g. approval to build v1" /></label>
          <label className="present-field"><span>Closing ask</span>
            <textarea value={ask} onChange={(e) => setAsk(e.target.value)} rows={3} placeholder="The explicit ask you'll end on." /></label>
          <div className="present-setup-actions">
            <button type="button" className="present-start" onClick={startPresenting}>Start presenting →</button>
            <button type="button" className="present-skip" onClick={skipAndPresent}>Skip (no closing ask)</button>
          </div>
        </div>
      </div>
    );
  }

  const order: SectionId[] = tailorPlan && tailorPlan.length > 0 ? tailorPlan.map((s) => s.id) : KNOWN_SECTION_IDS;
  const angleFor = (id: SectionId): string | null => tailorPlan?.find((s) => s.id === id)?.angle ?? null;
  const headlineFor = (id: SectionId): string | null => tailorPlan?.find((s) => s.id === id)?.headline ?? null;

  const hasContent = (id: SectionId): boolean => {
    if (!model) return false;
    switch (id) {
      case "job": return !!model.sections.job;
      case "who": return !!model.sections.who;
      case "impact": return !!(model.sections.impact_users || model.sections.impact_business);
      case "evidence": return model.sections.evidence.feedback.length > 0 || !!model.sections.evidence.research;
      case "case": return !!(model.sections.confidence || model.sections.effort || model.sections.timing);
      case "prototype": return model.prototypes.length > 0;
      case "decisions": return model.decisions.length > 0;
      case "roadmap": return !!model.roadmap;
    }
  };
  const visibleOrder = order.filter(hasContent);
  const steps: string[] = ["cover", ...visibleOrder, "ask"];
  // Render-time ref sync (idempotent): lets the [stage]-scoped key handler read
  // fresh steps/activeStep without re-binding on every keystroke.
  stepsRef.current = steps;
  activeRef.current = activeStep;
  openRef.current = openSections;
  headlinedRef.current = new Set(visibleOrder.filter((id) => !!headlineFor(id)));

  // Bodies may use non-null assertions: renderBody is only called for ids that
  // passed hasContent (visibleOrder) and behind the !model gate.
  // Inner body of a section only — the section shell (kicker, headline, angle,
  // reveal) lives in the visibleOrder loop below.
  const renderBody = (id: SectionId): React.ReactNode => {
    if (!model) return null;
    // Enter's second beat / Reader view: force-expand this section's clamped prose.
    const detail = readerView || detailSections.has(id);
    switch (id) {
      case "job":
        return <div className="present-jtbd" dangerouslySetInnerHTML={md(model.sections.job!)} />;
      case "who":
        return (
          <Collapsible forceExpanded={detail}>
            <div className="present-prose" dangerouslySetInnerHTML={md(model.sections.who!)} />
          </Collapsible>
        );
      case "impact":
        return (
          <div className="present-two">
            {model.sections.impact_users ? (
              <div className="present-panel"><h3>For users</h3>
                <Collapsible forceExpanded={detail}>
                  <div className="present-prose" dangerouslySetInnerHTML={md(model.sections.impact_users)} />
                </Collapsible></div>
            ) : null}
            {model.sections.impact_business ? (
              <div className="present-panel"><h3>For business</h3>
                <Collapsible forceExpanded={detail}>
                  <div className="present-prose" dangerouslySetInnerHTML={md(model.sections.impact_business)} />
                </Collapsible></div>
            ) : null}
          </div>
        );
      case "evidence":
        return (
          <>
            {model.sections.evidence.feedback.length > 0 ? (() => {
              const fb = model.sections.evidence.feedback;
              const featureTitle = tailorPlan?.find((s) => s.id === "evidence")?.feature ?? null;
              // null = no user choice yet (plan feature applies); "none" = user dismissed.
              const featuredIdx = openFeedback === "none"
                ? -1
                : openFeedback !== null
                  ? openFeedback
                  : featureTitle
                    ? fb.findIndex((f) => f.title.toLowerCase() === featureTitle.toLowerCase())
                    : -1;
              const featured = featuredIdx >= 0 ? fb[featuredIdx] : null;
              return (
                <>
                  <p className="present-evidence-roll">
                    A sample of the demand · {fb.length} {fb.length === 1 ? "user" : "users"} wrote in
                  </p>
                  <p className="present-evidence-caption">
                    Feedback tickets are the users who wrote in, not everyone affected once this ships.
                  </p>
                  <div className="present-chipwall">
                    {fb.map((f, i) => (
                      <button
                        key={i}
                        type="button"
                        className={`present-chip${featuredIdx === i ? " is-open" : ""}`}
                        aria-pressed={featuredIdx === i}
                        onClick={(e) => { e.stopPropagation(); setOpenFeedback(featuredIdx === i ? "none" : i); }}
                      >
                        {f.source ? <span className="present-chip-src">{f.source}</span> : null}
                        {f.title}
                      </button>
                    ))}
                  </div>
                  {featured ? (
                    <div className="present-feedback present-feedback-featured">
                      <div className="present-feedback-head">
                        <span className="icon icon-sm present-feedback-bulb" aria-hidden="true">lightbulb</span>
                        {featured.source ? (
                          featured.url ? (
                            <a className="present-src" href={featured.url} target="_blank" rel="noopener noreferrer">{featured.source} ↗</a>
                          ) : (
                            <span className="present-src">{featured.source}</span>
                          )
                        ) : null}
                        <span className="present-feedback-title">{featured.title}</span>
                      </div>
                      {featured.body ? <div className="present-prose" dangerouslySetInnerHTML={md(featured.body)} /> : null}
                    </div>
                  ) : null}
                </>
              );
            })() : null}
            {model.sections.evidence.research ? (
              <>
                <h3 className="present-evidence-subhead">Research</h3>
                <div className="present-research">
                  <div className="present-research-label">{model.sections.evidence.research.title}</div>
                  <ul className="present-research-bullets">
                    {(researchOpen
                      ? model.sections.evidence.research.bullets
                      : model.sections.evidence.research.bullets.slice(0, 2)
                    ).map((b, i) => (
                      <li key={i} dangerouslySetInnerHTML={mdInline(b)} />
                    ))}
                  </ul>
                  {model.sections.evidence.research.bullets.length > 2 ? (
                    <button type="button" className="present-collapsible-toggle" onClick={() => setResearchOpen((v) => !v)}>
                      {researchOpen ? "Show fewer" : `Show ${model.sections.evidence.research.bullets.length - 2} more`}
                    </button>
                  ) : null}
                </div>
              </>
            ) : null}
          </>
        );
      case "case":
        return (
          <div className="present-case-grid">
            {model.sections.confidence ? (
              <div className="present-panel present-case-main"><h3>Confidence</h3>
                <Collapsible forceExpanded={detail}>
                  <div className="present-prose" dangerouslySetInnerHTML={md(model.sections.confidence)} />
                </Collapsible></div>
            ) : null}
            <div className="present-case-side">
              {model.sections.effort ? (
                <div className="present-panel"><h3>Effort</h3>
                  <Collapsible forceExpanded={detail}>
                    <div className="present-prose" dangerouslySetInnerHTML={md(model.sections.effort)} />
                  </Collapsible></div>
              ) : null}
              {model.sections.timing ? (
                <div className="present-panel"><h3>Why now</h3>
                  <Collapsible forceExpanded={detail}>
                    <div className="present-prose" dangerouslySetInnerHTML={md(model.sections.timing)} />
                  </Collapsible></div>
              ) : null}
            </div>
          </div>
        );
      case "prototype":
        return (
          <div className="present-prototypes">
            {model.prototypes.map((p, i) => (
              <a className="present-prototype" key={i} href={p.url} target="_blank" rel="noopener noreferrer">
                <span className="present-prototype-title">{p.title}</span>
                <span className="present-prototype-open">Open in Claude design ↗</span>
              </a>
            ))}
          </div>
        );
      case "decisions":
        return (
          <>
            {model.decisions.map((d, i) => (
              <div className="present-decision" key={i}>
                <span className={`present-tag present-tag-${d.verdict}`}>{d.verdict}</span>
                <div>
                  <div className="present-decision-text" dangerouslySetInnerHTML={mdInline(d.text)} />
                  {d.reason ? <div className="present-decision-why" dangerouslySetInnerHTML={mdInline(d.reason)} /> : null}
                </div>
              </div>
            ))}
          </>
        );
      case "roadmap": {
        const r = model.roadmap!;
        return (
          <>
            {r.urgency ? (
              <div className="present-panel present-roadmap-urgency"><h3>The urgency</h3>
                <Collapsible forceExpanded={detail}>
                  <div className="present-prose" dangerouslySetInnerHTML={md(r.urgency)} />
                </Collapsible></div>
            ) : null}
            <div className="present-two">
              {r.toWho ? (
                <div className="present-panel"><h3>For who</h3>
                  <Collapsible forceExpanded={detail}>
                    <div className="present-prose" dangerouslySetInnerHTML={md(r.toWho)} />
                  </Collapsible></div>
              ) : null}
              {r.costOfInaction ? (
                <div className="present-panel"><h3>Cost of inaction</h3>
                  <Collapsible forceExpanded={detail}>
                    <div className="present-prose" dangerouslySetInnerHTML={md(r.costOfInaction)} />
                  </Collapsible></div>
              ) : null}
            </div>
            {r.url ? (
              <a className="present-roadmap-link present-roadmap-pill" href={r.url} target="_blank" rel="noopener noreferrer">
                Roadmap item · {r.roadmapId ?? roadmapLabel} ↗
              </a>
            ) : null}
          </>
        );
      }
      default: {
        const _exhaustive: never = id;
        return _exhaustive;
      }
    }
  };

  return (
    <div className="present-view">
      <div className="present-bar">
        <button type="button" className="present-exit" onClick={() => setStage("setup")}>← Exit present</button>
        <span className="present-bar-title">{model?.title ?? slug}</span>
        <span className="present-progress">
          {(() => {
            const step = steps[Math.min(activeStep, steps.length - 1)];
            return step === "cover" ? "cover"
              : step === "ask" ? "the ask"
              : `${activeStep} / ${visibleOrder.length} · ${SECTION_META[step as SectionId].kicker}`;
          })()}
        </span>
        <span className="present-keys-hint">␣ next · ⏎ detail · a all · 1-9 jump</span>
        <button type="button" className="present-reader-toggle" onClick={() => setReaderView((v) => !v)}>
          {readerView ? "Talk view" : "Reader view"}
        </button>
        <Link to={`/product/${slug}`} className="present-bar-cockpit">Cockpit</Link>
      </div>
      {escArmed ? <div className="present-esc-toast">Press Esc again to exit</div> : null}

      {error ? <div className="present-error">Could not load: {error}</div> : null}
      {!model ? <div className="present-loading">Loading…</div> : (
        <div className={`present-deck${paced ? " present-paced" : ""}`}>
          <section
            className={`present-cover${steps[activeStep] === "cover" ? " present-active" : ""}`}
            ref={(el) => { sectionRefs.current["cover"] = el; }}
          >
            <p className="present-kicker">Discovery review</p>
            <h1>
              {model.roadmapUrl ? (
                <a href={model.roadmapUrl} target="_blank" rel="noopener noreferrer">{model.title}</a>
              ) : model.title}
            </h1>
            {point ? <p className="present-standfirst">{point}</p> : null}
            <div className="present-cover-meta">
              {model.roadmapUrl ? (
                <a className="present-roadmap-link" href={model.roadmapUrl} target="_blank" rel="noopener noreferrer">
                  {model.roadmapId ?? roadmapLabel} ↗
                </a>
              ) : null}
            </div>
            {audience ? <p className="present-forline">For: {audience}</p> : null}
            {visibleOrder.length > 1 ? (
              <ol className="present-agenda">
                {visibleOrder.map((id) => (
                  <li key={id}>{headlineFor(id) ?? SECTION_META[id].label ?? SECTION_META[id].kicker}</li>
                ))}
              </ol>
            ) : null}
            <p className="present-date">
              {new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}
            </p>
          </section>

          {visibleOrder.map((id, i) => {
            const headline = headlineFor(id);
            const angle = angleFor(id);
            const open = readerView || !headline || openSections.has(id);
            const title = headline ?? SECTION_META[id].label;
            return (
              <section
                key={id}
                ref={(el) => { sectionRefs.current[id] = el; }}
                className={steps[activeStep] === id ? "present-active" : undefined}
                onClick={(e) => {
                  if ((e.target as HTMLElement).closest("a, button")) return;
                  if (window.getSelection()?.toString()) return;
                  gotoStep(i + 1);
                }}
              >
                <p className="present-kicker">{SECTION_META[id].kicker}</p>
                {title ? <h2>{title}</h2> : null}
                {angle ? <p className="present-angle">{angle}</p> : null}
                {open ? renderBody(id) : (
                  <button
                    type="button"
                    className="present-reveal"
                    onClick={(e) => { e.stopPropagation(); toggleSection(id); gotoStep(i + 1); }}
                  >
                    Show the detail <kbd>⏎</kbd>
                  </button>
                )}
              </section>
            );
          })}

          <section
            className={`present-ask-wrap${steps[activeStep] === "ask" ? " present-active" : ""}`}
            ref={(el) => { sectionRefs.current["ask"] = el; }}
          >
            <div className="present-ask">
              <p className="present-kicker present-kicker-light">The ask</p>
              <h2>{point || "Approve to proceed"}</h2>
              {model.roadmap ? (
                <p className="present-ask-object">
                  You're approving: <strong>{model.roadmap.title}</strong>
                  {model.roadmap.url ? (
                    <a className="present-roadmap-link" href={model.roadmap.url} target="_blank" rel="noopener noreferrer">
                      {model.roadmap.roadmapId ?? roadmapLabel} ↗
                    </a>
                  ) : null}
                </p>
              ) : null}
              {ask ? <p className="present-ask-text">{ask}</p> : null}

              {logState === "logged" ? (
                <div className="present-logged">✓ Logged as a forward decision in the thinking log</div>
              ) : (logState === "confirming" || logState === "logging") ? (
                <div className="present-confirm">
                  <div className="present-confirm-row"><span>Decision</span><strong>{decisionText}</strong></div>
                  <label className="present-field"><span>Reason (required)</span>
                    <textarea value={logReason} onChange={(e) => setLogReason(e.target.value)} rows={2}
                      placeholder="Why we're proceeding (e.g. the point of this call)" /></label>
                  <div className="present-confirm-actions">
                    <button type="button" className="present-start"
                      disabled={!logReason.trim() || logState === "logging"} onClick={submitForward}>
                      {logState === "logging" ? "Logging…" : "Confirm forward decision"}
                    </button>
                    <button type="button" className="present-skip" onClick={() => setLogState("idle")}>Cancel</button>
                  </div>
                </div>
              ) : (
                <button type="button" className="present-forward-btn"
                  onClick={() => { setLogReason(point || ""); setLogState("confirming"); }}>
                  ✓ Log as forward decision
                </button>
              )}

              <button type="button" className="present-edit-ask" onClick={() => setStage("setup")}>✎ Edit the ask</button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
