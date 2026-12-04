import { test } from "node:test";
import assert from "node:assert/strict";
import { connectorMatchesTool } from "../src/connectors";

test("matches case-insensitively, ignoring punctuation", () => {
  assert.ok(connectorMatchesTool(["claude.ai Mix-panel"], "Mixpanel"));
  assert.ok(connectorMatchesTool(["Amplitude"], "amplitude"));
});

test("no match, empty tool or empty list", () => {
  assert.equal(connectorMatchesTool(["Slack"], "Mixpanel"), false);
  assert.equal(connectorMatchesTool(["Slack"], "  "), false);
  assert.equal(connectorMatchesTool([], "Mixpanel"), false);
});
