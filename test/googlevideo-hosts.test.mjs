import assert from "node:assert/strict";
import test from "node:test";

import {
  FAILED_NETWORK_TTL_MS,
  GooglevideoHostHealth,
  googlevideoNetwork,
  hlsManifestNetworkUrls,
  hlsPlaylistUrls,
  isCompleteMediaPlaylist,
  rewriteGooglevideoUrls,
  toFallbackUrl,
} from "../src/utils/network/googlevideoHosts.ts";

const PRIMARY =
  "https://rr1---sn-2oh0j5-5c.googlevideo.com/videoplayback?expire=1&itag=137" +
  "&mn=sn-2oh0j5-5c%2Csn-oj1gi5-5b&fvip=5&sig=signed";
const FALLBACK =
  "https://r5---sn-oj1gi5-5b.googlevideo.com/videoplayback?expire=1&itag=137" +
  "&mn=sn-2oh0j5-5c%2Csn-oj1gi5-5b&fvip=5&sig=signed&fallback_count=1";

/** A probe fetch on which only the given hosts hang, like a dead node. */
function probeFetch(deadHosts, probed = []) {
  return url => {
    probed.push(url);
    return deadHosts.some(host => url.startsWith(`https://${host}/`))
      ? new Promise(() => {})
      : Promise.resolve({status: 204});
  };
}

function connectionError() {
  return Object.assign(new TypeError("Network request failed"), {});
}

test("the network is read from media hosts only", () => {
  assert.equal(googlevideoNetwork(PRIMARY), "sn-2oh0j5-5c");
  assert.equal(googlevideoNetwork(FALLBACK), "sn-oj1gi5-5b");
  assert.equal(
    googlevideoNetwork("https://manifest.googlevideo.com/api/manifest/hls"),
    undefined,
  );
  assert.equal(
    googlevideoNetwork("https://redirector.googlevideo.com/videoplayback"),
    undefined,
  );
  assert.equal(googlevideoNetwork("https://www.youtube.com/"), undefined);
});

test("the fallback URL uses fvip and the second mn network", () => {
  assert.equal(toFallbackUrl(PRIMARY), FALLBACK);
});

test("the fallback URL keeps a SABR path and adds the marker once", () => {
  const sabr =
    "https://rr3---sn-a.googlevideo.com/videoplayback?mn=sn-a,sn-b&fvip=2";
  assert.equal(
    toFallbackUrl(sabr),
    "https://r2---sn-b.googlevideo.com/videoplayback?mn=sn-a,sn-b&fvip=2&fallback_count=1",
  );
  assert.equal(toFallbackUrl(toFallbackUrl(sabr)), undefined);
});

test("no fallback without a second network or a valid fvip", () => {
  assert.equal(
    toFallbackUrl(
      "https://rr1---sn-a.googlevideo.com/videoplayback?mn=sn-a&fvip=1",
    ),
    undefined,
  );
  assert.equal(
    toFallbackUrl(
      "https://rr1---sn-a.googlevideo.com/videoplayback?mn=sn-a,sn-b&fvip=x.y",
    ),
    undefined,
  );
  assert.equal(toFallbackUrl("https://www.youtube.com/watch?v=x"), undefined);
});

test("playlist URLs are rewritten, other lines stay", () => {
  const playlist = [
    "#EXTM3U",
    `#EXT-X-MAP:URI="${PRIMARY}",BYTERANGE="740@0"`,
    "#EXT-X-BYTERANGE:1000@740",
    PRIMARY,
  ].join("\n");
  const rewritten = rewriteGooglevideoUrls(playlist, url => toFallbackUrl(url));
  assert.equal(rewritten.split("\n")[0], "#EXTM3U");
  assert.equal(
    rewritten.split("\n")[1],
    `#EXT-X-MAP:URI="${FALLBACK}",BYTERANGE="740@0"`,
  );
  assert.equal(rewritten.split("\n")[3], FALLBACK);
});

test("an unreachable node is replaced after the probe times out", async () => {
  const probed = [];
  const health = new GooglevideoHostHealth({
    probeTimeoutMs: 20,
    fetch: probeFetch(["rr1---sn-2oh0j5-5c.googlevideo.com"], probed),
  });

  assert.equal(await health.ensureReachableUrl(PRIMARY), FALLBACK);
  // The fallback is only used after it answered its own probe.
  assert.deepEqual(probed, [
    "https://rr1---sn-2oh0j5-5c.googlevideo.com/generate_204",
    "https://r5---sn-oj1gi5-5b.googlevideo.com/generate_204",
  ]);
  // Both answers are remembered: no further probes, and playlists switch too.
  assert.equal(await health.ensureReachableUrl(PRIMARY), FALLBACK);
  assert.equal(health.preferReachableUrl(PRIMARY), FALLBACK);
  assert.equal(probed.length, 2);
});

