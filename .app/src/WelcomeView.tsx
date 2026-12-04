import { useCallback, useEffect, useState } from "react";
import { Chat } from "./Chat";
import { ClaudeStatusPanel, type ClaudeStatus } from "./ClaudeStatus";

// First run: what Lapis is, whether Claude Code is ready, then a short
// interview with Claude that writes the PM's context files.
export function WelcomeView() {
  const [status, setStatus] = useState<ClaudeStatus | null>(null);
  const [checking, setChecking] = useState(true);
  const [done, setDone] = useState(false);

  const load = useCallback(async (refresh: boolean) => {
    setChecking(true);
    try {
      const r = await fetch(`/api/claude-status${refresh ? "?refresh=1" : ""}`);
      if (r.ok) setStatus(await r.json());
    } catch {
      // Server unreachable; the panel stays on "checking".
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  // A null "authenticated" means the sign-in check was inconclusive (network,
  // rate limit); let the PM try rather than block them.
  const ready = !!status && status.installed && status.authenticated !== false;

  // Files are saved: give the closing line a moment, then open Lapis with a
  // full reload so every view picks up the new context.
  const onComplete = useCallback(() => {
    setDone(true);
    window.setTimeout(() => window.location.assign("/"), 1800);
  }, []);

  return (
    <main className="welcome-view">
      <div className="welcome-inner">
        <header className="welcome-intro">
          <img src="/favicon.svg" alt="" width={40} height={40} />
          <div>
            <h1>Welcome to Lapis</h1>
            <p>
              Lapis is a local workspace for product managers. Everything lives as plain files on your machine; Claude
              Code does the thinking.
            </p>
            <p className="welcome-sub">
              First, a short chat so Claude knows who you are, what your company does and how you write. You'll see a
              summary before anything is saved.
            </p>
          </div>
        </header>

        <section className="welcome-status" aria-label="Claude Code status">
          {status ? (
            <ClaudeStatusPanel status={status} onRecheck={() => void load(true)} />
          ) : (
            <div className="claude-status-panel">
              <p>{checking ? "Checking Claude Code…" : "Could not reach the Lapis server."}</p>
            </div>
          )}
        </section>

        <section className={`welcome-chat pane-claude${ready ? "" : " is-waiting"}`} aria-label="Onboarding chat">
          <Chat scope={{ kind: "onboarding" }} disabled={!ready || done} onOnboardingComplete={onComplete} />
        </section>
      </div>
    </main>
  );
}
