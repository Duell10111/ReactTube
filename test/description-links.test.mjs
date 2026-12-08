import assert from "node:assert/strict";
import test from "node:test";

import {
  parseStartTime,
  resolveDescriptionLink,
  splitDescriptionLinks,
} from "../src/ui/patterns/descriptionLinks.ts";

test("splits text and links, keeping the text around them", () => {
  assert.deepEqual(
    splitDescriptionLinks("Merch: https://shop.example.com/a?b=1\nMore"),
    [
      {kind: "text", text: "Merch: "},
      {
        kind: "link",
        text: "https://shop.example.com/a?b=1",
        url: "https://shop.example.com/a?b=1",
      },
      {kind: "text", text: "\nMore"},
    ],
  );
});

test("leaves sentence punctuation and unbalanced brackets outside the link", () => {
  const links = splitDescriptionLinks(
    "See https://example.com/x. (also https://en.wikipedia.org/wiki/A_(b)) !",
  ).filter(segment => segment.kind === "link");
  assert.deepEqual(
    links.map(link => link.url),
    ["https://example.com/x", "https://en.wikipedia.org/wiki/A_(b)"],
  );
});

test("adds a scheme to bare www and YouTube addresses only", () => {
  const links = splitDescriptionLinks(
    "www.example.com youtu.be/dQw4w9WgXcQ e.g. v1.2 example.com",
  ).filter(segment => segment.kind === "link");
  assert.deepEqual(
    links.map(link => link.url),
    ["https://www.example.com", "https://youtu.be/dQw4w9WgXcQ"],
  );
});

test("returns the whole text when it contains no link", () => {
  assert.deepEqual(splitDescriptionLinks("Just text."), [
    {kind: "text", text: "Just text."},
  ]);
});

test("reads start times in all YouTube notations", () => {
  assert.equal(parseStartTime("90"), 90);
  assert.equal(parseStartTime("90s"), 90);
  assert.equal(parseStartTime("1h2m3s"), 3723);
  assert.equal(parseStartTime("2m"), 120);
  assert.equal(parseStartTime(null), undefined);
  assert.equal(parseStartTime("abc"), undefined);
});

test("keeps YouTube links in the app", () => {
  assert.deepEqual(
    resolveDescriptionLink("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42"),
    {kind: "video", videoId: "dQw4w9WgXcQ", startSeconds: 42},
  );
  assert.deepEqual(resolveDescriptionLink("https://youtu.be/dQw4w9WgXcQ"), {
    kind: "video",
    videoId: "dQw4w9WgXcQ",
  });
  assert.deepEqual(
    resolveDescriptionLink("https://youtube.com/shorts/dQw4w9WgXcQ"),
    {kind: "video", videoId: "dQw4w9WgXcQ"},
  );
  assert.deepEqual(
    resolveDescriptionLink("https://www.youtube.com/playlist?list=PL123"),
    {kind: "playlist", playlistId: "PL123"},
  );
  assert.deepEqual(
    resolveDescriptionLink(
      "https://www.youtube.com/channel/UCuAXFkgsw1L7xaCfnd5JJOw",
    ),
    {kind: "channel", channelId: "UCuAXFkgsw1L7xaCfnd5JJOw"},
  );
  assert.deepEqual(resolveDescriptionLink("https://www.youtube.com/@handle"), {
    kind: "resolve",
    url: "https://www.youtube.com/@handle",
  });
  assert.deepEqual(resolveDescriptionLink("http://youtube.com/AutoFocus"), {
    kind: "resolve",
    url: "http://youtube.com/AutoFocus",
  });
});

test("opens every other address outside the app", () => {
  for (const url of [
    "https://example.com/watch?v=dQw4w9WgXcQ",
    "https://www.youtube.com/watch?v=short",
    "https://www.youtube.com/feed/trending",
    "https://www.youtube.com/premium",
    "https://www.youtube.com/redirect?q=https%3A%2F%2Fexample.com",
    "not a url",
  ]) {
    assert.deepEqual(resolveDescriptionLink(url), {kind: "external", url});
  }
});

test("turns timestamps into seek segments only when asked for", () => {
  const text = "0:00 Intro\n1:02:03 End";
  assert.deepEqual(splitDescriptionLinks(text), [{kind: "text", text}]);
  assert.deepEqual(splitDescriptionLinks(text, {timestamps: true}), [
    {kind: "timestamp", text: "0:00", seconds: 0},
    {kind: "text", text: " Intro\n"},
    {kind: "timestamp", text: "1:02:03", seconds: 3723},
    {kind: "text", text: " End"},
  ]);
});

test("skips times that are invalid, past the end or part of something else", () => {
  const timestamps = splitDescriptionLinks(
    "12:75 1:60:00 v1.2:30 1:2:3:4 10:00 https://example.com/a?t=1:30 59:59",
    {timestamps: true, maxSeconds: 3000},
  ).filter(segment => segment.kind === "timestamp");
  assert.deepEqual(
    timestamps.map(segment => segment.text),
    ["10:00"],
  );
});

test("turns hashtags into search segments only when asked for", () => {
  const text = "Mehr dazu: #Tech und #größte_Liste!";
  assert.deepEqual(splitDescriptionLinks(text), [{kind: "text", text}]);
  assert.deepEqual(splitDescriptionLinks(text, {hashtags: true}), [
    {kind: "text", text: "Mehr dazu: "},
    {kind: "hashtag", text: "#Tech", tag: "Tech"},
    {kind: "text", text: " und "},
    {kind: "hashtag", text: "#größte_Liste", tag: "größte_Liste"},
    {kind: "text", text: "!"},
  ]);
});

test("leaves numbers, entities, URL fragments and glued words alone", () => {
  const hashtags = splitDescriptionLinks(
    "#1 fan&#39;s C# https://example.com/#anchor word#tag ##double (#ok)",
    {hashtags: true, timestamps: true},
  ).filter(segment => segment.kind === "hashtag");
  assert.deepEqual(
    hashtags.map(segment => segment.tag),
    ["ok"],
  );
});

test("sends YouTube hashtag links to the hashtag search", () => {
  assert.deepEqual(
    resolveDescriptionLink("https://www.youtube.com/hashtag/f%C3%BC%C3%9Fe"),
    {kind: "hashtag", tag: "füße"},
  );
  assert.deepEqual(
    resolveDescriptionLink("https://www.youtube.com/hashtag/%E0%A4%A"),
    {kind: "external", url: "https://www.youtube.com/hashtag/%E0%A4%A"},
  );
});
