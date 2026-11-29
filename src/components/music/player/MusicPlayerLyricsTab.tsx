import React from "react";
import {ScrollView, StyleSheet, View} from "react-native";

import {MusicPlayerSyncedLyrics} from "./MusicPlayerSyncedLyrics";

import {useMusikPlayerContext} from "@/context/MusicPlayerContext";
import useMusicLyrics from "@/hooks/music/useMusicLyrics";
import {useTranslation} from "@/localization";
import {AppText, EmptyState, ErrorState, Skeleton} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";

// Varying widths so the placeholder reads as lines of text, not a table; null
// leaves a stanza gap.
const skeletonLineWidths: (`${number}%` | null)[] = [
  "72%",
  "58%",
  "80%",
  "64%",
  null,
  "70%",
  "52%",
];

export function MusicPlayerLyricsTab() {
  const {currentItem} = useMusikPlayerContext();
  const {t} = useTranslation();
  const {theme} = useAppTheme();
  const {lyrics, unavailable, loading, error, retry} = useMusicLyrics(
    currentItem?.id ?? "",
  );

  if (loading) {
    return (
      <View
        accessibilityLabel={t("music.lyrics.loading")}
        accessibilityRole={"progressbar"}
        style={{gap: theme.spacing.md, padding: theme.spacing.lg}}>
        {skeletonLineWidths.map((width, index) =>
          width ? (
            <Skeleton key={`line-${index}`} height={20} width={width} />
          ) : (
            <View key={`line-${index}`} style={{height: theme.spacing.sm}} />
          ),
        )}
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.centered}>
        <ErrorState message={t("music.lyrics.error")} onRetry={retry} />
      </View>
    );
  }

  if (unavailable || !lyrics) {
    return (
      <View style={styles.centered}>
        <EmptyState
          message={t("music.lyrics.unavailable.message")}
          title={t("music.lyrics.unavailable.title")}
        />
      </View>
    );
  }

  if (lyrics.synced) {
    return <MusicPlayerSyncedLyrics lyrics={lyrics} />;
  }

  return (
    <ScrollView
      contentContainerStyle={{
        padding: theme.spacing.lg,
        gap: theme.spacing.lg,
      }}
      testID={"music-lyrics"}>
      <AppText numberOfLines={0} selectable variant={"titleSmall"}>
        {lyrics.lines.map(line => line.text).join("\n")}
      </AppText>
      {lyrics.source ? (
        <AppText color={"textSecondary"} variant={"bodySmall"}>
          {lyrics.source}
        </AppText>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    justifyContent: "center",
  },
});
