import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findBannedTokens } from "./helpers/denylist.ts";

const SKILLS_DIR = fileURLToPath(new URL("../../_skills/", import.meta.url));
const BANNED = /American spelling|airfocus/i;

const skills = fs
  .readdirSync(SKILLS_DIR, { withFileTypes: true })
  .filter((e) => e.isDirectory() && fs.existsSync(path.join(SKILLS_DIR, e.name, "SKILL.md")))
  .map((e) => e.name);

test("skills directory is not empty", () => {
  assert.ok(skills.length >= 13);
});

for (const name of skills) {
  const text = fs.readFileSync(path.join(SKILLS_DIR, name, "SKILL.md"), "utf8");
  test(`${name}: no company-specific content`, () => {
    const m = text.match(BANNED);
    assert.equal(m, null, `banned term "${m?.[0]}" in ${name}`);
    assert.deepEqual(findBannedTokens(text), [], `banned reference in ${name}`);
  });
  test(`${name}: frontmatter name matches folder`, () => {
    const fm = text.match(/^---\n([\s\S]*?)\n---/);
    assert.ok(fm, "frontmatter present");
    const n = fm![1].match(/^name:\s*(.+)$/m);
    assert.equal(n?.[1].trim(), name);
  });
}
