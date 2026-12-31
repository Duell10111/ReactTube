import React, {useState} from "react";
import {Platform, ScrollView, StyleSheet, View} from "react-native";

import {
  availableFilterGroups,
  countActiveFilters,
  defaultSearchFilters,
  hasActiveFilters,
  searchFilterOptions,
  type SearchFilterGroup,
  type SearchFilterSelection,
  searchTypeOptions,
} from "./searchFilterModel";

import {type TranslationKey, useTranslation} from "@/localization";
import {AppText, Chip} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";

export interface SearchFilterBarProps {
  filters: SearchFilterSelection;
  onChange: (filters: SearchFilterSelection) => void;
}

const typeLabels: Record<SearchFilterSelection["type"], TranslationKey> = {
  all: "search.filter.type.all",
  video: "search.filter.type.video",
  shorts: "search.filter.type.shorts",
  channel: "search.filter.type.channel",
  playlist: "search.filter.type.playlist",
  live: "search.filter.type.live",
};

const groupTitles: Record<SearchFilterGroup, TranslationKey> = {
  date: "search.filter.date.title",
  duration: "search.filter.duration.title",
  sort: "search.filter.sort.title",
};

const optionLabels: {
  [Group in SearchFilterGroup]: Record<
    SearchFilterSelection[Group],
    TranslationKey
  >;
} = {
  date: {
    any: "search.filter.date.any",
    today: "search.filter.date.today",
    week: "search.filter.date.week",
    month: "search.filter.date.month",
    year: "search.filter.date.year",
  },
  duration: {
    any: "search.filter.duration.any",
    short: "search.filter.duration.short",
    medium: "search.filter.duration.medium",
    long: "search.filter.duration.long",
  },
  sort: {
    relevance: "search.filter.sort.relevance",
    popularity: "search.filter.sort.popularity",
  },
};

/**
 * The search filters above the results: the type as chips, and the upload date,
 * duration, and order in rows that open on demand. The rows are part of the
 * layout rather than a sheet, so a TV remote reaches them like any other row.
 */
export function SearchFilterBar({filters, onChange}: SearchFilterBarProps) {
  const {t} = useTranslation();
  const {theme} = useAppTheme();
  const [expanded, setExpanded] = useState(false);
  const groups = availableFilterGroups(filters.type);
  const activeCount = countActiveFilters(filters);
  const open = expanded && groups.length > 0;
  const edge = Platform.isTV ? 0 : theme.spacing.lg;

  return (
    <View
      style={{gap: theme.spacing.sm, paddingVertical: theme.spacing.sm}}
      testID={"search-filter-bar"}>
      <ChipRow edge={edge}>
        {groups.length > 0 ? (
          <Chip
            accessibilityState={{expanded: open}}
            label={
              activeCount > 0
                ? t("search.filter.openActive", {count: activeCount})
                : t("search.filter.open")
            }
            onPress={() => setExpanded(!open)}
            selected={open || activeCount > 0}
            testID={"search-filter-toggle"}
          />
        ) : null}
        {searchTypeOptions.map(type => (
          <Chip
            key={type}
            label={t(typeLabels[type])}
            onPress={() => onChange({...filters, type})}
            selected={filters.type === type}
            testID={`search-filter-type-${type}`}
          />
        ))}
      </ChipRow>
      {open ? (
        <>
          {groups.map(group => (
            <FilterGroup
              edge={edge}
              filters={filters}
              group={group}
              key={group}
              onChange={onChange}
            />
          ))}
          {/* On TV it stays, because removing the focused chip loses the focus. */}
          {Platform.isTV || hasActiveFilters(filters) ? (
            <ChipRow edge={edge}>
              <Chip
                label={t("search.filter.reset")}
                onPress={() => onChange(defaultSearchFilters)}
                testID={"search-filter-reset"}
              />
            </ChipRow>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

function FilterGroup<Group extends SearchFilterGroup>({
  group,
  filters,
  onChange,
  edge,
}: SearchFilterBarProps & {group: Group; edge: number}) {
  const {t} = useTranslation();
  const {theme} = useAppTheme();
  const options: readonly SearchFilterSelection[Group][] =
    searchFilterOptions[group];
  const labels = optionLabels[group];

  return (
    <View style={{gap: theme.spacing.xs}}>
      <AppText
        color={"textSecondary"}
        style={{paddingHorizontal: edge}}
        variant={"label"}>
        {t(groupTitles[group])}
      </AppText>
      <ChipRow edge={edge}>
        {options.map(option => (
          <Chip
            key={option}
            label={t(labels[option])}
            onPress={() => onChange({...filters, [group]: option})}
            selected={filters[group] === option}
            testID={`search-filter-${group}-${option}`}
          />
        ))}
      </ChipRow>
    </View>
  );
}

function ChipRow({children, edge}: {children: React.ReactNode; edge: number}) {
  const {theme} = useAppTheme();

  return (
    <ScrollView
      contentContainerStyle={{
        gap: theme.spacing.sm,
        paddingHorizontal: edge,
      }}
      horizontal
      keyboardShouldPersistTaps={"handled"}
      showsHorizontalScrollIndicator={false}
      style={styles.row}>
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    flexGrow: 0,
  },
});