test("the original stays when the fallback node is unreachable too", async () => {
  const failovers = [];
  const health = new GooglevideoHostHealth({
    probeTimeoutMs: 20,
    fetch: probeFetch([
      "rr1---sn-2oh0j5-5c.googlevideo.com",
      "r5---sn-oj1gi5-5b.googlevideo.com",
    ]),
    onFailover: (from, to, reason) => failovers.push([from, to, reason]),
  });

  assert.equal(await health.ensureReachableUrl(PRIMARY), PRIMARY);
  assert.equal(await health.ensureReachableUrl(PRIMARY), PRIMARY);
  assert.equal(health.preferReachableUrl(PRIMARY), PRIMARY);
  assert.deepEqual(failovers, [
    [
      "rr1---sn-2oh0j5-5c.googlevideo.com",
      "rr1---sn-2oh0j5-5c.googlevideo.com",
      "probe failed; fallback r5---sn-oj1gi5-5b.googlevideo.com unreachable too",
    ],
  ]);
});

test("a reachable node is kept and probed once per network", async () => {
  let probes = 0;
  const health = new GooglevideoHostHealth({
    fetch: async () => {
      probes++;
      return {status: 204};
    },
  });

  const [first, second] = await Promise.all([
    health.ensureReachableUrl(PRIMARY),
    health.ensureReachableUrl(PRIMARY),
  ]);
  assert.equal(first, PRIMARY);
  assert.equal(second, PRIMARY);
  assert.equal(await health.ensureReachableUrl(PRIMARY), PRIMARY);
  assert.equal(probes, 1);
});

test("a failed network is retried after its time runs out", async () => {
  let now = 0;
  const health = new GooglevideoHostHealth({now: () => now});
  health.markNetworkFailed("sn-2oh0j5-5c");
  assert.equal(health.preferReachableUrl(PRIMARY), FALLBACK);
  now = FAILED_NETWORK_TTL_MS + 1;
  assert.equal(health.preferReachableUrl(PRIMARY), PRIMARY);
});

test("the original URL stays when both networks failed", () => {
  const health = new GooglevideoHostHealth();
  health.markNetworkFailed("sn-2oh0j5-5c");
  health.markNetworkFailed("sn-oj1gi5-5b");
  assert.equal(health.preferReachableUrl(PRIMARY), PRIMARY);
});

test("the wrapped fetch retries a connection failure on the fallback", async () => {
  const requested = [];
  const failovers = [];
  const health = new GooglevideoHostHealth({
    fetch: async () => ({status: 204}),
    onFailover: (from, to) => failovers.push([from, to]),
  });
  const wrapped = health.wrapFetch(async (url, init) => {
    requested.push([url, init?.method]);
    if (url.startsWith("https://rr1---sn-2oh0j5-5c.")) throw connectionError();
    return {ok: true, url};
  });

  const response = await wrapped(PRIMARY, {method: "POST"});
  assert.equal(response.url, FALLBACK);
  assert.deepEqual(requested, [
    [PRIMARY, "POST"],
    [FALLBACK, "POST"],
  ]);
  assert.deepEqual(failovers, [
    ["rr1---sn-2oh0j5-5c.googlevideo.com", "r5---sn-oj1gi5-5b.googlevideo.com"],
  ]);

  // The next request goes to the fallback directly.
  requested.length = 0;
  await wrapped(PRIMARY, {method: "POST"});
  assert.deepEqual(requested, [[FALLBACK, "POST"]]);
});

test("the wrapped fetch passes a caller abort through without failover", async () => {
  const controller = new globalThis.AbortController();
  const health = new GooglevideoHostHealth({
    fetch: async () => ({status: 204}),
  });
  let calls = 0;
  const wrapped = health.wrapFetch(async () => {
    calls++;
    controller.abort();
    throw new Error("Aborted");
  });

  await assert.rejects(
    wrapped(PRIMARY, {signal: controller.signal}),
    /Aborted/,
  );
  assert.equal(calls, 1);
  assert.equal(health.isNetworkFailed("sn-2oh0j5-5c"), false);
});

test("other URLs pass the wrapped fetch untouched and unprobed", async () => {
  let probes = 0;
  const health = new GooglevideoHostHealth({
    fetch: async () => {
      probes++;
      return {status: 204};
    },
  });
  const seen = [];
  const wrapped = health.wrapFetch(async url => {
    seen.push(url);
    return {ok: true};
  });
  const api = "https://www.youtube.com/youtubei/v1/player";
  await wrapped(api);
  assert.deepEqual(seen, [api]);
  assert.equal(probes, 0);
});

test("parallel requests on a dead node report the switch once", async () => {
  const failovers = [];
  const health = new GooglevideoHostHealth({
    probeTimeoutMs: 20,
    fetch: probeFetch(["rr1---sn-2oh0j5-5c.googlevideo.com"]),
    onFailover: (from, to, reason) => failovers.push([from, to, reason]),
  });

  const urls = await Promise.all(
    Array.from({length: 8}, () => health.ensureReachableUrl(PRIMARY)),
  );
  assert.ok(urls.every(url => url === FALLBACK));
  assert.deepEqual(failovers, [
    [
      "rr1---sn-2oh0j5-5c.googlevideo.com",
      "r5---sn-oj1gi5-5b.googlevideo.com",
      "probe failed",
    ],
  ]);
});

