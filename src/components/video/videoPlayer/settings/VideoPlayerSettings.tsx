import {useNavigation} from "@react-navigation/native";
import React from "react";
import {FlatList} from "react-native";

import {VideoMenuContainer} from "@/components/general/VideoMenuContainer";
import {VideoMenuTextItem} from "@/components/video/videoPlayer/settings/VideoMenuTextItem";
import {useAppData} from "@/context/AppDataContext";
import {useTranslation} from "@/localization";
import {RootNavProp} from "@/navigation/RootStackNavigator";
import {AppText} from "@/ui/components";

export function VideoPlayerSettings() {
  const navigation = useNavigation<RootNavProp>();
  const {appSettings} = useAppData();
  const {t} = useTranslation();
  const options = [
    ...(!appSettings.vlcEnabled
      ? [
          {
            title: t("settings.playbackSource"),
            screen: "VideoPlayerResolution" as const,
            iconName: "high-quality" as const,
          },
        ]
      : []),
    {
      title: t("settings.videoQuality"),
      screen: "VideoPlayerQuality" as const,
      iconName: "hd" as const,
    },
    {
      title: t("video.player.speed"),
      screen: "VideoPlayerPlaySpeed" as const,
      iconName: "speed" as const,
    },
    {
      title: t("video.player.language"),
      screen: "VideoPlayerLanguage" as const,
      iconName: "audiotrack" as const,
    },
    {
      title: t("video.player.subtitles"),
      screen: "VideoPlayerSubtitles" as const,
      iconName: "closed-caption" as const,
    },
    {
      title: t("settings.sponsorBlock"),
      screen: "VideoPlayerSponsorBlock" as const,
      iconName: "skip-next" as const,
    },
  ];

  const renderItem = ({item}: {item: (typeof options)[number]}) => {
    return (
      <VideoMenuTextItem
        item={item.title}
        iconName={item.iconName}
        onPress={() => navigation.navigate(item.screen)}
      />
    );
  };

  return (
    <VideoMenuContainer>
      <FlatList
        data={options}
        renderItem={renderItem}
        ListHeaderComponent={
          <AppText variant={"titleMedium"}>
            {t("video.player.settings")}
          </AppText>
        }
      />
    </VideoMenuContainer>
  );
}
