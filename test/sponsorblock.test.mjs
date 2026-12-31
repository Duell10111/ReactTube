import assert from "node:assert/strict";
import test from "node:test";

import {
  activeSponsorBlockCategories,
  findSegmentSkip,
  parseSkipSegments,
  SPONSOR_BLOCK_CATEGORIES,
  sponsorBlockUrl,
  toggleSponsorBlockCategory,
} from "../src/utils/sponsorBlockModel.ts";

const NONE = new Set();

const entry = (UUID, start, end, category = "sponsor") => ({
  UUID,
  segment: [start, end],
  category,
  actionType: "skip",
});

test("only sponsors are skipped until the user chooses otherwise", () => {
  assert.deepEqual(activeSponsorBlockCategories({}), ["sponsor"]);
});

test("turning SponsorBlock off disables every category", () => {
  assert.deepEqual(
    activeSponsorBlockCategories({
      sponsorBlockEnabled: false,
      sponsorBlockCategories: {intro: "auto"},
    }),
    [],
  );
});

test("unknown stored modes fall back to the default", () => {
  assert.deepEqual(
    activeSponsorBlockCategories({
      sponsorBlockCategories: {sponsor: "later", intro: "later"},
    }),
    ["sponsor"],
  );
});

test("toggling a category keeps the other choices", () => {
  const modes = toggleSponsorBlockCategory(
    {sponsorBlockCategories: {intro: "auto"}},
    "sponsor",
  );
  assert.deepEqual(modes, {intro: "auto", sponsor: "off"});
  assert.deepEqual(
    activeSponsorBlockCategories({sponsorBlockCategories: modes}),
    ["intro"],
  );
  assert.equal(
    toggleSponsorBlockCategory({sponsorBlockCategories: modes}, "sponsor")
      .sponsor,
    "auto",
  );
});

test("the request names every category and only skippable segments", () => {
  const {searchParams} = new URL(sponsorBlockUrl("a-b_c"));
  assert.equal(searchParams.get("videoID"), "a-b_c");
  assert.deepEqual(JSON.parse(searchParams.get("categories")), [
    ...SPONSOR_BLOCK_CATEGORIES,
  ]);
  assert.deepEqual(JSON.parse(searchParams.get("actionTypes")), ["skip"]);
});

test("the response is sorted and unusable entries are dropped", () => {
  const segments = parseSkipSegments([
    entry("late", 50, 60),
    entry("early", 5, 10, "intro"),
    entry("unknown", 1, 2, "chapter"),
    entry("empty", 7, 7),
    {...entry("mute", 1, 2), actionType: "mute"},
    {UUID: "broken"},
    null,
  ]);
  assert.deepEqual(
    segments.map(segment => segment.id),
    ["early", "late"],
  );
  assert.deepEqual(parseSkipSegments({error: "nope"}), []);
});

test("a segment is skipped only while playback is inside it", () => {
  const segments = parseSkipSegments([entry("a", 10, 20)]);
  assert.equal(findSegmentSkip(segments, 9.9, 100, NONE), undefined);
  assert.deepEqual(findSegmentSkip(segments, 10, 100, NONE), {
    target: 20,
    category: "sponsor",
    ids: ["a"],
  });
  assert.equal(findSegmentSkip(segments, 20, 100, NONE), undefined);
});

test("overlapping segments become one skip", () => {
  const segments = parseSkipSegments([
    entry("outer", 10, 30, "music_offtopic"),
    entry("inner", 12, 15, "filler"),
    entry("chained", 25, 40),
    entry("separate", 50, 60),
  ]);
  assert.deepEqual(findSegmentSkip(segments, 11, 100, NONE), {
    target: 40,
    category: "music_offtopic",
    ids: ["outer", "inner", "chained"],
  });
});

test("a skipped segment plays after seeking back to it", () => {
  const segments = parseSkipSegments([entry("a", 10, 20), entry("b", 50, 60)]);
  const handled = new Set(["a"]);
  assert.equal(findSegmentSkip(segments, 12, 100, handled), undefined);
  assert.equal(findSegmentSkip(segments, 55, 100, handled)?.target, 60);
});

test("a segment before the current position is still skipped later", () => {
  const segments = parseSkipSegments([entry("a", 10, 20), entry("b", 50, 60)]);
  // Resumed behind "a" and skipped "b", then went back to the start.
  assert.equal(findSegmentSkip(segments, 11, 100, new Set(["b"]))?.target, 20);
});

test("nothing is skipped before the video has loaded and started", () => {
  const segments = parseSkipSegments([entry("a", 0, 20)]);
  assert.equal(findSegmentSkip(segments, 0, 100, NONE), undefined);
  assert.equal(findSegmentSkip(segments, 1, 0, NONE), undefined);
  assert.equal(findSegmentSkip(segments, 0.25, 100, NONE)?.target, 20);
});

test("a skip to the end leaves the player to finish on its own", () => {
  const segments = parseSkipSegments([entry("a", 90, 101, "outro")]);
  assert.equal(findSegmentSkip(segments, 91, 100, NONE)?.target, 99.5);
  assert.equal(findSegmentSkip(segments, 99.7, 100, NONE), undefined);
  assert.equal(findSegmentSkip(segments, 100, 100, NONE), undefined);
});
