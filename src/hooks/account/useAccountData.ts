import {useCallback, useEffect, useRef, useState} from "react";
import {Platform} from "react-native";

import {notifyAccountSwitch} from "./accountSwitchEvents";

import {getSettings} from "@/context/AppDataContext";
import {useNetworkStatus, useOnReconnect} from "@/context/NetworkContext";
import {
  useReplaceTVSession,
  useYoutubeTVContext,
} from "@/context/YoutubeContext";
import {useTranslation} from "@/localization";
import Logger from "@/utils/Logger";
import {showMessage} from "@/utils/ShowFlashMessageHelper";
import {parseLanguage} from "@/utils/YTLanguages";
import type {Innertube} from "@/utils/Youtube";
import type {AccountChannel} from "@/utils/accountChannels";
import {
  classifyLoginFailure,
  isRejectedSignIn,
  toPendingLogin,
  withCancellableLogin,
  type DeviceCodeResponse,
  type LoginFailure,
  type PendingLogin,
} from "@/utils/accountLogin";
import {
  applyChannel,
  clearSession,
  fetchAccountChannels,
  readAccountData,
  revokeCredentials,
  toAccountProfile,
  toSessionCredentials,
  toStoredCredentials,
  verifyAccount,
  writeAccountData,
  type SessionCredentials,
} from "@/utils/accountSession";
import {
  addAccount,
  emptyAccountData,
  getActiveAccount,
  getActiveAccountKey,
  markNeedsSignIn,
  removeAccount,
  resolveLaunchAccount,
  setActiveAccount,
  setActiveChannel,
  updateCredentials,
  updateProfile,
  type AccountData,
} from "@/utils/accountStore";
import {createInnertube, sessionFetch} from "@/utils/createInnertube";
import {isNetworkError, retryDelayMs} from "@/utils/network/connectivity";

/**
 * State of an interactive device-code sign-in. `requesting` covers fetching
 * the code, `pending` waiting for the user to confirm it on another device.
 */
export type LoginStatus = "idle" | "requesting" | "pending" | "error";

/**
 * How often a sign-in that failed for lack of a connection is retried while
 * the device looks online. A reconnect always tries again.
 */
const MAX_AUTO_LOGIN_RETRIES = 5;

const LOGGER = Logger.extend("ACCOUNT");

function currentLanguage() {
  return parseLanguage(getSettings() ?? {}).key;
}

/** Phones are personal and always continue with the account used last. */
function prepareLaunch() {
  const stored = readAccountData();
  const launch = resolveLaunchAccount(
    stored,
    Platform.isTV ? getSettings()?.launchAccount : "last",
  );
  if (launch.data !== stored) {
    writeAccountData(launch.data);
  }
  return launch;
}

/**
 * The stored accounts and the session of the active one.
 *
 * Every account gets a YouTube session of its own. A switch or a sign-in
 * prepares the new session first and then swaps it in, so a failure leaves the
 * current account untouched and hooks reload because `youtube` changes.
 */
