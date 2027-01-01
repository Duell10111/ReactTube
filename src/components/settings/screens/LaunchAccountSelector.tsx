import {ScrollView, StyleSheet} from "react-native";

import {SettingsSelectorItem} from "../SettingsItem";
import SettingsSection from "../SettingsSection";

import {useAccountContext} from "@/context/AccountContext";
import {useAppData} from "@/context/AppDataContext";
import {useTranslation} from "@/localization";
import {AppText} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";
import {emptyAccountData, parseLaunchAccount} from "@/utils/accountStore";

function useLaunchAccountOptions() {
  const {accounts} = useAccountContext();
  const {appSettings} = useAppData();
  const {t} = useTranslation();

  return {
    selected: parseLaunchAccount(
      {...emptyAccountData, accounts},
      appSettings.launchAccount,
    ),
    options: [
      {key: "ask", label: t("settings.launchAccount.ask"), subtitle: undefined},
      {
        key: "last",
        label: t("settings.launchAccount.last"),
        subtitle: undefined,
      },
      ...accounts.map(account => ({
        key: account.id,
        label: t("settings.launchAccount.always", {
          name: account.name ?? t("accounts.unnamed"),
        }),
        subtitle: account.handle,
      })),
    ],
  };
}

export function useLaunchAccountLabel(): string {
  const {options, selected} = useLaunchAccountOptions();
  return options.find(option => option.key === selected)?.label ?? "";
}

/** Chooses the account a TV starts with. */
export default function LaunchAccountSelectorScreen() {
  const {updateSettings} = useAppData();
  const {options, selected} = useLaunchAccountOptions();
  const {t} = useTranslation();
  const {theme} = useAppTheme();

  return (
    <ScrollView
      style={[styles.container, {backgroundColor: theme.colors.background}]}>
      <SettingsSection sectionTitle={t("settings.launchAccount")}>
        {options.map(option => (
          <SettingsSelectorItem
            key={option.key}
            label={option.label}
            onPress={() => updateSettings({launchAccount: option.key})}
            selected={option.key === selected}
            subtitle={option.subtitle}
          />
        ))}
      </SettingsSection>
      <AppText color={"textSecondary"} style={{margin: theme.spacing.xl}}>
        {t("settings.launchAccount.hint")}
      </AppText>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingVertical: 20,
  },
});
