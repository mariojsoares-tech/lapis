import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findBannedTokens } from "./helpers/denylist.ts";
import yaml from "js-yaml";
import { seedDemo, shiftDatePrefix, shiftIsoDates } from "../server/demo-seed.js";
import { parseLapisYml } from "../server/context.js";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DEMO = path.join(REPO, "examples", "demo-workspace");

async function tmpDir(prefix: string): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), `lapis-${prefix}-`));
}

// Relative path → file content, for every file under dir.
async function snapshot(dir: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  async function walk(d: string) {
    for (const e of await fs.readdir(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) await walk(full);
      else out[path.relative(dir, full)] = await fs.readFile(full, "utf8");
    }
  }
  await walk(dir);
  return out;
}

// ── shiftIsoDates ───────────────────────────────────────────────────────────

test("shiftIsoDates moves a plain date", () => {
  assert.equal(shiftIsoDates("due_by: 2026-11-28", 5), "due_by: 2026-12-03");
});

test("shiftIsoDates moves the day of an ISO datetime and keeps the time", () => {
  assert.equal(shiftIsoDates('created: "2026-11-30T09:15:00.000Z"', 3), 'created: "2026-12-03T09:15:00.000Z"');
  assert.equal(shiftIsoDates("at 2026-03-28T23:30:00+01:00 sharp", 1), "at 2026-03-29T23:30:00+01:00 sharp");
});

test("shiftIsoDates crosses month and year boundaries and goes backwards", () => {
  assert.equal(shiftIsoDates("2026-12-30", 3), "2027-01-02");
  assert.equal(shiftIsoDates("2026-03-01", -1), "2026-02-28");
  assert.equal(shiftIsoDates("2028-02-28", 1), "2028-02-29");
});

test("shiftIsoDates shifts dates in thinking-log headings and id prefixes", () => {
  assert.equal(shiftIsoDates("### 2026-11-24 16:40 [decision]", 2), "### 2026-11-26 16:40 [decision]");
  assert.equal(
    shiftIsoDates("<!-- task: 2026-11-27_1015_send-mapping -->", 2),
    "<!-- task: 2026-11-29_1015_send-mapping -->",
  );
  assert.equal(shiftIsoDates('{"date":"2026-11-30"}', 1), '{"date":"2026-12-01"}');
});

test("shiftIsoDates leaves date-like text inside other tokens alone", () => {
  for (const s of [
    "v1.2026-11-28",
    "build-2026-11-28",
    "id_2026-11-28",
    "2026-11-28.3",
    "2026-11-28-7",
    "x2026-11-28",
    "2026-11-28abc",
    "12026-11-28",
  ]) {
    assert.equal(shiftIsoDates(s, 5), s, s);
  }
});

test("shiftIsoDates leaves impossible dates alone", () => {
  assert.equal(shiftIsoDates("2026-02-30 and 2026-13-01", 1), "2026-02-30 and 2026-13-01");
});

test("shiftIsoDates with offset 0 returns the text unchanged", () => {
  const s = "due 2026-11-28, created 2026-11-30T09:15:00Z";
  assert.equal(shiftIsoDates(s, 0), s);
});

// ── shiftDatePrefix ─────────────────────────────────────────────────────────

test("shiftDatePrefix shifts a leading date and leaves other names alone", () => {
  assert.equal(shiftDatePrefix("2026-11-20_kickoff", 3), "2026-11-23_kickoff");
  assert.equal(shiftDatePrefix("2026-11-20_1015_send-mapping.md", 3), "2026-11-23_1015_send-mapping.md");
  assert.equal(shiftDatePrefix("acme-sso", 3), "acme-sso");
  assert.equal(shiftDatePrefix("notes-2026-11-20.md", 3), "notes-2026-11-20.md");
  assert.equal(shiftDatePrefix("2026-02-30_x", 3), "2026-02-30_x");
});

// ── seedDemo ────────────────────────────────────────────────────────────────

