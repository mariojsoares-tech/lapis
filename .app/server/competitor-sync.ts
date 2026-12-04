import fs from "node:fs/promises";
import path from "node:path";
import type { LapisConfig } from "./context.js";

// Keeps the competitor-watch data files in step with lapis.yml: one JSON per
// configured domain. Removed domains and companies are moved to _archive/ with
// their history and put back if they return.

type Company = {
  id: string;
  name: string;
  url?: string;
  color: string;
  initials: string;
  tag: string;
  latest: unknown;
  events: unknown[];
  [k: string]: unknown;
};

type DomainFile = {
  domain: { id: string; title: string; subtitle?: string };
  refreshed: string | null;
  companies: Company[];
  top_changes: unknown[];
  pricing: unknown[];
  [k: string]: unknown;
};

type CompanyArchive = { company: Company; collections: Record<string, unknown[]> };

export function slugifyCompany(name: string): string {
  const s = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return s || "company";
}

export function colorFor(name: string): string {
  let h = 2166136261;
  for (const ch of name) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 16777619) >>> 0;
  }
  const hue = h % 360;
  const [s, l] = [0.55, 0.42];
  const k = (n: number) => (n + hue / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const hex = (x: number) => Math.round(x * 255).toString(16).padStart(2, "0");
  return `#${hex(f(0))}${hex(f(8))}${hex(f(4))}`;
}

export function initialsFor(name: string): string {
  const words = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (words.length === 0) return "?";
  const out = words.length === 1 ? Array.from(words[0]).slice(0, 2).join("") : words.slice(0, 2).map((w) => Array.from(w)[0]).join("");
  return out.toUpperCase();
}

let seq = 0;
async function writeJson(target: string, value: unknown): Promise<void> {
  await fs.mkdir(path.dirname(target), { recursive: true });
  const tmp = path.join(path.dirname(target), `.${path.basename(target)}.${process.pid}.${Date.now()}.${seq++}.tmp`);
  const fh = await fs.open(tmp, "w");
  try {
    await fh.writeFile(JSON.stringify(value, null, 2) + "\n", "utf8");
    await fh.sync();
  } finally {
    await fh.close();
  }
  await fs.rename(tmp, target);
}

const CORRUPT = Symbol("corrupt");

// null: the file does not exist. CORRUPT: it exists but cannot be read or parsed.
async function readJson<T>(p: string): Promise<T | null | typeof CORRUPT> {
  let raw: string;
  try {
    raw = await fs.readFile(p, "utf8");
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "ENOENT" ? null : CORRUPT;
  }
  try {
    const v = JSON.parse(raw) as T;
    return v && typeof v === "object" ? v : CORRUPT;
  } catch {
    return CORRUPT;
  }
}

type CfgCompany = { name: string; url?: string; color?: string; initials?: string };

function buildCompany(c: CfgCompany): Company {
  const company: Company = {
    id: slugifyCompany(c.name),
    name: c.name,
    color: c.color || colorFor(c.name),
    initials: c.initials || initialsFor(c.name),
    tag: "",
    latest: null,
    events: [],
  };
  if (c.url) company.url = c.url;
  return company;
}

// Entries in per-company collections (top_changes, pricing, ...) point at a
// company by id or by display name.
function belongsTo(entry: unknown, companyId: string): boolean {
  if (!entry || typeof entry !== "object") return false;
  const ref = (entry as { company?: unknown }).company;
  return typeof ref === "string" && (ref === companyId || slugifyCompany(ref) === companyId);
}

function collectionKeys(data: DomainFile): string[] {
  return Object.keys(data).filter(
    (k) => k !== "companies" && Array.isArray(data[k]) && (data[k] as unknown[]).some((e) => e && typeof e === "object" && "company" in (e as object)),
  );
}

