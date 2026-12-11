import React from "react";
import {StyleSheet, View} from "react-native";

import type {SyncState} from "@/hooks/music/usePlaylistImport";
import {useTranslation} from "@/localization";
import {entryId} from "@/musicImport/sourceKey";
import type {ImportEntry, SyncMode} from "@/musicImport/types";
import {AppText, Chip} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";

interface ImportSyncSummaryProps {
  sync: SyncState;
  onModeChange: (mode: SyncMode) => void;
  onToggleRemoval: (videoId: string) => void;
  onToggleRestored: (entryId: string) => void;
}

function EntryToggle({
  entry,
  active,
  label,
  onPress,
}: {
  entry: ImportEntry;
  active: boolean;
  label: string;
  onPress: () => void;
}) {
  const {theme} = useAppTheme();
  return (
    <View style={[styles.entry, {gap: theme.spacing.sm}]}>
      <View style={styles.copy}>
        <AppText
          numberOfLines={1}
          style={active ? undefined : styles.struck}
          variant={"bodySmall"}>
          {entry.title}
        </AppText>
        <AppText
          color={"textSecondary"}
          numberOfLines={1}
          variant={"labelSmall"}>
          {entry.artists.join(", ")}
        </AppText>
      </View>
      <Chip label={label} selected={!active} onPress={onPress} />
    </View>
  );
}

/** What a sync will change, with the choices that belong to the user. */
export function ImportSyncSummary({
  sync,
  onModeChange,
  onToggleRemoval,
  onToggleRestored,
}: ImportSyncSummaryProps) {
  const {t} = useTranslation();
  const {theme} = useAppTheme();
  const diff = sync.diff;
  if (!diff) {
    return null;
  }
  const mirror = sync.link.syncMode === "mirror";

  return (
    <View style={{gap: theme.spacing.md, paddingBottom: theme.spacing.md}}>
      <AppText variant={"titleSmall"}>
        {t("musicImport.sync.summary", {
          added: diff.toAdd.length,
          removed: diff.removedFromSource.length,
          skipped: diff.skippedByUser.length,
        })}
      </AppText>

      {sync.nameMismatch && sync.source ? (
        <AppText style={{color: theme.colors.warning}} variant={"bodySmall"}>
          {t("musicImport.sync.nameMismatch", {
            name: sync.source.name,
            expected: sync.link.sourceName,
          })}
        </AppText>
      ) : null}
      {diff.unseen.length > 0 ? (
        <AppText color={"textSecondary"} variant={"bodySmall"}>
          {t("musicImport.sync.unseen")}
        </AppText>
      ) : null}

      <View style={{gap: theme.spacing.sm}}>
        <AppText variant={"label"}>{t("musicImport.sync.mode")}</AppText>
        <View style={[styles.row, {gap: theme.spacing.sm}]}>
          <Chip
            label={t("musicImport.sync.modeAddOnly")}
            selected={!mirror}
            onPress={() => onModeChange("addOnly")}
          />
          <Chip
            label={t("musicImport.sync.modeMirror")}
            selected={mirror}
            onPress={() => onModeChange("mirror")}
          />
        </View>
      </View>

      {mirror && diff.toRemove.length > 0 ? (
        <View style={{gap: theme.spacing.sm}}>
          <AppText variant={"label"}>{t("musicImport.sync.removals")}</AppText>
          {diff.toRemove.map(removal => (
            <EntryToggle
              key={removal.videoId}
              active={!sync.keptRemovals.includes(removal.videoId)}
              entry={removal.entries[0]}
              label={t("musicImport.sync.keep")}
              onPress={() => onToggleRemoval(removal.videoId)}
            />
          ))}
        </View>
      ) : null}
      {mirror && diff.keptShared.length > 0 ? (
        <AppText color={"textSecondary"} variant={"bodySmall"}>
          {t("musicImport.sync.removalsKept", {count: diff.keptShared.length})}
        </AppText>
      ) : null}

      {diff.skippedByUser.length > 0 ? (
        <View style={{gap: theme.spacing.sm}}>
          <AppText variant={"label"}>{t("musicImport.sync.skipped")}</AppText>
          <AppText color={"textSecondary"} variant={"bodySmall"}>
            {t("musicImport.sync.skippedHint")}
          </AppText>
          {diff.skippedByUser.map(entry => {
            const id = entryId(entry);
            const restored = sync.restored.includes(id);
            return (
              <View key={id} style={[styles.entry, {gap: theme.spacing.sm}]}>
                <View style={styles.copy}>
                  <AppText numberOfLines={1} variant={"bodySmall"}>
                    {entry.title}
                  </AppText>
                  <AppText
                    color={"textSecondary"}
                    numberOfLines={1}
                    variant={"labelSmall"}>
                    {entry.artists.join(", ")}
                  </AppText>
                </View>
                <Chip
                  label={t("musicImport.sync.restore")}
                  selected={restored}
                  onPress={() => onToggleRestored(id)}
                />
              </View>
            );
          })}
        </View>
      ) : null}

      {diff.toAdd.length > 0 ? (
        <AppText variant={"label"}>{t("musicImport.sync.newTracks")}</AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  copy: {
    flex: 1,
    minWidth: 0,
  },
  entry: {
    alignItems: "center",
    flexDirection: "row",
  },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  struck: {
    textDecorationLine: "line-through",
  },
});
