import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.LAPIS_WORKSPACE = fs.mkdtempSync(path.join(os.tmpdir(), "lapis-skills-"));
const { loadSkillBody } = await import("../server/index");

test("a skill in the workspace wins over the built-in one", async () => {
  const builtIn = await loadSkillBody("measure");
  assert.ok(builtIn && builtIn.length > 50);
  const dir = path.join(process.env.LAPIS_WORKSPACE!, "_skills", "measure");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "SKILL.md"), "my own version\n");
  assert.equal(await loadSkillBody("measure"), "my own version\n");
  fs.rmSync(dir, { recursive: true });
  assert.equal(await loadSkillBody("measure"), builtIn);
});

test("skill names that are not plain words load nothing", async () => {
  for (const name of ["../x", "a/b", "", "Measure", "..", "m\0"]) {
    assert.equal(await loadSkillBody(name), null, JSON.stringify(name));
  }
  assert.equal(await loadSkillBody("does-not-exist"), null);
});
