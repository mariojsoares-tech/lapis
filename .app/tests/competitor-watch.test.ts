import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ws = fs.mkdtempSync(path.join(os.tmpdir(), "lapis-cwapi-"));
fs.mkdirSync(path.join(ws, "_context"), { recursive: true });
fs.writeFileSync(
  path.join(ws, "_context", "lapis.yml"),
  `pm_name: Ada
company_name: Acme
products: [Web]
spelling: en-US
segments: []
integrations:
  competitor_watch:
    domains:
      - id: good
        title: Good
        companies:
          - name: Rival A
      - id: broken
        title: Broken
        companies:
          - name: Rival B
`,
);
const dir = path.join(ws, "_data", "competitor-watch");
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, "broken.json"), "{ not json");

async function server() {
  process.env.LAPIS_WORKSPACE = ws;
  return await import("../server/index");
}

test("GET /api/competitor-watch lists a corrupt domain as unreadable instead of failing", async () => {
  const { fastify } = await server();
  const res = await fastify.inject({ method: "GET", url: "/api/competitor-watch" });
  assert.equal(res.statusCode, 200);
  const domains = res.json().domains as { id: string; unreadable?: boolean; refreshed: string | null }[];
  assert.deepEqual(domains.map((d) => d.id), ["good", "broken"]);
  assert.equal(domains[0].unreadable, undefined);
  assert.equal(domains[1].unreadable, true);
});

test("GET /api/competitor-watch/:domain on a corrupt file is a clear 422, not a 500", async () => {
  const { fastify } = await server();
  const res = await fastify.inject({ method: "GET", url: "/api/competitor-watch/broken" });
  assert.equal(res.statusCode, 422);
  assert.equal(res.json().unreadable, true);
  const meta = await fastify.inject({ method: "GET", url: "/api/competitor-watch/broken/meta" });
  assert.equal(meta.statusCode, 422);
});

test("auto-refresh skips domains that were never refreshed and unreadable ones", async () => {
  const { shouldAutoRefresh } = await server();
  const today = "2026-12-04";
  assert.equal(shouldAutoRefresh({ refreshed: null }, today, false), false);
  assert.equal(shouldAutoRefresh({ refreshed: "2026-12-01" }, today, false), false);
  assert.equal(shouldAutoRefresh({ refreshed: "2026-11-27" }, today, false), true);
  assert.equal(shouldAutoRefresh({ refreshed: "2026-11-01" }, today, true), false);
  assert.equal(shouldAutoRefresh({ refreshed: "2026-11-01", unreadable: true }, today, false), false);
  assert.equal(shouldAutoRefresh({ refreshed: "garbage" }, today, false), false);
});
