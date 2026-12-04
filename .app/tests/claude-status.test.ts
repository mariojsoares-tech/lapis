import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { checkClaudeStatus, isAuthFailure, type Runner } from "../server/claude-status";

test("ENOENT means not installed, with a not found error", async () => {
  const run: Runner = async () => ({
    code: null,
    stdout: "",
    stderr: "",
    spawnError: Object.assign(new Error("spawn claude ENOENT"), { code: "ENOENT" }) as NodeJS.ErrnoException,
  });
  const s = await checkClaudeStatus(run);
  assert.equal(s.installed, false);
  assert.equal(s.authenticated, null);
  assert.match(s.error ?? "", /not found/i);
});

test("installed and signed in", async () => {
  const run: Runner = async (args) =>
    args[0] === "--version"
      ? { code: 0, stdout: "1.2.3 (Claude Code)\n", stderr: "" }
      : { code: 0, stdout: "OK\n", stderr: "" };
  const s = await checkClaudeStatus(run);
  assert.equal(s.installed, true);
  assert.equal(s.authenticated, true);
  assert.equal(s.version, "1.2.3 (Claude Code)");
  assert.equal(s.error, null);
});

test("signed out is detected from stderr", async () => {
  const run: Runner = async (args) =>
    args[0] === "--version"
      ? { code: 0, stdout: "1.2.3\n", stderr: "" }
      : { code: 1, stdout: "", stderr: "Please run /login" };
  const s = await checkClaudeStatus(run);
  assert.equal(s.installed, true);
  assert.equal(s.authenticated, false);
});

test("auth: false skips the auth check", async () => {
  const calls: string[][] = [];
  const run: Runner = async (args) => {
    calls.push(args);
    return { code: 0, stdout: "1.0.0\n", stderr: "" };
  };
  const s = await checkClaudeStatus(run, { auth: false });
  assert.equal(s.authenticated, null);
  assert.equal(calls.length, 1);
});

test("isAuthFailure", () => {
  assert.equal(isAuthFailure("API Error: 401"), true);
  assert.equal(isAuthFailure("all good"), false);
});

test("GET /api/claude-status survives a missing claude binary", async () => {
  process.env.LAPIS_WORKSPACE = fs.mkdtempSync(path.join(os.tmpdir(), "lapis-cs-"));
  process.env.CLAUDE_BIN = "/nonexistent/claude-bin";
  const { fastify } = await import("../server/index");
  const res = await fastify.inject({ method: "GET", url: "/api/claude-status?refresh=1" });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.installed, false);
  assert.match(body.error, /not found/i);
  await fastify.close();
});