export async function syncCompetitorDomains(
  config: LapisConfig,
  dataDir: string,
): Promise<{ created: string[]; archived: string[]; restored: string[] }> {
  const result = { created: [] as string[], archived: [] as string[], restored: [] as string[] };
  const cw = config.integrations.competitor_watch;
  if (!cw) return result;
  const archiveDir = path.join(dataDir, "_archive");
  const wanted = new Set(cw.domains.map((d) => d.id));

  // Domains no longer in the config.
  let entries: string[] = [];
  try {
    entries = await fs.readdir(dataDir);
  } catch {
    // directory not created yet
  }
  for (const name of entries) {
    if (!name.endsWith(".json") || name.startsWith("_") || name.startsWith(".")) continue;
    const id = name.slice(0, -5);
    if (wanted.has(id)) continue;
    await fs.mkdir(archiveDir, { recursive: true });
    await fs.rename(path.join(dataDir, name), path.join(archiveDir, name));
    result.archived.push(id);
  }

  for (const dom of cw.domains) {
    const file = path.join(dataDir, `${dom.id}.json`);
    const read = await readJson<DomainFile>(file);
    // Never overwrite a file we cannot parse (hand edit, partial write).
    if (read === CORRUPT) continue;
    let data = read;
    let dirty = false;
    // Archive entries consumed by a restore are deleted only after the active
    // file has been written, so a failed write never loses history.
    const consumedArchives: string[] = [];
    if (!data) {
      const archived = await readJson<DomainFile>(path.join(archiveDir, `${dom.id}.json`));
      if (archived && archived !== CORRUPT) {
        data = archived;
        consumedArchives.push(path.join(archiveDir, `${dom.id}.json`));
        result.restored.push(dom.id);
      } else {
        data = { domain: { id: dom.id, title: dom.title }, refreshed: null, companies: [], top_changes: [], pricing: [] };
        result.created.push(dom.id);
      }
      dirty = true;
    }
    if (!Array.isArray(data.companies)) data.companies = [];
    // A hand edit can leave non-object entries (null, numbers): drop them.
    const validCompanies = data.companies.filter(
      (c): c is Company => !!c && typeof c === "object" && !Array.isArray(c) && typeof (c as Company).id === "string",
    );
    if (validCompanies.length !== data.companies.length) {
      data.companies = validCompanies;
      dirty = true;
    }
    if (!Array.isArray(data.top_changes)) data.top_changes = [];
    if (!Array.isArray(data.pricing)) data.pricing = [];

    const domain = { id: dom.id, title: dom.title, ...(dom.subtitle ? { subtitle: dom.subtitle } : {}) };
    if (JSON.stringify(data.domain) !== JSON.stringify(domain)) {
      data.domain = domain;
      dirty = true;
    }

    // Companies no longer in the config go to the archive with their entries
    // from every per-company collection.
    // Duplicate names (same slug): the first one wins.
    const seen = new Set<string>();
    const cfgCompanies = dom.companies.filter((c) => {
      const id = slugifyCompany(c.name);
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    const wantedIds = new Set(seen);
    const keep: Company[] = [];
    for (const co of data.companies) {
      if (wantedIds.has(co.id)) {
        keep.push(co);
        continue;
      }
      const collections: Record<string, unknown[]> = {};
      for (const key of collectionKeys(data)) {
        const list = data[key] as unknown[];
        collections[key] = list.filter((e) => belongsTo(e, co.id));
        data[key] = list.filter((e) => !belongsTo(e, co.id));
      }
      await writeJson(path.join(archiveDir, `${dom.id}__${co.id}.json`), { company: co, collections } satisfies CompanyArchive);
      result.archived.push(`${dom.id}/${co.id}`);
      dirty = true;
    }
    data.companies = keep;

    // Configured companies: keep existing, restore archived, or create.
    const byId = new Map(keep.map((c) => [c.id, c]));
    const ordered: Company[] = [];
    for (const c of cfgCompanies) {
      const id = slugifyCompany(c.name);
      let co = byId.get(id);
      if (!co) {
        const arcPath = path.join(archiveDir, `${dom.id}__${id}.json`);
        const arc = await readJson<CompanyArchive>(arcPath);
        if (arc && arc !== CORRUPT && arc.company) {
          co = arc.company;
          for (const [key, items] of Object.entries(arc.collections ?? {})) {
            if (!Array.isArray(items) || items.length === 0) continue;
            const cur = Array.isArray(data[key]) ? (data[key] as unknown[]) : [];
            data[key] = [...cur, ...items];
          }
          consumedArchives.push(arcPath);
          result.restored.push(`${dom.id}/${id}`);
        } else {
          co = buildCompany(c);
          dirty = true;
        }
        dirty = true;
      }
      // Config wins for the display fields.
      const next = { ...co, name: c.name, color: c.color || co.color || colorFor(c.name), initials: c.initials || co.initials || initialsFor(c.name) };
      if (c.url) next.url = c.url;
      if (JSON.stringify(next) !== JSON.stringify(co)) dirty = true;
      ordered.push(next);
      byId.delete(id);
    }
    if (ordered.map((c) => c.id).join() !== data.companies.map((c) => c.id).join()) dirty = true;
    data.companies = ordered;

    if (dirty) await writeJson(file, data);
    for (const p of consumedArchives) await fs.rm(p, { force: true });
  }
  return result;
}
