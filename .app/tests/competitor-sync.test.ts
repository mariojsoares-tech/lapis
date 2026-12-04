import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { colorFor, initialsFor, slugifyCompany, syncCompetitorDomains } from "../server/competitor-sync";
import type { LapisConfig } from "../server/context";

function tmp(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "lapis-cw-"));
}

type Domain = { id: string; title: string; subtitle?: string; companies: { name: string; url?: string; color?: string; initials?: string }[] };

function cfg(domains: Domain[] | null): LapisConfig {
  return {
    pm_name: "Ada",
    company_name: "Acme",
    products: [],
    spelling: "en-US",
    segments: [],
    integrations: domains ? { competitor_watch: { domains } } : {},
  } as unknown as LapisConfig;
}

const readJson = (p: string) => JSON.parse(fs.readFileSync(p, "utf8"));
const CORE: Domain = { id: "core", title: "Core", companies: [{ name: "Rival A" }, { name: "Rival B" }] };

test("colorFor is deterministic and a hex colour; initialsFor and slugifyCompany", () => {
  assert.equal(colorFor("Acme"), colorFor("Acme"));
  assert.match(colorFor("Acme"), /^#[0-9a-f]{6}$/);
  assert.equal(initialsFor("Rival Alpha"), "RA");
  assert.equal(initialsFor("Acme"), "AC");
  assert.equal(slugifyCompany("Rival B"), "rival-b");
});

test("creates a domain file with its companies and no events", async () => {
  const dir = tmp();
  const res = await syncCompetitorDomains(cfg([CORE]), dir);
  assert.deepEqual(res.created, ["core"]);
  const d = readJson(path.join(dir, "core.json"));
  assert.equal(d.refreshed, null);
  assert.equal(d.domain.id, "core");
  assert.equal(d.companies.length, 2);
  assert.deepEqual(d.companies.map((c: { id: string }) => c.id), ["rival-a", "rival-b"]);
  assert.deepEqual(d.companies[0].events, []);
  assert.deepEqual(d.top_changes, []);
  assert.deepEqual(d.pricing, []);
  const again = await syncCompetitorDomains(cfg([CORE]), dir);
  assert.deepEqual(again, { created: [], archived: [], restored: [] });
});

test("config colour and initials override the derived ones", async () => {
  const dir = tmp();
  await syncCompetitorDomains(cfg([{ id: "core", title: "Core", companies: [{ name: "Zed", color: "#112233", initials: "ZZ" }] }]), dir);
  const c = readJson(path.join(dir, "core.json")).companies[0];
  assert.equal(c.color, "#112233");
  assert.equal(c.initials, "ZZ");
});

test("removing a company archives it with its data, re-adding restores it", async () => {
  const dir = tmp();
  await syncCompetitorDomains(cfg([CORE]), dir);
  const file = path.join(dir, "core.json");
  const d = readJson(file);
  const events = [1, 2, 3].map((n) => ({ date: `2026-01-0${n}`, title: `E${n}`, summary: "s", url: `https://x/${n}` }));
  d.companies[1].events = events;
  d.top_changes = [
    { company: "rival-b", headline: "B", why: "w", url: "u", date: "2026-01-03" },
    { company: "Rival A", headline: "A", why: "w", url: "u", date: "2026-01-02" },
  ];
  d.pricing = [{ company: "Rival B", entry: "1", top: "2", note: "", url: "u" }];
  d.refreshed = "2026-01-04";
  fs.writeFileSync(file, JSON.stringify(d));

  const gone: Domain = { ...CORE, companies: [CORE.companies[0]] };
  const res = await syncCompetitorDomains(cfg([gone]), dir);
  assert.deepEqual(res.archived, ["core/rival-b"]);
  const active = readJson(file);
  assert.deepEqual(active.companies.map((c: { id: string }) => c.id), ["rival-a"]);
  assert.equal(active.top_changes.length, 1);
  assert.equal(active.top_changes[0].headline, "A");
  assert.deepEqual(active.pricing, []);
  assert.equal(active.refreshed, "2026-01-04");
  const arch = readJson(path.join(dir, "_archive", "core__rival-b.json"));
  assert.equal(arch.company.events.length, 3);

  const back = await syncCompetitorDomains(cfg([CORE]), dir);
  assert.deepEqual(back.restored, ["core/rival-b"]);
  const restored = readJson(file);
  assert.deepEqual(restored.companies.map((c: { id: string }) => c.id), ["rival-a", "rival-b"]);
  assert.equal(restored.companies[1].events.length, 3);
  assert.equal(restored.top_changes.length, 2);
  assert.equal(restored.pricing.length, 1);
  assert.equal(fs.existsSync(path.join(dir, "_archive", "core__rival-b.json")), false);
});

test("removing a domain archives its file; re-adding restores it", async () => {
  const dir = tmp();
  await syncCompetitorDomains(cfg([CORE]), dir);
  const res = await syncCompetitorDomains(cfg([{ id: "other", title: "Other", companies: [] }]), dir);
  assert.deepEqual(res.archived, ["core"]);
  assert.deepEqual(res.created, ["other"]);
  assert.equal(fs.existsSync(path.join(dir, "core.json")), false);
  assert.equal(fs.existsSync(path.join(dir, "_archive", "core.json")), true);
  const back = await syncCompetitorDomains(cfg([CORE]), dir);
  assert.deepEqual(back.restored, ["core"]);
  assert.equal(fs.existsSync(path.join(dir, "core.json")), true);
});

test("without competitor_watch configured nothing is touched", async () => {
  const dir = tmp();
  await syncCompetitorDomains(cfg([CORE]), dir);
  const res = await syncCompetitorDomains(cfg(null), dir);
  assert.deepEqual(res, { created: [], archived: [], restored: [] });
  assert.equal(fs.existsSync(path.join(dir, "core.json")), true);
});

test("a corrupt domain file is left untouched", async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, "core.json"), '{"domain": oops');
  const res = await syncCompetitorDomains(cfg([CORE]), dir);
  assert.deepEqual(res, { created: [], archived: [], restored: [] });
  assert.equal(fs.readFileSync(path.join(dir, "core.json"), "utf8"), '{"domain": oops');
});

