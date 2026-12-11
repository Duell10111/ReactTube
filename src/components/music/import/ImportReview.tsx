import React, {useCallback, useMemo, useState} from "react";
import {FlatList, ListRenderItem, StyleSheet, View} from "react-native";

import {ImportMatchRow} from "@/components/music/import/ImportMatchRow";
import {ImportSaveForm} from "@/components/music/import/ImportSaveForm";
import {ImportSyncSummary} from "@/components/music/import/ImportSyncSummary";
import {
  filterMatches,
  REVIEW_FILTERS,
  type ReviewFilter,
  type ReviewRow,
} from "@/components/music/import/importReviewModel";
import type {PlaylistImport} from "@/hooks/music/usePlaylistImport";
import {type TranslationKey, useTranslation} from "@/localization";
import {summarizeMatches} from "@/musicImport/matchTracks";
import {selectedCandidates} from "@/musicImport/saveImportedPlaylist";
import type {MusicCandidate} from "@/musicImport/types";
import {AppButton, AppText, Chip} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";

const FILTER_LABELS: Record<ReviewFilter, TranslationKey> = {
  all: "musicImport.filter.all",
  uncertain: "musicImport.filter.uncertain",
  notFound: "musicImport.filter.notFound",
  excluded: "musicImport.filter.excluded",
};

interface ImportReviewProps {
  importer: PlaylistImport;
  onPreview: (candidate: MusicCandidate) => void;
}

/** Review of all matches (import) or of the changes (sync) before saving. */
export function ImportReview({importer, onPreview}: ImportReviewProps) {
  const {t} = useTranslation();
  const {theme} = useAppTheme();
  const {matches, mode, sync, playlist} = importer;
  const summary = useMemo(() => summarizeMatches(matches), [matches]);
  // Start on the tracks that need a look when there are any.
  const [filter, setFilter] = useState<ReviewFilter>(() =>
    summary.uncertain + summary.notFound > 0 && mode === "import"
      ? "uncertain"
      : "all",
  );
  const [expanded, setExpanded] = useState<number>();
  const rows = useMemo(() => filterMatches(matches, filter), [matches, filter]);
  const count = useMemo(() => selectedCandidates(matches).length, [matches]);

  const {chooseCandidate, setExcluded, searchManually} = importer;
  const toggle = useCallback(
    (index: number) =>
      setExpanded(current => (current === index ? undefined : index)),
    [],
  );

  const renderItem = useCallback<ListRenderItem<ReviewRow>>(
    ({item}) => (
      <ImportMatchRow
        expanded={expanded === item.index}
        index={item.index}
        match={item.match}
        onChoose={chooseCandidate}
        onExclude={setExcluded}
        onPreview={onPreview}
        onSearch={searchManually}
        onToggle={toggle}
      />
    ),
    [chooseCandidate, expanded, onPreview, searchManually, setExcluded, toggle],
  );

  const header = (
    <View style={{gap: theme.spacing.md, paddingBottom: theme.spacing.md}}>
      {mode === "sync" && sync ? (
        <ImportSyncSummary
          sync={sync}
          onModeChange={importer.setSyncMode}
          onToggleRemoval={importer.toggleRemoval}
          onToggleRestored={importer.toggleRestored}
        />
      ) : null}
      {matches.length > 0 ? (
        <View style={{gap: theme.spacing.xs}}>
          <AppText variant={"titleSmall"}>
            {t("musicImport.review.summary", {
              matched: summary.matched + summary.uncertain,
              total: summary.total,
            })}
          </AppText>
          <AppText color={"textSecondary"} variant={"bodySmall"}>
            {t("musicImport.review.details", {
              uncertain: summary.uncertain,
              notFound: summary.notFound + summary.failed,
              excluded: summary.excluded,
            })}
          </AppText>
        </View>
      ) : null}
      {mode === "import" && playlist?.truncated ? (
        <AppText style={{color: theme.colors.warning}} variant={"bodySmall"}>
          {t("musicImport.review.truncated")}
        </AppText>
      ) : null}
      {summary.failed > 0 ? (
        <View style={{gap: theme.spacing.sm}}>
          <AppText style={{color: theme.colors.warning}} variant={"bodySmall"}>
            {t("musicImport.review.failed", {count: summary.failed})}
          </AppText>
          <AppButton
            label={t("musicImport.review.retryFailed")}
            variant={"secondary"}
            onPress={importer.retryFailed}
          />
        </View>
      ) : null}
      {matches.length > 0 ? (
        <View style={[styles.filters, {gap: theme.spacing.sm}]}>
          {REVIEW_FILTERS.map(option => (
            <Chip
              key={option}
              label={t(FILTER_LABELS[option])}
              selected={filter === option}
              onPress={() => setFilter(option)}
            />
          ))}
        </View>
      ) : null}
    </View>
  );

  const footer =
    mode === "sync" ? (
      <View style={{paddingVertical: theme.spacing.lg}}>
        <AppButton
          fullWidth
          label={t("musicImport.sync.apply")}
          testID={"music-import-apply"}
          onPress={importer.applySync}
        />
      </View>
    ) : (
      <ImportSaveForm
        availableTargets={importer.availableTargets}
        count={count}
        name={importer.name}
        target={importer.target}
        targetLocked={!!importer.saveProgress?.playlistId}
        onNameChange={importer.setName}
        onSave={importer.save}
        onTargetChange={importer.setTarget}
      />
    );

  return (
    <FlatList
      ListEmptyComponent={
        matches.length > 0 ? (
          <AppText
            align={"center"}
            color={"textSecondary"}
            variant={"bodySmall"}>
            {t("musicImport.filter.empty")}
          </AppText>
        ) : undefined
      }
      ListFooterComponent={footer}
      ListHeaderComponent={header}
      contentContainerStyle={{gap: theme.spacing.sm, padding: theme.spacing.lg}}
      data={rows}
      keyExtractor={item => String(item.index)}
      keyboardShouldPersistTaps={"handled"}
      renderItem={renderItem}
      testID={"music-import-review"}
    />
  );
}

const styles = StyleSheet.create({
  filters: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
});
