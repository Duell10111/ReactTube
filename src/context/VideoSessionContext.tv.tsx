import React from "react";

import type {VideoSession, VideoSessionTarget} from "./videoSessionModel";

import {
  DEFAULT_MINI_CORNER,
  type MiniCorner,
} from "@/components/video/phone/miniPlayerModel";
import type {YTNodes} from "@/utils/Youtube";

export type PhoneVideoTarget = VideoSessionTarget<YTNodes.NavigationEndpoint>;
export type PhoneVideoSession = VideoSession<YTNodes.NavigationEndpoint>;

export interface VideoSessionContextValue {
  session?: PhoneVideoSession;
  minimizable: boolean;
  open: (target: PhoneVideoTarget) => void;
  replace: (target: PhoneVideoTarget) => void;
  minimize: () => void;
  expand: () => void;
  close: () => void;
  tabBarHeight: number;
  setTabBarHeight: (height: number) => void;
  miniCorner: MiniCorner;
  setMiniCorner: (corner: MiniCorner) => void;
}

const noop = () => {};

// TV opens every video through its route; there is no session and no mini
// player, so the API is inert.
const inactiveSession: VideoSessionContextValue = {
  minimizable: false,
  open: noop,
  replace: noop,
  minimize: noop,
  expand: noop,
  close: noop,
  tabBarHeight: 0,
  setTabBarHeight: noop,
  miniCorner: DEFAULT_MINI_CORNER,
  setMiniCorner: noop,
};

export function VideoSessionProvider({children}: {children?: React.ReactNode}) {
  return <>{children}</>;
}

export function useVideoSession(): VideoSessionContextValue {
  return inactiveSession;
}
