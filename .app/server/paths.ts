import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// App assets (skills, templates, scripts) live under APP_ROOT, the parent of
// `.app/`. User content (opportunities, meetings, tasks, data, config) lives
// in WORKSPACE, which can be anywhere.
// The Mac app runs a bundled copy of the server from inside Lapis.app, so it
// says where the app folder is.
export const APP_ROOT = process.env.LAPIS_APP_ROOT
  ? path.resolve(process.env.LAPIS_APP_ROOT)
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
// Default: ~/Lapis, so replacing the app folder never touches the user's work.
// If the app itself sits there (macOS ignores case), use a sibling folder.
export function resolveWorkspace(env: NodeJS.ProcessEnv, appRoot: string, home: string): string {
  if (env.LAPIS_WORKSPACE) return path.resolve(env.INIT_CWD ?? process.cwd(), env.LAPIS_WORKSPACE);
  const preferred = path.join(home, "Lapis");
  const a = appRoot.toLowerCase();
  const b = preferred.toLowerCase();
  const overlaps = a === b || a.startsWith(b + path.sep) || b.startsWith(a + path.sep);
  // Once "Lapis Workspace" exists it stays in use, so moving the app never
  // makes the work seem to disappear.
  const other = path.join(home, "Lapis Workspace");
  const taken = overlaps || fs.existsSync(other) || fs.existsSync(path.join(preferred, "bin", "lapis"));
  return taken ? other : preferred;
}

export const WORKSPACE = resolveWorkspace(process.env, APP_ROOT, os.homedir());

export const SKILLS_DIR = path.join(APP_ROOT, "_skills");
export const TEMPLATES_DIR = path.join(APP_ROOT, "_templates");
export const BIN_DIR = path.join(APP_ROOT, "_bin");

export const IS_DEMO = process.env.LAPIS_DEMO === "1";

// A top-level workspace folder is an opportunity unless it is internal
// (`_meetings`, `_tasks`, ...), hidden (`.git`) or `node_modules`.
export function isOpportunityDirName(name: string): boolean {
  return !name.startsWith("_") && !name.startsWith(".") && name !== "node_modules";
}

// Environment for child scripts so they resolve the same app root and workspace.
export function scriptEnv(): NodeJS.ProcessEnv {
  return { ...process.env, LAPIS_WORKSPACE: WORKSPACE, LAPIS_APP_ROOT: APP_ROOT };
}
