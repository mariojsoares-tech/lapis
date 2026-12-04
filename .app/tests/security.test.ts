import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.LAPIS_WORKSPACE = fs.mkdtempSync(path.join(os.tmpdir(), "lapis-sec-"));
const mod = await import("../server/index");
const { fastify } = mod;

test("a foreign Host header is rejected (DNS rebinding)", async () => {
  const res = await fastify.inject({ method: "GET", url: "/api/health", headers: { host: "evil.example:5174" } });
  assert.equal(res.statusCode, 403);
  assert.equal(res.json().root, undefined);
});

test("local Host headers are accepted: direct, through the Vite proxy, and in-process", async () => {
  for (const host of ["127.0.0.1:5174", "localhost:5174", "127.0.0.1:5173", "localhost:5173"]) {
    const res = await fastify.inject({ method: "GET", url: "/api/health", headers: { host } });
    assert.equal(res.statusCode, 200, host);
  }
});

test("a cross-site Origin is rejected, even on a simple POST", async () => {
  const get = await fastify.inject({
    method: "GET",
    url: "/api/health",
    headers: { host: "localhost:5173", origin: "https://evil.example" },
  });
  assert.equal(get.statusCode, 403);
  const post = await fastify.inject({
    method: "POST",
    url: "/api/files/open",
    headers: { host: "127.0.0.1:5174", origin: "http://evil.example", "content-type": "text/plain" },
    payload: "x",
  });
  assert.equal(post.statusCode, 403);
  const nullOrigin = await fastify.inject({ method: "GET", url: "/api/health", headers: { host: "localhost:5173", origin: "null" } });
  assert.equal(nullOrigin.statusCode, 403);
});

test("the app's own origin is accepted and no CORS headers are sent", async () => {
  for (const origin of ["http://localhost:5173", "http://127.0.0.1:5173"]) {
    const res = await fastify.inject({ method: "GET", url: "/api/health", headers: { host: "localhost:5173", origin } });
    assert.equal(res.statusCode, 200, origin);
    assert.equal(res.headers["access-control-allow-origin"], undefined);
  }
});

test("skill runs always disallow shell and file-writing tools", () => {
  assert.deepEqual(mod.skillDisallowedTools(["Read", "WebFetch"]), ["Bash", "Edit", "Write", "NotebookEdit", "Task", "Agent"]);
  assert.deepEqual(mod.skillDisallowedTools(["Read", "Task", "Agent"]), ["Bash", "Edit", "Write", "NotebookEdit"]);
});
