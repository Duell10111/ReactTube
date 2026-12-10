import {
  NativeModule,
  requireNativeView,
  requireOptionalNativeModule,
} from "expo";
import type {ComponentType} from "react";

import type {
  AirPlayRouteButtonProps,
  AirPlayRouteModuleEvents,
  NativeRouteState,
} from "./AirPlayRoute.types";

/**
 * AirPlay route picker and route state — see
 * `docs/plans/AIRPLAY_SUPPORT_PLAN.md`, phase 2.
 */
declare class AirPlayRouteModule extends NativeModule<AirPlayRouteModuleEvents> {
  getRouteState(): Promise<NativeRouteState>;
}

const airPlayRoute =
  requireOptionalNativeModule<AirPlayRouteModule>("AirPlayRoute");

/** False on Android, on web, and in builds made before the module existed. */
export const isAirPlayRouteAvailable = !!airPlayRoute;

let nativeButton: ComponentType<AirPlayRouteButtonProps> | undefined;

/**
 * The native button, resolved on first use: asking for a view of a module
 * that is not linked throws.
 */
export function getNativeAirPlayButton():
  | ComponentType<AirPlayRouteButtonProps>
  | undefined {
  if (!airPlayRoute) return undefined;
  nativeButton ??= requireNativeView<AirPlayRouteButtonProps>("AirPlayRoute");
  return nativeButton;
}

export default airPlayRoute;
