import {MaterialIcons} from "@expo/vector-icons";
import {Image} from "expo-image";
import React from "react";

import {useAppTheme} from "@/ui/theme";

interface AccountAvatarProps {
  photoUrl?: string;
  size: number;
  /** Color of the placeholder shown without a picture. */
  color?: string;
}

/** Decorative; the account's name is always part of the surrounding label. */
export function AccountAvatar({photoUrl, size, color}: AccountAvatarProps) {
  const {theme} = useAppTheme();

  if (!photoUrl) {
    return (
      <MaterialIcons
        color={color ?? theme.colors.textSecondary}
        name={"account-circle"}
        size={size}
      />
    );
  }

  return (
    <Image
      accessibilityIgnoresInvertColors
      accessible={false}
      cachePolicy={"memory-disk"}
      contentFit={"cover"}
      source={{uri: photoUrl}}
      style={{borderRadius: size / 2, height: size, width: size}}
    />
  );
}
