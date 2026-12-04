import { test } from "node:test";
import assert from "node:assert/strict";

test("isOpportunityDirName filters internal folders", async () => {
  const { isOpportunityDirName } = await import("../server/paths?names");
  assert.equal(isOpportunityDirName("acme-sso"), true);
  assert.equal(isOpportunityDirName("_meetings"), false);
  assert.equal(isOpportunityDirName(".git"), false);
  assert.equal(isOpportunityDirName("node_modules"), false);
});

test("WORKSPACE honours LAPIS_WORKSPACE", async () => {
  const prev = process.env.LAPIS_WORKSPACE;
  process.env.LAPIS_WORKSPACE = "/tmp/x";
  const mod = await import("../server/paths?env");
  assert.equal(mod.WORKSPACE, "/tmp/x");
  assert.equal(mod.scriptEnv().LAPIS_WORKSPACE, "/tmp/x");
  assert.equal(mod.scriptEnv().LAPIS_APP_ROOT, mod.APP_ROOT);
  if (prev === undefined) delete process.env.LAPIS_WORKSPACE;
  else process.env.LAPIS_WORKSPACE = prev;
});

test("workspace defaults to ~/Lapis, outside the app folder", async () => {
  const mod = await import("../server/paths?default");
  const r = mod.resolveWorkspace;
  assert.equal(r({}, "/a/app", "/h"), "/h/Lapis");
  assert.equal(r({ LAPIS_WORKSPACE: "/tmp/x" }, "/a/app", "/h"), "/tmp/x");
  assert.equal(mod.SKILLS_DIR, mod.APP_ROOT + "/_skills");
  assert.equal(mod.TEMPLATES_DIR, mod.APP_ROOT + "/_templates");
  assert.equal(mod.BIN_DIR, mod.APP_ROOT + "/_bin");
});

test("workspace never mixes with app files cloned into ~/lapis", async () => {
  const { resolveWorkspace: r } = await import("../server/paths?collide");
  assert.equal(r({}, "/h/lapis", "/h"), "/h/Lapis Workspace");
  assert.equal(r({}, "/h/Lapis/app", "/h"), "/h/Lapis Workspace");
});

test("a relative LAPIS_WORKSPACE resolves from where the user ran the command", async () => {
  const { resolveWorkspace: r } = await import("../server/paths?relative");
  assert.equal(r({ LAPIS_WORKSPACE: "rel", INIT_CWD: "/c" }, "/a", "/h"), "/c/rel");
  assert.equal(r({ LAPIS_WORKSPACE: "rel" }, "/a", "/h"), process.cwd() + "/rel");
});
