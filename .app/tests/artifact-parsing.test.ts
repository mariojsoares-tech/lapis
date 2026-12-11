import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.LAPIS_WORKSPACE = fs.mkdtempSync(path.join(os.tmpdir(), "lapis-art-"));
const { findArtifactBlock, safeArtifactFilename, resolveReplaceTarget } = await import("../server/index");

test("findArtifactBlock returns the text between the markers", () => {
  const block = findArtifactBlock("hi\n<<<ARTIFACT>>>\nfilename: a\n\nbody\n<<<END_ARTIFACT>>>\nbye");
  assert.equal(block, "\nfilename: a\n\nbody\n");
});

test("findArtifactBlock rejects a missing end marker (cut-off reply) and an empty reply", () => {
  assert.equal(findArtifactBlock("<<<ARTIFACT>>>\nfilename: a\n\nbody"), null);
  assert.equal(findArtifactBlock(""), null);
  assert.equal(findArtifactBlock("no markers here"), null);
});

test("findArtifactBlock ignores an end marker that appears before the start marker", () => {
  const raw = "quoted <<<END_ARTIFACT>>> text\n<<<ARTIFACT>>>\nfilename: ok\n\nbody\n<<<END_ARTIFACT>>>";
  assert.equal(findArtifactBlock(raw), "\nfilename: ok\n\nbody\n");
});

test("safeArtifactFilename strips separators, dots, extensions and unicode tricks", () => {
  for (const evil of ["../../etc/passwd", "..\\..\\x", "a/b/c", "x.md", "naïve‮evil", "a\0b", "   ", "!!!", ""]) {
    const out = safeArtifactFilename(evil);
    assert.match(out, /^[a-z0-9-]+$/, `${JSON.stringify(evil)} -> ${out}`);
    assert.ok(!out.includes(".."));
  }
  assert.equal(safeArtifactFilename(null), "skill-output");
  assert.equal(safeArtifactFilename("Scanner UI Mobile"), "scanner-ui-mobile");
  assert.ok(safeArtifactFilename("a".repeat(500)).length <= 64);
});

test("resolveReplaceTarget stays inside the opportunity folder", () => {
  const dir = path.join(process.env.LAPIS_WORKSPACE!, "opp");
  assert.equal(resolveReplaceTarget(dir, "2026-12-01_card.md"), path.join(dir, "2026-12-01_card.md"));
  for (const evil of ["", "../x.md", "../../x.md", "/etc/passwd", "a/../../x.md", "..\\x.md", "x\0.md", "."]) {
    assert.equal(resolveReplaceTarget(dir, evil), null, JSON.stringify(evil));
  }
});
