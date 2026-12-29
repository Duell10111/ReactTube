/**
 * Turns the audio of YouTube's HLS manifest into an M4A file.
 *
 * In sessions where YouTube only serves the beginning of the direct files (see
 * `ByteRangeCap.ts`), its HLS manifest still delivers the whole track.
 * Measured 2026-12-29: the audio renditions are "packed audio", so every
 * segment is an ID3 tag followed by AAC frames with ADTS headers. An MP4 file
 * holds the same frames without those headers plus an index, so the audio is
 * only repackaged, not re-encoded.
 *
 * Free of native modules so it can be tested in Node.
 */

const SAMPLES_PER_FRAME = 1024;
const AAC_LC = 2;
const SAMPLE_RATES = [
  96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025,
  8000, 7350,
];

function attribute(line: string, name: string): string | undefined {
  const match = new RegExp(`[:,]${name}=(?:"([^"]*)"|([^,]*))`).exec(line);
  return match?.[1] ?? match?.[2];
}

/**
 * The AAC-LC audio playlist of a master whose URIs are absolute: the original
 * language when the master names it, otherwise its default.
 */
export function chooseHlsAudioPlaylist(master: string): string | undefined {
  const lines = master.split("\n").map(line => line.trim());
  // HE-AAC would need its own signalling in the MP4 file.
  const groups = new Set(
    lines
      .filter(
        line =>
          line.startsWith("#EXT-X-STREAM-INF") &&
          attribute(line, "CODECS")?.includes("mp4a.40.2"),
      )
      .map(line => attribute(line, "AUDIO")),
  );
  const renditions = lines.filter(
    line =>
      line.startsWith("#EXT-X-MEDIA:") &&
      attribute(line, "TYPE") === "AUDIO" &&
      groups.has(attribute(line, "GROUP-ID")),
  );
  const chosen =
    // YouTube's content id ends in ".4" for the original language.
    renditions.find(line =>
      attribute(line, "YT-EXT-AUDIO-CONTENT-ID")?.endsWith(".4"),
    ) ??
    renditions.find(line => attribute(line, "DEFAULT") === "YES") ??
    renditions[0];
  return chosen && attribute(chosen, "URI");
}

export interface HlsAudioSegments {
  urls: string[];
  durationSeconds: number;
}

/** The segments of a complete media playlist with plain absolute URLs. */
export function parseHlsAudioSegments(playlist: string): HlsAudioSegments {
  if (!/^#EXT-X-ENDLIST\s*$/m.test(playlist)) {
    throw new Error("The HLS audio playlist is not complete.");
  }
  const unsupported = /^#EXT-X-(KEY|MAP|BYTERANGE|DISCONTINUITY)\b/m.exec(
    playlist,
  );
  if (unsupported) {
    throw new Error(`Unsupported HLS audio playlist (${unsupported[0]}).`);
  }
  const lines = playlist.split("\n").map(line => line.trim());
  const urls = lines.filter(line => line && !line.startsWith("#"));
  if (urls.length === 0 || !urls.every(url => /^https?:\/\//i.test(url))) {
    throw new Error("The HLS audio playlist lists no usable segments.");
  }
  const durationSeconds = lines
    .filter(line => line.startsWith("#EXTINF:"))
    .reduce((sum, line) => sum + (parseFloat(line.slice(8)) || 0), 0);
  return {urls, durationSeconds};
}

