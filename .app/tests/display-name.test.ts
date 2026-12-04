import { test } from "node:test";
import assert from "node:assert/strict";
import { displayToolName } from "../src/profile";

test("displayToolName: known lowercase names get their brand casing", () => {
  assert.equal(displayToolName("mixpanel"), "Mixpanel");
  assert.equal(displayToolName("productboard"), "Productboard");
  assert.equal(displayToolName("posthog"), "PostHog");
  assert.equal(displayToolName(" github "), "GitHub");
});

test("displayToolName: stored casing is kept; unknown lowercase is title-cased", () => {
  assert.equal(displayToolName("PostHog"), "PostHog");
  assert.equal(displayToolName("ACME Metrics"), "ACME Metrics");
  assert.equal(displayToolName("acme metrics"), "Acme Metrics");
  assert.equal(displayToolName("road-map"), "Road-Map");
});
