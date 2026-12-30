import {readSettings} from "@/utils/SettingsWrapper";
import type {Innertube} from "@/utils/Youtube";

/** Where the signed-in account is stored, see `useAccountData`. */
export const accountKey = "accountData";

export interface AccountCredentials {
  access_token: string;
  refresh_token: string;
  expires: number;
}

interface Account {
  credentials?: AccountCredentials;
}

/** The brand channel the signed-in primary account acts as. */
interface ActiveChannel {
  pageId: string;
  name: string;
}

export interface AccountData {
  accounts: Account[];
  /**
   * Kept beside `accounts` on purpose: token refreshes rewrite `accounts`,
   * and the settings store merges only the top level.
   */
  activeChannel?: ActiveChannel;
}

/** The stored account, for code that runs without the React tree. */
export function readStoredAccount():
  | {credentials: AccountCredentials; pageId?: string}
  | undefined {
  const data = readSettings<AccountData>(accountKey);
  const credentials = data?.accounts?.[0]?.credentials;
  return credentials
    ? {credentials, pageId: data?.activeChannel?.pageId}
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
