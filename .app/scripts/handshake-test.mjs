#!/usr/bin/env node
// Handshake test: UI write -> _config.yml -> freshly invoked skill read.
//
// Phase 2 version: exercises the real opportunity-create endpoint, then
// switches between two opportunities and confirms a separately spawned
// process reads the latest active_opportunity from disk. Cleans up the
// folders it created (only those, never anything else).
//
// The server must already be running (npm start). Exits non-zero on any
// mismatch, zero on success.

import fs from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";

if (!process.env.LAPIS_WORKSPACE) {
  console.error("LAPIS_WORKSPACE is required: set it to the workspace folder the server is using.");
  process.exit(1);
}
const WORKSPACE = path.resolve(process.env.LAPIS_WORKSPACE);
const CONFIG_PATH = path.join(WORKSPACE, "_config.yml");
const BASE = process.env.LAPIS_API ?? "http://127.0.0.1:5174";

const RUN_TAG = `handshake-${Date.now()}`;
const NAME_A = `${RUN_TAG}-alpha`;
const NAME_B = `${RUN_TAG}-bravo`;

function parseActive(yamlText) {
  const match = yamlText.match(/^active_opportunity:\s*(.+)$/m);
  if (!match) return null;
  const v = match[1].trim();
  if (v === "null" || v === "~" || v === "") return null;
  return v.replace(/^['"]|['"]$/g, "");
}

async function readActiveFromDisk() {
  const raw = await fs.readFile(CONFIG_PATH, "utf8");
  return parseActive(raw);
}

async function postJson(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`POST ${url} failed: ${res.status} ${await res.text()}`);
  }
  return await res.json();
}

async function setActive(slug) {
  return postJson(`${BASE}/api/config/active`, { slug });
}

async function createOpportunity(name) {
  return postJson(`${BASE}/api/opportunities`, {
    name,
    product: "Passwords",
    roadmap_url: "https://roadmap.example.com/handshake-test",
    problem_statement: "Handshake test.",
  });
}

function assertEqual(label, got, expected) {
  if (got !== expected) {
    console.error(`FAIL ${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(got)}`);
    process.exitCode = 1;
    return false;
  }
  console.log(`ok   ${label}: ${JSON.stringify(got)}`);
  return true;
}

async function rmIfMine(slug) {
  if (!slug || !slug.startsWith("handshake-")) return;
  const dir = path.join(WORKSPACE, slug);
  await fs.rm(dir, { recursive: true, force: true });
}

async function main() {
  console.log(`handshake-test: workspace=${WORKSPACE}`);
  console.log(`handshake-test: api=${BASE}`);
  console.log(`handshake-test: tag=${RUN_TAG}`);

  let original;
  let slugA;
  let slugB;
  try {
    // A fresh workspace has no _config.yml yet; the server creates it on first read.
    await fetch(`${BASE}/api/config`);
    original = await readActiveFromDisk();
  } catch (err) {
    console.error(`cannot read ${CONFIG_PATH}: ${err.message}`);
    process.exit(2);
  }

  try {
    ({ slug: slugA } = await createOpportunity(NAME_A));
    ({ slug: slugB } = await createOpportunity(NAME_B));
    console.log(`created: ${slugA}, ${slugB}`);

    // Creation auto-selects the latest. After B was created, active should be B.
    assertEqual("create selects latest", await readActiveFromDisk(), slugB);

    await setActive(slugA);
    assertEqual("ui writes A", await readActiveFromDisk(), slugA);

    await setActive(slugB);
    assertEqual("ui writes B", await readActiveFromDisk(), slugB);

    // Simulate a fresh skill invocation: spawn a new node process that
    // reads _config.yml from disk and prints active_opportunity.
    const reader = `
      import fs from "node:fs/promises";
      const raw = await fs.readFile(${JSON.stringify(CONFIG_PATH)}, "utf8");
      const m = raw.match(/^active_opportunity:\\s*(.+)$/m);
      const v = m ? m[1].trim().replace(/^['\"]|['\"]$/g, "") : "";
      process.stdout.write(v);
    `;
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", reader], {
      encoding: "utf8",
    });
    if (result.status !== 0) {
      console.error("subprocess failed:", result.stderr);
      process.exitCode = 1;
    } else {
      assertEqual("subprocess sees B", result.stdout.trim(), slugB);
    }
  } finally {
    // Restore the original active_opportunity through the API.
    try {
      await setActive(original);
      console.log(`restored active_opportunity to ${JSON.stringify(original)}`);
    } catch (err) {
      console.error(`could not restore active_opportunity (${original}):`, err.message);
      process.exitCode = 1;
    }
    // Clean up the folders this test created.
    await rmIfMine(slugA);
    await rmIfMine(slugB);
  }

  if (process.exitCode) {
    console.error("handshake-test: FAILED");
  } else {
    console.log("handshake-test: PASSED");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