async function makeSrc(): Promise<string> {
  const src = await tmpDir("src");
  await fs.writeFile(path.join(src, ".demo-anchor"), "2026-11-30\n");
  await fs.mkdir(path.join(src, "_tasks"), { recursive: true });
  await fs.writeFile(path.join(src, "_tasks", "2026-11-27_1015_send-mapping.md"), 'due_by: "2026-11-28"\n');
  await fs.mkdir(path.join(src, "_meetings", "2026-11-27_review"), { recursive: true });
  await fs.writeFile(
    path.join(src, "_meetings", "2026-11-27_review", "meeting.md"),
    "- [ ] Send mapping <!-- task: 2026-11-27_1015_send-mapping -->\n",
  );
  await fs.writeFile(path.join(src, "_meetings", "2026-11-27_review", "transcript.txt"), "said on 2026-11-27\n");
  await fs.mkdir(path.join(src, "acme-sso"));
  await fs.writeFile(path.join(src, "acme-sso", "data.json"), '{"refreshed":"2026-11-30"}\n');
  await fs.writeFile(path.join(src, "acme-sso", "log.jsonl"), '{"ts":"2026-11-30T10:00:00Z"}\n');
  await fs.writeFile(path.join(src, "acme-sso", "links.yml"), "since: 2026-11-01\n");
  return src;
}

test("seedDemo copies, shifts names and text files, and reports the offset", async () => {
  const src = await makeSrc();
  const dest = path.join(await tmpDir("dest"), "run");
  const res = await seedDemo(src, dest, new Date("2026-12-04T12:00:00Z"));
  assert.equal(res.offsetDays, 4);
  const snap = await snapshot(dest);
  assert.deepEqual(Object.keys(snap).sort(), [
    "_meetings/2026-12-01_review/meeting.md",
    "_meetings/2026-12-01_review/transcript.txt",
    "_tasks/2026-12-01_1015_send-mapping.md",
    "acme-sso/data.json",
    "acme-sso/links.yml",
    "acme-sso/log.jsonl",
  ]);
  assert.equal(snap["_tasks/2026-12-01_1015_send-mapping.md"], 'due_by: "2026-12-02"\n');
  assert.equal(snap["_meetings/2026-12-01_review/meeting.md"], "- [ ] Send mapping <!-- task: 2026-12-01_1015_send-mapping -->\n");
  // Only .md, .yml, .json and .jsonl are rewritten.
  assert.equal(snap["_meetings/2026-12-01_review/transcript.txt"], "said on 2026-11-27\n");
  assert.equal(snap["acme-sso/data.json"], '{"refreshed":"2026-12-04"}\n');
  assert.equal(snap["acme-sso/log.jsonl"], '{"ts":"2026-12-04T10:00:00Z"}\n');
  assert.equal(snap["acme-sso/links.yml"], "since: 2026-11-05\n");
  // The source is untouched.
  assert.ok(await fs.stat(path.join(src, "_tasks", "2026-11-27_1015_send-mapping.md")));
  assert.equal(await fs.readFile(path.join(src, ".demo-anchor"), "utf8"), "2026-11-30\n");
});

test("seedDemo sets a card's mtime from its shifted updated or created time", async () => {
  const src = await makeSrc();
  await fs.writeFile(path.join(src, "acme-sso", "card.md"), '---\ntype: feedback\ncreated: "2026-11-20T10:00:00.000Z"\n---\nbody\n');
  await fs.writeFile(path.join(src, "acme-sso", "epic.md"), '---\ncreated: "2026-10-01T10:00:00.000Z"\nupdated: "2026-11-26T16:45:00.000Z"\n---\n');
  const dest = path.join(await tmpDir("dest"), "run");
  await seedDemo(src, dest, new Date("2026-12-04T12:00:00Z"));
  assert.equal((await fs.stat(path.join(dest, "acme-sso", "card.md"))).mtime.toISOString(), "2026-11-24T10:00:00.000Z");
  assert.equal((await fs.stat(path.join(dest, "acme-sso", "epic.md"))).mtime.toISOString(), "2026-11-30T16:45:00.000Z");
  // Files without a stamp are dated 30 days before today so they never look newest.
  assert.equal((await fs.stat(path.join(dest, "acme-sso", "links.yml"))).mtime.toISOString(), "2026-11-04T00:00:00.000Z");
});

