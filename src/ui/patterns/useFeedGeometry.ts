import {useCallback, useState} from "react";
import {useWindowDimensions, type LayoutChangeEvent} from "react-native";

import {
  getFeedContentPadding,
  getFeedGridLayout,
  getFeedLayoutClass,
  getFeedMetrics,
  getFeedRowPadding,
  splitFeedRowPadding,
  type FeedContentPadding,
  type FeedEdgeInsets,
  type FeedMetrics,
  type FeedRowPadding,
} from "./feedLayout";
import {getFeedListPerformance, type ListPerformance} from "./feedPerformance";

import {useVideoMiniPlayerInset} from "@/context/VideoSessionContext";
import {useAppChrome} from "@/ui/layout";
import {spacing} from "@/ui/theme";

export interface FeedGeometry {
  metrics: FeedMetrics;
  cardWidth: number;
  /** Padding of the scroll content, including the TV overscan margin. */
  contentPadding: FeedContentPadding;
  /** The horizontal padding the rows carry; see `getFeedRowPadding`. */
  rowPadding: FeedRowPadding;
  /**
   * Margin the feed's focus region keeps outside itself on TV, so the region
   * starts at the first card and a Left press reaches the navigation rail.
   */
  leadingInset: number;
  /** Virtualization settings, which differ because the remote needs depth. */
  performance: ListPerformance;
  onLayout: (event: LayoutChangeEvent) => void;
}

/**
 * Column count and card width of a feed. The list reports its real width, which
 * already accounts for the navigation rail, the safe areas, and split layouts;
 * the window width is only the first guess before the first layout pass.
 *
 * That measured width also decides the column count, so a feed in a narrow
 * column lays itself out as the narrow feed it is.
 */
export function useFeedGeometry(
  insetsOverride?: FeedEdgeInsets,
  reelGrid = false,
): FeedGeometry {
  const {layout, railWidth, insets, contentInsets} = useAppChrome();
  const {width: windowWidth} = useWindowDimensions();
  const [measuredWidth, setMeasuredWidth] = useState(() =>
    Math.max(0, windowWidth - railWidth - insets.left - insets.right),
  );
  const feedLayout = getFeedLayoutClass(measuredWidth, layout);
  const baseMetrics = getFeedMetrics(feedLayout);
  const miniPlayerInset = useVideoMiniPlayerInset();
  const basePadding = getFeedContentPadding(
    feedLayout,
    baseMetrics,
    insetsOverride ?? contentInsets,
  );
  // The video mini player floats above the bottom of every screen, so the
  // last entry has to scroll clear of it.
  const contentPadding = {
    ...basePadding,
    paddingBottom: basePadding.paddingBottom + miniPlayerInset,
  };
  const {leadingInset, rowPadding} = splitFeedRowPadding(
    feedLayout,
    getFeedRowPadding(contentPadding, spacing.sm),
  );

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const {width} = event.nativeEvent.layout;

    setMeasuredWidth(previous => (previous === width ? previous : width));
  }, []);

  const {metrics, cardWidth} = getFeedGridLayout(
    feedLayout,
    measuredWidth,
    baseMetrics,
    // The list reports its width from inside the leading margin, so on TV
    // that margin is already gone by the time the cards are measured.
    Math.max(
      0,
      contentPadding.paddingStart + contentPadding.paddingEnd - leadingInset,
    ),
    reelGrid,
  );

  return {
    metrics,
    cardWidth,
    contentPadding,
    rowPadding,
    leadingInset,
    performance: getFeedListPerformance(feedLayout),
    onLayout,
  };
}
