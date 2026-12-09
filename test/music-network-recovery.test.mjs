import assert from "node:assert/strict";
import test from "node:test";

import {NetworkRecovery} from "../src/utils/music/NetworkRecovery.ts";

function manualClock() {
  const timers = new Map();
  let next = 0;
  return {
    setTimer: (callback, delay) => {
      const id = ++next;
      timers.set(id, {callback, delay});
      return id;
    },
    clearTimer: id => timers.delete(id),
    delays: () => [...timers.values()].map(timer => timer.delay),
    fire: () => {
      const entries = [...timers];
      timers.clear();
      for (const [, timer] of entries) timer.callback();
    },
  };
}

function recovery(options = {}) {
  const clock = manualClock();
  const guard = new NetworkRecovery({
    delayMs: attempt => 1_000 * (attempt + 1),
    clock,
    ...options,
  });
  return {guard, clock};
}

test("an action scheduled while offline waits for the reconnect", () => {
  const {guard, clock} = recovery();
  let runs = 0;
  guard.setNetworkDown(true);
  guard.schedule(() => runs++);
  assert.deepEqual(clock.delays(), []);
  assert.equal(guard.waiting, true);

  guard.setNetworkDown(false);
  assert.deepEqual(clock.delays(), [1_000]);
  clock.fire();
  assert.equal(runs, 1);
  assert.equal(guard.waiting, false);
});

test("losing the connection again stops a pending retry", () => {
  const {guard, clock} = recovery();
  let runs = 0;
  guard.schedule(() => runs++);
  guard.setNetworkDown(true);
  assert.deepEqual(clock.delays(), []);
  clock.fire();
  assert.equal(runs, 0);
});

test("retries while online back off and stop after the budget", () => {
  const {guard, clock} = recovery({maxAttempts: 2});
  let runs = 0;
  const fail = () => {
    runs++;
    guard.schedule(fail);
  };
  guard.schedule(fail);
  assert.deepEqual(clock.delays(), [1_000]);
  clock.fire();
  assert.deepEqual(clock.delays(), [2_000]);
  clock.fire();
  assert.deepEqual(clock.delays(), []);
  assert.equal(runs, 2);
  // The action stays for an explicit retry.
  assert.equal(guard.waiting, true);
});

test("a reconnect grants a fresh budget", () => {
  const {guard, clock} = recovery({maxAttempts: 1});
  const fail = () => guard.schedule(fail);
  guard.schedule(fail);
  clock.fire();
  assert.deepEqual(clock.delays(), []);

  guard.setNetworkDown(true);
  guard.setNetworkDown(false);
  assert.deepEqual(clock.delays(), [1_000]);
});

test("runNow runs the waiting action immediately", () => {
  const {guard, clock} = recovery();
  let runs = 0;
  guard.setNetworkDown(true);
  guard.schedule(() => runs++);
  assert.equal(guard.runNow(), true);
  assert.equal(runs, 1);
  assert.equal(guard.runNow(), false);
  assert.deepEqual(clock.delays(), []);
});

test("cancel drops the action", () => {
  const {guard, clock} = recovery();
  let runs = 0;
  guard.schedule(() => runs++);
  guard.cancel();
  clock.fire();
  assert.equal(runs, 0);
  assert.equal(guard.waiting, false);
});