test("failover marks the node and names the retry URL once", () => {
  const failovers = [];
  const health = new GooglevideoHostHealth({
    onFailover: (from, to, reason) => failovers.push([from, to, reason]),
  });

  assert.equal(
    health.failover(PRIMARY, new Error("Could not connect to the server.")),
    FALLBACK,
  );
  assert.equal(health.isNetworkFailed("sn-2oh0j5-5c"), true);
  assert.deepEqual(failovers, [
    [
      "rr1---sn-2oh0j5-5c.googlevideo.com",
      "r5---sn-oj1gi5-5b.googlevideo.com",
      "Could not connect to the server.",
    ],
  ]);
  // The fallback node failing too leaves nothing to switch to.
  assert.equal(health.failover(FALLBACK), undefined);
  assert.equal(health.failover("https://i.ytimg.com/vi/x/hq.jpg"), undefined);
});

// Shapes of YouTube's own HLS (VISIONOS, 2026-12-21), shortened.
const HLS_SEGMENT =
  "https://rr1---sn-2oh0j5-5c.googlevideo.com/videoplayback/id/6d41/itag/229" +
  "/hls_chunk_host/rr1---sn-2oh0j5-5c.googlevideo.com/mm/31,26" +
  "/mn/sn-2oh0j5-5c,sn-oj1gi5-5b/fvip/5/sig/AE0s%3D/playlist/index.m3u8" +
  "/govp/slices%3D0-36976/gosq/0/file/seg.ts";
const HLS_MASTER_URL =
  "https://manifest.googlevideo.com/api/manifest/hls_variant/expire/1/id/6d41" +
  "/mn/sn-2oh0j5-5c%2Csn-h0jeened/fvip/3/sig/AB/file/index.m3u8";

test("path-style HLS segments move to the fallback node unchanged", () => {
  assert.equal(googlevideoNetwork(HLS_SEGMENT), "sn-2oh0j5-5c");
  assert.equal(
    toFallbackUrl(HLS_SEGMENT),
    HLS_SEGMENT.replace(
      "https://rr1---sn-2oh0j5-5c.googlevideo.com/",
      "https://r5---sn-oj1gi5-5b.googlevideo.com/",
    ),
  );
});

test("a media playlist keeps hls_chunk_host and moves only the segment host", () => {
  const playlist = `#EXTM3U\n#EXTINF:3.9,\n${HLS_SEGMENT}\n#EXT-X-ENDLIST\n`;
  const rewritten = rewriteGooglevideoUrls(playlist, url => toFallbackUrl(url));
  const segment = rewritten.split("\n")[2];
  assert.ok(segment.startsWith("https://r5---sn-oj1gi5-5b.googlevideo.com/"));
  assert.ok(
    segment.includes("/hls_chunk_host/rr1---sn-2oh0j5-5c.googlevideo.com/"),
  );
});

test("the HLS probes target rr1 on the master's networks", () => {
  assert.deepEqual(hlsManifestNetworkUrls(HLS_MASTER_URL), {
    primary: "https://rr1---sn-2oh0j5-5c.googlevideo.com/generate_204",
    fallback: "https://rr1---sn-h0jeened.googlevideo.com/generate_204",
  });
  assert.equal(
    hlsManifestNetworkUrls("https://manifest.googlevideo.com/api/manifest/hls"),
    undefined,
  );
  assert.equal(hlsManifestNetworkUrls(undefined), undefined);
});

test("playlist URLs come from STREAM-INF lines and URI attributes", () => {
  const master = [
    "#EXTM3U",
    '#EXT-X-MEDIA:URI="https://manifest.googlevideo.com/a.m3u8",TYPE=AUDIO,GROUP-ID="233"',
    '#EXT-X-STREAM-INF:BANDWIDTH=1,AUDIO="233"',
    "https://manifest.googlevideo.com/v1.m3u8",
    '#EXT-X-STREAM-INF:BANDWIDTH=2,AUDIO="233"',
    "https://manifest.googlevideo.com/v2.m3u8",
    '#EXT-X-I-FRAME-STREAM-INF:URI="https://manifest.googlevideo.com/v1.m3u8"',
  ].join("\n");
  assert.deepEqual(hlsPlaylistUrls(master), [
    "https://manifest.googlevideo.com/a.m3u8",
    "https://manifest.googlevideo.com/v1.m3u8",
    "https://manifest.googlevideo.com/v2.m3u8",
  ]);
});

test("only playlists with an end tag count as complete", () => {
  assert.equal(
    isCompleteMediaPlaylist("#EXTM3U\n#EXTINF:5,\nseg.ts\n#EXT-X-ENDLIST\n"),
    true,
  );
  assert.equal(
    isCompleteMediaPlaylist(
      "#EXTM3U\n#EXT-X-MEDIA-SEQUENCE:9\n#EXTINF:5,\nseg.ts\n",
    ),
    false,
  );
});
