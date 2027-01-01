/**
 * The stored accounts and the only ways to change them.
 *
 * Every function takes the currently stored state and returns the next one, so
 * a late token refresh of one account can never overwrite another.
 *
 * Kept free of React Native imports so the Node test runner can load it.
 */

export interface AccountCredentials {
  access_token: string;
  refresh_token: string;
  expires: number;
}

/** The brand channel an account acts as. */
export interface ActiveChannel {
  pageId: string;
  name: string;
}

/** What the account list shows; the e-mail address is never stored. */
export interface AccountProfile {
  name?: string;
  handle?: string;
  photoUrl?: string;
}

export interface StoredAccount extends AccountProfile {
  /** Local id, never derived from tokens. */
  id: string;
  credentials: AccountCredentials;
  activeChannel?: ActiveChannel;
  /** Google rejected the tokens; only a new sign-in helps. */
  needsSignIn?: boolean;
}

export interface AccountData {
  version: 2;
  accounts: StoredAccount[];
  /** Unset while signed out, even if accounts are stored. */
  activeAccountId?: string;
  /**
   * Ids of signed-out accounts by handle hash. Playlist imports and watch
   * links refer to the id, so the same account gets its old one back.
   */
  retiredIds?: Record<string, string>;
}

/** Layout before several accounts could be stored. */
interface LegacyAccountData {
  accounts?: {credentials?: AccountCredentials}[];
  activeChannel?: ActiveChannel;
}

/**
 * Id of the first account on a device. Playlist imports saved before accounts
 * had ids already refer to the account as "primary".
 */
export const FIRST_ACCOUNT_ID = "primary";

export const emptyAccountData: AccountData = {version: 2, accounts: []};

