import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  applyOnboardingFiles,
  parseContextFileBlocks,
  stripContextFileBlocks,
  visibleOnboardingText,
} from "../server/context";

const YML = `pm_name: Ada
company_name: Acme
products: [Web, Mobile]
spelling: en-US
segments: [SMB, Enterprise]
integrations: {}
`;

const block = (name: string, body: string) => `<<<CONTEXT_FILE name="${name}">>>\n${body}\n<<<END_CONTEXT_FILE>>>`;

const FOUR = [
  "Here is everything.",
  block("lapis.yml", YML),
  block("about-me.md", "# About me\n\nAda, senior PM."),
  block("company.md", "# Company\n\nAcme makes widgets."),
  block("voice.md", "# Voice\n\nPlain and direct."),
  "You're set up. Opening Lapis…",
].join("\n\n");

function tmpWorkspace(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "lapis-onb-"));
}

test("parseContextFileBlocks: four valid blocks", () => {
  const { blocks, rejected } = parseContextFileBlocks(FOUR);
  assert.equal(blocks.length, 4);
  assert.deepEqual(rejected, []);
  assert.deepEqual(
    blocks.map((b) => b.name),
    ["lapis.yml", "about-me.md", "company.md", "voice.md"],
  );
  assert.equal(blocks[0].body, YML.trimEnd());
  assert.equal(blocks[1].body, "# About me\n\nAda, senior PM.");
});

test("parseContextFileBlocks: names outside the allowlist are rejected", () => {
  const text = [
    block("../evil.md", "x"),
    block("_context/voice.md", "x"),
    block("notes.md", "x"),
    block("voice.md", "ok"),
  ].join("\n");
  const { blocks, rejected } = parseContextFileBlocks(text);
  assert.deepEqual(rejected, ["../evil.md", "_context/voice.md", "notes.md"]);
  assert.deepEqual(
    blocks.map((b) => b.name),
    ["voice.md"],
  );
});

test("parseContextFileBlocks: no blocks in plain text", () => {
  assert.deepEqual(parseContextFileBlocks("What is your name?"), { blocks: [], rejected: [] });
});

test("stripContextFileBlocks removes blocks and keeps the prose", () => {
  const out = stripContextFileBlocks(FOUR);
  assert.ok(!out.includes("<<<"));
  assert.ok(out.startsWith("Here is everything."));
  assert.ok(out.endsWith("You're set up. Opening Lapis…"));
});

test("stripContextFileBlocks puts the replacement where the blocks were", () => {
  const out = stripContextFileBlocks(FOUR, "Saved your context files.");
  assert.equal(out, "Here is everything.\n\nSaved your context files.\n\nYou're set up. Opening Lapis…");
});

test("visibleOnboardingText hides an unfinished block and a partial marker", () => {
  assert.equal(visibleOnboardingText("Hello <<<CONTEXT_FILE name=\"voice.md\">>>\nhalf"), "Hello ");
  assert.equal(visibleOnboardingText("Hello <<<CONT"), "Hello ");
  assert.equal(visibleOnboardingText("Hello <"), "Hello ");
  assert.equal(visibleOnboardingText("Hello"), "Hello");
});

test("applyOnboardingFiles: invalid lapis.yml writes nothing", async () => {
  const ws = tmpWorkspace();
  const res = await applyOnboardingFiles(ws, [
    { name: "lapis.yml", body: 'pm_name: Ada\nproducts: "Web"\n' },
    { name: "voice.md", body: "# Voice\n\nPlain." },
  ]);
  assert.deepEqual(res.written, []);
  assert.ok(res.errors.length > 0);
  assert.match(res.errors.join(" "), /products/);
  assert.equal(fs.existsSync(path.join(ws, "_context", "voice.md")), false);
  assert.equal(fs.existsSync(path.join(ws, "_context", "lapis.yml")), false);
  assert.equal(fs.existsSync(path.join(ws, "_config.yml")), false);
});

test("applyOnboardingFiles: four valid files are written and _config.yml created", async () => {
  const ws = tmpWorkspace();
  const { blocks } = parseContextFileBlocks(FOUR);
  const res = await applyOnboardingFiles(ws, blocks);
  assert.deepEqual(res.errors, []);
  assert.deepEqual(res.written.sort(), ["about-me.md", "company.md", "lapis.yml", "voice.md"]);
  for (const f of ["lapis.yml", "about-me.md", "company.md", "voice.md"]) {
    assert.ok(fs.existsSync(path.join(ws, "_context", f)), f);
  }
  assert.ok(fs.existsSync(path.join(ws, "_config.yml")));
  assert.match(fs.readFileSync(path.join(ws, "_context", "lapis.yml"), "utf8"), /pm_name: Ada/);
});

