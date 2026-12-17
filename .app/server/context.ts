import fs from "node:fs/promises";
import path from "node:path";
import yaml from "js-yaml";
import { syncCompetitorDomains } from "./competitor-sync.js";

export const CONTEXT_FILES = ["lapis.yml", "about-me.md", "company.md", "voice.md"] as const;
export type ContextFile = (typeof CONTEXT_FILES)[number];

export type LapisConfig = {
  pm_name: string;
  company_name: string;
  products: string[];
  spelling: "en-GB" | "en-US";
  segments: string[];
  models?: { default?: string; heavy?: string };
  redaction?: { sensitive_topics?: boolean; blocked_terms?: string[] };
  integrations: {
    tracker?: { kind: string; base_url: string; design_project_key?: string };
    roadmap?: { kind: string; base_url?: string };
    docs?: { kind: string; space?: string };
    help_center_url?: string;
    // The tool customer feedback lives in. `mcp_tools` lists the read-only
    // connector tools the Feedback page may call, e.g. mcp__acme__list_items.
    feedback?: { tool: string; mcp_tools: string[]; instructions?: string };
    analytics?: {
      tool: string;
      mcp_tools?: string[];
      dashboards: { slug: string; title: string; url?: string; instructions: string }[];
    };
    competitor_watch?: {
      domains: {
        id: string;
        title: string;
        subtitle?: string;
        companies: { name: string; url?: string; color?: string; initials?: string }[];
      }[];
    };
  };
};

export const DEFAULT_CONFIG: LapisConfig = {
  pm_name: "there",
  company_name: "your company",
  products: [],
  spelling: "en-GB",
  segments: ["B2C", "B2B", "Enterprise"],
  integrations: {},
};

// The Feedback page only reads. A whole-server entry ("mcp__acme") or a tool
// whose name says it changes something is refused.
const READ_VERBS = /(^|[_-])(fetch|find|get|list|query|read|search)([_-]|$)/i;
const WRITE_VERBS = /(^|[_-])(add|archive|assign|comment|create|delete|edit|link|merge|move|post|push|put|remove|send|set|unlink|update|upload|write)([_-]|$)/i;
export function isReadOnlyTool(name: string): boolean {
  const m = /^mcp__[A-Za-z0-9_-]+?__([A-Za-z0-9_-]+)$/.exec(name);
  if (!m) return false;
  const name_ = m[1].replace(/([a-z])([A-Z])/g, "$1_$2");
  return READ_VERBS.test(name_) && !WRITE_VERBS.test(name_);
}

const ID_RE = /^[a-z0-9][a-z0-9-]{0,30}$/;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isStrList = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr);

function cloneDefaults(): LapisConfig {
  return { ...DEFAULT_CONFIG, products: [], segments: [...DEFAULT_CONFIG.segments], integrations: {} };
}

