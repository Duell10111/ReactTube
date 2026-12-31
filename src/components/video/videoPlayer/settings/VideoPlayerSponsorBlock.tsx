import React from "react";
import {ScrollView} from "react-native";

import {VideoMenuContainer} from "@/components/general/VideoMenuContainer";
import {
  SponsorBlockCategories,
  SponsorBlockSwitch,
} from "@/components/settings/SponsorBlockItems";
import {useTranslation} from "@/localization";
import {AppText} from "@/ui/components";

/** TV player menu page for SponsorBlock; changes apply to the open video. */
export function VideoPlayerSponsorBlock() {
  const {t} = useTranslation();

  return (
    <VideoMenuContainer>
      <ScrollView>
        <AppText variant={"titleMedium"}>{t("settings.sponsorBlock")}</AppText>
        <SponsorBlockSwitch />
        <SponsorBlockCategories />
      </ScrollView>
    </VideoMenuContainer>
  );
}
