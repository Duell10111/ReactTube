import React, {useCallback, useEffect, useRef} from "react";
import {
  Pressable,
  ScrollView,
  type LayoutChangeEvent,
  type LayoutRectangle,
  type ScrollViewInstance,
} from "react-native";

import {useMusikPlayerContext} from "@/context/MusicPlayerContext";
import useActiveLyricIndex from "@/hooks/music/useActiveLyricIndex";
import {useTranslation} from "@/localization";
import {AppText} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";
import type {MusicLyrics} from "@/utils/music/Lyrics";

/** How long auto-scroll stays paused after the user scrolled by hand. */
const MANUAL_SCROLL_PAUSE_MS = 3000;
/** Keeps the active line in the upper third, leaving room for what follows. */
const ACTIVE_LINE_VIEWPORT_OFFSET = 0.3;

interface Props {
  lyrics: MusicLyrics;
}

/** Lyrics that follow playback and seek to a line when it is tapped. */
export function MusicPlayerSyncedLyrics({lyrics}: Props) {
  const {seek} = useMusikPlayerContext();
  const {t} = useTranslation();
  const {theme} = useAppTheme();
  const activeIndex = useActiveLyricIndex(lyrics);

  const scrollRef = useRef<ScrollViewInstance>(null);
  const lineLayouts = useRef<LayoutRectangle[]>([]);
  const viewportHeight = useRef(0);
  const manualScroll = useRef(false);
  const resumeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Read by the resume timer and line layouts, which fire after render.
  const activeIndexRef = useRef(activeIndex);

  const scrollToLine = useCallback((index: number, animated = true) => {
    const layout = lineLayouts.current[index];
    if (!layout || manualScroll.current) {
      return;
    }
    scrollRef.current?.scrollTo({
      y: Math.max(
        0,
        layout.y - viewportHeight.current * ACTIVE_LINE_VIEWPORT_OFFSET,
      ),
      animated,
    });
  }, []);

  useEffect(() => {
    activeIndexRef.current = activeIndex;
    scrollToLine(activeIndex);
  }, [activeIndex, scrollToLine]);

  useEffect(() => () => clearTimeout(resumeTimer.current), []);

  const pauseAutoScroll = useCallback(() => {
    clearTimeout(resumeTimer.current);
    manualScroll.current = true;
  }, []);

  const resumeAutoScrollLater = useCallback(() => {
    clearTimeout(resumeTimer.current);
    resumeTimer.current = setTimeout(() => {
      manualScroll.current = false;
      scrollToLine(activeIndexRef.current);
    }, MANUAL_SCROLL_PAUSE_MS);
  }, [scrollToLine]);

  const onLineLayout = useCallback(
    (index: number) => (event: LayoutChangeEvent) => {
      lineLayouts.current[index] = event.nativeEvent.layout;
      // Lines lay out after the first highlight; jump there without animation.
      if (index === activeIndexRef.current) {
        scrollToLine(index, false);
      }
    },
    [scrollToLine],
  );

  const onLinePress = useCallback(
    (startMs: number) => {
      clearTimeout(resumeTimer.current);
      manualScroll.current = false;
      seek(startMs / 1000);
    },
    [seek],
  );

  return (
    <ScrollView
      ref={scrollRef}
      contentContainerStyle={{
        padding: theme.spacing.lg,
        gap: theme.spacing.sm,
      }}
      onLayout={event => {
        viewportHeight.current = event.nativeEvent.layout.height;
      }}
      onMomentumScrollEnd={resumeAutoScrollLater}
      onScrollBeginDrag={pauseAutoScroll}
      onScrollEndDrag={resumeAutoScrollLater}
      testID={"music-lyrics-synced"}>
      {lyrics.lines.map((line, index) => {
        const active = index === activeIndex;
        return (
          <Pressable
            key={`${index}-${line.startMs}`}
            accessibilityHint={t("music.lyrics.seekHint")}
            accessibilityRole={"button"}
            accessibilityState={{selected: active}}
            onLayout={onLineLayout(index)}
            onPress={() => onLinePress(line.startMs ?? 0)}
            style={{paddingVertical: theme.spacing.xs}}>
            <AppText
              color={active ? "textPrimary" : "textSecondary"}
              numberOfLines={0}
              style={{opacity: active ? 1 : 0.6}}
              variant={"titleMedium"}>
              {line.text}
            </AppText>
          </Pressable>
        );
      })}
      {lyrics.source ? (
        <AppText
          color={"textSecondary"}
          style={{marginTop: theme.spacing.md}}
          variant={"bodySmall"}>
          {lyrics.source}
        </AppText>
      ) : null}
    </ScrollView>
  );
}
