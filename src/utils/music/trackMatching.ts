/**
 * Text matching shared by everything that maps a song description (spoken by
 * Siri, read from an imported playlist) onto YouTube Music search results.
 * Pure functions only, so the Node test runner covers them.
 */

/**
 * Versions people rarely mean when they just name a title. They only count
 * against a result when the request does not ask for them.
 */
export const VERSION_TAGS = [
  "cover",
  "karaoke",
  "instrumental",
  "remix",
  "live",
  "acoustic",
  "sped up",
  "slowed",
  "nightcore",
  "8d",
  "tribute",
  "in the style of",
  "originally performed",
];

function foldCase(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

export function normalizeForMatch(value: string) {
  return (
    foldCase(value)
      // Bracketed additions: "(Remastered 2011)", "[Official Video]", "(feat. X)".
      .replace(/[([{][^)\]}]*[)\]}]/g, " ")
      .replace(/\s(?:feat|ft|featuring)\.?\s.*$/, " ")
      // Suffixes after a dash: "Song - Remastered 2011", "Song - Live".
      .replace(/\s[-–—]\s.*$/, " ")
      .replace(/&/g, " and ")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim()
  );
}

export function tokenize(value: string) {
  return normalizeForMatch(value).split(" ").filter(Boolean);
}

/** Lower-cased words of the full text, brackets and suffixes included. */
function plainWords(value: string) {
  return ` ${foldCase(value).replace(/[^\p{L}\p{N}]+/gu, " ")} `;
}

/** The version tags (see `VERSION_TAGS`) a title or artist text mentions. */
export function versionTagsOf(value: string): string[] {
  const words = plainWords(value);
  return VERSION_TAGS.filter(tag => words.includes(` ${tag} `));
}

/** Tags `offered` carries that `requested` does not mention. */
export function unrequestedVersions(requested: string, offered: string) {
  const asked = versionTagsOf(requested);
  return versionTagsOf(offered).filter(tag => !asked.includes(tag));
}

/**
 * Jaro-Winkler rewards a shared prefix, which makes "nobody" look close to
 * "nobody knows my name". Strings of very different length are therefore
 * only compared by their tokens.
 */
function comparableLength(a: string, b: string) {
  return Math.min(a.length, b.length) / Math.max(a.length, b.length) >= 0.6;
}

/**
 * Fuzzy similarity meant for spelling differences such as "Guns N' Roses"
 * vs "Guns N Roses" or small typos. Unrelated strings still
 * score around 0.5, so anything below 0.8 counts as no similarity.
 */
function fuzzySimilarity(a: string, b: string) {
  if (!comparableLength(a, b)) {
    return 0;
  }
  const similarity = jaroWinkler(a, b);
  return similarity >= 0.8 ? similarity : 0;
}

/** Jaro-Winkler similarity in [0, 1]. */
export function jaroWinkler(a: string, b: string) {
  if (a === b) {
    return 1;
  }
  if (!a || !b) {
    return 0;
  }
  const window = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const aMatched = new Array<boolean>(a.length).fill(false);
  const bMatched = new Array<boolean>(b.length).fill(false);
  let matches = 0;
  for (let i = 0; i < a.length; i++) {
    const start = Math.max(0, i - window);
    const end = Math.min(i + window + 1, b.length);
    for (let j = start; j < end; j++) {
      if (!bMatched[j] && a[i] === b[j]) {
        aMatched[i] = true;
        bMatched[j] = true;
        matches++;
        break;
      }
    }
  }
  if (matches === 0) {
    return 0;
  }
  let transpositions = 0;
  let k = 0;
  for (let i = 0; i < a.length; i++) {
    if (!aMatched[i]) {
      continue;
    }
    while (!bMatched[k]) {
      k++;
    }
    if (a[i] !== b[k]) {
      transpositions++;
    }
    k++;
  }
  const jaro =
    (matches / a.length +
      matches / b.length +
      (matches - transpositions / 2) / matches) /
    3;
  let prefix = 0;
  while (prefix < 4 && a[prefix] === b[prefix]) {
    prefix++;
  }
  return jaro + prefix * 0.1 * (1 - jaro);
}

/**
 * How similar two titles are, in [0, 1]. Additions such as "(feat. X)" or
 * "- Remastered" are ignored; version tags are judged separately.
 */
export function titleSimilarity(source: string, candidate: string) {
  const a = normalizeForMatch(source);
  const b = normalizeForMatch(candidate);
  if (!a || !b) {
    return 0;
  }
  if (a === b) {
    return 1;
  }
  const aTokens = a.split(" ");
  const bTokens = new Set(b.split(" "));
  const shared = aTokens.filter(token => bTokens.has(token)).length;
  const dice = (2 * shared) / (aTokens.length + bTokens.size);
  // One title starting with the other ("Song" vs "Song Pt 2") is close, but
  // not as good as an exact match, and only while the extra part is short.
  const prefixed = b.startsWith(`${a} `) || a.startsWith(`${b} `);
  const contained =
    prefixed &&
    Math.min(aTokens.length, bTokens.size) /
      Math.max(aTokens.length, bTokens.size) >=
      0.5
      ? 0.85
      : 0;
  const fuzzy = fuzzySimilarity(a, b) * 0.9;
  return Math.max(dice, contained, fuzzy);
}

/** Best similarity between any source artist and any candidate artist. */
export function artistSimilarity(source: string[], candidate: string[]) {
  let best = 0;
  for (const s of source) {
    const a = normalizeForMatch(s);
    if (!a) {
      continue;
    }
    for (const c of candidate) {
      const b = normalizeForMatch(c);
      if (!b) {
        continue;
      }
      if (a === b) {
        return 1;
      }
      // "The Beatles" vs "Beatles", "Tyler, The Creator" split differently.
      if (b.includes(a) || a.includes(b)) {
        best = Math.max(best, 0.9);
      } else {
        best = Math.max(best, fuzzySimilarity(a, b) * 0.85);
      }
    }
  }
  return best;
}
