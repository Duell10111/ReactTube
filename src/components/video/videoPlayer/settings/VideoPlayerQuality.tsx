import React from "react";
import {FlatList} from "react-native";

import {VideoMenuContainer} from "@/components/general/VideoMenuContainer";
import {VideoMenuTextItem} from "@/components/video/videoPlayer/settings/VideoMenuTextItem";
import {useVideoPlayerSettings} from "@/components/video/videoPlayer/settings/VideoPlayerSettingsContext";
import {useAppData} from "@/context/AppDataContext";
import {useTranslation} from "@/localization";
import {AppText} from "@/ui/components";
import {
  parseVideoQuality,
  selectedVideoQualityOption,
  videoQualityLabel,
  videoQualityOptionsFor,
  type VideoQuality,
} from "@/utils/VideoQuality";

/** TV player menu page that pins the video quality. */
export function VideoPlayerQuality() {
  const {appSettings, updateSettings} = useAppData();
  const {t} = useTranslation();
  const {qualityTiers} = useVideoPlayerSettings();
  const options = videoQualityOptionsFor(qualityTiers);
  const selected = selectedVideoQualityOption(
    parseVideoQuality(appSettings),
    options,
  );

  const renderItem = ({item}: {item: VideoQuality}) => {
    const label = videoQualityLabel(item);
    return (
      <VideoMenuTextItem
        selected={selected === item}
        item={t(label.key, label.values)}
        onPress={() => updateSettings({videoQuality: item})}
      />
    );
  };

  return (
    <VideoMenuContainer>
      <FlatList
        data={options}
        keyExtractor={item => String(item)}
        renderItem={renderItem}
        ListHeaderComponent={
          <AppText variant={"titleMedium"}>
            {t("settings.videoQuality")}
          </AppText>
        }
      />
    </VideoMenuContainer>
  );
}
