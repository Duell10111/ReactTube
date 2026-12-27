import assert from "node:assert/strict";
import {test} from "node:test";

import {shareInFlight} from "../src/utils/shareInFlight.ts";

test("simultaneous callers get the value of one run", async () => {
  let runs = 0;
  const shared = shareInFlight(async () => {
    runs += 1;
    const value = `visitor-${runs}`;
    await new Promise(resolve => setTimeout(resolve, 5));
    return value;
  });

  assert.deepEqual(await Promise.all([shared(), shared()]), [
    "visitor-1",
    "visitor-1",
  ]);
  assert.equal(runs, 1);
});

test("a call after the run has settled starts a new one", async () => {
  let runs = 0;
  const shared = shareInFlight(async () => ++runs);

  assert.equal(await shared(), 1);
  assert.equal(await shared(), 2);
});

test("a failure reaches every waiting caller but does not stick", async () => {
  let runs = 0;
  const shared = shareInFlight(async () => {
    runs += 1;
    if (runs === 1) throw new Error("offline");
    return "ok";
  });

  const results = await Promise.allSettled([shared(), shared()]);
  assert.deepEqual(
    results.map(result => result.status),
    ["rejected", "rejected"],
  );
  assert.equal(await shared(), "ok");
  assert.equal(runs, 2);
});
