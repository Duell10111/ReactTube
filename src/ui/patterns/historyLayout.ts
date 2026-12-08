import {isShelfItem, type FeedItem} from "./feedLayout.ts";

import type {ElementData} from "@/extraction/Types";

/** Content filter of the history screen, like the chips of the YouTube app. */
export type HistoryFilter = "all" | "videos" | "shorts";

export const historyFilters: readonly HistoryFilter[] = [
  "all",
  "videos",
  "shorts",
];

export type HistoryRow =
  /** The shorts of one day, side by side in a horizontal row. */
  | {type: "reelShelf"; key: string; items: ElementData[]}
  /** A row of a shorts grid, used while only shorts are shown. */
  | {type: "reelGrid"; key: string; items: ElementData[]}
  /** Regular entries; one per row on a phone, a grid row on wider screens. */
  | {type: "entries"; key: string; items: ElementData[]};

export interface HistorySection {
  key: string;
  /** The day as YouTube words it, e.g. "Today"; undefined for loose entries. */
  title?: string;
  data: HistoryRow[];
}

export interface HistoryLayoutOptions {
  filter?: HistoryFilter;
  query?: string;
  /** Columns of regular entries. */
  columns?: number;
  /** Columns of the shorts grid shown by the shorts filter. */
  reelColumns?: number;
}

interface HistoryDay {
  key: string;
  title?: string;
  elements: ElementData[];
}

const isReel = (element: ElementData) => element.type === "reel";

function matchesFilter(element: ElementData, filter: HistoryFilter) {
  switch (filter) {
    case "all":
      return true;
    case "videos":
      return !isReel(element);
    case "shorts":
      return isReel(element);
  }
}

/** Case and accent insensitive, so "uber" finds "Über". */
export function normalizeHistoryQuery(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase().trim();
}

function matchesQuery(element: ElementData, query: string) {
  if (!query) {
    return true;
  }

  const haystack = [element.title, element.author?.name]
    .filter((value): value is string => typeof value === "string")
    .map(normalizeHistoryQuery);

  return haystack.some(value => value.includes(query));
}

/**
 * Groups history into its days. A day can be cut by a page boundary, so a
 * continuation that starts with the same day as the previous page ends is
 * merged into it instead of repeating the day's title.
 */
function groupHistoryDays(items: FeedItem[]): HistoryDay[] {
  const days: HistoryDay[] = [];

  for (const item of items) {
    const title = isShelfItem(item) ? item.title : undefined;
    const elements = isShelfItem(item) ? item.parsedData : [item];
    const previous = days[days.length - 1];

    if (previous && previous.title === title) {
      previous.elements.push(...elements);
      continue;
    }

    days.push({
      key: isShelfItem(item)
        ? `day-${days.length}-${item.id}`
        : `day-${days.length}`,
      title,
      elements: [...elements],
    });
  }

  return days;
}

function chunk<T>(items: T[], size: number): T[][] {
  const safeSize = Math.max(1, Math.floor(size));
  const chunks: T[][] = [];

  for (let index = 0; index < items.length; index += safeSize) {
    chunks.push(items.slice(index, index + safeSize));
  }

  return chunks;
}

/**
 * Rows of one day in watch order. Shorts watched back to back form one
 * horizontal row, so a later run of shorts gets a row of its own instead of
 * being pulled up to the first one; the entries between the runs are chunked
 * into rows of `columns`.
 */
function buildDayRows(
  dayKey: string,
  elements: ElementData[],
  columns: number,
): HistoryRow[] {
  const rows: HistoryRow[] = [];
  let run: ElementData[] = [];
  let runIsReels = false;

  const flush = () => {
    if (run.length === 0) {
      return;
    }

    if (runIsReels) {
      rows.push({
        type: "reelShelf",
        key: `${dayKey}-reel-shelf-${rows.length}-${run[0].id}`,
        items: run,
      });
    } else {
      for (const row of chunk(run, columns)) {
        rows.push({
          type: "entries",
          key: `${dayKey}-entries-${rows.length}-${row[0].id}`,
          items: row,
        });
      }
    }
    run = [];
  };

  for (const element of elements) {
    if (isReel(element) !== runIsReels) {
      flush();
      runIsReels = isReel(element);
    }
    run.push(element);
  }

  flush();

  return rows;
}

/**
 * Lays watch history out like the YouTube app: one titled section per day,
 * each run of shorts watched back to back as one horizontal row, and the
 * other entries in their order around them. The shorts
 * filter shows a grid of shorts instead, because a single row per day would
 * leave most of the screen empty.
 */
export function buildHistorySections(
  items: FeedItem[],
  {
    filter = "all",
    query = "",
    columns = 1,
    reelColumns = 3,
  }: HistoryLayoutOptions = {},
): HistorySection[] {
  const normalizedQuery = normalizeHistoryQuery(query);
  const sections: HistorySection[] = [];

  for (const day of groupHistoryDays(items)) {
    const elements = day.elements.filter(
      element =>
        matchesFilter(element, filter) &&
        matchesQuery(element, normalizedQuery),
    );

    if (elements.length === 0) {
      continue;
    }

    const data: HistoryRow[] = [];

    if (filter === "shorts") {
      chunk(elements, reelColumns).forEach((row, index) =>
        data.push({
          type: "reelGrid",
          key: `${day.key}-reels-${index}-${row[0].id}`,
          items: row,
        }),
      );
    } else {
      data.push(...buildDayRows(day.key, elements, columns));
    }

    sections.push({key: day.key, title: day.title, data});
  }

  return sections;
}