function createAccountId(): string {
  return `account-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Short one-way hash (FNV-1a), so a signed-out handle is not kept readable. */
function hashHandle(handle: string): string {
  let hash = 0x811c9dc5;
  for (const char of handle.toLowerCase()) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}

/** Reads any stored layout; the former single account stays signed in. */
export function migrateAccountData(stored: unknown): AccountData {
  const data = stored as
    | (Partial<AccountData> & LegacyAccountData)
    | null
    | undefined;
  if (data?.version === 2) {
    return data as AccountData;
  }
  const credentials = data?.accounts?.[0]?.credentials;
  if (!credentials) {
    return emptyAccountData;
  }
  return {
    version: 2,
    accounts: [
      {
        id: FIRST_ACCOUNT_ID,
        credentials,
        ...(data?.activeChannel ? {activeChannel: data.activeChannel} : {}),
      },
    ],
    activeAccountId: FIRST_ACCOUNT_ID,
  };
}

export function getActiveAccount(data: AccountData): StoredAccount | undefined {
  return data.accounts.find(account => account.id === data.activeAccountId);
}

/**
 * Identifies whose playlists the app currently works with: the brand channel
 * if one is selected, otherwise the account itself.
 */
export function getActiveAccountKey(data: AccountData): string | undefined {
  const active = getActiveAccount(data);
  return active?.activeChannel?.pageId ?? active?.id;
}

function patchAccount(
  data: AccountData,
  id: string,
  patch: Partial<StoredAccount>,
): AccountData {
  return {
    ...data,
    accounts: data.accounts.map(account =>
      account.id === id ? {...account, ...patch} : account,
    ),
  };
}

/** Stores refreshed tokens; a no-op when the account is gone by now. */
export function updateCredentials(
  data: AccountData,
  id: string,
  credentials: AccountCredentials,
): AccountData {
  return patchAccount(data, id, {credentials, needsSignIn: undefined});
}

export function updateProfile(
  data: AccountData,
  id: string,
  {name, handle, photoUrl}: AccountProfile,
): AccountData {
  return patchAccount(data, id, {name, handle, photoUrl});
}

export function setActiveChannel(
  data: AccountData,
  id: string,
  activeChannel: ActiveChannel | undefined,
): AccountData {
  return patchAccount(data, id, {activeChannel});
}

export function setActiveAccount(data: AccountData, id: string): AccountData {
  return data.accounts.some(account => account.id === id)
    ? {...data, activeAccountId: id}
    : data;
}

/**
 * What a TV does at launch: "ask" who is watching, continue with the account
 * used "last", or always start with the account of this id.
 */
export type LaunchAccount = string;

/** The setting in effect; a chosen account that was removed means asking. */
export function parseLaunchAccount(
  data: AccountData,
  setting: LaunchAccount | undefined,
): LaunchAccount {
  const known =
    setting === "last" || data.accounts.some(account => account.id === setting);
  return setting && known ? setting : "ask";
}

/**
 * Applies the launch setting before the first sign-in, so a fixed account is
 * not preceded by a request of another one.
 */
export function resolveLaunchAccount(
  data: AccountData,
  setting: LaunchAccount | undefined,
): {data: AccountData; ask: boolean} {
  const launch = parseLaunchAccount(data, setting);
  // With a single account there is nothing to choose.
  if (launch === "last" || data.accounts.length < 2) {
    return {data, ask: false};
  }
  const fixed = data.accounts.find(account => account.id === launch);
  return fixed && !fixed.needsSignIn
    ? {data: setActiveAccount(data, fixed.id), ask: false}
    : {data, ask: true};
}

/**
 * Records that Google rejected `credentials`. Keeps the entry, but signs it
 * out if it was the active one. Does nothing if the account was signed in
 * again in the meantime.
 */
export function markNeedsSignIn(
  data: AccountData,
  id: string,
  credentials: AccountCredentials,
): AccountData {
  const account = data.accounts.find(entry => entry.id === id);
  if (account?.credentials.refresh_token !== credentials.refresh_token) {
    return data;
  }
  return {
    ...patchAccount(data, id, {needsSignIn: true}),
    activeAccountId:
      data.activeAccountId === id ? undefined : data.activeAccountId,
  };
}

/**
 * Stores a completed sign-in and makes it the active account. Signing in to a
 * stored account again renews its entry. The response carries no verified
 * account id, so the handle decides; without one, the entry the user asked to
 * sign in again (`renewId`) is taken if its own handle is unknown.
 */
export function addAccount(
  data: AccountData,
  credentials: AccountCredentials,
  profile: AccountProfile = {},
  renewId?: string,
): AccountData {
  const {name, handle, photoUrl} = profile;
  const existing =
    data.accounts.find(
      account =>
        !!handle && account.handle?.toLowerCase() === handle.toLowerCase(),
    ) ??
    data.accounts.find(account => account.id === renewId && !account.handle);

  if (existing) {
    const renewed = updateCredentials(data, existing.id, credentials);
    return {
      ...(name ? updateProfile(renewed, existing.id, profile) : renewed),
      activeAccountId: existing.id,
    };
  }

  const retiredIds = {...data.retiredIds};
  const retiredKey = handle ? hashHandle(handle) : undefined;
  const isFirst =
    data.accounts.length === 0 && Object.keys(retiredIds).length === 0;
  const id =
    (retiredKey && retiredIds[retiredKey]) ||
    (isFirst ? FIRST_ACCOUNT_ID : createAccountId());
  if (retiredKey) {
    delete retiredIds[retiredKey];
  }
  return {
    ...data,
    accounts: [...data.accounts, {id, credentials, name, handle, photoUrl}],
    activeAccountId: id,
    retiredIds,
  };
}

/** Removes one account. Nobody else becomes active in its place. */
export function removeAccount(data: AccountData, id: string): AccountData {
  const removed = data.accounts.find(account => account.id === id);
  if (!removed) {
    return data;
  }
  return {
    ...data,
    accounts: data.accounts.filter(account => account !== removed),
    activeAccountId:
      data.activeAccountId === id ? undefined : data.activeAccountId,
    retiredIds: removed.handle
      ? {...data.retiredIds, [hashHandle(removed.handle)]: id}
      : data.retiredIds,
  };
}
