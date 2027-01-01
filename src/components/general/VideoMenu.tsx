import {useNavigation} from "@react-navigation/native";
import {NativeStackScreenProps} from "@react-navigation/native-stack";
import {Image} from "expo-image";
import React from "react";
import {StyleSheet, TVFocusGuideView, View} from "react-native";

import {VideoMenuContainer} from "@/components/general/VideoMenuContainer";
import {ElementData} from "@/extraction/Types";
import useFeedbackEntries from "@/hooks/general/useFeedbackEntries";
import useVideoMenuActions from "@/hooks/general/useVideoMenuActions";
import {useTranslation} from "@/localization";
import {RootStackParamList} from "@/navigation/RootStackNavigator";
import {NativeStackProp} from "@/navigation/types";
import {AppListItem, AppText} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";

export function VideoMenuScreen({
  route,
}: NativeStackScreenProps<RootStackParamList, "VideoMenuContext">) {
  return (
    <VideoMenuContainer>
      <VideoMenuContent data={route.params.element} />
    </VideoMenuContainer>
  );
}

function VideoMenuContent({data: orgData}: {data: ElementData}) {
  const navigation = useNavigation<NativeStackProp>();
  const {data, actions, showChannel, openChannel, actionTitle, runAction} =
    useVideoMenuActions(orgData);
  // The original element: the feed finds its entry by it.
  const {feedbackEntries, sendFeedback} = useFeedbackEntries(orgData);
  const {t} = useTranslation();
  const {theme} = useAppTheme();

  return (
    <>
      <View style={[styles.infoContainer, {gap: theme.spacing.sm}]}>
        <Image
          style={styles.infoImage}
          source={{
            uri: data?.thumbnailImage?.url,
          }}
          contentFit={"contain"}
        />
        <AppText variant={"titleMedium"}>{data?.title}</AppText>
        <AppText color={"textSecondary"}>{data?.author?.name}</AppText>
      </View>
      {/* tvOS starts the panel on the second entry without the guide, and
          Android TV only moves focus into it through the preferred entry.
          The traps keep Android TV from losing focus to the screen behind
          the panel, where it could not find its way back. */}
      <TVFocusGuideView
        autoFocus
        trapFocusDown
        trapFocusLeft
        trapFocusRight
        trapFocusUp>
        {showChannel ? (
          <VideoMenuItem
            preferredFocus
            title={t("menu.channel")}
            onPress={() =>
              openChannel(channelId =>
                navigation.replace("ChannelScreen", {channelId}),
              )
            }
          />
        ) : null}
        {actions.map((action, index) => (
          <VideoMenuItem
            key={action.kind + index}
            title={actionTitle(action)}
            onPress={() =>
              runAction(action, {
                onDone: () => navigation.goBack(),
                onAddToPlaylist: videoId =>
                  navigation.replace("PlaylistManagerContextMenu", {videoId}),
              })
            }
          />
        ))}
        {feedbackEntries.map(entry => (
          <VideoMenuItem
            key={entry.text}
            title={entry.text}
            onPress={() => sendFeedback(entry, () => navigation.goBack())}
          />
        ))}
      </TVFocusGuideView>
    </>
  );
}

interface ItemProps {
  title: string;
  onPress: () => void;
  preferredFocus?: boolean;
}

function VideoMenuItem({title, onPress, preferredFocus}: ItemProps) {
  return (
    <AppListItem
      hasTVPreferredFocus={preferredFocus}
      onPress={onPress}
      title={title}
    />
  );
}

const styles = StyleSheet.create({
  infoContainer: {
    alignSelf: "center",
    alignItems: "flex-start",
    justifyContent: "center",
    marginBottom: 10,
  },
  infoImage: {
    width: "100%",
    aspectRatio: 1.5,
    alignSelf: "center",
  },
});
