import assert from "node:assert/strict";
import test from "node:test";

import {
  buildHistorySections,
  normalizeHistoryQuery,
} from "../src/ui/patterns/historyLayout.ts";

function element(id, overrides = {}) {
  return {
    originalNode: {type: "Video"},
    type: "video",
    id,
    title: `Video ${id}`,
    thumbnailImage: {url: "https://example.test/t.jpg", width: 16, height: 9},
    ...overrides,
  };
}

const reel = (id, overrides = {}) => element(id, {type: "reel", ...overrides});

function day(id, title, elements) {
  return {
    originalNode: {type: "Shelf"},
    id,
    title,
    data: [],
    parsedData: elements,
    loadMore: () => {},
  };
}

const rowShape = section =>
  section.data.map(
    row => `${row.type}:${row.items.map(item => item.id).join(",")}`,
  );

test("gives every run of shorts watched back to back its own row", () => {
  const [today] = buildHistorySections([
    day("today", "Today", [
      element("a"),
      reel("r1"),
      reel("r2"),
      element("b"),
      element("c"),
      reel("r3"),
    ]),
  ]);

  assert.equal(today.title, "Today");
  assert.deepEqual(rowShape(today), [
    "entries:a",
    "reelShelf:r1,r2",
    "entries:b",
    "entries:c",
    "reelShelf:r3",
  ]);
  assert.equal(new Set(today.data.map(row => row.key)).size, 5);
});

test("keeps the runs in place when entries form grid rows", () => {
  const [today] = buildHistorySections(
    [
      day("today", "Today", [
        element("a"),
        element("b"),
        element("c"),
        reel("r1"),
        element("d"),
      ]),
    ],
    {columns: 2},
  );

  assert.deepEqual(rowShape(today), [
    "entries:a,b",
    "entries:c",
    "reelShelf:r1",
    "entries:d",
  ]);
});

test("merges a day that a page boundary split into two shelves", () => {
  const sections = buildHistorySections([
    day("p1", "Today", [element("a")]),
    day("p2", "Today", [element("b")]),
    day("p3", "Friday", [element("c")]),
  ]);

  assert.deepEqual(
    sections.map(section => section.title),
    ["Today", "Friday"],
  );
  assert.deepEqual(rowShape(sections[0]), ["entries:a", "entries:b"]);
  assert.equal(new Set(sections.map(section => section.key)).size, 2);
});

test("filters videos and shows shorts as a grid under the shorts filter", () => {
  const items = [
    day("today", "Today", [element("a"), reel("r1"), reel("r2"), reel("r3")]),
    day("friday", "Friday", [element("b")]),
  ];

  const videos = buildHistorySections(items, {filter: "videos"});
  assert.deepEqual(videos.map(rowShape), [["entries:a"], ["entries:b"]]);

  // A day without shorts disappears instead of leaving an empty title.
  const shorts = buildHistorySections(items, {
    filter: "shorts",
    reelColumns: 2,
  });
  assert.deepEqual(shorts.map(rowShape), [["reelGrid:r1,r2", "reelGrid:r3"]]);
});

test("searches titles and channels, ignoring case and accents", () => {
  const items = [
    day("today", "Today", [
      element("a", {title: "Über den Wolken"}),
      element("b", {author: {id: "c", name: "RTL Sport"}}),
      element("c"),
    ]),
  ];

  const byTitle = buildHistorySections(items, {query: "  uber "});
  assert.deepEqual(byTitle.map(rowShape), [["entries:a"]]);

  const byChannel = buildHistorySections(items, {query: "rtl"});
  assert.deepEqual(byChannel.map(rowShape), [["entries:b"]]);

  assert.deepEqual(buildHistorySections(items, {query: "nothing"}), []);
  assert.equal(normalizeHistoryQuery("ÄÖÜ"), "aou");
});

test("chunks entries into grid rows on wider layouts", () => {
  const [today] = buildHistorySections(
    [day("today", "Today", [element("a"), element("b"), element("c")])],
    {columns: 2},
  );

  assert.deepEqual(rowShape(today), ["entries:a,b", "entries:c"]);
});

test("keeps loose entries in an untitled section", () => {
  const [loose] = buildHistorySections([element("a"), element("b")]);

  assert.equal(loose.title, undefined);
  assert.deepEqual(rowShape(loose), ["entries:a", "entries:b"]);
});
