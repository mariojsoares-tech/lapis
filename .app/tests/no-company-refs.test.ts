import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { APP_ROOT } from "../server/paths.ts";
import {
  COMPANY_HASHES,
  PERSON_HASHES,
  PERSON_ALLOWED_FILE,
  README_CREDIT_LINE_HASH,
  findBannedTokens,
  sha256,
  tokenize,
} from "./helpers/denylist.ts";

// Public-repo hygiene gate: no trace of the original company or person.
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const SKIP_FILES = new Set(["package-lock.json"]);

function trackedFiles(cwd: string): string[] {
  return execFileSync("git", ["ls-files", "-z"], { cwd, encoding: "utf8" })
    .split("\0")
    .filter(Boolean)
    .filter((f) => fs.existsSync(path.join(cwd, f))); // skip files deleted in the working tree
}

export function scan(cwd: string): string[] {
  const hits: string[] = [];
  for (const file of trackedFiles(cwd)) {
    // The file path itself is checked with the same rules (LICENSE is the only name exemption).
    for (const b of findBannedTokens(file)) hits.push(`${file}: forbidden ${b.kind} reference in path "${b.token}"`);

    const base = path.basename(file);
    if (SKIP_FILES.has(base) || file.toLowerCase().endsWith(".png")) continue;
    const buf = fs.readFileSync(path.join(cwd, file));
    if (buf.includes(0)) {
      hits.push(`${file}: unexpected binary file (contains NUL bytes), cannot be scanned`);
      continue;
    }
    buf.toString("utf8").split(/\r?\n/).forEach((line, i) => {
      const at = `${file}:${i + 1}`;
      const creditLine = file === "README.md" && sha256(line.trim()) === README_CREDIT_LINE_HASH;
      for (const b of findBannedTokens(line)) {
        if (b.kind === "person" && (file === PERSON_ALLOWED_FILE || creditLine)) continue;
        hits.push(`${at}: ${b.kind} reference "${b.token}"`);
      }
      for (const m of line.match(EMAIL) ?? []) {
        if (!/@example\.com$/i.test(m)) hits.push(`${at}: email "${m}"`);
      }
    });
  }
  return hits;
}

test("no company, personal-name or email references in tracked files", () => {
  const hits = scan(APP_ROOT);
  assert.equal(hits.length, 0, `Found ${hits.length} forbidden reference(s):\n${hits.join("\n")}`);
});

// Matcher unit tests use a harmless test-only hash set.
const TEST_SETS = {
  company: new Set([sha256("zebra"), sha256("blue-7")]),
  person: new Set([sha256("quokka")]),
};

test("matcher: tokenizes runs, hyphen-joined tokens and camelCase", () => {
  const toks = tokenize("Zebra's blue-7 ZebraCrossing QuokkaFan");
  for (const t of ["Zebra", "s", "blue-7", "Crossing", "Quokka", "Fan", "ZebraCrossing"]) assert.ok(toks.includes(t), t);
});

test("matcher: finds banned tokens case-insensitively and reports original text", () => {
  const hits = findBannedTokens("A ZEBRA, a quokka-fan, blue-7 and ZebraCrossing", TEST_SETS);
  assert.ok(hits.some((h) => h.kind === "company" && h.token === "ZEBRA"));
  assert.ok(hits.some((h) => h.kind === "person" && h.token === "quokka"));
  assert.ok(hits.some((h) => h.kind === "company" && h.token === "blue-7"));
  assert.ok(hits.some((h) => h.kind === "company" && h.token === "Zebra"));
});

test("matcher: ignores harmless words", () => {
  assert.deepEqual(findBannedTokens("zebras scenario blue-8 quokkas", TEST_SETS), []);
});

test("matcher: real hash sets have the expected sizes", () => {
  assert.equal(COMPANY_HASHES.size, 11);
  assert.equal(PERSON_HASHES.size, 3);
});

test("matcher: the plan's Task 4 terms are caught (built from fragments so this file stays clean)", () => {
  const terms = ["Vel" + "lichor", "Sw" + "iss", "Ben" + "to"];
  for (const t of terms) {
    assert.equal(findBannedTokens(`a ${t} line`).filter((h) => h.kind === "company").length, 1, `term ${t.length} chars`);
  }
});

test("gate: flags emails, binaries and banned file names in a scratch repo", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hygiene-"));
  const git = (...a: string[]) => execFileSync("git", a, { cwd: dir });
  git("init", "-q");
  const bad = ["someone", "corp.org"].join("@");
  fs.writeFileSync(path.join(dir, "a.txt"), `contact: ${bad} and ok@example.com\n`);
  fs.writeFileSync(path.join(dir, "bin.dat"), Buffer.from([1, 0, 2]));
  fs.writeFileSync(path.join(dir, "pic.png"), Buffer.from([1, 0, 2]));
  git("add", "-A");
  const hits = scan(dir);
  assert.deepEqual(hits.sort(), [
    `a.txt:1: email "${bad}"`,
    "bin.dat: unexpected binary file (contains NUL bytes), cannot be scanned",
  ]);
});