export function parseLapisYml(raw: string): { config: LapisConfig; errors: string[] } {
  const config = cloneDefaults();
  const errors: string[] = [];
  let doc: unknown;
  try {
    doc = yaml.load(raw);
  } catch (e) {
    return { config: cloneDefaults(), errors: [`lapis.yml is not valid YAML: ${(e as Error).message.split("\n")[0]}`] };
  }
  if (doc === undefined || doc === null) return { config, errors };
  if (!isObj(doc)) {
    return { config, errors: ["lapis.yml must be a mapping of keys to values"] };
  }

  const str = (key: string, v: unknown, assign: (s: string) => void) => {
    if (v === undefined) return;
    if (isStr(v)) assign(v);
    else errors.push(`${key} must be a string`);
  };
  const list = (key: string, v: unknown, assign: (l: string[]) => void) => {
    if (v === undefined) return;
    if (isStrList(v)) assign(v);
    else errors.push(`${key} must be a list of strings`);
  };

  str("pm_name", doc.pm_name, (s) => (config.pm_name = s));
  str("company_name", doc.company_name, (s) => (config.company_name = s));
  list("products", doc.products, (l) => (config.products = l));
  list("segments", doc.segments, (l) => (config.segments = l));
  if (doc.spelling !== undefined) {
    if (doc.spelling === "en-GB" || doc.spelling === "en-US") config.spelling = doc.spelling;
    else errors.push('spelling must be "en-GB" or "en-US"');
  }
  if (doc.models !== undefined) {
    if (!isObj(doc.models)) errors.push("models must be a mapping");
    else {
      const models = doc.models;
      config.models = {};
      for (const key of ["default", "heavy"] as const) {
        str(`models.${key}`, models[key], (s) => (config.models![key] = s));
      }
    }
  }

  if (doc.redaction !== undefined) {
    if (!isObj(doc.redaction)) errors.push("redaction must be a mapping");
    else {
      const r = doc.redaction;
      config.redaction = { sensitive_topics: r.sensitive_topics === true };
      list("redaction.blocked_terms", r.blocked_terms, (l) => (config.redaction!.blocked_terms = l));
    }
  }

  if (doc.integrations !== undefined) {
    if (!isObj(doc.integrations)) errors.push("integrations must be a mapping");
    else parseIntegrations(doc.integrations, config, errors);
  }
  return { config, errors };
}

