import assert from "node:assert/strict";
import test from "node:test";

import {
  availableFilterGroups,
  countActiveFilters,
  defaultSearchFilters,
  hasActiveFilters,
  toSearchFilters,
} from "../src/components/search/searchFilterModel.ts";

const select = overrides => ({...defaultSearchFilters, ...overrides});

test("the default selection searches without filters", () => {
  assert.deepEqual(toSearchFilters(defaultSearchFilters), {});
  assert.equal(hasActiveFilters(defaultSearchFilters), false);
});

test("a video selection sends every filter", () => {
  const selection = select({
    type: "video",
    date: "week",
    duration: "long",
    sort: "popularity",
  });

  assert.deepEqual(toSearchFilters(selection), {
    type: "video",
    upload_date: "week",
    duration: "over_twenty_mins",
    prioritize: "popularity",
  });
  assert.equal(countActiveFilters(selection), 3);
});

test("live is sent as a feature instead of a type", () => {
  assert.deepEqual(toSearchFilters(select({type: "live"})), {
    features: ["live"],
  });
});

test("a date plus a duration is limited to videos", () => {
  assert.deepEqual(toSearchFilters(select({date: "today"})), {
    upload_date: "today",
  });
  assert.deepEqual(
    toSearchFilters(select({date: "today", duration: "short"})),
    {type: "video", upload_date: "today", duration: "under_three_mins"},
  );
});

test("filters a type does not support are neither sent nor counted", () => {
  const others = {date: "week", duration: "long", sort: "popularity"};

  assert.deepEqual(toSearchFilters(select({type: "shorts", ...others})), {
    type: "shorts",
  });
  assert.equal(countActiveFilters(select({type: "shorts", ...others})), 0);
  for (const type of ["channel", "playlist"]) {
    assert.deepEqual(toSearchFilters(select({type, ...others})), {
      type,
      prioritize: "popularity",
    });
    assert.deepEqual(availableFilterGroups(type), ["sort"]);
  }
  assert.equal(hasActiveFilters(select({type: "shorts"})), true);
});
