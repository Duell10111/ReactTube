import {NativeStackScreenProps} from "@react-navigation/native-stack";
import React, {useEffect} from "react";

import ReelVideoScreen from "./ReelVideoScreen";

import {useVideoSession} from "@/context/VideoSessionContext";
import {RootStackParamList} from "@/navigation/RootStackNavigator";

type Props = NativeStackScreenProps<RootStackParamList, "VideoScreen">;

export default function VideoScreenWrapper(props: Props) {
  if (props.route.params.reel) {
    return <ReelVideoScreen {...props} />;
  }

  return <VideoSessionRedirect {...props} />;
}

/**
 * Phone and tablet videos play in the persistent watch host above the
 * navigation, not on this route. Entries that still arrive here (launch
 * arguments, links, Siri) hand the video to the session and remove the route
 * again, so they need no special handling.
 */
function VideoSessionRedirect({route, navigation}: Props) {
  const {open} = useVideoSession();
  const {videoId, navEndpoint, startSeconds} = route.params;

  useEffect(() => {
    open({videoId, navEndpoint, startSeconds});
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.replace("Home");
    }
    // Runs once per route: the route is gone right after.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}
