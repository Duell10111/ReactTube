import React, {createContext, useContext} from "react";

import useAccountData from "../hooks/account/useAccountData";

const accountContext = createContext<ReturnType<typeof useAccountData>>({
  loginSuccess: false,
  autoLoginFinished: false,
  accounts: [],
  activeAccount: undefined,
  accountKey: undefined,
  signedIn: false,
  clearAllData: () => {},
  login: async () => {},
  retryLogin: async () => {},
  cancelLogin: () => {},
  switchAccount: async () => {},
  switchingId: undefined,
  forgetAccount: () => {},
  launchChoicePending: false,
  finishLaunchChoice: () => {},
  logout: () => {},
  qrCode: undefined,
  loginStatus: "idle",
  loginFailure: undefined,
  channels: undefined,
  channelsLoading: false,
  channelsError: false,
  loadChannels: async () => {},
  selectChannel: () => {},
  activeChannelName: undefined,
});

interface Props {
  children: React.ReactNode;
}

export default function AccountContextProvider({children}: Props) {
  const account = useAccountData();

  return <accountContext.Provider children={children} value={account} />;
}

export function useAccountContext() {
  return useContext(accountContext);
}
