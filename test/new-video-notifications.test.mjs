import assert from "node:assert/strict";
import test from "node:test";

import {
  MAX_SEEN_VIDEOS,
  accountFingerprint,
  findNewVideos,
  parseNotificationData,
  rememberVideos,
  toNotices,
} from "../src/notifications/newVideoModel.ts";

const video = (id, extra = {}) => ({
  id,
  title: `Title ${id}`,
  channel: `Channel ${id}`,
  ...extra,
});
const ids = videos => videos.map(({id}) => id);

test("the first check of an account announces nothing", () => {
  assert.deepEqual(findNewVideos(undefined, "me", [video("a")]), []);
  const other = {account: "someone", seen: ["a"]};
  assert.deepEqual(findNewVideos(other, "me", [video("b")]), []);
});

test("finds the videos above the known ones, without shorts and repeats", () => {
  const state = {account: "me", seen: ["b", "a"]};
  const feed = [
    video("d"),
    video("s", {short: true}),
    video("c"),
    video("d"),
    video("b"),
    video("a"),
  ];
  assert.deepEqual(ids(findNewVideos(state, "me", feed)), ["d", "c"]);
});

test("an old video that moves up into the page is not new", () => {
  const state = {account: "me", seen: ["b", "a"]};
  const feed = [video("c"), video("a"), video("old")];
  assert.deepEqual(ids(findNewVideos(state, "me", feed)), ["c"]);
});

test("everything is new when a page holds no known video", () => {
  const state = {account: "me", seen: ["a"]};
  const feed = [video("c"), video("b")];
  assert.deepEqual(ids(findNewVideos(state, "me", feed)), ["c", "b"]);
});

test("remembers a limited number of videos per account", () => {
  const first = rememberVideos(undefined, "me", ["b", "a"]);
  assert.deepEqual(rememberVideos(first, "me", ["c", "b"]).seen, [
    "c",
    "b",
    "a",
  ]);
  assert.deepEqual(rememberVideos(first, "other", ["x"]), {
    account: "other",
    seen: ["x"],
  });
  const many = Array.from({length: MAX_SEEN_VIDEOS + 5}, (_, i) => `v${i}`);
  assert.equal(rememberVideos(first, "me", many).seen.length, MAX_SEEN_VIDEOS);
});

test("the account id changes with the account and channel, not in the clear", () => {
  const id = accountFingerprint("secret-token");
  assert.equal(id, accountFingerprint("secret-token"));
  assert.notEqual(id, accountFingerprint("secret-token", "page"));
  assert.notEqual(id, accountFingerprint("other-token"));
  assert.match(id, /^[0-9a-f]{1,8}$/);
});

test("many videos become one summary with up to three channels", () => {
  assert.deepEqual(
    toNotices([video("a"), video("b"), video("c")]).map(({kind}) => kind),
    ["video", "video", "video"],
  );
  const feed = ["a", "b", "c", "d"].map(id => video(id));
  feed.push(
    video("e", {channel: "Channel a"}),
    video("f", {channel: undefined}),
  );
  assert.deepEqual(toNotices(feed), [
    {
      kind: "summary",
      count: 6,
      channels: ["Channel a", "Channel b", "Channel c"],
    },
  ]);
});

test("reads only its own notification data", () => {
  assert.deepEqual(parseNotificationData({kind: "video", videoId: "abc"}), {
    kind: "video",
    videoId: "abc",
  });
  assert.deepEqual(parseNotificationData({kind: "subscriptions"}), {
    kind: "subscriptions",
  });
  for (const data of [undefined, null, {}, {kind: "video"}, {kind: "x"}]) {
    assert.equal(parseNotificationData(data), undefined);
  }
});
