import assert from "node:assert/strict";
import test from "node:test";

import {
  getTileResolutionBadge,
  isShortsTile,
  parseTileMetadataLines,
} from "../src/extraction/tileMetadata.ts";

/** A line item that carries text, like an author, a date, or a separator. */
function text(value, accessibilityLabel) {
  return {
    text: {
      text: value,
      accessibility: accessibilityLabel
        ? {accessibility_data: {label: accessibilityLabel}}
        : undefined,
    },
  };
}

/** A count is the only part YouTube gives an accessibility label. */
function count(value, accessibilityLabel) {
  return text(value, accessibilityLabel ?? value);
}

/** A badge ("4K", "CC") is a line item of its own that carries no text. */
function badge(label = "CC") {
  return {text: {text: undefined}, badge: {label}};
}

function lines(...rows) {
  return rows.map(items => ({items}));
}

test("reads author, views, and publish date from a plain tile", () => {
  assert.deepEqual(
    parseTileMetadataLines(
      lines(
        [text("Linus Tech Tips")],
        [count("505K views"), text("•"), text("Streamed 7 months ago")],
      ),
    ),
    {
      author: "Linus Tech Tips",
      count: "505K views",
      published: "Streamed 7 months ago",
    },
  );
});

test("skips badges that shift the metadata parts", () => {
  assert.deepEqual(
    parseTileMetadataLines(
      lines(
        [text("Linus Tech Tips")],
        [badge(), badge(), count("2.9M views"), text("•"), text("2 years ago")],
      ),
    ),
    {
      author: "Linus Tech Tips",
      count: "2.9M views",
      published: "2 years ago",
    },
  );
});

test("keeps the publish date of a tile that shows no view count", () => {
  assert.deepEqual(
    parseTileMetadataLines(
      lines([text("Linus Tech Tips")], [badge(), badge(), text("1 month ago")]),
    ),
    {
      author: "Linus Tech Tips",
      count: undefined,
      published: "1 month ago",
    },
  );
});

test("reads the subscriber count of a channel tile", () => {
  assert.deepEqual(
    parseTileMetadataLines(
      lines([text("@Linus_DE")], [count("383 subscribers")]),
    ),
    {author: "@Linus_DE", count: "383 subscribers", published: undefined},
  );
});

test("reads a count that is not preceded by an author", () => {
  assert.deepEqual(
    parseTileMetadataLines(lines([count("702 views"), text("1 year ago")])),
    {author: undefined, count: "702 views", published: "1 year ago"},
  );
});

test("keeps all parts of a tile that puts them on one line", () => {
  assert.deepEqual(
    parseTileMetadataLines(
      lines([
        text("Linus Tech Tips"),
        text("•"),
        count("1.5M views"),
        text("•"),
        text("8 months ago"),
      ]),
    ),
    {
      author: "Linus Tech Tips",
      count: "1.5M views",
      published: "8 months ago",
    },
  );
});

test("treats a lone part as the author", () => {
  assert.deepEqual(parseTileMetadataLines(lines([text("Linus Tech Tips")])), {
    author: "Linus Tech Tips",
    count: undefined,
    published: undefined,
  });
});

test("returns nothing for a tile without metadata lines", () => {
  assert.deepEqual(parseTileMetadataLines(undefined), {});
  assert.deepEqual(parseTileMetadataLines(lines([badge()])), {});
});

test("reads the resolution badge among the other line items", () => {
  assert.equal(
    getTileResolutionBadge(
      lines(
        [text("Linus Tech Tips")],
        [badge("4K"), badge("CC"), count("2.9M views")],
      ),
    ),
    "4K",
  );
  assert.equal(
    getTileResolutionBadge(lines([text("Linus Tech Tips")], [badge("8K")])),
    "8K",
  );
  assert.equal(
    getTileResolutionBadge(lines([text("Linus Tech Tips")], [badge("CC")])),
    undefined,
  );
  assert.equal(getTileResolutionBadge(undefined), undefined);
});

function timeStatus(text, style = "DEFAULT") {
  return {type: "ThumbnailOverlayTimeStatus", text, style};
}

test("recognizes history shorts that arrive as video tiles", () => {
  // youtubei.js renders the missing duration of a short as "N/A".
  assert.equal(
    isShortsTile("TILE_CONTENT_TYPE_VIDEO", [timeStatus("N/A")]),
    true,
  );
  assert.equal(
    isShortsTile("TILE_CONTENT_TYPE_VIDEO", [timeStatus("", "SHORTS")]),
    true,
  );
  assert.equal(isShortsTile("TILE_CONTENT_TYPE_SHORTS", undefined), true);
});

test("keeps regular, live, and upcoming video tiles as videos", () => {
  assert.equal(
    isShortsTile("TILE_CONTENT_TYPE_VIDEO", [timeStatus("12:34")]),
    false,
  );
  assert.equal(
    isShortsTile("TILE_CONTENT_TYPE_VIDEO", [timeStatus("N/A", "LIVE")]),
    false,
  );
  assert.equal(
    isShortsTile("TILE_CONTENT_TYPE_VIDEO", [timeStatus("N/A", "UPCOMING")]),
    false,
  );
  assert.equal(isShortsTile("TILE_CONTENT_TYPE_VIDEO", []), false);
  assert.equal(
    isShortsTile("TILE_CONTENT_TYPE_CHANNEL", [timeStatus("N/A")]),
    false,
  );
});