function concat(parts: Uint8Array[]): Uint8Array {
  const result = new Uint8Array(
    parts.reduce((sum, part) => sum + part.length, 0),
  );
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

function ascii(text: string): Uint8Array {
  return Uint8Array.from(text, char => char.charCodeAt(0));
}

function u16(...values: number[]): Uint8Array {
  const view = new DataView(new ArrayBuffer(values.length * 2));
  values.forEach((value, index) => view.setUint16(index * 2, value));
  return new Uint8Array(view.buffer);
}

function u32(...values: number[]): Uint8Array {
  const view = new DataView(new ArrayBuffer(values.length * 4));
  values.forEach((value, index) => view.setUint32(index * 4, value));
  return new Uint8Array(view.buffer);
}

function box(type: string, ...content: Uint8Array[]): Uint8Array {
  const body = concat(content);
  return concat([u32(body.length + 8), ascii(type), body]);
}

/** An MPEG-4 descriptor; every one used here is shorter than 128 bytes. */
function descriptor(tag: number, ...content: Uint8Array[]): Uint8Array {
  const body = concat(content);
  return concat([Uint8Array.of(tag, body.length), body]);
}

const FTYP = box(
  "ftyp",
  ascii("M4A "),
  u32(0),
  ascii("M4A "),
  ascii("mp42"),
  ascii("isom"),
);
const IDENTITY_MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

interface AacConfig {
  frequencyIndex: number;
  channels: number;
}

/**
 * Writes `header`, then the result of every `append`, then `finish().index`,
 * and finally `finish().mediaSize` at `mediaSizeOffset`. The index comes last
 * so the audio never has to be held in memory as a whole.
 */
export class AdtsToM4a {
  readonly header = concat([FTYP, u32(0), ascii("mdat")]);
  readonly mediaSizeOffset = FTYP.length;

  readonly #sampleSizes: number[] = [];
  readonly #chunks: {offset: number; samples: number}[] = [];
  #mediaBytes = 0;
  #config: AacConfig | undefined;

  get durationSeconds(): number {
    return this.#config
      ? (this.#sampleSizes.length * SAMPLES_PER_FRAME) / this.#sampleRate
      : 0;
  }

  get #sampleRate() {
    return SAMPLE_RATES[this.#config?.frequencyIndex ?? 0];
  }

  /** @returns The AAC frames of a segment without their transport headers. */
  append(segment: Uint8Array): Uint8Array {
    const frames: Uint8Array[] = [];
    let position = 0;
    while (position < segment.length) {
      const left = segment.length - position;
      const isId3 =
        left >= 10 &&
        segment[position] === 0x49 &&
        segment[position + 1] === 0x44 &&
        segment[position + 2] === 0x33;
      if (isId3) {
        const [a, b, c, d] = segment.subarray(position + 6, position + 10);
        const footer = segment[position + 5] & 0x10 ? 10 : 0;
        position += 10 + ((a << 21) | (b << 14) | (c << 7) | d) + footer;
        continue;
      }
      const frame = this.#readFrame(segment, position, left);
      frames.push(frame.data);
      position += frame.length;
    }
    if (position !== segment.length || frames.length === 0) {
      throw new Error("The HLS audio segment is truncated.");
    }

    const data = concat(frames);
    this.#chunks.push({
      offset: this.header.length + this.#mediaBytes,
      samples: frames.length,
    });
    // No spread: a segment can hold more frames than a call takes arguments.
    for (const frame of frames) this.#sampleSizes.push(frame.length);
    this.#mediaBytes += data.length;
    return data;
  }

  #readFrame(segment: Uint8Array, start: number, left: number) {
    if (
      left < 7 ||
      segment[start] !== 0xff ||
      (segment[start + 1] & 0xf6) !== 0xf0
    ) {
      throw new Error("The HLS audio segment contains no ADTS frame.");
    }
    const objectType = (segment[start + 2] >> 6) + 1;
    const config = {
      frequencyIndex: (segment[start + 2] >> 2) & 0xf,
      channels:
        ((segment[start + 2] & 1) << 2) | ((segment[start + 3] >> 6) & 3),
    };
    const length =
      ((segment[start + 3] & 3) << 11) |
      (segment[start + 4] << 3) |
      (segment[start + 5] >> 5);
    const headerLength = segment[start + 1] & 1 ? 7 : 9;
    if (length <= headerLength || length > left) {
      throw new Error("The HLS audio segment is truncated.");
    }
    if (
      objectType !== AAC_LC ||
      !SAMPLE_RATES[config.frequencyIndex] ||
      config.channels === 0 ||
      (segment[start + 6] & 3) !== 0
    ) {
      throw new Error("The HLS audio uses an unsupported AAC format.");
    }
    this.#config ??= config;
    if (
      config.frequencyIndex !== this.#config.frequencyIndex ||
      config.channels !== this.#config.channels
    ) {
      throw new Error("The HLS audio format changes within the track.");
    }
    return {
      data: segment.subarray(start + headerLength, start + length),
      length,
    };
  }

  finish(): {index: Uint8Array; mediaSize: Uint8Array} {
    if (!this.#config) throw new Error("The HLS audio contains no frames.");
    return {
      index: this.#movieBox(this.#config),
      mediaSize: u32(this.#mediaBytes + 8),
    };
  }

  #movieBox({frequencyIndex, channels}: AacConfig): Uint8Array {
    const rate = this.#sampleRate;
    const samples = this.#sampleSizes.length;
    const duration = samples * SAMPLES_PER_FRAME;
    const none = u32(0);

    const decoderConfig = u16(
      (AAC_LC << 11) | (frequencyIndex << 7) | (channels << 3),
    );
    const averageBitrate = Math.round((this.#mediaBytes * 8 * rate) / duration);
    const esds = box(
      "esds",
      none,
      descriptor(
        0x03,
        u16(0),
        Uint8Array.of(0),
        descriptor(
          0x04,
          // MPEG-4 audio, audio stream, no decoder buffer size.
          Uint8Array.of(0x40, 0x15, 0, 0, 0),
          u32(averageBitrate, averageBitrate),
          descriptor(0x05, decoderConfig),
        ),
        descriptor(0x06, Uint8Array.of(2)),
      ),
    );
    const sampleEntry = box(
      "mp4a",
      u16(0, 0, 0, 1),
      u32(0, 0),
      u16(channels, 16, 0, 0),
      u32(rate * 0x10000),
      esds,
    );

    // Consecutive chunks with the same number of samples share one entry.
    const chunkRuns: number[] = [];
    let previousSamples = 0;
    this.#chunks.forEach((chunk, index) => {
      if (chunk.samples === previousSamples) return;
      chunkRuns.push(index + 1, chunk.samples, 1);
      previousSamples = chunk.samples;
    });

    const sampleTable = box(
      "stbl",
      box("stsd", u32(0, 1), sampleEntry),
      box("stts", u32(0, 1, samples, SAMPLES_PER_FRAME)),
      box("stsc", u32(0, chunkRuns.length / 3), fromNumbers(chunkRuns)),
      box("stsz", u32(0, 0, samples), fromNumbers(this.#sampleSizes)),
      box(
        "stco",
        u32(0, this.#chunks.length),
        fromNumbers(this.#chunks.map(chunk => chunk.offset)),
      ),
    );
    const media = box(
      "mdia",
      box("mdhd", u32(0, 0, 0, rate, duration), u16(0x55c4, 0)),
      box("hdlr", none, none, ascii("soun"), u32(0, 0, 0), Uint8Array.of(0)),
      box(
        "minf",
        box("smhd", none, none),
        box("dinf", box("dref", u32(0, 1), box("url ", u32(1)))),
        sampleTable,
      ),
    );
    return box(
      "moov",
      box(
        "mvhd",
        u32(0, 0, 0, rate, duration, 0x10000),
        u16(0x0100, 0),
        u32(0, 0),
        IDENTITY_MATRIX,
        u32(0, 0, 0, 0, 0, 0, 2),
      ),
      box(
        "trak",
        box(
          "tkhd",
          // Enabled, in movie.
          u32(3, 0, 0, 1, 0, duration, 0, 0),
          u16(0, 0, 0x0100, 0),
          IDENTITY_MATRIX,
          u32(0, 0),
        ),
        media,
      ),
    );
  }
}

/** Like `u32`, without the argument limit of a call. */
function fromNumbers(values: number[]): Uint8Array {
  const view = new DataView(new ArrayBuffer(values.length * 4));
  values.forEach((value, index) => view.setUint32(index * 4, value));
  return new Uint8Array(view.buffer);
}
