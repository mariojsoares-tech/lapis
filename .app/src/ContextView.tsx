import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { marked } from "marked";
import { Chat } from "./Chat";
import { ClaudeStatusPanel, type ClaudeStatus } from "./ClaudeStatus";
import { connectorMatchesTool } from "./connectors";
import { displayToolName } from "./profile";

// What Claude knows about the PM and which tools are set up. Nothing here is
// edited by hand: the PM tells Claude what to change in the chat beside it, and
// the server writes the files.

type ContextFile = "lapis.yml" | "about-me.md" | "company.md" | "voice.md";

type Named = { kind: string };
type ContextResponse = {
  config: {
    pm_name?: string;
    company_name?: string;
    products?: string[];
    segments?: string[];
    spelling?: string;
    integrations: {
      tracker?: Named;
      roadmap?: Named;
      docs?: Named;
      help_center_url?: string;
      feedback?: { tool: string };
      analytics?: { tool: string };
      competitor_watch?: { domains: { companies: { name: string }[] }[] };
    };
  };
  errors: string[];
  files: Record<ContextFile, string | null>;
  truncated: boolean;
};

const PROFILE: { file: ContextFile; title: string; ask: string }[] = [
  { file: "about-me.md", title: "About you", ask: "I want to update what you know about me: " },
  { file: "company.md", title: "Your company", ask: "I want to update what you know about my company: " },
  { file: "voice.md", title: "How you write", ask: "I want to change how you write for me: " },
];

type Tool = {
  name: string;
  what: string;
  // Read by Claude through a connection made outside Lapis (not just a link).
  needsConnection: boolean;
  value: string | null;
  state: "Set up" | "Not set up" | "Not connected to Claude";
  ask: string;
};

function tools(cfg: ContextResponse["config"], connectors: string[]): Tool[] {
  const i = cfg.integrations ?? {};
  const tool = (
    name: string,
    what: string,
    value: string | null,
    ask: string,
    needsConnection = false,
  ): Tool => ({
    name,
    what,
    value,
    needsConnection,
    state: !value
      ? "Not set up"
      : needsConnection && !connectorMatchesTool(connectors, value)
        ? "Not connected to Claude"
        : "Set up",
    ask: value ? `I want to change my ${name.toLowerCase()} setup: ` : ask,
  });
  const named = (v?: Named) => (v ? displayToolName(v.kind) : null);
  const companies = i.competitor_watch?.domains.flatMap((d) => d.companies.map((c) => c.name)) ?? [];
  return [
    tool("Feedback", "Fills the Feedback page. Lapis only reads from it.", i.feedback?.tool ?? null,
      "Set up the Feedback page. My feedback tool is ", true),
    tool("Analytics", "Shows your dashboards on Home and Analytics.", i.analytics?.tool ?? null,
      "Set up analytics. My analytics tool is ", true),
    tool("Tracker", "Links from cards to your tickets.", named(i.tracker),
      "Set up my tracker. The tool and its web address are "),
    tool("Roadmap", "Names your roadmap tool and links to it.", named(i.roadmap),
      "Set up my roadmap tool. It is "),
    tool("Docs", "Names where your documents live.", named(i.docs), "Set up my docs tool. It is "),
    tool("Help center", "Searched when drafting replies to feedback.", i.help_center_url ?? null,
      "Set up my help center. Its web address is "),
    tool("Competitor watch", "A weekly digest of what competitors ship.", companies.join(", ") || null,
      "Track these competitors every week: "),
  ];
}