test("applyOnboardingFiles: redo replaces files and leaves _data alone", async () => {
  const ws = tmpWorkspace();
  await applyOnboardingFiles(ws, parseContextFileBlocks(FOUR).blocks);
  const dataFile = path.join(ws, "_data", "competitor-watch", "cx.json");
  fs.mkdirSync(path.dirname(dataFile), { recursive: true });
  fs.writeFileSync(dataFile, '{"events":[1]}');
  fs.writeFileSync(path.join(ws, "_config.yml"), "active_opportunity: keep-me\n");

  const redo = FOUR.replace("pm_name: Ada", "pm_name: Grace").replace("Plain and direct.", "Warm.");
  const res = await applyOnboardingFiles(ws, parseContextFileBlocks(redo).blocks);
  assert.deepEqual(res.errors, []);
  assert.match(fs.readFileSync(path.join(ws, "_context", "lapis.yml"), "utf8"), /pm_name: Grace/);
  assert.match(fs.readFileSync(path.join(ws, "_context", "voice.md"), "utf8"), /Warm\./);
  assert.equal(fs.readFileSync(dataFile, "utf8"), '{"events":[1]}');
  assert.equal(fs.readFileSync(path.join(ws, "_config.yml"), "utf8"), "active_opportunity: keep-me\n");
});

test("applyOnboardingFiles: lapis.yml is required on first run", async () => {
  const ws = tmpWorkspace();
  const res = await applyOnboardingFiles(ws, [{ name: "voice.md", body: "Plain." }]);
  assert.deepEqual(res.written, []);
  assert.match(res.errors.join(" "), /lapis\.yml/);
  assert.equal(fs.existsSync(path.join(ws, "_context", "voice.md")), false);
});

test("applyOnboardingFiles: a name outside the allowlist writes nothing", async () => {
  const ws = tmpWorkspace();
  const res = await applyOnboardingFiles(ws, [
    { name: "lapis.yml", body: YML },
    { name: "../evil.md", body: "x" },
  ]);
  assert.deepEqual(res.written, []);
  assert.ok(res.errors.length > 0);
  assert.equal(fs.existsSync(path.join(ws, "_context", "lapis.yml")), false);
  assert.equal(fs.existsSync(path.join(ws, "evil.md")), false);
});

test("applyOnboardingFiles: lapis.yml is written last, so a failed write leaves it absent", async () => {
  const ws = tmpWorkspace();
  // A directory where voice.md should go makes that write fail.
  fs.mkdirSync(path.join(ws, "_context", "voice.md"), { recursive: true });
  const res = await applyOnboardingFiles(ws, parseContextFileBlocks(FOUR).blocks);
  assert.ok(res.errors.length > 0);
  assert.match(res.errors.join(" "), /voice\.md/);
  assert.equal(res.written.includes("lapis.yml"), false);
  assert.equal(fs.existsSync(path.join(ws, "_context", "lapis.yml")), false);
});

// Server routes, with a broken lapis.yml on disk and a fake Claude CLI that
// always emits an invalid lapis.yml block followed by the closing line.
const serverWs = tmpWorkspace();
fs.mkdirSync(path.join(serverWs, "_context"), { recursive: true });
fs.writeFileSync(path.join(serverWs, "_context", "lapis.yml"), "pm_name: [unclosed\n");
const fakeBin = path.join(tmpWorkspace(), "claude");
const fakeText = JSON.stringify(
  'Saving now.\n\n<<<CONTEXT_FILE name="lapis.yml">>>\npm_name: Ada\nproducts: "Web"\n<<<END_CONTEXT_FILE>>>\n\nYou\'re set up. Opening Lapis…',
);
fs.writeFileSync(
  fakeBin,
  `#!/bin/sh
echo '{"type":"system","subtype":"init","model":"fake","mcp_servers":[]}'
cat <<'JSON'
{"type":"assistant","message":{"content":[{"type":"text","text":${fakeText}}]}}
JSON
echo '{"type":"result","subtype":"success","is_error":false,"result":"ok"}'
`,
  { mode: 0o755 },
);

async function server() {
  process.env.LAPIS_WORKSPACE = serverWs;
  process.env.CLAUDE_BIN = fakeBin;
  return (await import("../server/index")).fastify;
}

test("GET /api/context/status: a broken lapis.yml exists but is not configured", async () => {
  const fastify = await server();
  const body = (await fastify.inject({ method: "GET", url: "/api/context/status" })).json();
  assert.equal(body.exists, true);
  assert.equal(body.configured, false);
  assert.ok(body.errors.length > 0);
});

test("POST /api/onboarding/chat: a failed save drops the closing line and retries once", async () => {
  const fastify = await server();
  const res = await fastify.inject({ method: "POST", url: "/api/onboarding/chat", payload: { message: "yes" } });
  const events = res.payload
    .split("\n\n")
    .filter((l) => l.startsWith("data: "))
    .map((l) => JSON.parse(l.slice(6)));
  const notices = events.filter((e) => e.type === "text").map((e) => e.text);
  assert.equal(notices.length, 2);
  assert.match(notices[0], /Let me fix it/);
  assert.doesNotMatch(notices[1], /Let me fix it/);
  assert.equal(events.some((e) => e.type === "onboarding-complete"), false);
  assert.equal(events.at(-1).type, "done");

  const history = fs
    .readFileSync(path.join(serverWs, "_context", "_onboarding-chat.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
  assert.equal(history.length, 3); // the PM's yes, then two failed attempts
  for (const t of history.slice(1)) {
    assert.doesNotMatch(t.content, /set up\. Opening Lapis/);
    assert.doesNotMatch(t.content, /CONTEXT_FILE/);
    assert.match(t.content, /^Saving now\.\n\nI couldn't save that: products must be a list of strings/);
  }
  assert.equal(fs.readFileSync(path.join(serverWs, "_context", "lapis.yml"), "utf8"), "pm_name: [unclosed\n");
});
