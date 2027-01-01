import {readSettings, writeSettings} from "@/utils/SettingsWrapper";
import type {Innertube} from "@/utils/Youtube";
import {
  parseAccountChannels,
  type AccountChannel,
} from "@/utils/accountChannels";
import {isRejectedSignIn} from "@/utils/accountLogin";
import {
  getActiveAccount,
  migrateAccountData,
  type AccountCredentials,
  type AccountData,
  type AccountProfile,
} from "@/utils/accountStore";
import {sessionFetch} from "@/utils/createInnertube";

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

/** Shape of the tokens youtubei.js hands out. */
export interface SessionCredentials {
  access_token: string;
  refresh_token: string;
  expiry_date: string;
}

export function toStoredCredentials(
  credentials: SessionCredentials,
): AccountCredentials {
  return {
    access_token: credentials.access_token,
    refresh_token: credentials.refresh_token,
    expires: Date.parse(credentials.expiry_date),
  };
}

/**
 * Signs the session out locally and at once. Without the tokens being dropped,
 * youtubei.js would keep sending them, and a refresh that is still running
 * could hand out new ones.
 */
export function clearSession(youtube: Innertube) {
  applyChannel(youtube, undefined);
  youtube.session.oauth.oauth2_tokens = undefined;
  youtube.session.logged_in = false;
}

/** Fetches the account's channels; the TV client accepts the TV token. */
export async function fetchAccountChannels(
  youtube: Innertube,
): Promise<AccountChannel[]> {
  const response = await youtube.actions.execute("/account/accounts_list", {
    client: "TV",
    parse: false,
    accountReadMask: {returnOwner: true, returnBrandAccounts: true},
  });
  return parseAccountChannels(response.data);
}

/**
 * Like `fetchAccountChannels`, but also finds out whether the tokens still
 * work: applying stored tokens succeeds without asking Google. Throws if they
 * were rejected, see `isRejectedSignIn`.
 */
export async function verifyAccount(
  youtube: Innertube,
): Promise<AccountChannel[]> {
  try {
    return await fetchAccountChannels(youtube);
  } catch (error) {
    if (!isRejectedSignIn(error)) {
      throw error;
    }
    // The access token may just have been invalidated early.
    await youtube.session.oauth.refreshAccessToken();
    return fetchAccountChannels(youtube);
  }
}

/** The account itself, not the brand channel it currently acts as. */
export function toAccountProfile(
  channels: AccountChannel[] | undefined,
): AccountProfile | undefined {
  const own = channels?.find(channel => !channel.pageId) ?? channels?.[0];
  return own
    ? {name: own.name, handle: own.handle, photoUrl: own.photoUrl}
    : undefined;
}

/** Withdraws the app's access at Google. */
export async function revokeCredentials(credentials: AccountCredentials) {
  // An expired access token can no longer be revoked.
  const token =
    credentials.expires > Date.now()
      ? credentials.access_token
      : credentials.refresh_token;
  const response = await sessionFetch(
    `https://www.youtube.com/o/oauth2/revoke?token=${encodeURIComponent(token)}`,
    {method: "POST"},
  );
  if (!response.ok) {
    throw new Error(`Revoking access failed with status ${response.status}`);
  }
}
