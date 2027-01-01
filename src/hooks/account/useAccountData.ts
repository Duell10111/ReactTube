import {useCallback, useEffect, useRef, useState} from "react";

import Logger from "../../utils/Logger";

import {useNetworkStatus, useOnReconnect} from "@/context/NetworkContext";
import {useYoutubeTVContext} from "@/context/YoutubeContext";
import {useTranslation} from "@/localization";
import {showMessage} from "@/utils/ShowFlashMessageHelper";
import {
  parseAccountChannels,
  type AccountChannel,
} from "@/utils/accountChannels";
import {
  classifyLoginFailure,
  toPendingLogin,
  type DeviceCodeResponse,
  type LoginFailure,
  type PendingLogin,
} from "@/utils/accountLogin";
import {
  applyChannel,
  readAccountData,
  toSessionCredentials,
  writeAccountData,
} from "@/utils/accountSession";
import {
  addAccount,
  emptyAccountData,
  getActiveAccount,
  getActiveAccountKey,
  removeAccount,
  setActiveChannel,
  updateCredentials,
  type AccountCredentials,
  type AccountData,
} from "@/utils/accountStore";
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

/** Shape of the tokens youtubei.js hands out with its auth events. */
interface SessionCredentials {
  access_token: string;
  refresh_token: string;
  expiry_date: string;
}

const LOGGER = Logger.extend("ACCOUNT");

function toStoredCredentials(
  credentials: SessionCredentials,
): AccountCredentials {
  return {
    access_token: credentials.access_token,
    refresh_token: credentials.refresh_token,
    expires: Date.parse(credentials.expiry_date),
  };
}

