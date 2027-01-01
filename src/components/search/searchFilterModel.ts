import type {Types} from "youtubei.js";

import type {HorizontalData} from "@/extraction/ShelfExtraction";
import type {ElementData} from "@/extraction/Types";

export type SearchTypeFilter =
  | "all"
  | "video"
  | "shorts"
  | "channel"
  | "playlist"
  | "live";
export type SearchDateFilter = "any" | "today" | "week" | "month" | "year";
export type SearchDurationFilter = "any" | "short" | "medium" | "long";
export type SearchSortFilter = "relevance" | "popularity";

export interface SearchFilterSelection {
  type: SearchTypeFilter;
  date: SearchDateFilter;
  duration: SearchDurationFilter;
  sort: SearchSortFilter;
}

/** The filters below the type, which sit in the expandable part of the bar. */
export type SearchFilterGroup = "date" | "duration" | "sort";

export const defaultSearchFilters: SearchFilterSelection = {
  type: "all",
  date: "any",
  duration: "any",
  sort: "relevance",
};

export const searchTypeOptions: SearchTypeFilter[] = [
  "all",
  "video",
  "shorts",
  "channel",
  "playlist",
  "live",
];

export const searchFilterOptions: {
  [Group in SearchFilterGroup]: readonly SearchFilterSelection[Group][];
} = {
  date: ["any", "today", "week", "month", "year"],
  duration: ["any", "short", "medium", "long"],
  sort: ["relevance", "popularity"],
};

const durationParams: Record<
  Exclude<SearchDurationFilter, "any">,
  Types.Duration
> = {
  short: "under_three_mins",
  medium: "three_to_twenty_mins",
  long: "over_twenty_mins",
};

/**
 * The groups YouTube honors for a type. It answers the other combinations with
 * an empty page, or ignores the extra filter.
 */
export function availableFilterGroups(
  type: SearchTypeFilter,
): SearchFilterGroup[] {
  switch (type) {
    case "all":
    case "video":
      return ["date", "duration", "sort"];
    case "channel":
    case "playlist":
    case "live":
      return ["sort"];
    case "shorts":
      return [];
  }
}

/** How many filters of the expandable part currently affect the results. */
export function countActiveFilters(selection: SearchFilterSelection): number {
  return availableFilterGroups(selection.type).filter(
    group => selection[group] !== defaultSearchFilters[group],
  ).length;
}

export function hasActiveFilters(selection: SearchFilterSelection): boolean {
  return (
    selection.type !== defaultSearchFilters.type ||
    countActiveFilters(selection) > 0
  );
}

/**
 * The request filters of a selection. Values the selected type does not support
 * are left out but stay in the selection, so they apply again as soon as the
 * type allows them.
 */
export function toSearchFilters(
  selection: SearchFilterSelection,
): Types.SearchFilters {
  const groups = availableFilterGroups(selection.type);
  const filters: Types.SearchFilters = {};

  if (selection.type === "live") {
    filters.features = ["live"];
  } else if (selection.type !== "all") {
    filters.type = selection.type;
  }
  if (groups.includes("date") && selection.date !== "any") {
    filters.upload_date = selection.date;
  }
  if (groups.includes("duration") && selection.duration !== "any") {
    filters.duration = durationParams[selection.duration];
  }
  if (groups.includes("sort") && selection.sort !== "relevance") {
    filters.prioritize = selection.sort;
  }
  // Without a type, YouTube often returns nothing for a date plus a duration.
  if (filters.upload_date && filters.duration) {
    filters.type = "video";
  }

  return filters;
}

/**
 * The results to show for a type. YouTube splits shorts over several shelves
 * and adds shelves of long videos between them, so the shorts filter joins the
 * shorts into one grid and drops the rest.
 */
export function arrangeSearchResults(
  items: (ElementData | HorizontalData)[],
  type: SearchTypeFilter,
): (ElementData | HorizontalData)[] {
  if (type !== "shorts") {
    return items;
  }
  return items
    .flatMap(item => ("parsedData" in item ? item.parsedData : [item]))
    .filter(item => item.type === "reel");
}
