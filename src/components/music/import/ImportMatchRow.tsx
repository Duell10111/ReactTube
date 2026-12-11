import {MaterialIcons} from "@expo/vector-icons";
import {Image} from "expo-image";
import React, {memo, useState} from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from "react-native";

import {
  candidateSubtitle,
  formatTrackDuration,
  matchCategory,
} from "@/components/music/import/importReviewModel";
import {useTranslation} from "@/localization";
import type {MusicCandidate, TrackMatch} from "@/musicImport/types";
import {AppIconButton, AppText} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";

interface ImportMatchRowProps {
  match: TrackMatch;
  index: number;
  expanded: boolean;
  onToggle: (index: number) => void;
  onChoose: (index: number, candidate: MusicCandidate) => void;
  onExclude: (index: number, excluded: boolean) => void;
  onPreview: (candidate: MusicCandidate) => void;
  onSearch: (index: number, query: string) => Promise<MusicCandidate[]>;
}

function CandidateLine({
  candidate,
  onPress,
  onPreview,
  accessibilityLabel,
}: {
  candidate: MusicCandidate;
  onPress?: () => void;
  onPreview: () => void;
  accessibilityLabel?: string;
}) {
  const {t} = useTranslation();
  const {theme} = useAppTheme();
  return (
    <View style={[styles.candidate, {gap: theme.spacing.sm}]}>
      <Pressable
        accessibilityLabel={accessibilityLabel}
        accessibilityRole={onPress ? "button" : undefined}
        disabled={!onPress}
        style={[styles.candidateText, {gap: theme.spacing.sm}]}
        onPress={onPress}>
        <Image
          contentFit={"cover"}
          source={
            candidate.thumbnailUrl ? {uri: candidate.thumbnailUrl} : undefined
          }
          style={[
            styles.thumbnail,
            {
              backgroundColor: theme.colors.surfacePressed,
              borderRadius: theme.radii.control,
            },
          ]}
        />
        <View style={styles.copy}>
          <AppText numberOfLines={1} variant={"bodySmall"}>
            {candidate.title}
          </AppText>
          <AppText
            color={"textSecondary"}
            numberOfLines={1}
            variant={"labelSmall"}>
            {candidateSubtitle(candidate)}
          </AppText>
        </View>
      </Pressable>
      <AppIconButton
        accessibilityLabel={t("musicImport.row.preview")}
        icon={"play-arrow"}
        onPress={onPreview}
      />
    </View>
  );
}