function parseIntegrations(src: Obj, config: LapisConfig, errors: string[]) {
  const out = config.integrations;
  const optStr = (o: Obj, k: string, where: string): string | undefined | null => {
    if (o[k] === undefined) return undefined;
    if (isStr(o[k])) return o[k] as string;
    errors.push(`${where}.${k} must be a string`);
    return null;
  };

  if (src.tracker !== undefined) {
    const t = src.tracker;
    if (isObj(t) && isStr(t.kind) && isStr(t.base_url)) {
      out.tracker = { kind: t.kind, base_url: t.base_url };
      const k = optStr(t, "design_project_key", "integrations.tracker");
      if (k) out.tracker.design_project_key = k;
    } else errors.push("integrations.tracker needs string kind and base_url");
  }
  if (src.roadmap !== undefined) {
    const r = src.roadmap;
    if (isObj(r) && isStr(r.kind)) {
      out.roadmap = { kind: r.kind };
      const b = optStr(r, "base_url", "integrations.roadmap");
      if (b) out.roadmap.base_url = b;
    } else errors.push("integrations.roadmap needs a string kind");
  }
  if (src.docs !== undefined) {
    const d = src.docs;
    if (isObj(d) && isStr(d.kind)) {
      out.docs = { kind: d.kind };
      const s = optStr(d, "space", "integrations.docs");
      if (s) out.docs.space = s;
    } else errors.push("integrations.docs needs a string kind");
  }
  if (src.help_center_url !== undefined) {
    if (isStr(src.help_center_url)) out.help_center_url = src.help_center_url;
    else errors.push("integrations.help_center_url must be a string");
  }

  if (src.feedback !== undefined) {
    const f = src.feedback;
    if (!isObj(f) || !isStr(f.tool) || !isStrList(f.mcp_tools) || f.mcp_tools.length === 0) {
      errors.push("integrations.feedback needs a string tool and a list of read-only mcp_tools");
    } else {
      const bad = f.mcp_tools.filter((t) => !isReadOnlyTool(t));
      if (bad.length > 0) {
        errors.push(`integrations.feedback.mcp_tools may only name single read tools (mcp__server__tool): ${bad.join(", ")}`);
      } else {
        out.feedback = { tool: f.tool, mcp_tools: f.mcp_tools };
        if (isStr(f.instructions)) out.feedback.instructions = f.instructions;
      }
    }
  }

  if (src.analytics !== undefined) {
    const a = src.analytics;
    if (!isObj(a) || !isStr(a.tool)) errors.push("integrations.analytics needs a string tool");
    else {
      const analytics: NonNullable<LapisConfig["integrations"]["analytics"]> = { tool: a.tool, dashboards: [] };
      if (a.mcp_tools !== undefined) {
        if (isStrList(a.mcp_tools)) analytics.mcp_tools = a.mcp_tools;
        else errors.push("integrations.analytics.mcp_tools must be a list of strings");
      }
      if (a.dashboards !== undefined && !Array.isArray(a.dashboards)) {
        errors.push("integrations.analytics.dashboards must be a list");
      } else {
        for (const [i, d] of ((a.dashboards as unknown[]) ?? []).entries()) {
          const where = `integrations.analytics.dashboards[${i}]`;
          if (!isObj(d) || !isStr(d.slug) || !isStr(d.title) || !isStr(d.instructions)) {
            errors.push(`${where} needs string slug, title and instructions`);
          } else if (!ID_RE.test(d.slug)) {
            errors.push(`${where}.slug "${d.slug}" is invalid (lowercase letters, digits and hyphens)`);
          } else {
            const dash: (typeof analytics.dashboards)[number] = { slug: d.slug, title: d.title, instructions: d.instructions };
            if (isStr(d.url)) dash.url = d.url;
            analytics.dashboards.push(dash);
          }
        }
      }
      out.analytics = analytics;
    }
  }

  if (src.competitor_watch !== undefined) {
    const c = src.competitor_watch;
    if (!isObj(c) || !Array.isArray(c.domains)) errors.push("integrations.competitor_watch needs a domains list");
    else {
      const domains: NonNullable<LapisConfig["integrations"]["competitor_watch"]>["domains"] = [];
      for (const [i, d] of c.domains.entries()) {
        const where = `integrations.competitor_watch.domains[${i}]`;
        if (!isObj(d) || !isStr(d.id) || !isStr(d.title)) {
          errors.push(`${where} needs string id and title`);
          continue;
        }
        if (!ID_RE.test(d.id)) {
          errors.push(`${where}.id "${d.id}" is invalid (lowercase letters, digits and hyphens)`);
          continue;
        }
        const companies: (typeof domains)[number]["companies"] = [];
        if (d.companies !== undefined && !Array.isArray(d.companies)) errors.push(`${where}.companies must be a list`);
        for (const [j, co] of (Array.isArray(d.companies) ? d.companies : []).entries()) {
          if (!isObj(co) || !isStr(co.name)) {
            errors.push(`${where}.companies[${j}] needs a string name`);
            continue;
          }
          const company: (typeof companies)[number] = { name: co.name };
          for (const k of ["url", "color", "initials"] as const) if (isStr(co[k])) company[k] = co[k] as string;
          companies.push(company);
        }
        const dom: (typeof domains)[number] = { id: d.id, title: d.title, companies };
        if (isStr(d.subtitle)) dom.subtitle = d.subtitle;
        domains.push(dom);
      }
      out.competitor_watch = { domains };
    }
  }
}

export function isContextFile(name: string): name is ContextFile {
  return (CONTEXT_FILES as readonly string[]).includes(name);
}

async function readOrNull(file: string): Promise<string | null> {
  try {
    return await fs.readFile(file, "utf8");
  } catch {
    return null;
  }
}

export async function readContext(workspace: string): Promise<{
  configured: boolean;
  config: LapisConfig;
  errors: string[];
  files: Record<ContextFile, string | null>;
}> {
  const dir = path.join(workspace, "_context");
  const files = {} as Record<ContextFile, string | null>;
  for (const name of CONTEXT_FILES) files[name] = await readOrNull(path.join(dir, name));
  const yml = files["lapis.yml"];
  if (yml === null) return { configured: false, config: cloneDefaults(), errors: [], files };
  const { config, errors } = parseLapisYml(yml);
  let parses = true;
  try {
    yaml.load(yml);
  } catch {
    parses = false;
  }
  return { configured: parses, config, errors, files };
}

