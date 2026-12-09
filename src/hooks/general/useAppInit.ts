import {useEffect, useMemo, useState} from "react";

import {useAccountContext} from "@/context/AccountContext";
import {useNetworkStatus} from "@/context/NetworkContext";
import {
  useYoutubeContext,
  useYoutubeSessionStatus,
} from "@/context/YoutubeContext";

/**
 * On a slow connection the splash screen gives way after this long, so the
 * user can reach the downloads and the screens fill in once the session is
 * there.
 */
const SPLASH_DEADLINE_MS = 15_000;

export default function useAppInit() {
  const account = useAccountContext();
  const youtube = useYoutubeContext();
  const {failed: sessionFailed} = useYoutubeSessionStatus();
  const {offline} = useNetworkStatus();
  const [deadlinePassed, setDeadlinePassed] = useState(false);
  // Once the app is past the splash screen it must stay there: the navigator
  // swaps the whole stack on this flag, and a session retry flipping it back
  // would throw away everything the user opened.
  const [latched, setLatched] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDeadlinePassed(true), SPLASH_DEADLINE_MS);
    return () => clearTimeout(timer);
  }, []);

  const ready = useMemo(() => {
    const accountLoginReady =
      account?.loginData.accounts?.length === 0
        ? true
        : (account?.autoLoginFinished ?? false);

    // Wait for Innertube to initiate as this causes lags on JS thread
    const online = !!youtube && accountLoginReady;
    // Without a connection there is nothing to wait for; the session is
    // created in the background once the device is back online.
    return online || offline || sessionFailed || deadlinePassed;
    // `autoLoginFinished` has to stay in here: it is the flag the branch above
    // reads, and it flips only after the stored credentials have been applied
    // to both Innertube sessions.
  }, [
    youtube,
    account?.autoLoginFinished,
    account?.loginSuccess,
    account?.loginData,
    offline,
    sessionFailed,
    deadlinePassed,
  ]);

  if (ready && !latched) {
    setLatched(true);
  }

  return {init: ready || latched};
}