// The file's own "# Title" repeats the card's heading; raw HTML stays text.
const render = (body: string) => marked.parse(body.replace(/^\s*#\s.*\n/, "").replace(/</g, "&lt;")) as string;

export function ContextView() {
  const navigate = useNavigate();
  const [data, setData] = useState<ContextResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [claude, setClaude] = useState<ClaudeStatus | null>(null);
  const [connectors, setConnectors] = useState<string[]>([]);
  const [prefill, setPrefill] = useState<{ text: string; nonce: number } | undefined>();
  const [chatVersion, setChatVersion] = useState(0);
  const chatRef = useRef<HTMLElement | null>(null);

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

  const loadConnectors = useCallback(() => {
    fetch("/api/claude-connectors")
      .then((r) => (r.ok ? r.json() : { servers: [] }))
      .then((d: { servers?: { name: string }[] }) => setConnectors((d.servers ?? []).map((s) => s.name)))
      .catch(() => undefined);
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
    loadConnectors();
  }, [load, loadClaude, loadConnectors]);

  const ask = (text: string) => {
    setPrefill({ text, nonce: Date.now() });
    chatRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const onSaved = useCallback(() => {
    void load();
    loadConnectors();
  }, [load, loadConnectors]);

  const clearChat = async () => {
    await fetch("/api/context-chat/chat-history", { method: "DELETE" }).catch(() => undefined);
    setChatVersion((v) => v + 1);
  };

  const redo = async () => {
    // Start the conversation fresh; the server feeds in the current files.
    await fetch("/api/onboarding/chat-history", { method: "DELETE" }).catch(() => undefined);
    navigate("/welcome?redo=1");
  };

  if (failed) return <main className="context-page"><p className="context-error">Could not load your context.</p></main>;
  if (!data) return <main className="context-page" aria-busy="true" />;

  const { config } = data;
  const facts: [string, string][] = [
    ["Name", config.pm_name ?? ""],
    ["Company", config.company_name ?? ""],
    ["Products", (config.products ?? []).join(", ")],
    ["Customer segments", (config.segments ?? []).join(", ")],
    ["Spelling", config.spelling === "en-US" ? "US English" : "UK English"],
  ];

  return (
    <main className="context-page">
      <div className="context-layout">
        <div className="context-col">
          <h1 className="context-title">Context</h1>
          <p className="context-hint">
            What Claude knows about you and your tools. To change anything, tell Claude in the chat.
          </p>
          {data.truncated ? (
            <p className="context-warning" role="status">
              There is more here than Claude can take in at once; the end is cut off. Ask Claude to shorten it.
            </p>
          ) : null}
          {data.errors.length > 0 ? (
            <div className="context-warning" role="alert">
              <p>Some settings could not be read, so defaults are used. Ask Claude to fix them:</p>
              <ul>
                {data.errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
              <button type="button" className="context-ask" onClick={() => ask("Please fix the settings errors.")}>
                Ask Claude
              </button>
            </div>
          ) : null}

          <section className="context-card">
            <div className="context-card-head">
              <h2 className="context-section-title">Basics</h2>
              <button type="button" className="context-ask" onClick={() => ask("I want to change my basics: ")}>
                Change
              </button>
            </div>
            <dl className="context-facts">
              {facts.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v || "Not set"}</dd>
                </div>
              ))}
            </dl>
          </section>

          {PROFILE.map((s) => (
            <section key={s.file} className="context-card">
              <div className="context-card-head">
                <h2 className="context-section-title">{s.title}</h2>
                <button type="button" className="context-ask" onClick={() => ask(s.ask)}>
                  Change
                </button>
              </div>
              {data.files[s.file]?.trim() ? (
                <div className="context-prose" dangerouslySetInnerHTML={{ __html: render(data.files[s.file]!) }} />
              ) : (
                <p className="context-hint">Nothing yet.</p>
              )}
            </section>
          ))}

          <section className="context-card">
            <h2 className="context-section-title">Tools</h2>
            <p className="context-hint">
              Press Set up and finish the sentence in the chat. Feedback and Analytics also need the tool connected to
              Claude first: in claude.ai under Settings → Connectors, or with <code>claude mcp add</code> in Terminal.
              The others are only names and links.
            </p>
            <ul className="context-integrations">
              {tools(config, connectors).map((t) => (
                <li key={t.name}>
                  <div className="context-tool">
                    <strong>{t.name}</strong>
                    <span>{t.value ?? t.what}</span>
                  </div>
                  <span
                    className={`context-pill${t.state === "Set up" ? " ok" : t.state === "Not set up" ? "" : " warn"}`}
                  >
                    {t.state}
                  </span>
                  <button type="button" className="context-ask" onClick={() => ask(t.ask)}>
                    {t.value ? "Change" : "Set up"}
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className="context-card">
            <h2 className="context-section-title">Claude Code</h2>
            {claude ? (
              <ClaudeStatusPanel status={claude} onRecheck={() => void loadClaude(true)} />
            ) : (
              <p className="context-hint">Checking…</p>
            )}
          </section>

          <button type="button" className="context-ask" onClick={() => void redo()}>
            Redo onboarding
          </button>
        </div>

        <aside className="pane pane-claude context-chat" ref={chatRef} aria-label="Change your context with Claude">
          <div className="pane-header">
            <span className="pane-header-title chat-header-title">Claude</span>
            <div className="pane-header-actions">
              <button type="button" className="header-button" onClick={() => void clearChat()} title="Clear the conversation">
                Clear
              </button>
            </div>
          </div>
          <Chat key={chatVersion} scope={{ kind: "context" }} prefill={prefill} onOnboardingComplete={onSaved} />
        </aside>
      </div>
    </main>
  );
}
