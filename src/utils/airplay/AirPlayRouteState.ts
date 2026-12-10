import type {NativeRouteState} from "../../../modules/airplay-route/src/AirPlayRoute.types.ts";

/** The route state as the players use it. */
export interface AirPlayRouteState {
  /** Audio, and possibly video, goes to an AirPlay device. */
  airPlayActive: boolean;
  /** The device name the system shows, when known. */
  routeName?: string;
  /** The screen is mirrored to a TV, so the TV shows what the phone shows. */
  mirroring: boolean;
  /** AirPlay targets are around; without any, the button only adds noise. */
  routesDetected: boolean;
}

export const INACTIVE_AIRPLAY_ROUTE: AirPlayRouteState = {
  airPlayActive: false,
  mirroring: false,
  routesDetected: false,
};

/**
 * Maps the native payload. A captured screen alone also means a screen
 * recording; only together with an AirPlay route does it mean mirroring.
 */
export function toAirPlayRouteState(
  state: Partial<NativeRouteState> | undefined,
): AirPlayRouteState {
  if (!state) return INACTIVE_AIRPLAY_ROUTE;
  const airPlayActive = state.airPlayActive === true;
  const routeName =
    airPlayActive && typeof state.routeName === "string" && state.routeName
      ? state.routeName
      : undefined;
  return {
    airPlayActive,
    ...(routeName ? {routeName} : {}),
    mirroring:
      state.externalDisplayConnected === true ||
      (state.screenCaptured === true && airPlayActive),
    // An active route proves a target exists, even before detection reports.
    routesDetected: state.routesDetected === true || airPlayActive,
  };
}
