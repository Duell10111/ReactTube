import assert from "node:assert/strict";
import test from "node:test";

import {
  SLEEP_TIMER_LATE_MS,
  SleepTimer,
  getSleepTimerMinutesLeft,
} from "../src/utils/SleepTimer.ts";

const MINUTE = 60_000;

function setup() {
  let now = 1_000_000;
  let pending;
  const timer = new SleepTimer({
    now: () => now,
    setTimer: (callback, delayMs) => (pending = {callback, delayMs}),
    clearTimer: cleared => {
      if (pending === cleared) {
        pending = undefined;
      }
    },
  });
  let fired = 0;
  timer.onFired(() => fired++);
  return {
    timer,
    fired: () => fired,
    pending: () => pending,
    advance: ms => (now += ms),
    now: () => now,
  };
}

test("fires once when the time is up", () => {
  const {timer, fired, pending, advance} = setup();
  timer.startMinutes(15);
  assert.equal(pending().delayMs, 15 * MINUTE);
  advance(15 * MINUTE);
  pending().callback();
  assert.equal(fired(), 1);
  assert.equal(timer.getState(), undefined);
  timer.check();
  assert.equal(fired(), 1);
});

test("a progress event before the time is up changes nothing", () => {
  const {timer, fired, advance} = setup();
  timer.startMinutes(10);
  const state = timer.getState();
  advance(10 * MINUTE - 1);
  timer.check();
  assert.equal(fired(), 0);
  assert.equal(timer.getState(), state);
});

test("a progress event fires the timer when the clock timer is stopped", () => {
  const {timer, fired, pending, advance} = setup();
  timer.startMinutes(10);
  advance(10 * MINUTE + 500);
  timer.check();
  assert.equal(fired(), 1);
  assert.equal(pending(), undefined);
});

test("a timer that ran out while the app was suspended does not pause", () => {
  const {timer, fired, advance} = setup();
  timer.startMinutes(10);
  advance(10 * MINUTE + SLEEP_TIMER_LATE_MS + 1);
  timer.check();
  assert.equal(fired(), 0);
  assert.equal(timer.getState(), undefined);
});

test("a new choice replaces the running timer", () => {
  const {timer, pending} = setup();
  timer.startMinutes(10);
  const first = pending();
  timer.startMinutes(30);
  assert.notEqual(pending(), first);
  assert.equal(pending().delayMs, 30 * MINUTE);
  timer.startEndOfItem();
  assert.equal(pending(), undefined);
  assert.deepEqual(timer.getState(), {type: "end"});
});

test("the end of an item only counts for that choice, and only once", () => {
  const {timer, fired} = setup();
  assert.equal(timer.consumeEnd(), false);
  timer.startMinutes(10);
  assert.equal(timer.consumeEnd(), false);
  assert.equal(timer.getState().type, "time");
  timer.startEndOfItem();
  assert.equal(timer.consumeEnd(), true);
  assert.equal(timer.consumeEnd(), false);
  // The caller stops itself; the other player has nothing to pause.
  assert.equal(fired(), 0);
});

test("a late event of the native timer does not end another choice", () => {
  const {timer, fired} = setup();
  timer.fire();
  timer.startEndOfItem();
  timer.fire();
  assert.equal(fired(), 0);
  assert.deepEqual(timer.getState(), {type: "end"});
});

test("listeners hear every change until they unsubscribe", () => {
  const {timer} = setup();
  let changes = 0;
  const unsubscribe = timer.subscribe(() => changes++);
  timer.startMinutes(10);
  timer.cancel();
  timer.cancel();
  assert.equal(changes, 2);
  unsubscribe();
  timer.startEndOfItem();
  assert.equal(changes, 2);
});

test("the minutes left round up and never show zero", () => {
  const {timer, now} = setup();
  timer.startMinutes(10);
  const state = timer.getState();
  assert.equal(getSleepTimerMinutesLeft(state, now()), 10);
  assert.equal(getSleepTimerMinutesLeft(state, now() + 1), 10);
  assert.equal(getSleepTimerMinutesLeft(state, now() + MINUTE), 9);
  assert.equal(getSleepTimerMinutesLeft(state, state.endsAt + 5), 1);
  assert.equal(getSleepTimerMinutesLeft({type: "end"}, now()), undefined);
  assert.equal(getSleepTimerMinutesLeft(undefined, now()), undefined);
});
