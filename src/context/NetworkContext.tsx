import {useNetworkState} from "expo-network";
import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {isOffline} from "@/utils/network/connectivity";

interface NetworkStatus {
  /** True only while the device is known to have no connection. */
  offline: boolean;
  /**
   * The undebounced state. Use it where reacting to a short drop is cheaper
   * than misreading it, such as deciding whether a player error was the
   * connection's fault.
   */
  connectionLost: boolean;
  /**
   * Counts the transitions from offline back to online. Effects that depend
   * on it run once per reconnect; see `useOnReconnect`.
   */
  reconnectCount: number;
}

const Context = createContext<NetworkStatus>({
  offline: false,
  connectionLost: false,
  reconnectCount: 0,
});

/**
 * Mobile connections flap when switching cells or between Wi-Fi and cellular.
 * A drop shorter than this is not reported, so the UI does not flash an
 * offline state and every screen does not reload after a blip.
 */
const OFFLINE_DEBOUNCE_MS = 1_500;

export function NetworkStatusProvider({children}: {children: React.ReactNode}) {
  const state = useNetworkState();
  const rawOffline = isOffline(state);
  const [offline, setOffline] = useState(rawOffline);
  const [reconnectCount, setReconnectCount] = useState(0);
  const offlineRef = useRef(offline);

  useEffect(() => {
    if (rawOffline === offlineRef.current) {
      return;
    }
    const apply = () => {
      const wasOffline = offlineRef.current;
      offlineRef.current = rawOffline;
      setOffline(rawOffline);
      if (wasOffline && !rawOffline) {
        setReconnectCount(count => count + 1);
      }
    };
    // Coming back online is applied at once; going offline only once it lasts.
    if (!rawOffline) {
      apply();
      return;
    }
    const timer = setTimeout(apply, OFFLINE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [rawOffline]);

  const value = useMemo(
    () => ({offline, connectionLost: rawOffline, reconnectCount}),
    [offline, rawOffline, reconnectCount],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useNetworkStatus() {
  return useContext(Context);
}

/**
 * Calls `callback` every time the connection comes back after an outage.
 * The latest callback is used, so callers need not memoize it; a component
 * that mounts after a reconnect does not receive that past event.
 */
export function useOnReconnect(callback: (() => void) | undefined) {
  const {reconnectCount} = useNetworkStatus();
  const callbackRef = useRef(callback);
  callbackRef.current = callback;
  const seenRef = useRef(reconnectCount);

  useEffect(() => {
    if (seenRef.current === reconnectCount) {
      return;
    }
    seenRef.current = reconnectCount;
    callbackRef.current?.();
  }, [reconnectCount]);
}