function integrationsLine(cfg: LapisConfig): string | null {
  const i = cfg.integrations;
  const bits: string[] = [];
  if (i.tracker) {
    const extra = [i.tracker.base_url, i.tracker.design_project_key ? `design key ${i.tracker.design_project_key}` : ""].filter(Boolean);
    bits.push(`tracker ${i.tracker.kind} (${extra.join(", ")})`);
  }
  if (i.roadmap) bits.push(`roadmap ${i.roadmap.kind}${i.roadmap.base_url ? ` (${i.roadmap.base_url})` : ""}`);
  if (i.docs) bits.push(`docs ${i.docs.kind}${i.docs.space ? ` (space ${i.docs.space})` : ""}`);
  if (i.help_center_url) bits.push(`help center ${i.help_center_url}`);
  if (i.analytics) bits.push(`analytics ${i.analytics.tool}`);
  return bits.length ? `Integrations: ${bits.join(" · ")}` : null;
}

export function buildPmContext(
  files: Record<ContextFile, string | null>,
  config?: LapisConfig,
  max = 4000,
): { block: string; truncated: boolean } {
  const cfg = config ?? parseLapisYml(files["lapis.yml"] ?? "").config;
  const parts = [`PM: ${cfg.pm_name} · Company: ${cfg.company_name} · Spelling: ${cfg.spelling}`];
  const integ = integrationsLine(cfg);
  if (integ) parts.push(integ);
  if (cfg.products.length) parts.push(`Products: ${cfg.products.join(", ")}`);
  const sections: [string, ContextFile][] = [
    ["About me", "about-me.md"],
    ["Company", "company.md"],
    ["Voice", "voice.md"],
  ];
  for (const [title, file] of sections) {
    const body = files[file]?.trim();
    if (body) parts.push(`## ${title}\n${body}`);
  }
  let inner = parts.join("\n\n");
  let truncated = false;
  if (inner.length > max) {
    inner = inner.slice(0, max) + "\n[truncated]";
    truncated = true;
  }
  return { block: `<pm-context>\n${inner}\n</pm-context>`, truncated };
}

export async function writeContextFile(
  workspace: string,
  name: string,
  body: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isContextFile(name)) return { ok: false, error: `"${name}" is not a context file` };
  if (typeof body !== "string") return { ok: false, error: "body must be a string" };
  if (name === "lapis.yml") {
    const { errors } = parseLapisYml(body);
    if (errors.length) return { ok: false, error: errors.join("; ") };
  }
  const dir = path.join(workspace, "_context");
  const target = path.join(dir, name);
  const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
  try {
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(tmp, body, "utf8");
    await fs.rename(tmp, target);
  } catch (e) {
    await fs.rm(tmp, { force: true });
    return { ok: false, error: (e as Error).message };
  }
  return { ok: true };
}

// ── Onboarding ──────────────────────────────────────────────────────────────
// The onboarding chat writes context files by emitting marker blocks; the
// server parses them, checks the names against the allowlist and writes them.

const BLOCK_OPEN = "<<<CONTEXT_FILE";
const BLOCK_RE = /<<<CONTEXT_FILE\s+name="([^"]*)"\s*>>>([\s\S]*?)<<<END_CONTEXT_FILE>>>/g;
export const UNFINISHED_SUFFIX = " (unfinished block)";
const OPEN_RE = /<<<CONTEXT_FILE\s+name="([^"]*)"\s*>>>/g;

export function parseContextFileBlocks(text: string): { blocks: { name: string; body: string }[]; rejected: string[] } {
  const blocks: { name: string; body: string }[] = [];
  const rejected: string[] = [];
  let end = 0;
  for (const m of text.matchAll(BLOCK_RE)) {
    const name = m[1].trim();
    if (isContextFile(name)) blocks.push({ name, body: m[2].trim() });
    else rejected.push(name);
    end = m.index! + m[0].length;
  }
  // A block that opens but never closes (a reply cut short) is not written.
  for (const m of text.slice(end).matchAll(OPEN_RE)) rejected.push(`${m[1].trim()}${UNFINISHED_SUFFIX}`);
  return { blocks, rejected };
}

