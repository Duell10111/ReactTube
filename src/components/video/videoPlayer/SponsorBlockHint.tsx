import {MaterialIcons} from "@expo/vector-icons";
import {StyleSheet} from "react-native";
import Animated, {FadeIn, FadeOut} from "react-native-reanimated";

import {AppText} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";
import {useTVOverscanInsets} from "@/ui/tv";
import type {SponsorBlockPrompt} from "@/utils/SponsorBlockProvider";

/**
 * The SponsorBlock button of the TV player. It never takes the focus, which
 * would break seeking with left and right: while it shows, the player runs it
 * on Select. It is drawn like a focused button to say so.
 */
export default function SponsorBlockHint({
  prompt,
}: {
  prompt: SponsorBlockPrompt;
}) {
  const {theme} = useAppTheme();
  const overscan = useTVOverscanInsets();

  return (
    <Animated.View
      entering={FadeIn.duration(theme.motion.duration.standard)}
      exiting={FadeOut.duration(theme.motion.duration.standard)}
      pointerEvents={"none"}
      style={[
        styles.container,
        {
          right: overscan.right,
          bottom: overscan.bottom,
          gap: theme.spacing.sm,
          paddingHorizontal: theme.spacing.lg,
          paddingVertical: theme.spacing.sm,
          borderRadius: theme.radii.round,
          backgroundColor: theme.colors.textPrimary,
        },
      ]}>
      <MaterialIcons
        color={theme.colors.background}
        name={prompt.kind === "undo" ? "undo" : "skip-next"}
        size={theme.controls.iconSize}
      />
      <AppText style={{color: theme.colors.background}} variant={"label"}>
        {prompt.label}
      </AppText>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "center",
  },
});
