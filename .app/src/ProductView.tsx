import { useCallback, useEffect, useState } from "react";
import { displayToolName, useProfile } from "./profile";
import { Link, useParams, useNavigate, useSearchParams } from "react-router-dom";
import { Timeline, ThinkingLogDrawer } from "./Timeline";
import { Chat, ClaudeMark } from "./Chat";

type Config = {
  active_opportunity: string | null;
  skill_defaults?: Record<string, unknown>;
};

type Opportunity = {
  slug: string;
  title: string | null;
  product: string | null;
  roadmap_url: string | null;
  last_activity: number;
};

const headers = { "content-type": "application/json" };

function isValidHttpUrl(v: string): boolean {
  try {
    const u = new URL(v);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

const CHAT_OPEN_KEY = "lapis.product.chatOpen";

function readChatOpen(): boolean {
  try {
    return window.localStorage.getItem(CHAT_OPEN_KEY) !== "0";
  } catch {
    return true;
  }
}

export function ProductView() {
  const roadmapKind = useProfile()?.roadmap?.kind;
  const roadmapLabel = roadmapKind ? displayToolName(roadmapKind) : "Roadmap";
  const { slug: routeSlug } = useParams<{ slug?: string }>();
  const navigate = useNavigate();

  const [config, setConfig] = useState<Config | null>(null);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [products, setProducts] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(readChatOpen);
  const [menuOpen, setMenuOpen] = useState(false);
  const [chatMenuOpen, setChatMenuOpen] = useState(false);
  const [command, setCommand] = useState<{ name: string; nonce: number } | undefined>();
  const clearCommand = useCallback(() => setCommand(undefined), []);


  const toggleChat = useCallback((open: boolean) => {
    setChatOpen(open);
    try {
      window.localStorage.setItem(CHAT_OPEN_KEY, open ? "1" : "0");
    } catch {
      // Remembering the choice is a convenience; the toggle still works.
    }
  }, []);

  // "?next=<command>" (from Home's next-step buttons) runs that command once
  // the opportunity is open, then drops the parameter so a reload doesn't
  // run it again.
  const [searchParams, setSearchParams] = useSearchParams();
  const nextParam = searchParams.get("next");
  const routeReady = !!routeSlug && config?.active_opportunity === routeSlug;
  useEffect(() => {
    if (!nextParam || !routeReady) return;
    toggleChat(true);
    setCommand({ name: nextParam, nonce: Date.now() });
    setSearchParams({}, { replace: true });
  }, [nextParam, routeReady, toggleChat, setSearchParams]);

  const [editingSlug, setEditingSlug] = useState<string | null>(null);
  const [chatVersion, setChatVersion] = useState(0);
  const [editProduct, setEditProduct] = useState<string>("");
  const [editRoadmapUrl, setEditRoadmapUrl] = useState<string>("");
  const [editSaving, setEditSaving] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [cfgRes, oppsRes] = await Promise.all([
        fetch("/api/config"),
        fetch("/api/opportunities"),
      ]);
      if (!cfgRes.ok) throw new Error(`config HTTP ${cfgRes.status}`);
      if (!oppsRes.ok) throw new Error(`opportunities HTTP ${oppsRes.status}`);
      setConfig(await cfgRes.json());
      setOpportunities(await oppsRes.json());
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    refresh();
    fetch("/api/products")
      .then((r) => r.json())
      .then((data: { products: string[] }) => setProducts(data.products))
      .catch(() => {
        // Non-fatal: the form will surface a server validation error if missing.
      });
  }, [refresh]);

  const selectOpportunity = useCallback(
    async (slug: string) => {
      const res = await fetch("/api/config/active", {
        method: "POST",
        headers,
        body: JSON.stringify({ slug }),
      });
      if (!res.ok) {
        setError(`select failed: HTTP ${res.status}`);
        return;
      }
      await refresh();
    },
    [refresh],
  );

  useEffect(() => {
    if (routeSlug) {
      selectOpportunity(routeSlug);
    }
  }, [routeSlug, selectOpportunity]);

  const clearChat = useCallback(async () => {
    if (!config?.active_opportunity) return;
    const ok = window.confirm(
      "Clear chat history for this opportunity? This deletes _chat-history.jsonl. The thinking-log is NOT affected.",
    );
    if (!ok) return;
    try {
      const res = await fetch(
        `/api/opportunities/${encodeURIComponent(config.active_opportunity)}/chat-history`,
        { method: "DELETE" },
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setChatVersion((v) => v + 1);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [config?.active_opportunity]);

  const openEdit = useCallback((o: Opportunity) => {
    setEditingSlug(o.slug);
    setEditProduct(o.product ?? "");
    setEditRoadmapUrl(o.roadmap_url ?? "");
    setMenuOpen(false);
  }, []);

  const saveEdit = useCallback(async () => {
    if (!editingSlug) return;
    if (!editProduct) {
      setError("Product is required");
      return;
    }
    if (!isValidHttpUrl(editRoadmapUrl.trim())) {
      setError(`${roadmapLabel} URL must be a valid http or https URL`);
      return;
    }
    setEditSaving(true);
    try {
      const res = await fetch(`/api/opportunities/${encodeURIComponent(editingSlug)}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          product: editProduct,
          roadmap_url: editRoadmapUrl.trim(),
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
      setEditingSlug(null);
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setEditSaving(false);
    }
  }, [editingSlug, editProduct, editRoadmapUrl, roadmapLabel, refresh]);

  const archive = useCallback(
    async (slug: string) => {
      setMenuOpen(false);
      const ok = window.confirm(
        `Archive "${slug}"? The folder moves to _archive/ in your workspace. You can restore it later from the Archived list on the Opportunities page.`,
      );
      if (!ok) return;
      try {
        const res = await fetch(`/api/opportunities/${encodeURIComponent(slug)}/archive`, {
          method: "POST",
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        navigate("/product");
      } catch (err) {
        setError((err as Error).message);
      }
    },
    [navigate],
  );

  useEffect(() => {
    if (!chatMenuOpen) return;
    const close = () => setChatMenuOpen(false);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [chatMenuOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    const close = () => setMenuOpen(false);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [menuOpen]);

  const active = config?.active_opportunity ?? null;
  const selected = opportunities.find((o) => o.slug === active) ?? null;

  return (
    <div className={`app app-product${chatOpen ? "" : " app-product-chat-closed"}`}>
      <main className="pane">
        <div className="pane-header product-header">
          <div className="product-header-left">
            <Link to="/product" className="product-back">← All opportunities</Link>
            <span className="pane-header-title product-title">
              {selected ? selected.title ?? selected.slug : "Opportunity"}
            </span>
          </div>
          {selected ? (
            <div className="pane-header-actions">
              <button
                type="button"
                className="header-button header-button-primary"
                onClick={() => navigate(`/product/${selected.slug}/present`)}
              >
                Present
              </button>
              <button
                type="button"
                className="header-button"
                onClick={() => setDrawerOpen((v) => !v)}
              >
                {drawerOpen ? "Close log" : "Thinking log"}
              </button>
              <button
                type="button"
                className="header-button"
                onClick={async () => {
                  const slug = selected.slug;
                  try {
                    const r = await fetch(`/api/opportunities/${encodeURIComponent(slug)}/export.md`);
                    if (r.status === 404) {
                      const j = await r.json().catch(() => ({}));
                      window.alert(
                        typeof j.error === "string"
                          ? j.error
                          : "No business case yet. Run /business-case in the opportunity chat to generate one.",
                      );
                      return;
                    }
                    if (!r.ok) {
                      window.alert(`Export failed: HTTP ${r.status}`);
                      return;
                    }
                    const blob = await r.blob();
                    const cd = r.headers.get("Content-Disposition") ?? "";
                    const m = cd.match(/filename="([^"]+)"/);
                    const filename = m ? m[1] : `${slug}-business-case.md`;
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = filename;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(url);
                  } catch (err) {
                    window.alert(`Export failed: ${(err as Error).message}`);
                  }
                }}
                title="Download the latest Business Case for this opportunity as Markdown. Generate one with /business-case in the chat first."
              >
                Export Business Case ↓
              </button>
              <div className="product-more">
                <button
                  type="button"
                  className="header-button product-more-button"
                  aria-label="More actions"
                  aria-expanded={menuOpen}
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen((v) => !v);
                  }}
                >
                  ⋯
                </button>
                {menuOpen ? (
                  <div className="rail-row-menu product-more-menu" onClick={(e) => e.stopPropagation()}>
                    <button type="button" onClick={() => openEdit(selected)}>
                      Edit metadata
                    </button>
                    <button type="button" className="danger" onClick={() => archive(selected.slug)}>
                      Archive
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
        {selected ? (
          <Timeline
            slug={selected.slug}
            onRunCommand={(name) => {
              toggleChat(true);
              setCommand({ name, nonce: Date.now() });
            }}
          />
        ) : (
          <div className="pane-body">
            <em>{error ? `error: ${error}` : "Loading…"}</em>
          </div>
        )}
      </main>

      {chatOpen ? (
        <aside className="pane pane-claude">
          <div className="pane-header">
            <span className="pane-header-title chat-header-title">
              Claude
            </span>
            <div className="pane-header-actions">
              {selected ? (
                <div className="chat-more">
                  <button
                    type="button"
                    className="header-button"
                    aria-label="Chat options"
                    aria-expanded={chatMenuOpen}
                    onClick={(e) => {
                      e.stopPropagation();
                      setChatMenuOpen((v) => !v);
                    }}
                  >
                    ⋯
                  </button>
                  {chatMenuOpen ? (
                    <div className="rail-row-menu" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="danger"
                        onClick={() => {
                          setChatMenuOpen(false);
                          void clearChat();
                        }}
                        title="Clear the conversation (does not touch thinking-log)"
                      >
                        Clear conversation
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}
              <button
                type="button"
                className="header-button chat-hide"
                onClick={() => toggleChat(false)}
                title="Hide Claude to give the lifecycle more room"
                aria-label="Hide Claude"
              >
                Hide →
              </button>
            </div>
          </div>
          {selected ? (
            <Chat
              key={`${selected.slug}:${chatVersion}`}
              scope={{ kind: "opportunity", slug: selected.slug }}
              command={command}
              onCommandHandled={clearCommand}
            />
          ) : (
            <div className="pane-body">
              <em>Select an opportunity to talk to Claude.</em>
            </div>
          )}
        </aside>
      ) : (
        <button
          type="button"
          className="chat-tab"
          onClick={() => toggleChat(true)}
          title="Open Claude"
        >
          <ClaudeMark size={28} />
          <span className="chat-tab-label">Ask Claude</span>
        </button>
      )}

      {selected ? (
        <ThinkingLogDrawer
          slug={selected.slug}
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
        />
      ) : null}

      {editingSlug ? (
        <div className="modal-backdrop" onClick={() => setEditingSlug(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <span>Edit metadata · {editingSlug}</span>
              <button
                type="button"
                className="modal-close"
                onClick={() => setEditingSlug(null)}
                aria-label="Close"
              >
                ×
              </button>
            </div>
            <div className="modal-body">
              <label className="rail-label">
                Product
                <select
                  value={editProduct}
                  onChange={(e) => setEditProduct(e.target.value)}
                >
                  <option value="" disabled>
                    Select a product
                  </option>
                  {products.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>
              <label className="rail-label">
                {roadmapLabel} link
                <input
                  type="url"
                  value={editRoadmapUrl}
                  onChange={(e) => setEditRoadmapUrl(e.target.value)}
                />
                {editRoadmapUrl.length > 0 &&
                !isValidHttpUrl(editRoadmapUrl.trim()) ? (
                  <span className="rail-hint">must be a valid http or https URL</span>
                ) : null}
              </label>
            </div>
            <div className="modal-foot">
              <button
                type="button"
                className="header-button"
                onClick={() => setEditingSlug(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="rail-create"
                onClick={saveEdit}
                disabled={
                  editSaving ||
                  !editProduct ||
                  !isValidHttpUrl(editRoadmapUrl.trim())
                }
              >
                {editSaving ? "Saving…" : "Save"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
