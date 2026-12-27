import assert from "node:assert/strict";
import {beforeEach, test} from "node:test";

import {
  findFullFileSource,
  isByteRangeCapped,
  resetCappedClients,
} from "../src/utils/ByteRangeCap.ts";

const format = (extra = {}) => ({
  content_length: 100_000,
  decipher: async () => "https://media.example/file",
  ...extra,
});

/** Answers 403 from `limit` bytes on. */
function server(limit) {
  const ranges = [];
  const fetchRange = async (_url, init) => {
    const start = Number(init.headers.Range.match(/bytes=(\d+)-/)[1]);
    ranges.push(init.headers.Range);
    return {status: start >= limit ? 403 : 206};
  };
  return {fetchRange, ranges};
}

beforeEach(() => resetCappedClients());

test("a file whose end is refused is capped", async () => {
  const {fetchRange, ranges} = server(50_000);
  assert.equal(await isByteRangeCapped(format(), undefined, fetchRange), true);
  assert.deepEqual(ranges, ["bytes=0-1023", "bytes=98976-99999"]);
});

test("a file that is refused from the start is not usable either", async () => {
  const {fetchRange} = server(0);
  assert.equal(await isByteRangeCapped(format(), undefined, fetchRange), true);
});

test("a completely served file is not capped and is checked only once", async () => {
  const {fetchRange, ranges} = server(Infinity);
  const shared = format();
  assert.equal(await isByteRangeCapped(shared, undefined, fetchRange), false);
  assert.equal(await isByteRangeCapped(shared, undefined, fetchRange), false);
  assert.equal(ranges.length, 2);
});

test("anything but a clear 403 keeps the source", async () => {
  const offline = async () => {
    throw new Error("offline");
  };
  const busy = async () => ({status: 503});
  const never = async () => assert.fail("must not be requested");
  const broken = format({
    decipher: async () => {
      throw new Error("no player");
    },
  });
  assert.equal(await isByteRangeCapped(format(), undefined, offline), false);
  assert.equal(await isByteRangeCapped(format(), undefined, busy), false);
  assert.equal(await isByteRangeCapped(broken, undefined, never), false);
  assert.equal(await isByteRangeCapped(undefined, undefined, never), false);
  assert.equal(
    await isByteRangeCapped(
      format({content_length: undefined}),
      undefined,
      never,
    ),
    false,
  );
});

test("the next client is used when the first one is capped", async () => {
  const asked = [];
  const run = () =>
    findFullFileSource(
      ["A", "B"],
      async client => {
        asked.push(client);
        return client;
      },
      async source => source === "A",
    );
  assert.deepEqual(await run(), {source: "B", complete: true});
  // The cap belongs to the session, so the capped client goes last now.
  assert.deepEqual(await run(), {source: "B", complete: true});
  assert.deepEqual(asked, ["A", "B", "B"]);
});

test("the first capped source is reported when no client is complete", async () => {
  const run = () =>
    findFullFileSource(
      ["A", "B"],
      async client => client,
      async () => true,
    );
  assert.deepEqual(await run(), {source: "A", complete: false});
  assert.deepEqual(await run(), {source: "A", complete: false});
});

test("clients without a source are skipped", async () => {
  assert.equal(
    await findFullFileSource(
      ["A", "B"],
      async () => undefined,
      async () => true,
    ),
    undefined,
  );
});
