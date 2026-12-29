import React, {useState} from "react";
import {IconButton, Menu} from "react-native-paper";

import {useTranslation} from "@/localization";
import {useAppTheme} from "@/ui/theme";

interface MusicQueueItemMenuProps {
  onPlayNext?: () => void;
  onRemove?: () => void;
}

/** The overflow menu of a queue entry; it lists only the actions passed in. */
export function MusicQueueItemMenu({
  onPlayNext,
  onRemove,
}: MusicQueueItemMenuProps) {
  const [visible, setVisible] = useState(false);
  const {t} = useTranslation();
  const {theme} = useAppTheme();

  if (!onPlayNext && !onRemove) {
    return null;
  }

  return (
    <Menu
      visible={visible}
      onDismiss={() => setVisible(false)}
      anchor={
        <IconButton
          accessibilityLabel={t("media.moreOptions")}
          icon={"dots-vertical"}
          iconColor={theme.colors.textPrimary}
          size={20}
          onPress={() => setVisible(true)}
        />
      }>
      {onPlayNext ? (
        <Menu.Item
          onPress={() => {
            setVisible(false);
            onPlayNext();
          }}
          title={t("music.playNext")}
          leadingIcon={"playlist-play"}
        />
      ) : null}
      {onRemove ? (
        <Menu.Item
          onPress={() => {
            setVisible(false);
            onRemove();
          }}
          title={t("music.queue.remove")}
          leadingIcon={"playlist-remove"}
        />
      ) : null}
    </Menu>
  );
}
