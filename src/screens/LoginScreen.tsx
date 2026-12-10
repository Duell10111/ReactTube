import {MaterialIcons} from "@expo/vector-icons";
import {useNavigation} from "@react-navigation/native";
import {Image} from "expo-image";
import React, {useLayoutEffect} from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  StyleSheet,
  View,
} from "react-native";
import QRCode from "react-native-qrcode-svg";

import useLoginScreen from "@/hooks/account/useLoginScreen";
import {useTranslation, type TranslationKey} from "@/localization";
import type {RootNavProp} from "@/navigation/RootStackNavigator";
import {AppButton, AppText, Screen} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";
import {showMessage} from "@/utils/ShowFlashMessageHelper";
import {hasChannelChoice} from "@/utils/accountChannels";
import {
  formatCountdown,
  formatUserCode,
  type LoginFailure,
  type PendingLogin,
} from "@/utils/accountLogin";

const Clipboard = !Platform.isTV ? require("expo-clipboard") : {};

const FAILURE_MESSAGES: Record<LoginFailure, TranslationKey> = {
  denied: "login.error.denied",
  expired: "login.error.expired",
  network: "login.error.network",
  unknown: "login.error.unknown",
};

export default function LoginScreen() {
  const login = useLoginScreen();
  const {theme} = useAppTheme();
  const {t} = useTranslation();
  const navigation = useNavigation<RootNavProp>();
  const showsAccount = login.signedIn && login.loginStatus !== "pending";

  useLayoutEffect(() => {
    navigation.setOptions({
      title: t(showsAccount ? "you.account" : "navigation.login"),
    });
  }, [navigation, showsAccount, t]);

  const content = () => {
    if (showsAccount) {
      return <SignedInPanel login={login} />;
    }
    if (login.loginStatus === "pending" && login.qrCode) {
      return (
        <PendingPanel code={login.qrCode} secondsLeft={login.secondsLeft} />
      );
    }
    if (login.loginStatus === "error") {
      return (
        <FailurePanel
          failure={login.loginFailure ?? "unknown"}
          onRetry={login.login}
        />
      );
    }
    return <RequestingPanel sessionReady={login.sessionReady} />;
  };

  return (
    <Screen
      contentContainerStyle={[
        styles.container,
        {gap: theme.spacing.xl, padding: theme.spacing.xl},
      ]}
      edges={["left", "right", "bottom"]}
      scroll>
      {content()}
    </Screen>
  );
}

type LoginState = ReturnType<typeof useLoginScreen>;

function RequestingPanel({sessionReady}: {sessionReady: boolean}) {
  const {t} = useTranslation();
  const {theme} = useAppTheme();

  return (
    <View style={[styles.centered, {gap: theme.spacing.md}]}>
      <ActivityIndicator color={theme.colors.brand} size={"large"} />
      <AppText align={"center"} variant={"titleMedium"}>
        {t(sessionReady ? "login.requesting" : "login.connecting")}
      </AppText>
    </View>
  );
}