test("duplicate company names keep their data across syncs", async () => {
  const dir = tmp();
  const dup: Domain = { id: "core", title: "Core", companies: [{ name: "Acme" }, { name: "ACME" }] };
  await syncCompetitorDomains(cfg([dup]), dir);
  const file = path.join(dir, "core.json");
  const d = readJson(file);
  assert.equal(d.companies.length, 1);
  d.companies[0].events = [{ date: "2026-01-01", title: "E", summary: "s", url: "u" }];
  fs.writeFileSync(file, JSON.stringify(d));
  const res = await syncCompetitorDomains(cfg([dup]), dir);
  assert.deepEqual(res, { created: [], archived: [], restored: [] });
  assert.equal(readJson(file).companies[0].events.length, 1);
});

test("restoring a domain keeps the archive if the active write fails", async () => {
  const dir = tmp();
  await syncCompetitorDomains(cfg([CORE]), dir);
  await syncCompetitorDomains(cfg([]), dir); // archive core
  const arc = path.join(dir, "_archive", "core.json");
  assert.ok(fs.existsSync(arc));
  fs.chmodSync(dir, 0o555); // active write into dir fails; _archive stays writable
  try {
    await assert.rejects(syncCompetitorDomains(cfg([CORE]), dir));
  } finally {
    fs.chmodSync(dir, 0o755);
  }
  assert.ok(fs.existsSync(arc), "archive must survive a failed restore");
});

test("restoring a company keeps its archive if the active write fails", async () => {
  const dir = tmp();
  await syncCompetitorDomains(cfg([CORE]), dir);
  await syncCompetitorDomains(cfg([{ ...CORE, companies: [{ name: "Rival A" }] }]), dir);
  const arc = path.join(dir, "_archive", "core__rival-b.json");
  assert.ok(fs.existsSync(arc));
  fs.chmodSync(dir, 0o555);
  try {
    await assert.rejects(syncCompetitorDomains(cfg([CORE]), dir));
  } finally {
    fs.chmodSync(dir, 0o755);
  }
  assert.ok(fs.existsSync(arc), "company archive must survive a failed restore");
});

test("non-object company entries are dropped instead of crashing the sync", async () => {
  const dir = tmp();
  await syncCompetitorDomains(cfg([CORE]), dir);
  const file = path.join(dir, "core.json");
  const d = readJson(file);
  d.companies = [null, 7, "x", ...d.companies];
  fs.writeFileSync(file, JSON.stringify(d));
  await syncCompetitorDomains(cfg([CORE]), dir);
  assert.deepEqual(readJson(file).companies.map((c: { id: string }) => c.id), ["rival-a", "rival-b"]);
});
