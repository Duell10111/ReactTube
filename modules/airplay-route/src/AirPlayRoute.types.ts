import type {ViewProps} from "react-native";

/** What the native side knows about the current output route. */
export type NativeRouteState = {
  /** Audio (and, for video handoff, video) currently goes to an AirPlay device. */
  airPlayActive: boolean;
  /** Name of that device as the system shows it, e.g. "Living Room". */
  routeName?: string;
  /** A second screen is attached — AirPlay screen mirroring or a cable. */
  externalDisplayConnected: boolean;
  /** The main screen is mirrored or recorded. */
  screenCaptured: boolean;
  /** The system sees AirPlay targets besides the device itself. */
  routesDetected: boolean;
};

export type AirPlayRouteModuleEvents = {
  onRouteChange: (state: NativeRouteState) => void;
};

export type AirPlayRouteButtonProps = ViewProps & {
  /** Icon color while no AirPlay route is active. */
  tintColor?: string;
  /** Icon color while an AirPlay route is active. */
  activeTintColor?: string;
  /** Lists Apple TVs and AirPlay TVs before speakers, for video. */
  prioritizesVideoDevices?: boolean;
};
