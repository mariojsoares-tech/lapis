import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  DEFAULT_CONFIG,
  buildPmContext,
  isContextFile,
  parseLapisYml,
  readContext,
  writeContextFile,
} from "../server/context";

const FULL = `
pm_name: Ada
company_name: Acme
products: [Web, Mobile]
spelling: en-US
segments: [SMB, Enterprise]
models:
  default: sonnet
integrations:
  tracker: { kind: jira, base_url: "https://example.test", design_project_key: DES }
  roadmap: { kind: Productboard }
  docs: { kind: confluence, space: PM }
  help_center_url: "https://help.example.test"
  analytics:
    tool: amplitude
    mcp_tools: [query]
    dashboards:
      - { slug: main, title: Main, instructions: "Check it" }
  competitor_watch:
    domains:
      - id: cx
        title: CX
        companies:
          - { name: Foo, url: "https://foo.test", color: "#fff", initials: F }
`;

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "lapis-ctx-"));
}

test("parseLapisYml parses a full file", () => {
  const { config, errors } = parseLapisYml(FULL);
  assert.deepEqual(errors, []);
  assert.equal(config.pm_name, "Ada");
  assert.equal(config.company_name, "Acme");
  assert.deepEqual(config.products, ["Web", "Mobile"]);
  assert.equal(config.spelling, "en-US");
  assert.deepEqual(config.segments, ["SMB", "Enterprise"]);
  assert.equal(config.models?.default, "sonnet");
  assert.equal(config.integrations.tracker?.kind, "jira");
  assert.equal(config.integrations.tracker?.design_project_key, "DES");
  assert.equal(config.integrations.roadmap?.kind, "Productboard");
  assert.equal(config.integrations.docs?.space, "PM");
  assert.equal(config.integrations.help_center_url, "https://help.example.test");
  assert.equal(config.integrations.analytics?.dashboards[0].slug, "main");
  assert.equal(config.integrations.competitor_watch?.domains[0].companies[0].name, "Foo");
});

test("wrong field types fall back to defaults with errors", () => {
  const { config, errors } = parseLapisYml("products: Web\npm_name: 3");
  assert.deepEqual(config.products, []);
  assert.equal(config.pm_name, "there");
  assert.equal(errors.length, 2);
  assert.ok(errors.some((e) => e.includes("products")));
  assert.ok(errors.some((e) => e.includes("pm_name")));
});

test("broken YAML returns defaults and one error", () => {
  const { config, errors } = parseLapisYml("pm_name: [broken");
  assert.deepEqual(config, DEFAULT_CONFIG);
  assert.equal(errors.length, 1);
});

test("invalid dashboard slug and domain id are dropped", () => {
  const { config, errors } = parseLapisYml(`
integrations:
  analytics:
    tool: x
    dashboards:
      - { slug: "Bad Slug", title: T, instructions: i }
      - { slug: ok, title: T, instructions: i }
  competitor_watch:
    domains:
      - { id: "../x", title: T, companies: [] }
      - { id: fine, title: T, companies: [] }
`);
  assert.deepEqual(config.integrations.analytics?.dashboards.map((d) => d.slug), ["ok"]);
  assert.deepEqual(config.integrations.competitor_watch?.domains.map((d) => d.id), ["fine"]);
  assert.ok(errors.some((e) => e.includes("slug")));
  assert.ok(errors.some((e) => e.includes("id")));
});

test("buildPmContext wraps short files", () => {
  const { block, truncated } = buildPmContext({
    "lapis.yml": "ignored: yes",
    "about-me.md": "I am a PM",
    "company.md": "We sell things",
    "voice.md": "Plain words",
  });
  assert.ok(block.startsWith("<pm-context>"));
  assert.ok(block.endsWith("</pm-context>"));
  for (const h of ["## About me", "## Company", "## Voice"]) assert.ok(block.includes(h));
  assert.ok(!block.includes("ignored"));
  assert.equal(truncated, false);
});

test("buildPmContext truncates long content", () => {
  const long = "x".repeat(10000);
  const { block, truncated } = buildPmContext({
    "lapis.yml": null,
    "about-me.md": long,
    "company.md": null,
    "voice.md": null,
  });
  assert.ok(block.length <= 4040);
  assert.ok(block.endsWith("</pm-context>"));
  assert.equal(truncated, true);
});

