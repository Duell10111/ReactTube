import {
  CommonActions,
  NavigationRouteContext,
  useNavigation,
} from "@react-navigation/native";
import {useCallback, useContext} from "react";
import {Platform} from "react-native";

import {useVideoSession} from "@/context/VideoSessionContext";
import {opensInVideoSession} from "@/context/videoSessionModel";
import type {NativeStackProp} from "@/navigation/types";
import Logger from "@/utils/Logger";
import type {YTNodes} from "@/utils/Youtube";

const LOGGER = Logger.extend("OPEN_VIDEO");

function isVideoRoute(route: {name: string}): boolean {
  return route.name === "VideoScreen";
}

export interface OpenVideoParams {
  videoId: string;
  navEndpoint?: YTNodes.NavigationEndpoint;
  reel?: boolean;
  startSeconds?: number;
}

/**
 * Opens a video wherever it belongs: on phones and tablets in the persistent
 * watch session (which replaces whatever plays there), on TV and for shorts
 * on the video route.
 */
export default function useOpenVideo() {
  const navigation = useNavigation<NativeStackProp>();
  // Not `useRoute`: that throws where there is no screen around the caller,
  // such as the watch host or the playlist-manager sheet beside the navigator.
  const currentRouteName = useContext(NavigationRouteContext)?.name;
  const session = useVideoSession();

  return useCallback(
    (params: OpenVideoParams, options?: {seekIfPlaying?: boolean}) => {
      if (opensInVideoSession({isTV: Platform.isTV, reel: params.reel})) {
        // A video opened from a short leaves the shorts player, which would
        // otherwise keep playing underneath the watch host.
        if (currentRouteName === "VideoScreen" && navigation.canGoBack()) {
          navigation.goBack();
        }
        session.open(
          {
            videoId: params.videoId,
            navEndpoint: params.navEndpoint,
            startSeconds: params.startSeconds,
          },
          options,
        );
        return;
      }

      // Shorts take the whole screen with their own player; a video left
      // running in the mini player would play underneath them.
      session.close();

      if (currentRouteName === "VideoScreen") {
        LOGGER.debug("Replacing video screen");
        navigation.replace("VideoScreen", params);
      } else if (navigation.getState()?.routes.some(isVideoRoute)) {
        LOGGER.debug("Removing existing video screens");
        navigation.dispatch(state => {
          const routes = state.routes.filter(route => !isVideoRoute(route));
          routes.push({
            name: "VideoScreen",
            params: {
              ...params,
              // Kept from the previous helper: the plain ID resolves the same
              // video when the stacked screen is replaced.
              navEndpoint: params.videoId,
            },
            // The route is created without a key on purpose.
          } as unknown as (typeof routes)[number]);

          return CommonActions.reset({
            ...state,
            routes,
            index: routes.length - 1,
          });
        });
      } else {
        navigation.navigate("VideoScreen", params);
      }
    },
    [currentRouteName, navigation, session],
  );
}