// The reply as the PM should see it: prose only, blocks removed. With a
// replacement, the first block becomes that line (e.g. "Saved your files.").
export function stripContextFileBlocks(text: string, replacement = ""): string {
  let first = true;
  let out = text.replace(BLOCK_RE, () => {
    const r = first && replacement ? `\n\n${replacement}\n\n` : "";
    first = false;
    return r;
  });
  const open = out.indexOf(BLOCK_OPEN);
  if (open !== -1) out = out.slice(0, open);
  return out.replace(/\n{3,}/g, "\n\n").trim();
}

// While a reply streams: everything before the first block, holding back a
// trailing fragment that could be the start of a marker.
export function visibleOnboardingText(text: string): string {
  const open = text.indexOf(BLOCK_OPEN);
  if (open !== -1) return text.slice(0, open);
  for (let k = Math.min(text.length, BLOCK_OPEN.length - 1); k > 0; k--) {
    if (text.endsWith(BLOCK_OPEN.slice(0, k))) return text.slice(0, text.length - k);
  }
  return text;
}

const DEFAULT_ROOT_CONFIG =
  "# Lapis · root config.\n" +
  "# Managed by the UI and by skills. Hand-edits survive but may be overwritten.\n\n" +
  "active_opportunity: null\n" +
  "skill_defaults:\n  output_format: markdown\n  frontmatter: true\n";

// Runs after the context files are written: workspace scaffolding that
// depends on the new settings. Never touches existing data.
export async function postOnboarding(workspace: string, config: LapisConfig): Promise<void> {
  const rootConfig = path.join(workspace, "_config.yml");
  try {
    await fs.writeFile(rootConfig, DEFAULT_ROOT_CONFIG, { encoding: "utf8", flag: "wx" });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
  }
  await syncCompetitorDomains(config, path.join(workspace, "_data", "competitor-watch"));
}

// All or nothing: every name and lapis.yml are checked before anything is
// written.
export async function applyOnboardingFiles(
  workspace: string,
  blocks: { name: string; body: string }[],
): Promise<{ written: ContextFile[]; errors: string[] }> {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const b of blocks) {
    if (!isContextFile(b.name)) errors.push(`"${b.name}" is not a context file (allowed: ${CONTEXT_FILES.join(", ")})`);
    else if (seen.has(b.name)) errors.push(`${b.name} appears more than once`);
    seen.add(b.name);
  }
  if (blocks.length === 0) errors.push("no context files were given");

  const yml = blocks.find((b) => b.name === "lapis.yml");
  let config: LapisConfig | null = null;
  if (yml) {
    const parsed = parseLapisYml(yml.body);
    if (parsed.errors.length) errors.push(...parsed.errors);
    else config = parsed.config;
  } else {
    const existing = await readOrNull(path.join(workspace, "_context", "lapis.yml"));
    if (existing === null) errors.push("lapis.yml is missing");
    else config = parseLapisYml(existing).config;
  }
  if (errors.length || !config) return { written: [], errors };

  // lapis.yml goes last: if a write fails partway, the workspace still reads
  // as not set up instead of half configured.
  const ordered = [...blocks.filter((b) => b.name !== "lapis.yml"), ...blocks.filter((b) => b.name === "lapis.yml")];
  const written: ContextFile[] = [];
  for (const b of ordered) {
    const res = await writeContextFile(workspace, b.name, b.body.endsWith("\n") ? b.body : `${b.body}\n`);
    if (!res.ok) return { written, errors: [`could not write ${b.name}: ${res.error}`] };
    written.push(b.name as ContextFile);
  }
  try {
    await postOnboarding(workspace, config);
  } catch (e) {
    return { written, errors: [`files saved, but setup failed: ${(e as Error).message}`] };
  }
  return { written, errors: [] };
}
