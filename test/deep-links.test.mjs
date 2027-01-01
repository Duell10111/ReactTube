import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {URL} from "node:url";
import vm from "node:vm";

import {parseDeepLink} from "../src/navigation/deepLinks.ts";

const videoId = "dQw4w9WgXcQ";
const appLink = shared => `reacttube://open?url=${encodeURIComponent(shared)}`;

test("opens YouTube videos with start time, playlist and shorts", () => {
  assert.deepEqual(parseDeepLink(`https://youtu.be/${videoId}?si=x&t=1m5s`), {
    kind: "video",
    videoId,
    startSeconds: 65,
  });
  assert.deepEqual(
    parseDeepLink(`https://m.youtube.com/watch?v=${videoId}&list=PL1`),
    {kind: "video", videoId, playlistId: "PL1"},
  );
  assert.deepEqual(parseDeepLink(`https://youtube.com/shorts/${videoId}`), {
    kind: "video",
    videoId,
    reel: true,
  });
});

test("opens playlists, channels, handles and searches", () => {
  for (const path of ["playlist?list=PL1", "watch?list=PL1"]) {
    assert.deepEqual(parseDeepLink(`https://www.youtube.com/${path}`), {
      kind: "playlist",
      playlistId: "PL1",
    });
  }
  assert.deepEqual(parseDeepLink("https://www.youtube.com/channel/UC123"), {
    kind: "channel",
    channelId: "UC123",
  });
  assert.deepEqual(parseDeepLink("https://www.youtube.com/@name/videos"), {
    kind: "resolve",
    url: "https://www.youtube.com/@name/videos",
  });
  assert.deepEqual(
    parseDeepLink("https://www.youtube.com/results?search_query=a+b"),
    {kind: "search", query: "a b"},
  );
  assert.deepEqual(parseDeepLink("https://www.youtube.com/hashtag/tech"), {
    kind: "search",
    query: "#tech",
  });
});

test("keeps YouTube Music links on the music surface", () => {
  const music = path => parseDeepLink(`https://music.youtube.com/${path}`);
  assert.deepEqual(music(`watch?v=${videoId}&list=RD1`), {
    kind: "video",
    videoId,
    playlistId: "RD1",
    music: true,
  });
  assert.deepEqual(music("playlist?list=PL1"), {
    kind: "playlist",
    playlistId: "PL1",
    music: true,
  });
  assert.deepEqual(music("browse/VLPL1"), {
    kind: "playlist",
    playlistId: "PL1",
    music: true,
  });
  assert.deepEqual(music("browse/MPREb_1"), {
    kind: "album",
    albumId: "MPREb_1",
  });
  assert.deepEqual(music("channel/UC1"), {
    kind: "channel",
    channelId: "UC1",
    music: true,
  });
  assert.deepEqual(music("search?q=abc"), {
    kind: "search",
    query: "abc",
    music: true,
  });
});

test("unwraps shared links and texts from the app's own scheme", () => {
  const expected = {kind: "video", videoId, startSeconds: 7};
  const link = `https://www.youtube.com/watch?v=${videoId}&t=7`;
  assert.deepEqual(parseDeepLink(appLink(link)), expected);
  assert.deepEqual(
    parseDeepLink(appLink(`C++ & more: https://a.example\n${link}`)),
    expected,
  );
  assert.deepEqual(
    parseDeepLink(`reacttube://www.youtube.com/watch?v=${videoId}&t=7`),
    expected,
  );
});

test("reports app links without a supported YouTube address", () => {
  for (const link of [
    appLink("https://example.com"),
    appLink("just text"),
    "reacttube://open",
    "reacttube://something",
    "https://www.youtube.com/premium",
    "https://www.youtube.com/results",
  ]) {
    assert.deepEqual(parseDeepLink(link), {kind: "unsupported"}, link);
  }
});

test("ignores URLs that are not meant for link handling", () => {
  for (const link of [
    "reacttube://",
    "com.duell10111.reacttube://expo-development-client/?url=x",
    "https://example.com/watch?v=dQw4w9WgXcQ",
    "not a url",
  ]) {
    assert.equal(parseDeepLink(link), undefined, link);
  }
});

test("every address the Android filters claim is one the app understands", () => {
  const {expo} = JSON.parse(
    readFileSync(new URL("../app.json", import.meta.url), "utf8"),
  );
  assert.equal(expo.scheme, "reacttube");
  const samples = {
    "/watch": `/watch?v=${videoId}`,
    "/shorts/": `/shorts/${videoId}`,
    "/live/": `/live/${videoId}`,
    "/embed/": `/embed/${videoId}`,
    "/playlist": "/playlist?list=PL1",
    "/channel/": "/channel/UC1",
    "/@": "/@name",
    "/c/": "/c/name",
    "/user/": "/user/name",
    "/hashtag/": "/hashtag/tag",
    "/results": "/results?search_query=a",
    "/browse/": "/browse/MPREb_1",
    "/search": "/search?q=a",
  };
  for (const {data} of expo.android.intentFilters) {
    const values = key => data.map(entry => entry[key]).filter(Boolean);
    const paths = values("pathPrefix").map(prefix => samples[prefix]);
    for (const host of values("host")) {
      for (const path of paths.length ? paths : [`/${videoId}`]) {
        const kind = parseDeepLink(`https://${host}${path}`)?.kind;
        assert.ok(kind && kind !== "unsupported", `${host}${path}`);
      }
    }
  }
});

test("the Safari extension forwards app pages and leaves the rest alone", () => {
  const script = readFileSync(
    new URL("../targets/safari/assets/content.js", import.meta.url),
    "utf8",
  );
  const visit = address => {
    const {hostname, pathname, href} = new URL(address);
    const location = {hostname, pathname, href};
    vm.runInNewContext(script, {location, encodeURIComponent});
    return location.href === address ? undefined : location.href;
  };

  for (const address of [
    `https://youtu.be/${videoId}?t=7`,
    `https://m.youtube.com/watch?v=${videoId}&t=7`,
    `https://music.youtube.com/watch?v=${videoId}&t=7`,
  ]) {
    assert.deepEqual(parseDeepLink(visit(address)), parseDeepLink(address));
  }
  for (const address of [
    "https://www.youtube.com/",
    "https://www.youtube.com/feed/subscriptions",
    "https://music.youtube.com/",
  ]) {
    assert.equal(visit(address), undefined, address);
  }
});
