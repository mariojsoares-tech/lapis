// Hygiene matcher shared by the public-repo gate and a few content tests.
// The employer, product, internal-ID and personal-name terms are stored only as
// SHA-256 hashes of lowercase NFC tokens, so this file itself passes the gate.
import { createHash } from "node:crypto";

export const sha256 = (s: string): string => createHash("sha256").update(s.normalize("NFC")).digest("hex");

export interface HashSets {
  company: ReadonlySet<string>;
  person: ReadonlySet<string>;
}

export const COMPANY_HASHES: ReadonlySet<string> = new Set([
  "a80c01430c4ab0cf06474b83fca8ed622fa8804bde1fe79964850e2f6c2b499f",
  "5af6ab9d69ac8c89b76334070b4b4ac2cdd7d18a9bad304e1d9a61ef7fefca71",
  "f820b284331591f92ededb84a7cb58dcfa5c5de9ae6332e5d5d12c363831f9a5",
  "edd1c153764f6c690e2426b4cc17fc56fc4c79c05061f420dd1c6260aa476dbe",
  "317bc29bdd228d593907a8814d3b3a85c763e048b0f18da284798206bd42839e",
  "44ac131ccc51714ed18eb57aed7c0d59c6e91d429ab72a904a09a2a379fd4c89",
  "fa6cc5160859c6690c7f9121c0b363352f63d5fbbb26edc8913e92d4b1026978",
  "c86371049302a4bf43cca212fab57678de6840cac80a71857bfacc8ec9ffff83",
  "d76b6854dcb2e57e8e2d37fae578c2b7f4f307a51d522a52f4787e27bd1cd6b1",
  "898fa2c627354c20bf3c7a81460fc5be1ec10a085ce90ca61077782c8e908be9",
  "4243b479ae1f345e3b3beff413f628c1c3edf2b54bc75859e736f0254231aafb",
]);

export const PERSON_HASHES: ReadonlySet<string> = new Set([
  "59195c6c541c8307f1da2d1e768d6f2280c984df217ad5f4c64c3542b04111a4",
  "300c9432ea043ca96d3ad7a4a8067f2bbfc2784fb837a3e4c0ee4ffb1b42f4a0",
  "8e3c16abe7053e2a1381676434edbd9dfab74134d23c7e5ea0b568f55ed3a164",
]);

export const DEFAULT_SETS: HashSets = { company: COMPANY_HASHES, person: PERSON_HASHES };

// The only line outside LICENSE where the author's name may appear (hash of the trimmed line).
export const README_CREDIT_LINE_HASH = "4945ace0f9ea226a0c956f8271f21b384ebc2e588d8a8c10a76d1eeb93010531";
export const PERSON_ALLOWED_FILE = "LICENSE";

// Generic vendor patterns that do not identify the employer. Written with a
// group so the source text does not itself match.
export const VENDOR_PATTERNS: readonly RegExp[] = [/git(?:lab)/i, /air(?:focus)\.com\//i, /at(?:lassian)\.net/i];

const RUN = /[\p{L}\p{N}]+/gu;
const HYPHENATED = /[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)+/gu;
const CAMEL = /\p{Lu}+(?!\p{Ll})|\p{Lu}?\p{Ll}+|\p{N}+/gu;

/** Candidate tokens of a text: runs, hyphen-joined runs, and camelCase pieces. Original case kept. */
export function tokenize(text: string): string[] {
  const t = text.normalize("NFC");
  const out: string[] = [];
  for (const run of t.match(RUN) ?? []) {
    out.push(run);
    const parts = run.match(CAMEL) ?? [];
    if (parts.length > 1) {
      out.push(...parts);
      // Adjacent pieces joined, so "FooBarBaz" also yields "FooBar" and "BarBaz".
      for (let i = 0; i < parts.length; i++) {
        for (let j = i + 2; j <= parts.length; j++) if (j - i < parts.length) out.push(parts.slice(i, j).join(""));
      }
    }
  }
  out.push(...(t.match(HYPHENATED) ?? []));
  return out;
}

export interface BannedToken {
  kind: "company" | "person" | "vendor";
  token: string;
}

/** Every banned token in `text`, with the original text found (for failure messages). */
export function findBannedTokens(text: string, sets: HashSets = DEFAULT_SETS): BannedToken[] {
  const hits: BannedToken[] = [];
  for (const token of tokenize(text)) {
    const h = sha256(token.toLowerCase());
    if (sets.company.has(h)) hits.push({ kind: "company", token });
    if (sets.person.has(h)) hits.push({ kind: "person", token });
  }
  if (sets === DEFAULT_SETS) {
    for (const re of VENDOR_PATTERNS) {
      const m = text.match(new RegExp(re.source, "gi"));
      for (const x of m ?? []) hits.push({ kind: "vendor", token: x });
    }
  }
  return hits;
}
