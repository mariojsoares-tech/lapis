import { test, after } from "node:test";
import { findBannedTokens } from "./helpers/denylist.ts";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ws = fs.mkdtempSync(path.join(os.tmpdir(), "lapis-prompts-"));
process.env.LAPIS_WORKSPACE = ws;

const { DEFAULT_CONFIG } = await import("../server/context.ts");
const { chatRolePrompt, meetingChatPrompt, presentSetupPrompt, summaryPrompt, jiraPhaseFromKey, fastify } = await import(
  "../server/index.ts"
);

after(async () => {
  await fastify.close();
  fs.rmSync(ws, { recursive: true, force: true });
});

const cfg = { ...DEFAULT_CONFIG, pm_name: "Alex", company_name: "Acme" };
const block = "<pm-context>X</pm-context>";

test("chatRolePrompt is generic and injects context", () => {
  const p = chatRolePrompt(cfg, block);
  assert.match(p, /Alex/);
  assert.match(p, /Acme/);
  assert.ok(p.includes(block));
  assert.deepEqual(findBannedTokens(p), []);
});

test("presentSetupPrompt is generic and injects context", () => {
  const p = presentSetupPrompt(cfg, block);
  assert.match(p, /Alex/);
  assert.match(p, /Acme/);
  assert.ok(p.includes(block));
  assert.deepEqual(findBannedTokens(p), []);
});

test("meetingChatPrompt injects context, spelling and neutral pronouns", () => {
  const p = meetingChatPrompt({ ...cfg, spelling: "en-GB" }, block);
  assert.ok(p.includes(block));
  assert.match(p, /Alex/);
  assert.match(p, /British/);
  assert.doesNotMatch(p, /American|\b(him|his|he)\b/);
});

test("summaryPrompt follows the configured spelling", () => {
  assert.match(summaryPrompt({ ...cfg, spelling: "en-US" }), /American/);
  assert.match(summaryPrompt({ ...cfg, spelling: "en-GB" }), /British/);
});

test("jiraPhaseFromKey maps the design project key", () => {
  assert.equal(jiraPhaseFromKey("DES-1", "DES"), "design");
  assert.equal(jiraPhaseFromKey("DES-1", undefined), "development");
  assert.equal(jiraPhaseFromKey("ABC-1", "DES"), "development");
});

test("unconfigured workspace: profile has no modules, optional modules 404", async () => {
  const profile = await fastify.inject({ method: "GET", url: "/api/profile" });
  assert.equal(profile.statusCode, 200);
  const body = profile.json();
  assert.equal(body.modules.analytics, false);
  assert.equal(body.modules.competitorWatch, false);

  for (const url of ["/api/analytics", "/api/analytics/main", "/api/competitor-watch"]) {
    const res = await fastify.inject({ method: "GET", url });
    assert.equal(res.statusCode, 404, url);
    assert.equal(typeof res.json().error, "string");
  }
});

test("configured workspace: profile reflects lapis.yml", async () => {
  fs.mkdirSync(path.join(ws, "_context"), { recursive: true });
  fs.writeFileSync(
    path.join(ws, "_context", "lapis.yml"),
    [
      "pm_name: Alex",
      "company_name: Acme",
      "products: [Web App, Mobile]",
      "integrations:",
      "  tracker: { kind: jira, base_url: 'https://example.test' }",
      "  analytics:",
      "    tool: amplitude",
      "    dashboards: [{ slug: main, title: Main, instructions: x }]",
      "",
    ].join("\n"),
  );
  const body = (await fastify.inject({ method: "GET", url: "/api/profile" })).json();
  assert.equal(body.pm_name, "Alex");
  assert.deepEqual(body.products, ["Web App", "Mobile"]);
  assert.equal(body.modules.analytics, true);
  assert.equal(body.modules.competitorWatch, false);
  assert.deepEqual(body.tracker, { base_url: "https://example.test" });
  const products = (await fastify.inject({ method: "GET", url: "/api/products" })).json();
  assert.deepEqual(products.products, ["Web App", "Mobile"]);
});