export default function useAccountData() {
  const {t} = useTranslation();
  const translationRef = useRef(t);
  translationRef.current = t;
  const [accountData, setAccountData] = useState(readAccountData);
  const activeAccount = getActiveAccount(accountData);
  /** Every write starts from what is stored now, not from rendered state. */
  const updateAccounts = useCallback(
    (update: (data: AccountData) => AccountData) => {
      const next = update(readAccountData());
      writeAccountData(next);
      setAccountData(next);
    },
    [],
  );
  const [qrCode, setQRCodeData] = useState<PendingLogin>();
  const [loginStatus, setLoginStatus] = useState<LoginStatus>("idle");
  const [loginFailure, setLoginFailure] = useState<LoginFailure>();
  // Set while a device-code sign-in runs. youtubei.js also emits `auth` when
  // the stored tokens are applied at launch; only an interactive sign-in may
  // be a different account and deserves a confirmation.
  const interactiveLoginRef = useRef(false);
  const [channels, setChannels] = useState<AccountChannel[]>();
  const [channelsLoading, setChannelsLoading] = useState(false);
  const [channelsError, setChannelsError] = useState(false);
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

  // Register listener for auth events
  useEffect(() => {
    if (!youtube) {
      LOGGER.debug("No Youtube Context available");
      return;
    }

    LOGGER.debug("Logged in: ", youtube.session.logged_in);

    const onAuthPending = (data: DeviceCodeResponse) => {
      LOGGER.debug("Auth Pending: " + JSON.stringify(data));
      setQRCodeData(toPendingLogin(data));
      setLoginStatus("pending");
    };

    const onAuth = ({credentials}: {credentials: SessionCredentials}) => {
      LOGGER.info("Sign in successful");
      const interactive = interactiveLoginRef.current;
      interactiveLoginRef.current = false;
      if (!interactive) {
        // The stored tokens were applied (or refreshed) at launch: same
        // account, so the chosen channel stays and no toast is shown.
        updateAccounts(data =>
          data.activeAccountId
            ? updateCredentials(
                data,
                data.activeAccountId,
                toStoredCredentials(credentials),
              )
            : data,
        );
        return;
      }
      // A new sign-in may be a different account; its channels differ too.
      applyChannel(youtube, undefined);
      setChannels(undefined);
      updateAccounts(data =>
        addAccount(data, toStoredCredentials(credentials)),
      );
      setQRCodeData(undefined);
      setLoginStatus("idle");
      setLoginFailure(undefined);
      // Screens that fetched while signed out refetch on this flag.
      setLoginSuccess(true);
      showMessage({
        type: "success",
        message: translationRef.current("login.success"),
      });
    };

    // 'update-credentials' is fired when the access token expires, if you do not save the updated credentials any subsequent request will fail
    const onUpdateCredentials = ({
      credentials,
    }: {
      credentials: SessionCredentials;
    }) => {
      LOGGER.debug("Credentials updated");
      updateAccounts(data =>
        data.activeAccountId
          ? updateCredentials(
              data,
              data.activeAccountId,
              toStoredCredentials(credentials),
            )
          : data,
      );
    };

    youtube.session.on("auth-pending", onAuthPending);
    youtube.session.on("auth", onAuth);
    youtube.session.on("update-credentials", onUpdateCredentials);

    return () => {
      // Without this the handlers stack up on every re-run of the effect, and
      // one token refresh would write the settings several times over.
      youtube.session.off("auth-pending", onAuthPending);
      youtube.session.off("auth", onAuth);
      youtube.session.off("update-credentials", onUpdateCredentials);
    };
  }, [updateAccounts, youtube]);

  // Check for existing login
  useEffect(() => {
    if (!youtube) {
      LOGGER.debug("Skipping Auto Login! No Youtube Context available.");
      return;
    }
    const account = getActiveAccount(readAccountData());
    const credentials = account?.credentials;
    // Before the sign-in, so not a single request goes out as the wrong
    // identity.
    applyChannel(youtube, account?.activeChannel?.pageId);
    if (youtube.session.logged_in || !credentials) {
      setAutoLoginFinished(true);
      return;
    }

    //TODO: Check if user wants to log in?
    LOGGER.debug("Account credentials available");

    let active = true;

    youtube.session
      .signIn(toSessionCredentials(credentials))
      .then(() => {
        LOGGER.info("Successfully logged in");
        if (active) {
          autoLoginRetriesRef.current = 0;
          setAutoLoginNetworkFailure(false);
          setLoginSuccess(true);
        }
      })
      .catch(reason => {
        LOGGER.warn(reason);
        // Without a connection the stored tokens cannot be refreshed. That
        // must not leave the app signed out until the next launch.
        if (active && isNetworkError(reason)) {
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
  }, [youtube, autoLoginAttempt]);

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

  const login = useCallback(() => {
    if (!youtube) {
      LOGGER.warn("No Youtube Context available!");
      return;
    }
    // youtubei.js cannot stop a running poll, and its `auth-error` would
    // reject every sign-in waiting at that moment. So a new code is only
    // requested once the previous attempt has settled; an expired code is
    // reported by the token endpoint a poll interval after it ran out.
    if (loginStatus === "requesting" || loginStatus === "pending") {
      return;
    }
    interactiveLoginRef.current = true;
    setQRCodeData(undefined);
    setLoginFailure(undefined);
    setLoginStatus("requesting");
    youtube.session
      .signIn()
      .then(() => LOGGER.debug("Login succeed"))
      .catch(error => {
        LOGGER.warn("Sign-in failed: ", error);
        interactiveLoginRef.current = false;
        setQRCodeData(undefined);
        setLoginFailure(classifyLoginFailure(error));
        setLoginStatus("error");
      });
    LOGGER.debug("Login triggered");
  }, [loginStatus, youtube]);

  const logout = () => {
    if (!youtube) {
      LOGGER.warn("No Youtube Context available!");
      return;
    }
    const id = activeAccount?.id;
    const forgetAccount = () => {
      if (id) {
        updateAccounts(data => removeAccount(data, id));
      }
    };
    applyChannel(youtube, undefined);
    setChannels(undefined);
    setLoginSuccess(false);
    youtube.session
      .signOut()
      .then(() => {
        forgetAccount();
        LOGGER.debug("Logout succeeded");
      })
      .catch(error => {
        LOGGER.warn(error);
        // TODO: Show error prompt?
        // Delete to allow new login
        forgetAccount();
      });
    LOGGER.debug("Logout triggered");
  };

  /** Fetches the account's channels; the TV client accepts the TV token. */
  const loadChannels = useCallback(async () => {
    if (!youtube?.session.logged_in) {
      setChannels(undefined);
      return;
    }

    setChannelsLoading(true);
    setChannelsError(false);

    try {
      const response = await youtube.actions.execute("/account/accounts_list", {
        client: "TV",
        parse: false,
        accountReadMask: {returnOwner: true, returnBrandAccounts: true},
      });
      setChannels(parseAccountChannels(response.data));
    } catch (error) {
      LOGGER.warn("Loading the account's channels failed: ", error);
      setChannelsError(true);
    } finally {
      setChannelsLoading(false);
    }
  }, [youtube]);

  /** Acts as `channel` from now on; the primary account has no `pageId`. */
  const selectChannel = useCallback(
    (channel: AccountChannel) => {
      if (!youtube) {
        return;
      }

      applyChannel(youtube, channel.pageId);
      updateAccounts(data =>
        data.activeAccountId
          ? setActiveChannel(
              data,
              data.activeAccountId,
              channel.pageId
                ? {pageId: channel.pageId, name: channel.name}
                : undefined,
            )
          : data,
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
    [updateAccounts, youtube],
  );

  return {
    login,
    logout,
    channels,
    channelsLoading,
    channelsError,
    loadChannels,
    selectChannel,
    activeChannelName: activeAccount?.activeChannel?.name,
    accounts: accountData.accounts,
    activeAccount,
    /** Whose playlists the app works with, see `getActiveAccountKey`. */
    accountKey: getActiveAccountKey(accountData),
    signedIn: !!activeAccount,
    qrCode,
    loginStatus,
    loginFailure,
    clearAllData: () => updateAccounts(() => emptyAccountData),
    loginSuccess,
    autoLoginFinished,
  };
}