test("buildPmContext adds Integrations and Products lines for a full config", () => {
  const { config } = parseLapisYml(
    [
      "products: [Web App, Mobile]",
      "integrations:",
      "  tracker: { kind: jira, base_url: 'https://acme.example.com', design_project_key: DES }",
      "  roadmap: { kind: airfocus }",
      "  docs: { kind: confluence, space: PROD }",
      "  help_center_url: https://help.acme.com",
      "  analytics: { tool: PostHog, dashboards: [] }",
    ].join("\n"),
  );
  const { block } = buildPmContext({ "lapis.yml": null, "about-me.md": null, "company.md": null, "voice.md": null }, config);
  assert.ok(
    block.includes(
      "Integrations: tracker jira (https://acme.example.com, design key DES) · roadmap airfocus · docs confluence (space PROD) · help center https://help.acme.com · analytics PostHog",
    ),
  );
  assert.ok(block.includes("Products: Web App, Mobile"));
});

test("buildPmContext omits Integrations and Products with DEFAULT_CONFIG", () => {
  const { block } = buildPmContext({ "lapis.yml": null, "about-me.md": null, "company.md": null, "voice.md": null }, DEFAULT_CONFIG);
  assert.ok(!block.includes("Integrations:"));
  assert.ok(!block.includes("Products:"));
});

test("buildPmContext stays bounded with a config and a custom max", () => {
  const { config } = parseLapisYml("products: [A, B]\nintegrations:\n  help_center_url: https://h.example.com\n");
  const files = { "lapis.yml": null, "about-me.md": "x".repeat(10000), "company.md": null, "voice.md": null };
  const a = buildPmContext(files, config);
  assert.ok(a.block.length <= 4040);
  assert.equal(a.truncated, true);
  const b = buildPmContext(files, config, 500);
  assert.ok(b.block.length <= 540);
});

test("isContextFile enforces the allowlist", () => {
  assert.equal(isContextFile("voice.md"), true);
  for (const n of ["../voice.md", "notes.md", "_context/voice.md"]) assert.equal(isContextFile(n), false);
});

test("writeContextFile validates lapis.yml and writes atomically", async () => {
  const ws = tmp();
  const bad = await writeContextFile(ws, "lapis.yml", "products: x");
  assert.equal(bad.ok, false);
  assert.equal(fs.existsSync(path.join(ws, "_context", "lapis.yml")), false);
  const good = await writeContextFile(ws, "lapis.yml", "pm_name: Ada\n");
  assert.deepEqual(good, { ok: true });
  assert.equal(fs.readFileSync(path.join(ws, "_context", "lapis.yml"), "utf8"), "pm_name: Ada\n");
  const md = await writeContextFile(ws, "voice.md", "hello");
  assert.deepEqual(md, { ok: true });
  const evil = await writeContextFile(ws, "../evil.md", "x");
  assert.equal(evil.ok, false);
  assert.deepEqual(fs.readdirSync(path.join(ws, "_context")).sort(), ["lapis.yml", "voice.md"]);
});

test("readContext", async () => {
  const ws = tmp();
  const empty = await readContext(ws);
  assert.equal(empty.configured, false);
  assert.deepEqual(empty.config, DEFAULT_CONFIG);
  await writeContextFile(ws, "lapis.yml", "pm_name: Ada\n");
  await writeContextFile(ws, "voice.md", "v");
  const r = await readContext(ws);
  assert.equal(r.configured, true);
  assert.equal(r.config.pm_name, "Ada");
  assert.equal(r.files["voice.md"], "v");
  assert.equal(r.files["about-me.md"], null);
  fs.writeFileSync(path.join(ws, "_context", "lapis.yml"), "pm_name: 3\n");
  const typed = await readContext(ws);
  assert.equal(typed.configured, true);
  assert.equal(typed.errors.length, 1);
  fs.writeFileSync(path.join(ws, "_context", "lapis.yml"), "pm_name: [broken");
  assert.equal((await readContext(ws)).configured, false);
});
