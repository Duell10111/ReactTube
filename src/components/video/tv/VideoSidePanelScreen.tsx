import type {NativeStackScreenProps} from "@react-navigation/native-stack";
import React, {useEffect, useState} from "react";
import {StyleSheet, View} from "react-native";

import {VideoSidePanel, type VideoSidePanelTab} from "./VideoSidePanel";

import {useVideoSidePanel} from "@/context/VideoSidePanelContext";
import useVideoComments from "@/hooks/comments/useVideoComments";
import useLiveChat from "@/hooks/liveChat/useLiveChat";
import type {RootStackParamList} from "@/navigation/RootStackNavigator";

type Props = NativeStackScreenProps<RootStackParamList, "VideoPlayerInfo">;

/** Native-stack modal that isolates the detail panel from the player controls. */
export function VideoSidePanelScreen({navigation}: Props) {
  const {data, clear} = useVideoSidePanel();
  const [tab, setTab] = useState<VideoSidePanelTab>(
    data?.initialTab ?? "details",
  );
  const comments = useVideoComments(
    data?.videoId ?? "",
    Boolean(data) && tab === "comments",
  );
  const liveChat = useLiveChat(
    data?.videoId ?? "",
    data?.model.channel?.id,
    Boolean(data?.model.livestream) && tab === "liveChat",
  );

  useEffect(() => {
    if (!data) {
      navigation.goBack();
    }
  }, [data, navigation]);

  useEffect(() => clear, [clear]);

  if (!data) {
    return null;
  }

  return (
    <View style={styles.screen}>
      <VideoSidePanel
        comments={comments}
        liveChat={liveChat}
        model={data.model}
        onClose={() => navigation.goBack()}
        onTabChange={setTab}
        queueEntries={data.queueEntries}
        tab={tab}
        visible
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
});
