import { useCallback, useEffect, useState } from "react";

export type ClaudeStatus = {
  installed: boolean;
  version: string | null;
  authenticated: boolean | null;
  error: string | null;
  warning: string | null;
  checked_at: string;
};

export function claudeNeedsAttention(s: ClaudeStatus | null): boolean {
  return !!s && (s.installed === false || s.authenticated === false || !!s.warning);
}

export function ClaudeStatusPanel({
  status,
  onRecheck,
}: {
  status: ClaudeStatus;
  onRecheck: () => void;
}) {
  return (
    <div className="claude-status-panel" role="status">
      {!status.installed ? (
        <p>
          Lapis runs on Claude Code. Install it, open a terminal, run <code>claude</code> once to sign in with
          /login, then start Lapis from that same terminal with <code>bin/lapis</code>.
        </p>
      ) : status.authenticated === false ? (
        <p>
          Claude Code is installed but signed out. In a terminal run <code>claude</code>, then /login, then click
          Check again.
        </p>
      ) : status.warning ? null : (
        <p>Claude Code is ready{status.version ? ` · ${status.version}` : ""}.</p>
      )}
      {status.warning ? <p>{status.warning}</p> : null}
      {status.error && !status.installed ? <p className="claude-status-detail">{status.error}</p> : null}
      <button type="button" className="claude-status-recheck" onClick={onRecheck}>
        Check again
      </button>
    </div>
  );
}

export function ClaudeStatusBanner() {
  const [status, setStatus] = useState<ClaudeStatus | null>(null);

  const load = useCallback(async (refresh: boolean) => {
    try {
      const r = await fetch(`/api/claude-status${refresh ? "?refresh=1" : ""}`);
      if (r.ok) setStatus(await r.json());
    } catch {
      // Server unreachable: nothing useful to say here.
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  if (!status || !claudeNeedsAttention(status)) return null;
  return (
    <div className="claude-status-banner">
      <ClaudeStatusPanel status={status} onRecheck={() => void load(true)} />
    </div>
  );
}
