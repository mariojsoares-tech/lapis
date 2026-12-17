import { spawn } from "node:child_process";

export type ClaudeStatus = {
  installed: boolean;
  version: string | null;
  authenticated: boolean | null;
  error: string | null;
  /** Set when the installed version is outside SUPPORTED_CLAUDE. */
  warning: string | null;
  checked_at: string;
};

// The Claude Code versions Lapis is expected to work with: from `min`, up to
// but not including `below`. CI checks the latest release on every push.
export const SUPPORTED_CLAUDE = { min: "2.1.0", below: "3.0.0" };

const parts = (v: string) => v.split(".").map(Number);

function isOlder(a: string, b: string): boolean {
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i];
  return false;
}

export function versionWarning(version: string | null): string | null {
  const found = /\d+\.\d+\.\d+/.exec(version ?? "")?.[0];
  const { min, below } = SUPPORTED_CLAUDE;
  if (!found || (!isOlder(found, min) && isOlder(found, below))) return null;
  const short = (v: string) => v.replace(/\.0$/, "");
  return (
    `This Mac has Claude Code ${found}. Lapis is tested with ${short(min)} up to, not including, ${short(below)}, ` +
    "so chat or skills may not work."
  );
}

export type Runner = (
  args: string[],
  input?: string,
) => Promise<{ code: number | null; stdout: string; stderr: string; spawnError?: NodeJS.ErrnoException }>;

// Same pattern as is_auth_failure in the _bin scripts.
const AUTH_FAILURE_RE =
  /not logged in|please run \/login|invalid authentication|failed to authenticate|api error: 401|401 invalid|unauthorized/i;

export function isAuthFailure(text: string): boolean {
  return AUTH_FAILURE_RE.test(text);
}

const TIMEOUT_MS = 30_000;

export const spawnRunner =
  (bin: string): Runner =>
  (args, input) =>
    new Promise((resolve) => {
      let stdout = "";
      let stderr = "";
      let done = false;
      const finish = (r: Awaited<ReturnType<Runner>>) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(r);
      };
      let child: ReturnType<typeof spawn>;
      try {
        child = spawn(bin, args, { stdio: ["pipe", "pipe", "pipe"] });
      } catch (e) {
        resolve({ code: null, stdout, stderr, spawnError: e as NodeJS.ErrnoException });
        return;
      }
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        finish({ code: null, stdout, stderr: stderr + "\nTimed out after 30 s" });
      }, TIMEOUT_MS);
      child.stdout?.on("data", (d) => (stdout += d));
      child.stderr?.on("data", (d) => (stderr += d));
      child.on("error", (err) => finish({ code: null, stdout, stderr, spawnError: err as NodeJS.ErrnoException }));
      child.on("close", (code) => finish({ code, stdout, stderr }));
      child.stdin?.on("error", () => {});
      child.stdin?.end(input ?? "");
    });

export async function checkClaudeStatus(run: Runner, opts: { auth?: boolean } = {}): Promise<ClaudeStatus> {
  const checked_at = new Date().toISOString();
  const wantAuth = opts.auth !== false;
  const ver = await run(["--version"]);
  if (ver.spawnError) {
    const notFound = ver.spawnError.code === "ENOENT";
    return {
      installed: false,
      version: null,
      authenticated: null,
      warning: null,
      error: notFound
        ? "Claude Code not found on PATH"
        : `Could not run Claude Code: ${ver.spawnError.message}`,
      checked_at,
    };
  }
  if (ver.code !== 0) {
    return {
      installed: false,
      version: null,
      authenticated: null,
      warning: null,
      error: `Claude Code did not run correctly: ${(ver.stderr || ver.stdout).trim().slice(0, 200)}`,
      checked_at,
    };
  }
  const version = ver.stdout.trim().split("\n")[0] || null;
  const warning = versionWarning(version);
  if (!wantAuth) return { installed: true, version, warning, authenticated: null, error: null, checked_at };

  const auth = await run(["-p"], "reply with the single word OK");
  const text = `${auth.stdout}\n${auth.stderr}`;
  if (auth.spawnError) {
    return { installed: true, version, warning, authenticated: null, error: auth.spawnError.message, checked_at };
  }
  if (isAuthFailure(text)) {
    return { installed: true, version, warning, authenticated: false, error: "Claude Code is signed out", checked_at };
  }
  if (auth.code === 0) {
    return { installed: true, version, warning, authenticated: true, error: null, checked_at };
  }
  // Non-auth failure (network, timeout, rate limit): unknown, not "signed out".
  return {
    installed: true,
    version,
    warning,
    authenticated: null,
    error: `Auth check failed: ${text.trim().slice(0, 200)}`,
    checked_at,
  };
}

const TTL_MS = 5 * 60 * 1000;
let cache: { at: number; status: ClaudeStatus } | null = null;
let inflight: Promise<ClaudeStatus> | null = null;

export async function getClaudeStatus(run: Runner, opts: { refresh?: boolean } = {}): Promise<ClaudeStatus> {
  if (!opts.refresh && cache && Date.now() - cache.at < TTL_MS) return cache.status;
  if (inflight) return inflight;
  inflight = checkClaudeStatus(run)
    .then((status) => {
      cache = { at: Date.now(), status };
      return status;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}