test("seedDemo uses the UTC calendar day of today", async () => {
  const src = await makeSrc();
  const dest = path.join(await tmpDir("dest"), "run");
  assert.equal((await seedDemo(src, dest, new Date("2026-11-30T00:00:00Z"))).offsetDays, 0);
  assert.equal((await seedDemo(src, dest, new Date("2026-11-30T23:59:59Z"))).offsetDays, 0);
  assert.equal((await seedDemo(src, dest, new Date("2026-11-29T23:59:59Z"))).offsetDays, -1);
});

test("seedDemo run twice leaves dest identical to a fresh copy", async () => {
  const src = await makeSrc();
  const base = await tmpDir("dest");
  const dest = path.join(base, "run");
  await seedDemo(src, dest, new Date("2026-12-04T12:00:00Z"));
  // Leftovers from a previous session: edits, new files, new folders.
  await fs.writeFile(path.join(dest, "stray.md"), "left over\n");
  await fs.mkdir(path.join(dest, "new-opportunity"));
  await fs.writeFile(path.join(dest, "new-opportunity", "card.md"), "x\n");
  await fs.writeFile(path.join(dest, "acme-sso", "links.yml"), "edited\n");
  await seedDemo(src, dest, new Date("2026-12-04T12:00:00Z"));

  const fresh = path.join(base, "fresh");
  await seedDemo(src, fresh, new Date("2026-12-04T12:00:00Z"));
  assert.deepEqual(await snapshot(dest), await snapshot(fresh));
});

test("seedDemo refuses dangerous destinations", async () => {
  const src = await makeSrc();
  const today = new Date("2026-12-04T12:00:00Z");
  for (const dest of ["", "/", REPO, path.join(REPO, "examples"), path.join(REPO, "examples", "x"), src, path.join(src, "inner"), path.dirname(src)]) {
    await assert.rejects(seedDemo(src, dest, today), /refus/i, `dest=${JSON.stringify(dest)}`);
  }
  // Nothing was deleted.
  assert.ok(await fs.stat(path.join(src, ".demo-anchor")));
  assert.ok(await fs.stat(path.join(REPO, "examples", "demo-workspace", ".demo-anchor")));
});

test("seedDemo fails clearly without a valid anchor", async () => {
  const src = await tmpDir("src");
  const dest = path.join(await tmpDir("dest"), "run");
  await assert.rejects(seedDemo(src, dest, new Date()), /demo-anchor/);
  await fs.writeFile(path.join(src, ".demo-anchor"), "not a date\n");
  await assert.rejects(seedDemo(src, dest, new Date()), /demo-anchor/);
});

// ── The shipped demo workspace ──────────────────────────────────────────────

test("demo lapis.yml parses with zero errors and configures every module", async () => {
  const raw = await fs.readFile(path.join(DEMO, "_context", "lapis.yml"), "utf8");
  const { config, errors } = parseLapisYml(raw);
  assert.deepEqual(errors, []);
  assert.equal(config.company_name, "Tandem");
  assert.deepEqual(config.products, ["Web App", "Mobile App", "Integrations"]);
  assert.equal(config.integrations.tracker?.base_url, "https://tandem.example.com/tracker");
  assert.ok(config.integrations.roadmap);
  assert.equal(config.integrations.analytics?.tool, "PostHog");
  assert.deepEqual(config.integrations.analytics?.dashboards.map((d) => d.slug), ["product-health"]);
  const domains = config.integrations.competitor_watch?.domains ?? [];
  assert.equal(domains.length, 1);
  assert.deepEqual(domains[0].companies.map((c) => c.name), ["Shiftwren", "Rotaquill", "Clockfern"]);
  for (const c of domains[0].companies) assert.match(c.url ?? "", /^https:\/\/[a-z]+\.example\.com/);
});

