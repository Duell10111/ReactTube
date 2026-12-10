import {useEffect, useMemo, useState} from "react";
import {Platform} from "react-native";

import AirPlayRoute from "../../../modules/airplay-route";

import {
  AirPlayRouteState,
  INACTIVE_AIRPLAY_ROUTE,
  toAirPlayRouteState,
} from "@/utils/airplay/AirPlayRouteState";

/**
 * AirPlay is offered on iPhone and iPad only: an Apple TV receives AirPlay,
 * and Android has no AirPlay at all.
 */
export const airPlaySupported =
  Platform.OS === "ios" && !Platform.isTV && !!AirPlayRoute;

export interface AirPlayRouteInfo extends AirPlayRouteState {
  supported: boolean;
}

/** The current AirPlay route, kept up to date by the native module. */
export function useAirPlayRoute(): AirPlayRouteInfo {
  const [state, setState] = useState(INACTIVE_AIRPLAY_ROUTE);

  useEffect(() => {
    if (!airPlaySupported || !AirPlayRoute) {
      return;
    }
    let active = true;
    const update = (next: Parameters<typeof toAirPlayRouteState>[0]) => {
      if (active) setState(toAirPlayRouteState(next));
    };
    const subscription = AirPlayRoute.addListener("onRouteChange", update);
    AirPlayRoute.getRouteState()
      .then(update)
      .catch(() => {
        // Without a state the button still works; the players just do not
        // learn about the route.
      });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  return useMemo(() => ({...state, supported: airPlaySupported}), [state]);
}
