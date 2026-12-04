import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.LAPIS_WORKSPACE = fs.mkdtempSync(path.join(os.tmpdir(), "lapis-models-"));
delete process.env.ANTHROPIC_MODEL;
const { skillModel } = await import("../server/index.ts");
const { parseLapisYml } = await import("../server/context.ts");
const cfg = (yml: string) => parseLapisYml(yml).config;

test("heavy skills use the default model unless models.heavy is set", () => {
  for (const name of ["llm-council", "business-case"]) {
    assert.equal(skillModel(name, cfg("")), "claude-opus-5-5");
    assert.equal(skillModel(name, cfg("models:\n  default: sonnet")), "sonnet");
    assert.equal(skillModel(name, cfg("models:\n  heavy: claude-fable-5-1")), "claude-fable-5-1");
  }
  assert.equal(skillModel("meeting", cfg("models:\n  heavy: x")), "claude-sonnet-5-5");
});

test("a non-string models.heavy is reported", () => {
  assert.equal(parseLapisYml("models:\n  heavy: 3").errors.length, 1);
});