test("demo data files match lapis.yml and say they are demo data", async () => {
  const raw = await fs.readFile(path.join(DEMO, "_context", "lapis.yml"), "utf8");
  const { config } = parseLapisYml(raw);
  const domain = config.integrations.competitor_watch!.domains[0];
  const market = JSON.parse(await fs.readFile(path.join(DEMO, "_data", "competitor-watch", `${domain.id}.json`), "utf8"));
  assert.match(market.description, /Demo data/);
  assert.deepEqual(market.domain, { id: domain.id, title: domain.title, ...(domain.subtitle ? { subtitle: domain.subtitle } : {}) });
  const { slugifyCompany } = await import("../server/competitor-sync.js");
  assert.deepEqual(
    market.companies.map((c: { id: string }) => c.id),
    domain.companies.map((c) => slugifyCompany(c.name)),
  );
  const health = JSON.parse(await fs.readFile(path.join(DEMO, "_data", "analytics", "product-health.json"), "utf8"));
  assert.equal(health.dashboard.slug, "product-health");
  assert.match(health.dashboard.description, /Demo data/);
});

test("demo tasks: 2 overdue, 1 today, 2 this week, 1 done; meeting marker matches a task", async () => {
  const anchor = (await fs.readFile(path.join(DEMO, ".demo-anchor"), "utf8")).trim();
  const dest = path.join(await tmpDir("demo"), "run");
  const today = new Date("2027-03-15T08:00:00Z");
  await seedDemo(DEMO, dest, today);
  const todayStr = "2027-03-15";
  const files = (await fs.readdir(path.join(dest, "_tasks"))).filter((f) => f.endsWith(".md"));
  const groups: Record<string, number> = { overdue: 0, today: 0, week: 0, done: 0, other: 0 };
  const tasks: { id: string; fm: Record<string, unknown> }[] = [];
  for (const f of files) {
    const raw = await fs.readFile(path.join(dest, "_tasks", f), "utf8");
    const fm = yaml.load(raw.split("---")[1]) as Record<string, unknown>;
    tasks.push({ id: f.replace(/\.md$/, ""), fm });
    const due = fm.due_by as string | null;
    if (fm.done === true) groups.done++;
    else if (typeof due !== "string") groups.other++;
    else if (due < todayStr) groups.overdue++;
    else if (due === todayStr) groups.today++;
    else if ((Date.parse(due) - Date.parse(todayStr)) / 86400000 <= 6) groups.week++;
    else groups.other++;
  }
  assert.deepEqual(groups, { overdue: 2, today: 1, week: 2, done: 1, other: 0 }, `anchor ${anchor}`);

  const meetings = await fs.readdir(path.join(dest, "_meetings"));
  const markers: string[] = [];
  for (const m of meetings) {
    const body = await fs.readFile(path.join(dest, "_meetings", m, "meeting.md"), "utf8").catch(() => "");
    for (const mm of body.matchAll(/<!--\s*task:\s*([a-z0-9_-]+)\s*-->/gi)) {
      markers.push(mm[1]);
      const task = tasks.find((t) => t.id === mm[1]);
      assert.ok(task, `marker ${mm[1]} has a task`);
      assert.equal(task!.fm.from_meeting, m);
    }
  }
  assert.ok(markers.length >= 1);
});

test("demo content has no em dashes and no references to the original workspace", async () => {
  const banned = [/—/, /–/, /@[a-z0-9-]+\.[a-z]/i];
  const snap = await snapshot(DEMO);
  for (const [file, text] of Object.entries(snap)) {
    for (const re of banned) assert.doesNotMatch(text, re, `${file} matches ${re}`);
    assert.deepEqual(findBannedTokens(text), [], `${file} has banned references`);
  }
});
