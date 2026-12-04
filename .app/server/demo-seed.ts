import fs from "node:fs/promises";
import path from "node:path";
import { APP_ROOT } from "./paths.js";

// Seeds the throwaway demo workspace from examples/demo-workspace. The demo
// content is written around a fixed anchor date (`.demo-anchor`); every date in
// file names and text files is moved by the days between the anchor and today,
// so "overdue", "due today" and "refreshed 2 days ago" stay true whenever the
// demo is run.

const DAY_MS = 86_400_000;
const ANCHOR_FILE = ".demo-anchor";
const TEXT_EXTENSIONS = new Set([".md", ".yml", ".json", ".jsonl"]);
const SKIP_NAMES = new Set([ANCHOR_FILE, ".DS_Store"]);

// A date not glued to a surrounding token: no letter, digit, underscore, dot or hyphen
// right before it (so `v1.2026-11-28` or `build-2026-11-28` stay as they are),
// and no letter, digit, or `.`/`-` followed by a digit right after it (so
// `2026-11-28.3` stays). An underscore may follow: date-prefixed ids such as
// `2026-11-27_1015_send-mapping` are file names that get shifted too, and the
// references to them must move with them. An ISO time part (`T09:15:00Z`)
// is allowed after the date and kept verbatim.
const DATE_RE =
  /(?<![0-9A-Za-z_.\-])(\d{4})-(\d{2})-(\d{2})(?=T\d{2}:\d{2}|(?![0-9A-Za-z])(?![.\-]\d))/g;
const PREFIX_RE = /^(\d{4})-(\d{2})-(\d{2})(?![0-9A-Za-z])(?![.\-]\d)/;

// UTC milliseconds for a real calendar date, or null (2026-02-30, 2026-13-01).
function utcDate(y: number, m: number, d: number): number | null {
  const t = Date.UTC(y, m - 1, d);
  const dt = new Date(t);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return t;
}

function formatUtcDate(t: number): string {
  return new Date(t).toISOString().slice(0, 10);
}

function shiftParts(match: string, y: string, m: string, d: string, offsetDays: number): string {
  const t = utcDate(Number(y), Number(m), Number(d));
  if (t === null) return match;
  return formatUtcDate(t + offsetDays * DAY_MS);
}

// Moves every YYYY-MM-DD (alone or as the date of an ISO datetime) by
// offsetDays calendar days. Times and time zones are left as written.
export function shiftIsoDates(text: string, offsetDays: number): string {
  if (offsetDays === 0) return text;
  return text.replace(DATE_RE, (match, y: string, m: string, d: string) => shiftParts(match, y, m, d, offsetDays));
}

// "2026-01-10_x" → the same name with the leading date moved.
export function shiftDatePrefix(name: string, offsetDays: number): string {
  if (offsetDays === 0) return name;
  return name.replace(PREFIX_RE, (match, y: string, m: string, d: string) => shiftParts(match, y, m, d, offsetDays));
}

function isInside(child: string, parent: string): boolean {
  const rel = path.relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

// dest is deleted before every run, so it must be a dedicated folder: never
// the file system root, the repository, anything under examples/, the source
// itself or a folder that contains the source.
function assertSafeDest(src: string, dest: string): string {
  if (typeof dest !== "string" || dest.trim() === "") throw new Error("seedDemo refuses an empty destination");
  const resolved = path.resolve(dest);
  const root = path.parse(resolved).root;
  if (resolved === root) throw new Error(`seedDemo refuses to use the file system root as destination`);
  if (resolved === APP_ROOT) throw new Error(`seedDemo refuses to use the repository root as destination`);
  if (isInside(resolved, path.join(APP_ROOT, "examples"))) {
    throw new Error(`seedDemo refuses a destination inside examples/: ${resolved}`);
  }
  const srcResolved = path.resolve(src);
  if (isInside(resolved, srcResolved) || isInside(srcResolved, resolved)) {
    throw new Error(`seedDemo refuses a destination that overlaps the source: ${resolved}`);
  }
  return resolved;
}

async function readAnchor(src: string): Promise<number> {
  let raw: string;
  try {
    raw = await fs.readFile(path.join(src, ANCHOR_FILE), "utf8");
  } catch {
    throw new Error(`${ANCHOR_FILE} is missing in ${src}`);
  }
  const m = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const t = m ? utcDate(Number(m[1]), Number(m[2]), Number(m[3])) : null;
  if (t === null) throw new Error(`${ANCHOR_FILE} must hold one date as YYYY-MM-DD, got "${raw.trim()}"`);
  return t;
}

// The app shows file modification times as "last activity". A fresh copy
// would read "just now" everywhere, so a card with an `updated:` or `created:`
// datetime in its frontmatter gets that (shifted) time as its mtime. Every
// other file (links.yml, summaries, data) is dated a month back so it never
// outranks the cards.
function frontmatterStamp(text: string): number | null {
  if (!text.startsWith("---")) return null;
  const end = text.indexOf("\n---", 3);
  if (end === -1) return null;
  const fm = text.slice(3, end);
  for (const key of ["updated", "created"]) {
    const m = fm.match(new RegExp(`^${key}:\\s*["']?(\\d{4}-\\d{2}-\\d{2}T[^"'\\s]+)`, "m"));
    const t = m ? Date.parse(m[1]) : NaN;
    if (Number.isFinite(t)) return t;
  }
  return null;
}

async function copyTree(from: string, to: string, offsetDays: number, defaultStamp: number): Promise<void> {
  await fs.mkdir(to, { recursive: true });
  for (const e of await fs.readdir(from, { withFileTypes: true })) {
    if (SKIP_NAMES.has(e.name)) continue;
    const source = path.join(from, e.name);
    const target = path.join(to, shiftDatePrefix(e.name, offsetDays));
    if (e.isDirectory()) {
      await copyTree(source, target, offsetDays, defaultStamp);
    } else if (e.isFile()) {
      if (TEXT_EXTENSIONS.has(path.extname(e.name).toLowerCase())) {
        const text = shiftIsoDates(await fs.readFile(source, "utf8"), offsetDays);
        await fs.writeFile(target, text, "utf8");
        const stamp = frontmatterStamp(text) ?? defaultStamp;
        await fs.utimes(target, stamp / 1000, stamp / 1000);
      } else {
        await fs.copyFile(source, target);
        await fs.utimes(target, defaultStamp / 1000, defaultStamp / 1000);
      }
    }
    // Symlinks and other entries are not part of the demo and are skipped.
  }
}

// Deletes dest, copies src into it with dates moved so the anchor becomes
// today (UTC calendar day, the same day the web app uses for "today"), and
// returns the shift. The anchor file itself is not copied. src is only read.
export async function seedDemo(src: string, dest: string, today: Date): Promise<{ offsetDays: number }> {
  const target = assertSafeDest(src, dest);
  const anchor = await readAnchor(src);
  const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const offsetDays = Math.round((todayUtc - anchor) / DAY_MS);
  await fs.rm(target, { recursive: true, force: true });
  await copyTree(path.resolve(src), target, offsetDays, todayUtc - 30 * DAY_MS);
  return { offsetDays };
}
