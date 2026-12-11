import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.LAPIS_WORKSPACE = fs.mkdtempSync(path.join(os.tmpdir(), "lapis-routes-"));
const { fastify, registeredRoutes } = await import("../server/index");

await fastify.ready();

const concrete = (url: string) => url.replace(/:[A-Za-z]+/g, "x");

test("the route list is not empty and includes the Claude-spawning routes", () => {
  assert.ok(registeredRoutes.length > 60, `only ${registeredRoutes.length} routes recorded`);
  const urls = registeredRoutes.map((r) => r.url);
  for (const u of ["/api/opportunities/:slug/chat", "/api/files/open", "/api/onboarding/chat"]) {
    assert.ok(urls.includes(u), `${u} is not registered`);
  }
});

// Every route, every method: a foreign Host or a foreign Origin is refused
// before the handler runs, so nothing is written and no Claude run starts.
test("every route refuses a foreign Host, a foreign Origin and a null Origin", async () => {
  const failures: string[] = [];
  for (const { method, url } of registeredRoutes) {
    const target = concrete(url);
    const cases: Record<string, Record<string, string>> = {
      "foreign host": { host: "evil.example:5174" },
      "no host match (rebinding)": { host: "localhost.evil.example" },
      "foreign origin": { host: "localhost:5173", origin: "https://evil.example" },
      "null origin": { host: "localhost:5173", origin: "null" },
      "look-alike origin": { host: "localhost:5173", origin: "http://localhost:5173.evil.example" },
    };
    for (const [label, headers] of Object.entries(cases)) {
      const res = await fastify.inject({
        method: method as "GET",
        url: target,
        headers: { "content-type": "text/plain", ...headers },
        payload: method === "GET" || method === "DELETE" ? undefined : "x",
      });
      if (res.statusCode !== 403) failures.push(`${method} ${url} (${label}) -> ${res.statusCode}`);
    }
  }
  assert.deepEqual(failures, []);
});

test("isAllowedHost and isAllowedOrigin reject missing, empty and look-alike values", async () => {
  const { isAllowedHost, isAllowedOrigin } = await import("../server/index");
  for (const h of [undefined, "", "localhost.evil.example", "evil.example", "127.0.0.1.evil.example:5173", "0.0.0.0:5174"]) {
    assert.equal(isAllowedHost(h), false, String(h));
  }
  for (const h of ["localhost", "localhost:5173", "127.0.0.1:5174", "[::1]:5173"]) {
    assert.equal(isAllowedHost(h), true, h);
  }
  for (const o of ["null", "", "http://localhost", "https://localhost:5173", "http://localhost:5173.evil.example", "http://evil.example"]) {
    assert.equal(isAllowedOrigin(o), false, o);
  }
  assert.equal(isAllowedOrigin(undefined), true);
});

test("/api/files/open refuses paths outside the workspace and non-document files", async () => {
  const ws = process.env.LAPIS_WORKSPACE!;
  fs.writeFileSync(path.join(ws, "run.command"), "#!/bin/sh\necho hi\n");
  const headers = { host: "localhost:5173", "content-type": "application/json" };
  for (const p of ["../outside", "/etc/passwd", "run.command"]) {
    const res = await fastify.inject({ method: "POST", url: "/api/files/open", headers, payload: JSON.stringify({ path: p }) });
    assert.ok(res.statusCode === 400 || res.statusCode === 404, `${p} -> ${res.statusCode}`);
  }
});
