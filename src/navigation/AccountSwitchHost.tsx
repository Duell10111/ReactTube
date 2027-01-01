import {useEffect} from "react";

import {navigationRef} from "./navigationRef";

import {useVideoSession} from "@/context/VideoSessionContext";
import {addAccountSwitchListener} from "@/hooks/account/accountSwitchEvents";

/**
 * Clears what belongs to the previous account after a switch. Renders nothing;
 * it sits in the navigation container beside the navigator.
 */
export default function AccountSwitchHost() {
  const {close} = useVideoSession();

  useEffect(
    () =>
      addAccountSwitchListener(({resetScreens, showAccounts}) => {
        // The rest of a running video would end up in the history of the new
        // account. Music plays through the signed-out session and continues.
        close();
        // While the app asks who is watching, no other screen exists yet.
        if (
          resetScreens &&
          navigationRef.isReady() &&
          navigationRef.getRootState()?.routeNames.includes("Home")
        ) {
          // New routes, so every screen mounts again; on TV this also ends the
          // video, which is a screen there.
          navigationRef.resetRoot(
            showAccounts
              ? {index: 1, routes: [{name: "Home"}, {name: "LoginScreen"}]}
              : {index: 0, routes: [{name: "Home"}]},
          );
        }
      }),
    [close],
  );

  return null;
}
