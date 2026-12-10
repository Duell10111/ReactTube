import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import type {OnExternalPlaybackChangeData} from "react-native-video";

import {AirPlayRouteInfo, useAirPlayRoute} from "./useAirPlayRoute";

import type {PlaybackStep} from "@/utils/PlaybackLadder";
import {
  AIRPLAY_SOURCE_SWITCH_GRACE_MS,
  AirPlayHandoffMonitor,
  canHandOffToAirPlay,
  decideExternalPlayback,
} from "@/utils/airplay/AirPlayPlayback";

export interface AirPlaySession {
  route: AirPlayRouteInfo;
  /**
   * The player went to an AirPlay device during this AirPlay session. Stays
   * set while the route lasts, so the next video starts on a source the Apple
   * TV can load. Pass it to `useVideoDetails` as `preferAirPlaySources`.
   */
  requested: boolean;
  /** The picture currently plays on the AirPlay device. */
  externalActive: boolean;
  onExternalPlaybackChange: (data: OnExternalPlaybackChangeData) => void;
}

/**
 * The part of the AirPlay state that has to exist before the video source is
 * chosen. `useExternalPlaybackGuard` adds the part that depends on the source.
 */
export function useAirPlaySession(): AirPlaySession {
  const route = useAirPlayRoute();
  const [requested, setRequested] = useState(false);
  const [externalActive, setExternalActive] = useState(false);

  // Back on the phone: the next AirPlay session starts from scratch. Only
  // the transition counts, so a route state that arrives late cannot clear a
  // request the player just made.
  const routeWasActive = useRef(route.airPlayActive);
  useEffect(() => {
    if (routeWasActive.current && !route.airPlayActive) {
      setRequested(false);
    }
    routeWasActive.current = route.airPlayActive;
  }, [route.airPlayActive]);

  const onExternalPlaybackChange = useCallback(
    (data: OnExternalPlaybackChangeData) => {
      setExternalActive(data.isExternalPlaybackActive);
      if (data.isExternalPlaybackActive) setRequested(true);
    },
    [],
  );

  return useMemo(
    () => ({route, requested, externalActive, onExternalPlaybackChange}),
    [route, requested, externalActive, onExternalPlaybackChange],
  );
}

interface GuardOptions {
  /** The video; a new one gets a fresh handoff attempt. */
  videoId: string | undefined;
  /** The source currently handed to the player. */
  source: PlaybackStep | undefined;
  paused: boolean;
}

export interface ExternalPlaybackGuard {
  /** Pass to the player; `undefined` keeps its default. */
  allowsExternalPlayback: boolean | undefined;
  /**
   * AirPlay video does not work for this video and the player stays local:
   * the UI should suggest screen mirroring (stage 2).
   */
  mirroringFallback: boolean;
  /** The suggestion was not dismissed yet. */
  showMirroringHint: boolean;
  dismissMirroringHint: () => void;
  /** Feed the player's progress, to notice a handoff that never plays. */
  reportProgress: (seconds: number) => void;
  /** Feed player errors. */
  reportError: () => void;
}

/**
 * Falls back to local playback when AirPlay video cannot work — see
 * `docs/plans/AIRPLAY_SUPPORT_PLAN.md`, "Fallback-Strategie für Video".
 */
export function useExternalPlaybackGuard(
  session: AirPlaySession,
  {videoId, source, paused}: GuardOptions,
): ExternalPlaybackGuard {
  const {requested, externalActive, route} = session;
  const [handoffFailed, setHandoffFailed] = useState(false);
  const [incompatibleSource, setIncompatibleSource] = useState(false);
  const [hintDismissed, setHintDismissed] = useState(false);

  const monitorRef = useRef<AirPlayHandoffMonitor>(undefined);
  monitorRef.current ??= new AirPlayHandoffMonitor({
    onFailure: () => setHandoffFailed(true),
  });
  useEffect(() => () => monitorRef.current?.dispose(), []);

  useEffect(() => {
    monitorRef.current?.setExternal(externalActive);
  }, [externalActive]);

  useEffect(() => {
    monitorRef.current?.setPaused(paused);
  }, [paused]);

  // Every source gets its own handoff attempt.
  const sourceUri = source?.uri;
  useEffect(() => {
    monitorRef.current?.reset();
    setHandoffFailed(false);
  }, [sourceUri]);

  useEffect(() => {
    setHintDismissed(false);
  }, [videoId]);

  useEffect(() => {
    if (!requested) {
      setHandoffFailed(false);
      setHintDismissed(false);
    }
  }, [requested]);

  // A source that cannot be handed off gets a moment to be replaced by one
  // that can; only if it stays does the player fall back to local playback.
  const compatible = canHandOffToAirPlay(source);
  useEffect(() => {
    if (!requested || !sourceUri || compatible) {
      setIncompatibleSource(false);
      return;
    }
    const timer = setTimeout(
      () => setIncompatibleSource(true),
      AIRPLAY_SOURCE_SWITCH_GRACE_MS,
    );
    return () => clearTimeout(timer);
  }, [requested, sourceUri, compatible]);

  const decision = decideExternalPlayback({
    requested,
    incompatibleSource,
    handoffFailed,
  });

  const reportProgress = useCallback((seconds: number) => {
    monitorRef.current?.progress(seconds);
  }, []);
  const reportError = useCallback(() => {
    monitorRef.current?.error();
  }, []);
  const dismissMirroringHint = useCallback(() => setHintDismissed(true), []);

  return {
    allowsExternalPlayback: route.supported
      ? decision.allowExternalPlayback
      : undefined,
    mirroringFallback: decision.suggestMirroring,
    showMirroringHint: decision.suggestMirroring && !hintDismissed,
    dismissMirroringHint,
    reportProgress,
    reportError,
  };
}
