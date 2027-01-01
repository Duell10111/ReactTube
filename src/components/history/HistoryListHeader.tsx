import {MaterialIcons} from "@expo/vector-icons";
import React from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type LayoutChangeEvent,
} from "react-native";

import {HistoryControls} from "@/components/history/HistoryControls";
import {useTranslation} from "@/localization";
import {AppText, Chip} from "@/ui/components";
import {historyFilters, type HistoryFilter} from "@/ui/patterns/historyLayout";
import {useAppTheme} from "@/ui/theme";

const filterLabelKeys = {
  all: "history.filter.all",
  videos: "history.filter.videos",
  shorts: "history.filter.shorts",
} as const satisfies Record<HistoryFilter, string>;

interface HistoryListHeaderProps {
  query: string;
  onQueryChange: (query: string) => void;
  filter: HistoryFilter;
  onFilterChange: (filter: HistoryFilter) => void;
  /** Horizontal padding of the list rows, so the header lines up with them. */
  horizontalPadding: number;
  /** Reports the large title's height; the navigation title appears past it. */
  onTitleLayout?: (event: LayoutChangeEvent) => void;
  /** Reloads the list once the history was cleared. */
  onCleared: () => void;
}

/**
 * Top of the touch history list, scrolling with it like in the YouTube app: a
 * large title, a search field over the history, and the content filter chips.
 */
export function HistoryListHeader({
  query,
  onQueryChange,
  filter,
  onFilterChange,
  horizontalPadding,
  onTitleLayout,
  onCleared,
}: HistoryListHeaderProps) {
  const {theme} = useAppTheme();
  const {t} = useTranslation();

  return (
    <View style={{gap: theme.spacing.md, paddingBottom: theme.spacing.sm}}>
      <View
        onLayout={onTitleLayout}
        style={{paddingHorizontal: horizontalPadding}}>
        <AppText accessibilityRole={"header"} variant={"display"}>
          {t("history.title")}
        </AppText>
      </View>
      <View
        style={[
          styles.search,
          {
            backgroundColor: theme.colors.surfaceRaised,
            gap: theme.spacing.sm,
            paddingHorizontal: horizontalPadding,
            minHeight: theme.controls.minTarget,
          },
        ]}>
        <MaterialIcons
          color={theme.colors.textSecondary}
          name={"search"}
          size={24}
        />
        <TextInput
          accessibilityLabel={t("history.search.placeholder")}
          autoCapitalize={"none"}
          autoCorrect={false}
          clearButtonMode={"never"}
          onChangeText={onQueryChange}
          placeholder={t("history.search.placeholder")}
          placeholderTextColor={theme.colors.textSecondary}
          returnKeyType={"search"}
          style={[
            styles.input,
            {
              color: theme.colors.textPrimary,
              fontSize: theme.typography.body.fontSize,
              paddingVertical: theme.spacing.md,
            },
          ]}
          testID={"history-search-input"}
          value={query}
        />
        {query ? (
          <Pressable
            accessibilityLabel={t("history.search.clear")}
            accessibilityRole={"button"}
            hitSlop={theme.spacing.sm}
            onPress={() => onQueryChange("")}
            testID={"history-search-clear"}>
            <MaterialIcons
              color={theme.colors.textSecondary}
              name={"close"}
              size={22}
            />
          </Pressable>
        ) : null}
      </View>
      <ScrollView
        accessibilityLabel={t("history.filter.label")}
        contentContainerStyle={{
          gap: theme.spacing.sm,
          paddingHorizontal: horizontalPadding,
        }}
        horizontal
        showsHorizontalScrollIndicator={false}>
        {historyFilters.map(option => (
          <Chip
            key={option}
            label={t(filterLabelKeys[option])}
            onPress={() => onFilterChange(option)}
            selected={option === filter}
            testID={`history-filter-${option}`}
          />
        ))}
      </ScrollView>
      <HistoryControls
        horizontalPadding={horizontalPadding}
        onCleared={onCleared}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: "row",
    alignItems: "center",
  },
  input: {
    flex: 1,
  },
});