export default function useAccountData() {
  const {t} = useTranslation();
  const translationRef = useRef(t);
  translationRef.current = t;
  const [launch] = useState(prepareLaunch);
  const [accountData, setAccountData] = useState(launch.data);
  // Only the start of the app asks; the answer holds until the next one.
  const [launchChoicePending, setLaunchChoicePending] = useState(launch.ask);
  const activeAccount = getActiveAccount(accountData);
  const [qrCode, setQRCodeData] = useState<PendingLogin>();
  const [loginStatus, setLoginStatus] = useState<LoginStatus>("idle");
  const [loginFailure, setLoginFailure] = useState<LoginFailure>();
  const [channels, setChannels] = useState<AccountChannel[]>();
  const [channelsLoading, setChannelsLoading] = useState(false);
  const [channelsError, setChannelsError] = useState(false);
  const [switchingId, setSwitchingId] = useState<string>();
  const [loginSuccess, setLoginSuccess] = useState(false);
  const [autoLoginFinished, setAutoLoginFinished] = useState(false);
  // Bumped to sign in again after the stored credentials could not be applied
  // because the connection was down.
  const [autoLoginAttempt, setAutoLoginAttempt] = useState(0);
  const [autoLoginNetworkFailure, setAutoLoginNetworkFailure] = useState(false);
  const autoLoginRetriesRef = useRef(0);
  const {offline} = useNetworkStatus();

  // Use TV Context for OAuth2 Login !!!
  const youtube = useYoutubeTVContext();
  const youtubeRef = useRef(youtube);
  youtubeRef.current = youtube;
  const replaceSession = useReplaceTVSession();

  // The sign-in the user is going through; replaced and cancelled as a whole.
  const loginAttemptRef = useRef<{cancelled: boolean}>(undefined);
  const renewIdRef = useRef<string>(undefined);
  // Counts changes of the active account, so a slower one that was overtaken
  // does not take effect anymore.
  const switchCountRef = useRef(0);
  const boundSessionsRef = useRef(new WeakSet<Innertube>());

  /** Every write starts from what is stored now, not from rendered state. */
  const updateAccounts = useCallback(
    (update: (data: AccountData) => AccountData) => {
      const next = update(readAccountData());
      writeAccountData(next);
      setAccountData(next);
      return next;
    },
    [],
  );

  /**
   * Stores tokens this session refreshes for `id`, and only for it. Stays in
   * place after a switch: requests still running may refresh them late.
   */
  const bindSession = useCallback(
    (session: Innertube, id: string) => {
      if (boundSessionsRef.current.has(session)) {
        return;
      }
      boundSessionsRef.current.add(session);
      session.session.on(
        "update-credentials",
        ({credentials}: {credentials: SessionCredentials}) => {
          LOGGER.debug("Credentials updated");
          updateAccounts(data =>
            updateCredentials(data, id, toStoredCredentials(credentials)),
          );
        },
      );
    },
    [updateAccounts],
  );

  const storeProfile = useCallback(
    (id: string, loaded: AccountChannel[] | undefined) => {
      const profile = toAccountProfile(loaded);
      if (profile) {
        updateAccounts(data => updateProfile(data, id, profile));
      }
    },
    [updateAccounts],
  );

  const stopAutoLoginRetries = useCallback(() => {
    autoLoginRetriesRef.current = 0;
    setAutoLoginNetworkFailure(false);
  }, []);

  // Sign in the stored account at launch.
  useEffect(() => {
    if (!youtube) {
      LOGGER.debug("Skipping Auto Login! No Youtube Context available.");
      return;
    }
    const account = getActiveAccount(readAccountData());
    if (youtube.session.logged_in || !account) {
      setAutoLoginFinished(true);
      return;
    }

    LOGGER.debug("Account credentials available");

    let active = true;
    bindSession(youtube, account.id);
    // Before the sign-in, so not a single request goes out as the wrong
    // identity.
    applyChannel(youtube, account.activeChannel?.pageId);

    const handleRejected = (reason: unknown) => {
      if (!isRejectedSignIn(reason)) {
        return false;
      }
      // Requests would keep failing on the tokens; signed out they work.
      clearSession(youtube);
      updateAccounts(data =>
        markNeedsSignIn(data, account.id, account.credentials),
      );
      if (active) {
        setLoginSuccess(false);
      }
      return true;
    };

    youtube.session
      .signIn(toSessionCredentials(account.credentials))
      .then(() => {
        LOGGER.info("Successfully logged in");
        if (!active) {
          return;
        }
        stopAutoLoginRetries();
        setLoginSuccess(true);
        if (!account.name) {
          // Stored before accounts had a name.
          verifyAccount(youtube)
            .then(loaded => storeProfile(account.id, loaded))
            .catch(reason => {
              LOGGER.warn("Loading the account's profile failed: ", reason);
              handleRejected(reason);
            });
        }
      })
      .catch(reason => {
        LOGGER.warn(reason);
        // Without a connection the stored tokens cannot be refreshed. That
        // must not leave the app signed out until the next launch.
        if (!handleRejected(reason) && active && isNetworkError(reason)) {
          setAutoLoginNetworkFailure(true);
        }
      })
      // The flag gates the splash screen, so it may only flip once the session
      // really carries the credentials. Screens that read account data fetch
      // once on mount and would otherwise run against a session that is still
      // signed out.
      .finally(() => {
        if (active) {
          setAutoLoginFinished(true);
        }
      });

    return () => {
      active = false;
    };
    // The account is read at the time of the attempt; a change to it must not
    // trigger another sign-in.
  }, [
    youtube,
    autoLoginAttempt,
    bindSession,
    stopAutoLoginRetries,
    storeProfile,
    updateAccounts,
  ]);

  const retryAutoLogin = useCallback(() => {
    setAutoLoginNetworkFailure(false);
    setAutoLoginAttempt(attempt => attempt + 1);
  }, []);

  useEffect(() => {
    if (
      !autoLoginNetworkFailure ||
      offline ||
      autoLoginRetriesRef.current >= MAX_AUTO_LOGIN_RETRIES
    ) {
      return;
    }
    const timer = setTimeout(
      retryAutoLogin,
      retryDelayMs(autoLoginRetriesRef.current++),
    );
    return () => clearTimeout(timer);
  }, [autoLoginNetworkFailure, offline, retryAutoLogin]);

  useOnReconnect(() => {
    if (autoLoginNetworkFailure) {
      autoLoginRetriesRef.current = 0;
      retryAutoLogin();
    }
  });

  /** Puts a signed-in session of the now active account into use. */
  const activateSession = useCallback(
    (
      session: Innertube,
      loaded: AccountChannel[] | undefined,
      wasSignedIn: boolean,
    ) => {
      switchCountRef.current++;
      setSwitchingId(undefined);
      stopAutoLoginRetries();
      setChannels(loaded);
      setChannelsError(false);
      // Signed out, the open screens hold nobody's data and just reload.
      notifyAccountSwitch({resetScreens: wasSignedIn});
      replaceSession?.(session);
      setLaunchChoicePending(false);
      setLoginSuccess(true);
      setAutoLoginFinished(true);
    },
    [replaceSession, stopAutoLoginRetries],
  );

  /**
   * Abandons the running sign-in. Should the user still confirm the code, the
   * result is dropped; it is not revoked, because that would also sign out the
   * same account where it is already in use.
   */
  const cancelLogin = useCallback(() => {
    if (loginAttemptRef.current) {
      loginAttemptRef.current.cancelled = true;
      loginAttemptRef.current = undefined;
    }
    setQRCodeData(undefined);
    setLoginFailure(undefined);
    setLoginStatus("idle");
  }, []);

  /**
   * Starts a device-code sign-in on a session of its own, for the first or
   * another account. `renewId` names a stored account to be signed in again.
   */
  const login = useCallback(
    async (renewId?: string) => {
      if (loginAttemptRef.current) {
        return;
      }
      const attempt = {cancelled: false};
      loginAttemptRef.current = attempt;
      renewIdRef.current = renewId;
      setQRCodeData(undefined);
      setLoginFailure(undefined);
      setLoginStatus("requesting");
      LOGGER.debug("Login triggered");

      try {
        const session = await createInnertube(
          currentLanguage(),
          withCancellableLogin(sessionFetch, () => attempt.cancelled),
        );
        if (attempt.cancelled) {
          return;
        }
        session.session.on("auth-pending", (data: DeviceCodeResponse) => {
          if (!attempt.cancelled) {
            setQRCodeData(toPendingLogin(data));
            setLoginStatus("pending");
          }
        });
        await session.session.signIn();
        const tokens = session.session.oauth.oauth2_tokens;
        if (attempt.cancelled || !tokens) {
          return;
        }
        // The account is usable without its profile; it is loaded again later.
        const loaded = await fetchAccountChannels(session).catch(reason => {
          LOGGER.warn("Loading the account's profile failed: ", reason);
          return undefined;
        });
        if (attempt.cancelled) {
          return;
        }

        LOGGER.info("Sign in successful");
        loginAttemptRef.current = undefined;
        const wasSignedIn = !!getActiveAccount(readAccountData());
        const account = getActiveAccount(
          updateAccounts(data =>
            addAccount(
              data,
              // Read again: the profile request may have refreshed them.
              toStoredCredentials(
                session.session.oauth.oauth2_tokens ?? tokens,
              ),
              toAccountProfile(loaded),
              renewId,
            ),
          ),
        );
        if (account) {
          bindSession(session, account.id);
          // A renewed account continues as the channel chosen before.
          applyChannel(session, account.activeChannel?.pageId);
        }
        setQRCodeData(undefined);
        setLoginStatus("idle");
        activateSession(
          session,
          loaded?.map(channel => ({
            ...channel,
            selected: channel.pageId === account?.activeChannel?.pageId,
          })),
          wasSignedIn,
        );
        showMessage({
          type: "success",
          message: translationRef.current("login.success"),
        });
      } catch (error) {
        if (attempt.cancelled) {
          return;
        }
        LOGGER.warn("Sign-in failed: ", error);
        loginAttemptRef.current = undefined;
        setQRCodeData(undefined);
        setLoginFailure(classifyLoginFailure(error));
        setLoginStatus("error");
      }
    },
    [activateSession, bindSession, updateAccounts],
  );

  /** Requests a new code for the sign-in that failed. */
  const retryLogin = useCallback(() => login(renewIdRef.current), [login]);

  /** Continues as another stored account; on failure nothing changes. */
  const switchAccount = useCallback(
    async (id: string) => {
      const data = readAccountData();
      const account = data.accounts.find(entry => entry.id === id);
      if (!account || data.activeAccountId === id) {
        return;
      }
      cancelLogin();
      const switchCount = ++switchCountRef.current;
      const overtaken = () => switchCount !== switchCountRef.current;
      setSwitchingId(id);

      try {
        const startedAt = Date.now();
        const session = await createInnertube(currentLanguage());
        bindSession(session, id);
        applyChannel(session, account.activeChannel?.pageId);
        await session.session.signIn(toSessionCredentials(account.credentials));
        const loaded = await verifyAccount(session).catch(reason => {
          if (isRejectedSignIn(reason) || isNetworkError(reason)) {
            throw reason;
          }
          LOGGER.warn("Loading the account's profile failed: ", reason);
          return undefined;
        });
        if (overtaken()) {
          return;
        }
        LOGGER.info(`Switched account in ${Date.now() - startedAt} ms`);
        const wasSignedIn = !!getActiveAccount(readAccountData());
        storeProfile(id, loaded);
        const next = updateAccounts(current => setActiveAccount(current, id));
        if (next.activeAccountId !== id) {
          // Removed while its session was being prepared.
          setSwitchingId(undefined);
          return;
        }
        activateSession(session, loaded, wasSignedIn);
      } catch (error) {
        LOGGER.warn("Switching the account failed: ", error);
        const rejected = isRejectedSignIn(error);
        if (rejected) {
          updateAccounts(current =>
            markNeedsSignIn(current, id, account.credentials),
          );
        }
        if (overtaken()) {
          return;
        }
        setSwitchingId(undefined);
        showMessage({
          type: "warning",
          duration: 4000,
          message: translationRef.current(
            rejected ? "accounts.switch.rejected" : "accounts.switch.failed",
          ),
        });
      }
    },
    [activateSession, bindSession, cancelLogin, storeProfile, updateAccounts],
  );

  /** Ends the current session at once, whether or not Google can be reached. */
  const leaveSession = useCallback(
    (remaining: AccountData) => {
      switchCountRef.current++;
      setSwitchingId(undefined);
      stopAutoLoginRetries();
      if (youtubeRef.current) {
        clearSession(youtubeRef.current);
      }
      setChannels(undefined);
      setLoginSuccess(false);
      notifyAccountSwitch({
        resetScreens: true,
        showAccounts: remaining.accounts.length > 0,
      });
    },
    [stopAutoLoginRetries],
  );

  /**
   * Signs the active account out. Nobody else takes its place: on a shared TV
   * that would silently continue in another person's account.
   */
  const logout = useCallback(() => {
    const account = getActiveAccount(readAccountData());
    if (!account) {
      return;
    }
    leaveSession(updateAccounts(data => removeAccount(data, account.id)));
    LOGGER.debug("Logout triggered");
    revokeCredentials(account.credentials)
      .then(() => LOGGER.debug("Logout succeeded"))
      .catch(error => LOGGER.warn("Revoking access failed: ", error));
  }, [leaveSession, updateAccounts]);

  /** Drops an account that is not in use, e.g. one Google no longer accepts. */
  const forgetAccount = useCallback(
    (id: string) => {
      if (readAccountData().activeAccountId !== id) {
        updateAccounts(data => removeAccount(data, id));
      }
    },
    [updateAccounts],
  );

  const clearAllData = useCallback(() => {
    cancelLogin();
    leaveSession(updateAccounts(() => emptyAccountData));
  }, [cancelLogin, leaveSession, updateAccounts]);

  /** Leaves the launch question without switching. */
  const finishLaunchChoice = useCallback(
    () => setLaunchChoicePending(false),
    [],
  );

  const activeId = activeAccount?.id;

  const loadChannels = useCallback(async () => {
    if (!youtube?.session.logged_in || !activeId) {
      setChannels(undefined);
      return;
    }

    setChannelsLoading(true);
    setChannelsError(false);

    try {
      const loaded = await verifyAccount(youtube);
      storeProfile(activeId, loaded);
      // The account may have changed while the request was running.
      if (youtubeRef.current === youtube && youtube.session.logged_in) {
        setChannels(loaded);
      }
    } catch (error) {
      LOGGER.warn("Loading the account's channels failed: ", error);
      // The account may have changed while the request was running.
      const account = getActiveAccount(readAccountData());
      if (youtubeRef.current !== youtube || account?.id !== activeId) {
        return;
      }
      if (isRejectedSignIn(error)) {
        // Access was revoked while the app was in use.
        leaveSession(
          updateAccounts(data =>
            markNeedsSignIn(data, activeId, account.credentials),
          ),
        );
        return;
      }
      setChannelsError(true);
    } finally {
      setChannelsLoading(false);
    }
  }, [activeId, leaveSession, storeProfile, updateAccounts, youtube]);

  /** Acts as `channel` from now on; the primary account has no `pageId`. */
  const selectChannel = useCallback(
    (channel: AccountChannel) => {
      if (!youtube || !activeId) {
        return;
      }

      applyChannel(youtube, channel.pageId);
      updateAccounts(data =>
        setActiveChannel(
          data,
          activeId,
          channel.pageId
            ? {pageId: channel.pageId, name: channel.name}
            : undefined,
        ),
      );
      setChannels(current =>
        current?.map(entry => ({
          ...entry,
          selected: entry.pageId === channel.pageId,
        })),
      );
      LOGGER.info(
        `Acting as ${channel.pageId ? "brand channel" : "primary account"}`,
      );
    },
    [activeId, updateAccounts, youtube],
  );

  return {
    login,
    retryLogin,
    cancelLogin,
    logout,
    switchAccount,
    /** Account a switch is in progress to. */
    switchingId,
    forgetAccount,
    launchChoicePending,
    finishLaunchChoice,
    channels,
    channelsLoading,
    channelsError,
    loadChannels,
    selectChannel,
    activeChannelName: activeAccount?.activeChannel?.name,
    qrCode,
    loginStatus,
    loginFailure,
    accounts: accountData.accounts,
    activeAccount,
    /** Whose playlists the app works with, see `getActiveAccountKey`. */
    accountKey: getActiveAccountKey(accountData),
    signedIn: !!activeAccount,
    clearAllData,
    loginSuccess,
    autoLoginFinished,
  };
}
