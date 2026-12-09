import assert from "node:assert/strict";
import test from "node:test";

import {
  RequestTimeoutError,
  isNetworkError,
  onRequestSucceeded,
  isOffline,
  retryDelayMs,
  shouldTimeoutRequest,
  withDeadline,
  withRequestTimeout,
} from "../src/utils/network/connectivity.ts";

test("an unknown network state counts as online", () => {
  assert.equal(isOffline(undefined), false);
  assert.equal(isOffline({}), false);
  assert.equal(isOffline({isConnected: true}), false);
});

test("a missing connection or unreachable internet counts as offline", () => {
  assert.equal(isOffline({isConnected: false}), true);
  assert.equal(
    isOffline({isConnected: true, isInternetReachable: false}),
    true,
  );
});

test("connectivity failures are recognised on every platform", () => {
  assert.equal(isNetworkError(new TypeError("Network request failed")), true);
  assert.equal(
    isNetworkError(new Error("The Internet connection appears to be offline.")),
    true,
  );
  assert.equal(
    isNetworkError(
      new Error('Unable to resolve host "www.youtube.com": No address'),
    ),
    true,
  );
  assert.equal(isNetworkError(new RequestTimeoutError("x", 1)), true);
  // youtubei.js on a German iPhone.
  assert.equal(
    isNetworkError(
      new Error(
        "fetch failed: Es besteht anscheinend keine Verbindung zum Internet.",
      ),
    ),
    true,
  );
});

test("a wrapped fetch error is found through its cause", () => {
  const inner = new TypeError("Network request failed");
  const outer = new Error("Failed to load home feed", {cause: inner});
  assert.equal(isNetworkError(outer), true);
});

test("YouTube's own answers are not network errors", () => {
  assert.equal(isNetworkError(new Error("Video unavailable")), false);
  assert.equal(
    isNetworkError(new Error("Automatic playback exhausted")),
    false,
  );
  assert.equal(isNetworkError(undefined), false);
});

test("retry delays grow and stay capped", () => {
  assert.equal(retryDelayMs(0), 2_000);
  assert.equal(retryDelayMs(1), 4_000);
  assert.equal(retryDelayMs(3), 16_000);
  assert.equal(retryDelayMs(10), 30_000);
});

test("only InnerTube API calls get a request budget", () => {
  assert.equal(
    shouldTimeoutRequest("https://www.youtube.com/youtubei/v1/browse"),
    true,
  );
  assert.equal(
    shouldTimeoutRequest("https://www.youtube.com/s/player/abc/base.js"),
    false,
  );
  assert.equal(
    shouldTimeoutRequest(
      "https://rr1---sn-x.googlevideo.com/videoplayback?id=1",
    ),
    false,
  );
});

function manualTimers() {
  const pending = new Map();
  let next = 0;
  return {
    setTimer: (callback, _ms) => {
      const id = ++next;
      pending.set(id, callback);
      return id;
    },
    clearTimer: id => pending.delete(id),
    fireAll: () => {
      for (const [id, callback] of [...pending]) {
        pending.delete(id);
        callback();
      }
    },
    size: () => pending.size,
  };
}

function hangingFetch() {
  return (_input, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () =>
        reject(new Error("Aborted")),
      );
    });
}

test("a hanging API request fails with a timeout error", async () => {
  const timers = manualTimers();
  const fetch = withRequestTimeout(hangingFetch(), {
    timeoutMs: 1_000,
    ...timers,
  });
  const request = fetch("https://www.youtube.com/youtubei/v1/next", {});
  timers.fireAll();
  await assert.rejects(request, RequestTimeoutError);
});

test("a caller's abort stays an abort, not a timeout", async () => {
  const timers = manualTimers();
  const fetch = withRequestTimeout(hangingFetch(), timers);
  const controller = new AbortController();
  const request = fetch("https://www.youtube.com/youtubei/v1/next", {
    signal: controller.signal,
  });
  controller.abort();
  await assert.rejects(
    request,
    error => !(error instanceof RequestTimeoutError),
  );
  assert.equal(timers.size(), 0);
});

test("a finished request clears its timer and keeps the response", async () => {
  const timers = manualTimers();
  const fetch = withRequestTimeout(async () => "ok", timers);
  assert.equal(
    await fetch("https://www.youtube.com/youtubei/v1/browse", {}),
    "ok",
  );
  assert.equal(timers.size(), 0);
});

test("requests outside the API pass through untouched", async () => {
  const timers = manualTimers();
  let seenInit;
  const fetch = withRequestTimeout(async (_input, init) => {
    seenInit = init;
    return "media";
  }, timers);
  const init = {method: "GET"};
  await fetch("https://rr1---sn-x.googlevideo.com/videoplayback", init);
  assert.equal(seenInit, init);
  assert.equal(timers.size(), 0);
});

test("a deadline rejects slow work and passes fast work through", async () => {
  await assert.rejects(
    withDeadline(new Promise(() => {}), 5, "slow"),
    RequestTimeoutError,
  );
  assert.equal(await withDeadline(Promise.resolve(7), 1_000, "fast"), 7);
});

test("an answered request is reported, a failed one is not", async () => {
  let reports = 0;
  const unsubscribe = onRequestSucceeded(() => reports++);
  const timers = manualTimers();
  const ok = withRequestTimeout(async () => "ok", timers);
  await ok("https://www.youtube.com/youtubei/v1/browse", {});
  await ok("https://i.ytimg.com/vi/x/default.jpg", {});
  const failing = withRequestTimeout(async () => {
    throw new TypeError("Network request failed");
  }, timers);
  await assert.rejects(
    failing("https://www.youtube.com/youtubei/v1/browse", {}),
  );
  unsubscribe();
  await ok("https://www.youtube.com/youtubei/v1/browse", {});
  assert.equal(reports, 2);
});
