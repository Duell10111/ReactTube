import {useNavigation} from "@react-navigation/native";
import {useEffect, useRef, useState} from "react";

import {useAccountContext} from "@/context/AccountContext";
import {useYoutubeTVContext} from "@/context/YoutubeContext";
import type {RootNavProp} from "@/navigation/RootStackNavigator";
import {secondsUntilExpiry} from "@/utils/accountLogin";

/**
 * Drives the sign-in screen: requests a device code as soon as the screen
 * opens without any account, counts down its lifetime, and returns to the previous
 * screen once the sign-in went through.
 */
export default function useLoginScreen() {
  const account = useAccountContext();
  const youtube = useYoutubeTVContext();
  const navigation = useNavigation<RootNavProp>();
  const {
    accounts,
    cancelLogin,
    signedIn,
    login,
    loginStatus,
    qrCode,
    loadChannels,
  } = account;
  const hasAccounts = accounts.length > 0;

  // Request a code right away instead of asking for an extra button press.
  // Only once per visit: after a failure the user retries explicitly.
  const autoStartedRef = useRef(false);
  useEffect(() => {
    if (autoStartedRef.current || hasAccounts || !youtube) {
      return;
    }
    autoStartedRef.current = true;
    if (loginStatus === "idle" || loginStatus === "error") {
      login();
    }
  }, [hasAccounts, login, loginStatus, youtube]);

  // Leaving the screen abandons the sign-in; confirming the code later must
  // not switch the account out of nowhere.
  useEffect(() => cancelLogin, [cancelLogin]);

  // Leave the screen once a sign-in started here has completed.
  const wasSignedInRef = useRef(signedIn);
  useEffect(() => {
    if (!wasSignedInRef.current && signedIn && navigation.canGoBack()) {
      navigation.goBack();
    }
    wasSignedInRef.current = signedIn;
  }, [navigation, signedIn]);

  // Refreshes the profile and tells whether there are channels to choose.
  useEffect(() => {
    if (signedIn && youtube?.session.logged_in) {
      loadChannels();
    }
  }, [loadChannels, signedIn, youtube]);

  const [secondsLeft, setSecondsLeft] = useState(() =>
    secondsUntilExpiry(qrCode),
  );
  useEffect(() => {
    setSecondsLeft(secondsUntilExpiry(qrCode));
    if (!qrCode?.expires_at) {
      return;
    }
    const timer = setInterval(
      () => setSecondsLeft(secondsUntilExpiry(qrCode)),
      1000,
    );
    return () => clearInterval(timer);
  }, [qrCode]);

  return {
    ...account,
    sessionReady: !!youtube,
    secondsLeft,
  };
}
