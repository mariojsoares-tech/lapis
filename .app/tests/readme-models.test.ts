import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (file: string) => fs.readFileSync(new URL(file, import.meta.url), "utf8");

// A model ID written in the README must be one the server really uses, so it
// cannot go out of date without this test failing.
test("every model ID in the README is one the server uses", () => {
  const server = read("../server/index.ts");
  for (const id of read("../../README.md").match(/claude-(opus|sonnet|haiku|fable)-[0-9][0-9-]*/g) ?? []) {
    assert.ok(server.includes(`"${id}"`), `README names ${id}, which the server does not use`);
  }
});