function PendingPanel({
  code,
  secondsLeft,
}: {
  code: PendingLogin;
  secondsLeft: number | undefined;
}) {
  const {t} = useTranslation();
  const {theme} = useAppTheme();
  const isTV = Platform.isTV;
  const userCode = formatUserCode(code.user_code);

  const qr = (size: number) => (
    <View
      accessibilityLabel={t("login.qr.accessibility")}
      accessible
      style={[
        styles.qr,
        {backgroundColor: theme.colors.focus, borderRadius: theme.radii.card},
      ]}>
      <QRCode
        value={code.verification_url}
        size={size}
        backgroundColor={theme.colors.focus}
        color={theme.colors.background}
      />
    </View>
  );

  const steps = (
    <View style={{gap: theme.spacing.md}}>
      <Step
        index={1}
        text={t(isTV ? "login.step.visitTv" : "login.step.visitPhone", {
          url: code.display_url,
        })}
      />
      <Step index={2} text={t("login.step.enterCode")} />
      <AppText
        accessibilityLabel={t("login.code.accessibility", {
          code: code.user_code.split("").join(" "),
        })}
        align={isTV ? "left" : "center"}
        selectable
        style={styles.code}
        variant={"display"}>
        {userCode}
      </AppText>
      <Step index={3} text={t("login.step.confirm")} />
    </View>
  );

  const status = (
    <View style={[styles.row, {gap: theme.spacing.md}]}>
      <ActivityIndicator color={theme.colors.textSecondary} size={"small"} />
      <AppText color={"textSecondary"} variant={"bodySmall"}>
        {secondsLeft === undefined
          ? t("login.waiting")
          : secondsLeft > 0
            ? t("login.waitingExpires", {time: formatCountdown(secondsLeft)})
            : t("login.expiring")}
      </AppText>
    </View>
  );

  if (isTV) {
    return (
      <View style={{gap: theme.spacing.xl}}>
        <AppText align={"center"} variant={"titleLarge"}>
          {t("login.title")}
        </AppText>
        <View style={[styles.tvLayout, {gap: theme.spacing.xxxl}]}>
          <View style={[styles.centered, {gap: theme.spacing.md}]}>
            {qr(360)}
            <AppText color={"textSecondary"} variant={"bodySmall"}>
              {t("login.qr.scan")}
            </AppText>
          </View>
          <View style={[styles.tvSteps, {gap: theme.spacing.xl}]}>
            {steps}
            {status}
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={{gap: theme.spacing.xl}}>
      <View style={{gap: theme.spacing.sm}}>
        <AppText align={"center"} variant={"titleLarge"}>
          {t("login.title")}
        </AppText>
        <AppText align={"center"} color={"textSecondary"}>
          {t("login.phone.message")}
        </AppText>
      </View>
      <AppButton
        fullWidth
        label={t("login.openPage")}
        onPress={() => {
          Linking.openURL(code.verification_url).catch(console.warn);
        }}
      />
      <View style={styles.centered}>{status}</View>
      <View
        style={[
          styles.panel,
          {
            // Darker than the secondary button inside, so it reads as one.
            backgroundColor: theme.colors.surface,
            borderRadius: theme.radii.panel,
            gap: theme.spacing.lg,
            padding: theme.spacing.xl,
          },
        ]}>
        <AppText color={"textSecondary"} variant={"labelSmall"}>
          {t("login.manual.title")}
        </AppText>
        {steps}
        <AppButton
          fullWidth
          label={t("login.copyCode")}
          onPress={() => {
            Clipboard.setStringAsync(code.user_code)
              .then(() =>
                showMessage({type: "info", message: t("login.codeCopied")}),
              )
              .catch(console.warn);
          }}
          variant={"secondary"}
        />
      </View>
      <View style={[styles.centered, {gap: theme.spacing.md}]}>
        <AppText align={"center"} color={"textSecondary"} variant={"bodySmall"}>
          {t("login.qr.otherDevice")}
        </AppText>
        {qr(180)}
      </View>
    </View>
  );
}

function Step({index, text}: {index: number; text: string}) {
  const {theme} = useAppTheme();
  const size = Platform.isTV ? 40 : 28;

  return (
    <View style={[styles.row, {gap: theme.spacing.md}]}>
      <View
        style={[
          styles.stepBadge,
          {
            backgroundColor: theme.colors.brand,
            borderRadius: size / 2,
            height: size,
            width: size,
          },
        ]}>
        <AppText style={{color: theme.colors.onBrand}} variant={"label"}>
          {index}
        </AppText>
      </View>
      <AppText style={styles.stepText}>{text}</AppText>
    </View>
  );
}

function FailurePanel({
  failure,
  onRetry,
}: {
  failure: LoginFailure;
  onRetry: () => void;
}) {
  const {t} = useTranslation();
  const {theme} = useAppTheme();

  return (
    <View style={[styles.centered, {gap: theme.spacing.lg}]}>
      <MaterialIcons
        color={theme.colors.error}
        name={failure === "expired" ? "timer-off" : "error-outline"}
        size={Platform.isTV ? 72 : 48}
      />
      <AppText align={"center"} variant={"titleMedium"}>
        {t("login.error.title")}
      </AppText>
      <AppText align={"center"} color={"textSecondary"}>
        {t(FAILURE_MESSAGES[failure])}
      </AppText>
      <AppButton
        // Focus lands here on TV; there is nothing else to act on.
        hasTVPreferredFocus
        label={t("login.newCode")}
        onPress={onRetry}
      />
    </View>
  );
}

function SignedInPanel({login}: {login: LoginState}) {
  const {t} = useTranslation();
  const {theme} = useAppTheme();
  const navigation = useNavigation<RootNavProp>();
  const channel = login.activeChannel;
  const avatarSize = Platform.isTV ? 120 : 80;

  const confirmLogout = () => {
    Alert.alert(t("login.logout.title"), t("login.logout.message"), [
      {text: t("common.cancel"), style: "cancel"},
      {
        text: t("settings.logout"),
        style: "destructive",
        onPress: () => login.logout(),
      },
    ]);
  };

  return (
    <View style={[styles.centered, {gap: theme.spacing.lg}]}>
      {channel?.photoUrl ? (
        <Image
          accessibilityIgnoresInvertColors
          source={{uri: channel.photoUrl}}
          style={{
            borderRadius: avatarSize / 2,
            height: avatarSize,
            width: avatarSize,
          }}
        />
      ) : (
        <MaterialIcons
          color={theme.colors.textSecondary}
          name={"account-circle"}
          size={avatarSize}
        />
      )}
      <View style={[styles.centered, {gap: theme.spacing.xs}]}>
        <AppText color={"textSecondary"} variant={"labelSmall"}>
          {t("login.signedIn.title")}
        </AppText>
        <AppText align={"center"} variant={"titleLarge"}>
          {channel?.name ?? login.activeChannelName ?? t("you.signedIn")}
        </AppText>
        {channel?.handle ? (
          <AppText color={"textSecondary"}>{channel.handle}</AppText>
        ) : null}
      </View>
      <View style={[styles.actions, {gap: theme.spacing.md}]}>
        {login.channels && hasChannelChoice(login.channels) ? (
          <AppButton
            fullWidth
            label={t("login.switchChannel")}
            onPress={() =>
              navigation.navigate("SettingsScreen", {
                screen: "ChannelSelector",
              })
            }
            variant={"secondary"}
          />
        ) : null}
        <AppButton
          fullWidth
          hasTVPreferredFocus
          label={t("settings.logout")}
          onPress={confirmLogout}
          variant={"danger"}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  actions: {
    alignSelf: "stretch",
    maxWidth: 480,
    width: "100%",
    marginHorizontal: "auto",
  },
  centered: {
    alignItems: "center",
  },
  code: {
    fontVariant: ["tabular-nums"],
    letterSpacing: 4,
  },
  container: {
    flexGrow: 1,
    justifyContent: "center",
  },
  panel: {
    alignSelf: "stretch",
  },
  qr: {
    padding: 12,
  },
  row: {
    alignItems: "center",
    flexDirection: "row",
  },
  stepBadge: {
    alignItems: "center",
    justifyContent: "center",
  },
  stepText: {
    flexShrink: 1,
  },
  tvLayout: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
  },
  tvSteps: {
    flexShrink: 1,
    maxWidth: 720,
  },
});
