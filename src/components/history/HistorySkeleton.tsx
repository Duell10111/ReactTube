import React from "react";
import {StyleSheet, View} from "react-native";

import {useTranslation} from "@/localization";
import {Skeleton} from "@/ui/components";
import {getMediaListRowThumbnailWidth} from "@/ui/patterns/MediaListRow";
import {mediaCardAspectRatio} from "@/ui/patterns/mediaCardModel";
import {useAppTheme} from "@/ui/theme";

const rowCount = 6;

interface HistorySkeletonProps {
  /** Width of a list row. */
  width: number;
  horizontalPadding: number;
}

/**
 * Loading state of the touch history in the shape of its list rows, so the
 * first page does not reflow when it arrives.
 */
export function HistorySkeleton({
  width,
  horizontalPadding,
}: HistorySkeletonProps) {
  const {theme} = useAppTheme();
  const {t} = useTranslation();
  const thumbnailWidth = getMediaListRowThumbnailWidth(width);
  const lineHeight = theme.typography.bodySmall.lineHeight;

  return (
    <View
      accessibilityLabel={t("feed.loading")}
      accessibilityRole={"progressbar"}
      style={{
        paddingHorizontal: horizontalPadding,
        paddingTop: theme.spacing.lg,
      }}>
      <Skeleton
        height={theme.typography.titleMedium.lineHeight}
        radius={theme.radii.control}
        width={120}
      />
      {Array.from({length: rowCount}, (_value, index) => (
        <View
          key={`history-skeleton-${index}`}
          style={[
            styles.row,
            {gap: theme.spacing.md, paddingVertical: theme.spacing.sm},
          ]}>
          <Skeleton
            height={Math.round(thumbnailWidth / mediaCardAspectRatio.wide)}
            radius={theme.radii.card}
            width={thumbnailWidth}
          />
          <View style={[styles.text, {gap: theme.spacing.xs}]}>
            <Skeleton height={lineHeight} radius={theme.radii.control} />
            <Skeleton
              height={lineHeight}
              radius={theme.radii.control}
              width={"70%"}
            />
            <Skeleton
              height={lineHeight}
              radius={theme.radii.control}
              width={"45%"}
            />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  text: {
    flex: 1,
  },
});
