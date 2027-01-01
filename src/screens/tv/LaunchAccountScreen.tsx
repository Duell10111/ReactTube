import React, {useState} from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  TVFocusGuideView,
  View,
} from "react-native";

import {AccountAvatar} from "@/components/account/AccountAvatar";
import {useAccountContext} from "@/context/AccountContext";
import {useTranslation} from "@/localization";
import {AppButton, AppText, Screen} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";
import type {StoredAccount} from "@/utils/accountStore";

const AVATAR_SIZE = 180;

interface LaunchAccountScreenProps {
  /** Opens the account list, where accounts are added and signed in again. */
  onManageAccounts: () => void;
}

/** Asks who is watching when the app starts on a shared TV. */
export function LaunchAccountScreen({
  onManageAccounts,
}: LaunchAccountScreenProps) {
  const {
    accounts,
    activeAccount,
    finishLaunchChoice,
    switchAccount,
    switchingId,
  } = useAccountContext();
  const {t} = useTranslation();
  const {theme} = useAppTheme();
  // Kept while the screen is open, so a change never moves the focus.
  const [preferredId] = useState(activeAccount?.id ?? accounts[0]?.id);

  const choose = (account: StoredAccount) => {
    if (switchingId) {
      return;
    }
    if (account.needsSignIn) {
      onManageAccounts();
    } else if (account.id === activeAccount?.id) {
      finishLaunchChoice();
    } else {
      // Ends the question itself once the account is in use.
      switchAccount(account.id);
    }
  };

  return (
    <Screen
      contentContainerStyle={[
        styles.content,
        {gap: theme.spacing.xxxl, padding: theme.spacing.xxxl},
      ]}
      scroll>
      <AppText align={"center"} variant={"display"}>
        {t("accounts.launch.title")}
      </AppText>
      <TVFocusGuideView
        autoFocus
        style={[styles.accounts, {gap: theme.spacing.xl}]}>
        {accounts.map(account => (
          <AccountTile
            account={account}
            hasTVPreferredFocus={account.id === preferredId}
            key={account.id}
            onPress={() => choose(account)}
            switching={account.id === switchingId}
          />
        ))}
      </TVFocusGuideView>
      {/* As wide as the screen: the button sits below the middle account only,
       * and focus moving down from an outer one would not find it. */}
      <TVFocusGuideView autoFocus style={styles.manage}>
        <AppButton
          label={t("accounts.launch.manage")}
          onPress={() => {
            if (!switchingId) {
              onManageAccounts();
            }
          }}
          variant={"secondary"}
        />
      </TVFocusGuideView>
    </Screen>
  );
}

interface AccountTileProps {
  account: StoredAccount;
  hasTVPreferredFocus: boolean;
  onPress: () => void;
  switching: boolean;
}

function AccountTile({
  account,
  hasTVPreferredFocus,
  onPress,
  switching,
}: AccountTileProps) {
  const {t} = useTranslation();
  const {theme} = useAppTheme();
  const [focused, setFocused] = useState(false);
  const name = account.name ?? t("accounts.unnamed");
  const status = switching
    ? t("accounts.switching")
    : account.needsSignIn
      ? t("accounts.needsSignIn")
      : account.activeChannel?.name;

  return (
    <Pressable
      accessibilityLabel={[name, status].filter(Boolean).join(", ")}
      accessibilityRole={"button"}
      accessibilityState={{busy: switching}}
      hasTVPreferredFocus={hasTVPreferredFocus}
      onBlur={() => setFocused(false)}
      onFocus={() => setFocused(true)}
      onPress={onPress}
      style={[styles.tile, {gap: theme.spacing.md}]}>
      <View
        style={[
          styles.ring,
          {borderColor: focused ? theme.colors.focus : "transparent"},
        ]}>
        <View style={switching ? styles.dimmed : undefined}>
          <AccountAvatar photoUrl={account.photoUrl} size={AVATAR_SIZE} />
        </View>
        {switching ? (
          <ActivityIndicator
            color={theme.colors.textPrimary}
            size={"large"}
            style={StyleSheet.absoluteFill}
          />
        ) : null}
      </View>
      <AppText
        align={"center"}
        color={focused ? "textPrimary" : "textSecondary"}
        numberOfLines={1}
        variant={"titleSmall"}>
        {name}
      </AppText>
      {status ? (
        <AppText
          align={"center"}
          color={"textSecondary"}
          numberOfLines={1}
          variant={"bodySmall"}>
          {status}
        </AppText>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  accounts: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    width: "100%",
  },
  content: {
    alignItems: "center",
    justifyContent: "center",
  },
  dimmed: {
    opacity: 0.4,
  },
  manage: {
    alignItems: "center",
    width: "100%",
  },
  ring: {
    borderRadius: AVATAR_SIZE,
    borderWidth: 4,
    padding: 6,
  },
  tile: {
    alignItems: "center",
    width: 260,
  },
});