/** One source track with its YouTube Music match and the review actions. */
export const ImportMatchRow = memo(function ImportMatchRow({
  match,
  index,
  expanded,
  onToggle,
  onChoose,
  onExclude,
  onPreview,
  onSearch,
}: ImportMatchRowProps) {
  const {t} = useTranslation();
  const {theme} = useAppTheme();
  const category = matchCategory(match);
  const [query, setQuery] = useState(
    [match.track.title, match.track.artists[0]].filter(Boolean).join(" "),
  );
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<MusicCandidate[]>();

  const status = match.excluded
    ? t("musicImport.row.excluded")
    : match.failed
      ? t("musicImport.row.failed")
      : !match.selected
        ? t("musicImport.row.notFound")
        : match.manual
          ? t("musicImport.row.manual")
          : category === "uncertain"
            ? t("musicImport.row.uncertain")
            : undefined;
  const statusIcon =
    category === "matched"
      ? "check-circle"
      : category === "uncertain"
        ? "help"
        : category === "excluded"
          ? "remove-circle-outline"
          : "error-outline";
  const statusColor =
    category === "matched"
      ? theme.colors.success
      : category === "uncertain"
        ? theme.colors.warning
        : category === "excluded"
          ? theme.colors.textDisabled
          : theme.colors.error;

  const runSearch = async () => {
    if (!query.trim()) {
      return;
    }
    setSearching(true);
    try {
      setResults(await onSearch(index, query.trim()));
    } catch {
      setResults([]);
    } finally {
      setSearching(false);
    }
  };

  const sourceLine = [
    match.track.artists.join(", "),
    formatTrackDuration(match.track.durationMs),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.colors.surface,
          borderRadius: theme.radii.card,
          padding: theme.spacing.md,
          gap: theme.spacing.sm,
          opacity: match.excluded ? 0.6 : 1,
        },
      ]}
      testID={`music-import-row-${index}`}>
      <Pressable
        accessibilityHint={status}
        accessibilityRole={"button"}
        accessibilityState={{expanded}}
        style={[styles.header, {gap: theme.spacing.sm}]}
        onPress={() => onToggle(index)}>
        <MaterialIcons color={statusColor} name={statusIcon} size={22} />
        <View style={styles.copy}>
          <AppText numberOfLines={1} variant={"label"}>
            {match.track.title}
          </AppText>
          {sourceLine ? (
            <AppText
              color={"textSecondary"}
              numberOfLines={1}
              variant={"labelSmall"}>
              {sourceLine}
            </AppText>
          ) : null}
          {status ? (
            <AppText
              numberOfLines={1}
              style={{color: statusColor}}
              variant={"labelSmall"}>
              {status}
            </AppText>
          ) : null}
        </View>
        <MaterialIcons
          color={theme.colors.textSecondary}
          name={expanded ? "expand-less" : "expand-more"}
          size={24}
        />
      </Pressable>

      {match.selected && !match.excluded ? (
        <CandidateLine
          candidate={match.selected}
          onPreview={() => onPreview(match.selected!)}
        />
      ) : null}

      {expanded ? (
        <View style={{gap: theme.spacing.sm}}>
          {match.alternatives.length > 0 ? (
            <AppText color={"textSecondary"} variant={"labelSmall"}>
              {t("musicImport.row.alternatives")}
            </AppText>
          ) : null}
          {match.alternatives.map(candidate => (
            <CandidateLine
              key={candidate.videoId}
              accessibilityLabel={`${t("musicImport.row.choose")}: ${candidate.title}`}
              candidate={candidate}
              onPress={() => onChoose(index, candidate)}
              onPreview={() => onPreview(candidate)}
            />
          ))}

          <View style={[styles.searchRow, {gap: theme.spacing.sm}]}>
            <TextInput
              accessibilityLabel={t("musicImport.row.searchLabel")}
              autoCorrect={false}
              placeholder={t("musicImport.row.searchLabel")}
              placeholderTextColor={theme.colors.textDisabled}
              returnKeyType={"search"}
              style={[
                styles.searchInput,
                {
                  backgroundColor: theme.colors.surfaceRaised,
                  borderRadius: theme.radii.control,
                  color: theme.colors.textPrimary,
                  paddingHorizontal: theme.spacing.md,
                },
              ]}
              value={query}
              onChangeText={setQuery}
              onSubmitEditing={runSearch}
            />
            <AppIconButton
              accessibilityLabel={t("musicImport.row.search")}
              disabled={searching}
              icon={"search"}
              onPress={runSearch}
            />
          </View>
          {searching ? (
            <ActivityIndicator
              accessibilityLabel={t("musicImport.row.searching")}
              color={theme.colors.brand}
            />
          ) : null}
          {results?.length === 0 ? (
            <AppText color={"textSecondary"} variant={"bodySmall"}>
              {t("musicImport.row.noResults")}
            </AppText>
          ) : null}
          {results?.map(candidate => (
            <CandidateLine
              key={`search-${candidate.videoId}`}
              accessibilityLabel={`${t("musicImport.row.choose")}: ${candidate.title}`}
              candidate={candidate}
              onPress={() => {
                onChoose(index, candidate);
                setResults(undefined);
              }}
              onPreview={() => onPreview(candidate)}
            />
          ))}

          <Pressable
            accessibilityRole={"button"}
            style={[styles.exclude, {paddingVertical: theme.spacing.sm}]}
            onPress={() => onExclude(index, !match.excluded)}>
            <MaterialIcons
              color={theme.colors.textSecondary}
              name={
                match.excluded ? "add-circle-outline" : "remove-circle-outline"
              }
              size={20}
            />
            <AppText color={"textSecondary"} variant={"label"}>
              {match.excluded
                ? t("musicImport.row.include")
                : t("musicImport.row.exclude")}
            </AppText>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  candidate: {
    alignItems: "center",
    flexDirection: "row",
  },
  candidateText: {
    alignItems: "center",
    flex: 1,
    flexDirection: "row",
  },
  container: {
    width: "100%",
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  exclude: {
    alignItems: "center",
    alignSelf: "flex-start",
    flexDirection: "row",
    gap: 6,
  },
  header: {
    alignItems: "center",
    flexDirection: "row",
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    height: 40,
  },
  searchRow: {
    alignItems: "center",
    flexDirection: "row",
  },
  thumbnail: {
    height: 40,
    width: 40,
  },
});
