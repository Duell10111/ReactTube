import {readSettings, writeSettings} from "@/utils/SettingsWrapper";
import type {Innertube} from "@/utils/Youtube";
import {
  getActiveAccount,
  migrateAccountData,
  type AccountCredentials,
  type AccountData,
} from "@/utils/accountStore";

/** Where the signed-in accounts are stored, see `useAccountData`. */
const accountKey = "accountData";

/** The stored accounts as they are right now. */
export function readAccountData(): AccountData {
  return migrateAccountData(readSettings(accountKey));
}

export function writeAccountData(data: AccountData) {
  writeSettings(accountKey, data);
}

/** The active account, for code that runs without the React tree. */
export function readStoredAccount():
  | {credentials: AccountCredentials; pageId?: string}
  | undefined {
  const account = getActiveAccount(readAccountData());
  return account
    ? {
        credentials: account.credentials,
        pageId: account.activeChannel?.pageId,
      }
    : undefined;
}

/**
 * Makes every following request of the session act as the brand channel
 * `pageId`, or as the account itself without one. Takes effect at once on the
 * live session (see `accountChannels.ts`).
 */
export function applyChannel(youtube: Innertube, pageId?: string) {
  if (pageId) {
    youtube.session.context.user.onBehalfOfUser = pageId;
  } else {
    delete youtube.session.context.user.onBehalfOfUser;
  }
}

/** Shape in which youtubei.js takes the stored tokens. */
export function toSessionCredentials(credentials: AccountCredentials) {
  return {
    expiry_date: new Date(credentials.expires).toISOString(),
    refresh_token: credentials.refresh_token,
    access_token: credentials.access_token,
  };
}
