import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";

import {
  initialVideoSessionState,
  reduceVideoSession,
  shouldCloseSessionForMusic,
  type VideoSession,
  type VideoSessionState,
  type VideoSessionTarget,
} from "./videoSessionModel";

import {MINI_PLAYER_HEIGHT} from "@/components/video/phone/miniPlayerModel";
import {useAppData} from "@/context/AppDataContext";
import {useMusikPlayerContext} from "@/context/MusicPlayerContext";
import {isOverlayPlayerEnabled} from "@/hooks/video/videoScreenHeader";
import type {YTNodes} from "@/utils/Youtube";

export type PhoneVideoTarget = VideoSessionTarget<YTNodes.NavigationEndpoint>;
export type PhoneVideoSession = VideoSession<YTNodes.NavigationEndpoint>;

export interface VideoSessionContextValue {
  session?: PhoneVideoSession;
  /**
   * Only the app's own overlay player can shrink into the mini player; with
   * the native controls the video stays expanded until it is closed.
   */
  minimizable: boolean;
  open: (target: PhoneVideoTarget) => void;
  /** Swaps the video in place, keeping the current presentation. */
  replace: (target: PhoneVideoTarget) => void;
  minimize: () => void;
  expand: () => void;
  close: () => void;
  /** Height of the bottom tab bar, measured by the tab navigator. */
  tabBarHeight: number;
  setTabBarHeight: (height: number) => void;
}

const noop = () => {};

const VideoSessionCtx = createContext<VideoSessionContextValue>({
  minimizable: false,
  open: noop,
  replace: noop,
  minimize: noop,
  expand: noop,
  close: noop,
  tabBarHeight: 0,
  setTabBarHeight: noop,
});

/** Set inside the watch host, whose own feed sits above the mini player. */
const HostScopeCtx = createContext(false);

/**
 * The phone/tablet video session. The player lives in a host above the
 * navigation instead of inside a stack screen, so it survives every tab and
 * screen change and can shrink into the mini player.
 */
export function VideoSessionProvider({children}: {children?: React.ReactNode}) {
  const [state, dispatch] = useReducer(
    reduceVideoSession<YTNodes.NavigationEndpoint>,
    initialVideoSessionState as VideoSessionState<YTNodes.NavigationEndpoint>,
  );
  const [tabBarHeight, setTabBarHeightState] = useState(0);
  const {appSettings} = useAppData();
  const minimizable = isOverlayPlayerEnabled(appSettings);
  const {playing, pause} = useMusikPlayerContext();
  const sessionActive = state.session !== undefined;

  const playingRef = useRef(playing);
  const wasPlaying = useRef(playing);

  // Music that starts while the video runs (from the music tab, say) ends
  // the video session.
  useEffect(() => {
    if (
      shouldCloseSessionForMusic(wasPlaying.current, playing, sessionActive)
    ) {
      dispatch({type: "close"});
    }
    wasPlaying.current = playing;
    playingRef.current = playing;
  }, [playing, sessionActive]);

  const open = useCallback(
    (target: PhoneVideoTarget) => {
      // Two players sharing the output would talk over each other.
      if (playingRef.current) {
        pause();
      }
      dispatch({type: "open", target});
    },
    [pause],
  );
  const replace = useCallback(
    (target: PhoneVideoTarget) => dispatch({type: "replace", target}),
    [],
  );
  const minimize = useCallback(
    () => dispatch({type: "minimize", allowed: minimizable}),
    [minimizable],
  );
  const expand = useCallback(() => dispatch({type: "expand"}), []);
  const close = useCallback(() => dispatch({type: "close"}), []);
  const setTabBarHeight = useCallback(
    (height: number) =>
      setTabBarHeightState(previous =>
        Math.abs(previous - height) < 0.5 ? previous : height,
      ),
    [],
  );

  const value = useMemo(
    () => ({
      session: state.session,
      minimizable,
      open,
      replace,
      minimize,
      expand,
      close,
      tabBarHeight,
      setTabBarHeight,
    }),
    [
      close,
      expand,
      minimizable,
      minimize,
      open,
      replace,
      setTabBarHeight,
      state.session,
      tabBarHeight,
    ],
  );

  return (
    <VideoSessionCtx.Provider value={value}>
      {children}
    </VideoSessionCtx.Provider>
  );
}

export function useVideoSession(): VideoSessionContextValue {
  return useContext(VideoSessionCtx);
}

/** Marks its subtree as part of the watch host. */
export function VideoSessionHostScope({
  children,
}: {
  children?: React.ReactNode;
}) {
  return <HostScopeCtx.Provider value>{children}</HostScopeCtx.Provider>;
}

/**
 * Room a scrolling screen has to leave at its bottom so the video mini player
 * does not cover its last entry. Zero inside the watch host itself.
 */
export function useVideoMiniPlayerInset(): number {
  const {session} = useVideoSession();
  const inHost = useContext(HostScopeCtx);
  return session && !inHost ? MINI_PLAYER_HEIGHT : 0;
}
