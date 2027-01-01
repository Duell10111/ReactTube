import {useNavigation} from "@react-navigation/native";
import React from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  StyleSheet,
  View,
} from "react-native";

import {AccountAvatar} from "./AccountAvatar";

import {useAccountContext} from "@/context/AccountContext";
import {useTranslation} from "@/localization";
import type {RootNavProp} from "@/navigation/RootStackNavigator";
import {AppButton, AppListItem, AppText} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";
import {hasChannelChoice} from "@/utils/accountChannels";
import type {StoredAccount} from "@/utils/accountStore";

/** The stored accounts: switch between them, add one, or sign out. */
export function AccountList() {
  const {
    accounts,
    activeAccount,
    channels,
    forgetAccount,
    login,
    logout,
    signedIn,
    switchAccount,
    switchingId,
  } = useAccountContext();
  const {t} = useTranslation();
  const {theme} = useAppTheme();
  const navigation = useNavigation<RootNavProp>();
  const avatarSize = Platform.isTV ? 56 : 40;
  const focusedId = activeAccount?.id ?? accounts[0]?.id;

  const nameOf = (account: StoredAccount) =>
    account.name ?? t("accounts.unnamed");

  const subtitleOf = (account: StoredAccount) => {
    if (account.id === switchingId) {
      return t("accounts.switching");
    }
    if (account.needsSignIn) {
      return t("accounts.needsSignIn");
    }
    return account.activeChannel
      ? t("accounts.actingAs", {channel: account.activeChannel.name})
      : account.handle;
  };

  const openAccount = (account: StoredAccount) => {
    // The rows stay enabled during a switch, because a disabled row would
    // lose the TV focus.
    if (switchingId || account.id === activeAccount?.id) {
      return;
    }
    if (!account.needsSignIn) {
      switchAccount(account.id);
      return;
    }
    Alert.alert(nameOf(account), t("accounts.renew.message"), [
      {text: t("common.cancel"), style: "cancel"},
      {
        text: t("common.remove"),
        style: "destructive",
        onPress: () => forgetAccount(account.id),
      },
      {text: t("navigation.login"), onPress: () => login(account.id)},
    ]);
  };

  const confirmLogout = () => {
    Alert.alert(t("login.logout.title"), t("login.logout.message"), [
      {text: t("common.cancel"), style: "cancel"},
      {text: t("settings.logout"), style: "destructive", onPress: logout},
    ]);
  };

  return (
    <View style={[styles.container, {gap: theme.spacing.xl}]}>
      <View style={{gap: theme.spacing.xs}}>
        <AppText align={"center"} variant={"titleLarge"}>
          {t(signedIn ? "accounts.title" : "accounts.choose.title")}
        </AppText>
        {signedIn ? null : (
          <AppText align={"center"} color={"textSecondary"}>
            {t("accounts.choose.message")}
          </AppText>
        )}
      </View>
      <View style={{gap: theme.spacing.sm}}>
        {accounts.map(account => (
          <AppListItem
            hasTVPreferredFocus={account.id === focusedId}
            key={account.id}
            leading={
              <AccountAvatar photoUrl={account.photoUrl} size={avatarSize} />
            }
            onPress={() => openAccount(account)}
            selected={account.id === activeAccount?.id}
            subtitle={subtitleOf(account)}
            title={nameOf(account)}
            trailing={
              account.id === switchingId ? (
                <ActivityIndicator
                  color={theme.colors.textSecondary}
                  size={"small"}
                />
              ) : undefined
            }
          />
        ))}
      </View>
      <View style={{gap: theme.spacing.md}}>
        <AppButton
          fullWidth
          label={t("accounts.add")}
          onPress={() => {
            if (!switchingId) {
              login();
            }
          }}
          variant={"secondary"}
        />
        {signedIn && channels && hasChannelChoice(channels) ? (
          <AppButton
            fullWidth
            label={t("login.switchChannel")}
            onPress={() =>
              navigation.navigate("SettingsScreen", {screen: "ChannelSelector"})
            }
            variant={"secondary"}
          />
        ) : null}
        {signedIn ? (
          <AppButton
            fullWidth
            label={t("settings.logout")}
            onPress={confirmLogout}
            variant={"danger"}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignSelf: "center",
    maxWidth: 640,
    width: "100%",
  },
});
