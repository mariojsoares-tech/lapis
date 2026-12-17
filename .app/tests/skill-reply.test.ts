// A skill reply that cannot be saved must say why and write no file. Runs the
// real chat route against a fake Claude CLI that answers with a given reply.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ws = fs.mkdtempSync(path.join(os.tmpdir(), "lapis-reply-"));
const binDir = fs.mkdtempSync(path.join(os.tmpdir(), "lapis-reply-bin-"));
const replyFile = path.join(binDir, "reply.jsonl");
const fakeBin = path.join(binDir, "claude");
fs.writeFileSync(fakeBin, `#!/bin/sh\ncat "${replyFile}"\n`, { mode: 0o755 });
process.env.LAPIS_WORKSPACE = ws;
process.env.CLAUDE_BIN = fakeBin;
const { fastify } = await import("../server/index");

let n = 0;
async function run(reply: string, message = "/feedback-reply please answer") {
  const slug = `opp-${++n}`;
  fs.mkdirSync(path.join(ws, slug));
  fs.writeFileSync(
    replyFile,
    JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: reply }] } }) +
      "\n" +
      JSON.stringify({ type: "result", subtype: "success", is_error: false }) +
      "\n",
  );
  const res = await fastify.inject({
    method: "POST",
    url: `/api/opportunities/${slug}/chat`,
    payload: { message },
  });
  const text = res.payload
    .split("\n\n")
    .filter((l) => l.startsWith("data: "))
    .map((l) => JSON.parse(l.slice(6)))
    .filter((e) => e.type === "delta")
    .map((e) => e.text)
    .join("");
  const cards = fs.readdirSync(path.join(ws, slug)).filter((f) => /^\d{4}-.*\.md$/.test(f));
  return { text, cards };
}

test("a complete reply is saved", async () => {
  const r = await run("<<<ARTIFACT>>>\nfilename: ok-reply\ntitle: Ok\n\nBody\n<<<END_ARTIFACT>>>");
  assert.match(r.text, /^Wrote /);
  assert.equal(r.cards.length, 1);
});

test("a cut-off reply says so and keeps the partial text in the chat", async () => {
  const r = await run("<<<ARTIFACT>>>\nfilename: a\n\nHalf a sent");
  assert.match(r.text, /cut off, so nothing was saved\. Run it again/);
  assert.match(r.text, /Half a sent/);
  assert.equal(r.cards.length, 0);
});

test("a reply without the start marker says nothing was saved", async () => {
  const r = await run("filename: a\n\nBody\n<<<END_ARTIFACT>>>");
  assert.match(r.text, /start marker is missing, so nothing was saved/);
  assert.equal(r.cards.length, 0);
});

test("a plain-text answer is shown with a note that nothing was saved", async () => {
  const r = await run("I need the customer's message first.");
  assert.match(r.text, /^I need the customer's message first\./);
  assert.match(r.text, /Nothing was saved/);
  assert.equal(r.cards.length, 0);
});

test("an empty reply says so", async () => {
  const r = await run("");
  assert.match(r.text, /reply was empty, so nothing was saved/);
  assert.equal(r.cards.length, 0);
});

test("an empty block says so", async () => {
  const r = await run("<<<ARTIFACT>>>\nfilename: a\ntitle: A\n\n<<<END_ARTIFACT>>>");
  assert.match(r.text, /document in the reply was empty, so nothing was saved/);
  assert.equal(r.cards.length, 0);
});

test("a missing filename says so and keeps the draft in the chat", async () => {
  const r = await run("<<<ARTIFACT>>>\ntitle: A\n\nThe draft body\n<<<END_ARTIFACT>>>");
  assert.match(r.text, /no file name, so nothing was saved/);
  assert.match(r.text, /The draft body/);
  assert.equal(r.cards.length, 0);
});

test("a cut-off multi-card reply keeps the cards and flags the last one", async () => {
  const r = await run(
    "<<<ARTIFACT>>>\nfilename: one\ntitle: One\n\nBody\n<<<END_ARTIFACT>>>\n<<<ARTIFACT>>>\nfilename: two\ntitle: Two\n\nHalf",
    "/story-writer write the cards",
  );
  assert.equal(r.cards.length, 2);
  assert.match(r.text, /cut off.*check the last card/s);
});
