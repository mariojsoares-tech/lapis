import { test } from "node:test";
import assert from "node:assert/strict";
import { heavyCommandOf, heavyCommandWarning } from "../src/commands";

test("heavy commands are recognized only at the start of a message", () => {
  assert.equal(heavyCommandOf("/llm-council Should we ship this?"), "llm-council");
  assert.equal(heavyCommandOf("  /business-case"), "business-case");
  assert.equal(heavyCommandOf("please run /llm-council"), null);
  assert.equal(heavyCommandOf("/llm-councilx"), null);
  assert.equal(heavyCommandOf("/measure plan"), null);
  assert.equal(heavyCommandOf("hello"), null);
});

test("the warning names the command and the cost", () => {
  assert.match(heavyCommandWarning("llm-council"), /^\/llm-council .*Claude plan/);
  assert.match(heavyCommandWarning("business-case"), /^\/business-case .*Claude plan/);
});
