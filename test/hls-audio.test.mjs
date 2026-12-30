import assert from "node:assert/strict";
import test from "node:test";

import {
  AdtsToM4a,
  chooseHlsAudioPlaylist,
  parseHlsAudioSegments,
} from "../src/downloader/hlsAudio.ts";

/** An AAC-LC frame, 44.1 kHz stereo unless told otherwise. */
function adtsFrame(payload, {profile = 1, rate = 4, channels = 2} = {}) {
  const length = payload.length + 7;
  return [
    0xff,
    0xf1,
    (profile << 6) | (rate << 2) | (channels >> 2),
    ((channels & 3) << 6) | (length >> 11),
    (length >> 3) & 0xff,
    ((length & 7) << 5) | 0x1f,
    0xfc,
    ...payload,
  ];
}

const ID3 = [0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 3, 1, 2, 3];
const segment = (...frames) => Uint8Array.from([...ID3, ...frames.flat()]);

function u32(bytes, offset) {
  return new DataView(bytes.buffer, bytes.byteOffset).getUint32(offset);
}

/** Content of the box at `path`. */
function findBox(bytes, path) {
  let content = bytes;
  for (const type of path) {
    let offset = 0;
    let found;
    while (offset < content.length) {
      const size = u32(content, offset);
      assert.ok(size >= 8, "a box has a valid size");
      const name = String.fromCharCode(
        ...content.subarray(offset + 4, offset + 8),
      );
      if (name === type) found = content.subarray(offset + 8, offset + size);
      offset += size;
    }
    assert.equal(offset, content.length, "boxes fill their parent exactly");
    assert.ok(found, `${type} exists`);
    content = found;
  }
  return content;
}

const words = (bytes, start = 0) =>
  Array.from({length: (bytes.length - start) / 4}, (_, index) =>
    u32(bytes, start + index * 4),
  );

test("repackages ADTS segments into an MP4 file with a matching index", () => {
  const muxer = new AdtsToM4a();
  const media = [
    muxer.append(segment(adtsFrame([1, 2, 3]), adtsFrame([4, 5]))),
    muxer.append(segment(adtsFrame([6]), adtsFrame([7, 8]))),
    muxer.append(segment(adtsFrame([9, 10, 11, 12]))),
  ];
  assert.deepEqual(
    media.map(part => [...part]),
    [
      [1, 2, 3, 4, 5],
      [6, 7, 8],
      [9, 10, 11, 12],
    ],
  );
  assert.equal(muxer.durationSeconds, (5 * 1024) / 44100);

  const {index, mediaSize} = muxer.finish();
  const file = Uint8Array.from([
    ...muxer.header,
    ...media.flatMap(part => [...part]),
    ...index,
  ]);
  file.set(mediaSize, muxer.mediaSizeOffset);

  assert.deepEqual(
    [...findBox(file, ["mdat"])],
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  );
  const table = findBox(file, ["moov", "trak", "mdia", "minf", "stbl"]);
  assert.deepEqual(words(findBox(table, ["stts"])), [0, 1, 5, 1024]);
  assert.deepEqual(words(findBox(table, ["stsz"])), [0, 0, 5, 3, 2, 1, 2, 4]);
  // Two chunks of two frames, then one chunk of a single frame.
  assert.deepEqual(words(findBox(table, ["stsc"])), [0, 2, 1, 2, 1, 3, 1, 1]);
  const [, chunks, ...offsets] = words(findBox(table, ["stco"]));
  assert.equal(chunks, 3);
  assert.deepEqual(
    offsets.map(offset => file[offset]),
    [1, 6, 9],
  );
});

test("rejects damaged or unsupported segments instead of saving them", () => {
  const frame = adtsFrame([1, 2, 3]);
  const append = bytes => () => new AdtsToM4a().append(Uint8Array.from(bytes));
  assert.throws(append(frame.slice(0, -1)), /truncated/);
  assert.throws(append(ID3), /truncated/);
  assert.throws(append(ID3.slice(0, -1)), /truncated/);
  assert.throws(append([...new TextEncoder().encode("<html></html>")]), /ADTS/);
  assert.throws(append(adtsFrame([1], {profile: 0})), /unsupported/);

  const muxer = new AdtsToM4a();
  muxer.append(Uint8Array.from(frame));
  assert.throws(
    () => muxer.append(Uint8Array.from(adtsFrame([1], {rate: 3}))),
    /changes/,
  );
  assert.throws(() => new AdtsToM4a().finish(), /no frames/);
});

const media = (group, uri, extra = "") =>
  `#EXT-X-MEDIA:URI="${uri}",TYPE=AUDIO,GROUP-ID="${group}",NAME="x, y"${extra}`;
const variant = (group, codec) =>
  `#EXT-X-STREAM-INF:BANDWIDTH=1,CODECS="avc1.4D4015,${codec}",AUDIO="${group}"\nhttps://v/${group}`;

test("chooses the AAC-LC audio in the original language", () => {
  const variants = [variant("233", "mp4a.40.5"), variant("234", "mp4a.40.2")];
  const plain = [
    media("233", "https://a/low", ",DEFAULT=YES"),
    media("234", "https://a/high", ",DEFAULT=YES"),
    ...variants,
  ];
  assert.equal(chooseHlsAudioPlaylist(plain.join("\n")), "https://a/high");

  const dubbed = [
    media("234", "https://a/de", ',YT-EXT-AUDIO-CONTENT-ID="de.3",DEFAULT=YES'),
    media(
      "234",
      "https://a/en",
      ',YT-EXT-AUDIO-CONTENT-ID="en-US.4",DEFAULT=NO',
    ),
    ...variants,
  ];
  assert.equal(chooseHlsAudioPlaylist(dubbed.join("\n")), "https://a/en");

  const onlyLow = [media("233", "https://a/low"), variants[0]];
  assert.equal(chooseHlsAudioPlaylist(onlyLow.join("\n")), undefined);
});

test("reads the segments of a complete playlist only", () => {
  const lines = [
    "#EXTM3U",
    "#EXTINF:5.5,",
    "https://s/1",
    "#EXTINF:2.25,",
    "https://s/2",
  ];
  assert.deepEqual(
    parseHlsAudioSegments([...lines, "#EXT-X-ENDLIST", ""].join("\n")),
    {urls: ["https://s/1", "https://s/2"], durationSeconds: 7.75},
  );
  const parse = text => () => parseHlsAudioSegments(text.join("\n"));
  assert.throws(parse(lines), /not complete/);
  assert.throws(
    parse(['#EXT-X-KEY:METHOD=AES-128,URI="k"', ...lines, "#EXT-X-ENDLIST"]),
    /Unsupported/,
  );
  assert.throws(parse(["#EXTM3U", "#EXT-X-ENDLIST"]), /no usable/);
});
