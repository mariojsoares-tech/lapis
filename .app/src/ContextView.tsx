import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ClaudeStatusPanel, type ClaudeStatus } from "./ClaudeStatus";
import { connectorMatchesTool } from "./connectors";

type ContextFile = "lapis.yml" | "about-me.md" | "company.md" | "voice.md";

type ContextResponse = {
  config: {
    integrations: {
      tracker?: unknown;
      roadmap?: unknown;
      docs?: unknown;
      analytics?: { tool: string };
      competitor_watch?: unknown;
    };
  };
  errors: string[];
  files: Record<ContextFile, string | null>;
  truncated: boolean;
};

const SECTIONS: { file: ContextFile; title: string; hint: string }[] = [
  { file: "lapis.yml", title: "lapis.yml", hint: "Your name, company, products and integrations." },
  { file: "about-me.md", title: "about-me.md", hint: "Your role, focus and how you like to work." },
  { file: "company.md", title: "company.md", hint: "What the company does and who it serves." },
  { file: "voice.md", title: "voice.md", hint: "How you write: tone, style and habits." },
];

type Row = { name: string; state: "Configured" | "Not configured" | "Connector missing" };

function integrationRows(cfg: ContextResponse["config"], connectorNames: string[]): Row[] {
  const i = cfg.integrations ?? {};
  const on = (v: unknown): Row["state"] => (v ? "Configured" : "Not configured");
  const analytics: Row["state"] = !i.analytics
    ? "Not configured"
    : connectorMatchesTool(connectorNames, i.analytics.tool)
      ? "Configured"
      : "Connector missing";
  return [
    { name: "Tracker", state: on(i.tracker) },
    { name: "Roadmap", state: on(i.roadmap) },
    { name: "Docs", state: on(i.docs) },
    { name: "Analytics", state: analytics },
    { name: "Competitor watch", state: on(i.competitor_watch) },
  ];
}

type SaveState = { kind: "idle" } | { kind: "saving" } | { kind: "saved" } | { kind: "error"; message: string };

function FileSection({
  file,
  title,
  hint,
  initial,
  onSaved,
}: {
  file: ContextFile;
  title: string;
  hint: string;
  initial: string;
  onSaved: () => void;
}) {
  const [text, setText] = useState(initial);
  const [state, setState] = useState<SaveState>({ kind: "idle" });

  useEffect(() => setText(initial), [initial]);

  const save = async () => {
    setState({ kind: "saving" });
    try {
      const r = await fetch(`/api/context/${encodeURIComponent(file)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: text }),
      });
      if (r.ok) {
        setState({ kind: "saved" });
        onSaved();
      } else {
        const d = (await r.json().catch(() => ({}))) as { error?: string };
        setState({ kind: "error", message: d.error ?? `Could not save (${r.status})` });
      }
    } catch {
      setState({ kind: "error", message: "Could not reach the server." });
    }
  };

  return (
    <section className="context-section">
      <h2 className="context-section-title">{title}</h2>
      <p className="context-hint">{hint}</p>
      <textarea
        className="context-textarea"
        aria-label={title}
        value={text}
        spellCheck={false}
        onChange={(e) => {
          setText(e.target.value);
          setState({ kind: "idle" });
        }}
      />
      <div className="context-actions">
        <button type="button" className="context-save" disabled={state.kind === "saving"} onClick={() => void save()}>
          Save
        </button>
        {state.kind === "saved" ? <span className="context-saved">Saved</span> : null}
        {state.kind === "error" ? (
          <span className="context-error" role="alert">
            {state.message}
          </span>
        ) : null}
      </div>
    </section>
  );
}

export function ContextView() {
  const navigate = useNavigate();
  const [data, setData] = useState<ContextResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [claude, setClaude] = useState<ClaudeStatus | null>(null);
  const [connectors, setConnectors] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/context");
      if (!r.ok) throw new Error();
      setData((await r.json()) as ContextResponse);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  const loadClaude = useCallback(async (refresh: boolean) => {
    try {
      const r = await fetch(`/api/claude-status${refresh ? "?refresh=1" : ""}`);
      if (r.ok) setClaude(await r.json());
    } catch {
      // Leave the panel empty.
    }
  }, []);

  useEffect(() => {
    void load();
    void loadClaude(false);
    fetch("/api/claude-connectors")
      .then((r) => (r.ok ? r.json() : { servers: [] }))
      .then((d: { servers?: { name: string }[] }) => setConnectors((d.servers ?? []).map((s) => s.name)))
      .catch(() => undefined);
  }, [load, loadClaude]);

  const redo = async () => {
    // Start the conversation fresh; the server feeds in the current files.
    await fetch("/api/onboarding/chat-history", { method: "DELETE" }).catch(() => undefined);
    navigate("/welcome?redo=1");
  };

  if (failed) return <main className="context-page"><p className="context-error">Could not load your context.</p></main>;
  if (!data) return <main className="context-page" aria-busy="true" />;

  const rows = integrationRows(data.config, connectors);

  return (
    <main className="context-page">
      <div className="context-col">
        <h1 className="context-title">Context</h1>
        <p className="context-hint">
          These files tell Claude who you are and what you work on. Changes apply to your next conversation.
          The name in the Home greeting updates after you reload.
        </p>
        {data.truncated ? (
          <p className="context-warning" role="status">
            Your context is longer than 4000 characters; the end is cut off in prompts.
          </p>
        ) : null}
        {data.errors.length > 0 ? (
          <div className="context-warning" role="alert">
            <p>lapis.yml has problems. The fields listed below use their defaults until you fix them:</p>
            <ul>
              {data.errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {SECTIONS.map((s) => (
          <FileSection key={s.file} {...s} initial={data.files[s.file] ?? ""} onSaved={() => void load()} />
        ))}

        <section className="context-section">
          <h2 className="context-section-title">Claude</h2>
          {claude ? <ClaudeStatusPanel status={claude} onRecheck={() => void loadClaude(true)} /> : <p className="context-hint">Checking…</p>}
        </section>

        <section className="context-section">
          <h2 className="context-section-title">Integrations</h2>
          <ul className="context-integrations">
            {rows.map((r) => (
              <li key={r.name}>
                <span>{r.name}</span>
                <span className={`context-pill${r.state === "Configured" ? " ok" : r.state === "Connector missing" ? " warn" : ""}`}>
                  {r.state}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="context-section">
          <button type="button" className="context-redo" onClick={() => void redo()}>
            Redo onboarding
          </button>
        </section>
      </div>
    </main>
  );
}
