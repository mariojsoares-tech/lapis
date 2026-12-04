import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { analyticsRefreshMode, deriveMcpTools } from "../server/analytics";

test("deriveMcpTools: matches connectors by normalised name", () => {
  assert.deepEqual(deriveMcpTools(["claude_ai_PostHog", "slack"], "PostHog"), ["mcp__claude_ai_PostHog"]);
  assert.deepEqual(deriveMcpTools(["claude.ai Mix-panel"], "Mixpanel"), ["mcp__claude.ai Mix-panel"]);
});

test("deriveMcpTools: no match gives an empty list", () => {
  assert.deepEqual(deriveMcpTools(["slack"], "Mixpanel"), []);
  assert.deepEqual(deriveMcpTools(["slack"], "  "), []);
});

test("deriveMcpTools: explicit tools win", () => {
  assert.deepEqual(deriveMcpTools(["claude_ai_PostHog"], "X", ["mcp__x__run"]), ["mcp__x__run"]);
});

const ws = fs.mkdtempSync(path.join(os.tmpdir(), "lapis-an-"));
fs.mkdirSync(path.join(ws, "_context"), { recursive: true });
fs.writeFileSync(
  path.join(ws, "_context", "lapis.yml"),
  `pm_name: Ada
company_name: Acme
products: [Web]
spelling: en-US
segments: []
integrations:
  analytics:
    tool: PostHog
    dashboards:
      - slug: web-app
        title: Web app
        instructions: Look at weekly active users.
`,
);

test("analyticsRefreshMode: refresh only when the snapshot parses, create otherwise", async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "lapis-mode-"));
  const p = path.join(d, "x.json");
  assert.equal(await analyticsRefreshMode(p), "create");
  fs.writeFileSync(p, "{ broken");
  assert.equal(await analyticsRefreshMode(p), "create");
  fs.writeFileSync(p, "[1, 2]");
  assert.equal(await analyticsRefreshMode(p), "create");
  fs.writeFileSync(p, JSON.stringify({ refreshed: "2026-12-01", sections: [] }));
  assert.equal(await analyticsRefreshMode(p), "refresh");
});

async function server() {
  process.env.LAPIS_WORKSPACE = ws;
  return (await import("../server/index")).fastify;
}

test("GET /api/analytics lists a configured dashboard that has no snapshot yet", async () => {
  const fastify = await server();
  const body = (await fastify.inject({ method: "GET", url: "/api/analytics" })).json();
  assert.deepEqual(body.dashboards, [{ slug: "web-app", title: "Web app", has_snapshot: false }]);
});

test("GET /api/analytics/:slug on a corrupt snapshot is a clear 4xx, not a 500", async () => {
  const fastify = await server();
  const dir = path.join(ws, "_data", "analytics");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "web-app.json"), "{ broken");
  try {
    const res = await fastify.inject({ method: "GET", url: "/api/analytics/web-app" });
    assert.equal(res.statusCode, 404);
    assert.equal(res.json().has_snapshot, false);
    const list = (await fastify.inject({ method: "GET", url: "/api/analytics" })).json();
    assert.equal(list.dashboards[0].has_snapshot, false);
  } finally {
    fs.rmSync(path.join(dir, "web-app.json"));
  }
});

test("POST /api/analytics/:slug/refresh: 409 when no connector matches the tool", async () => {
  const fastify = await server();
  const res = await fastify.inject({ method: "POST", url: "/api/analytics/web-app/refresh" });
  assert.equal(res.statusCode, 409);
  assert.equal(res.json().error, "No PostHog connector found in Claude Code. Connect it, then try again.");
  await fastify.close();
});
