import {useEffect, useRef, useState, useSyncExternalStore} from "react";

import {useTranslation} from "@/localization";
import {getSleepTimerMinutesLeft, sleepTimer} from "@/utils/SleepTimer";

/** The running sleep timer and a label for it, e.g. "12 min". */
export function useSleepTimer(itemKind: "song" | "video") {
  const {t} = useTranslation();
  const state = useSyncExternalStore(
    sleepTimer.subscribe,
    sleepTimer.getState,
    sleepTimer.getState,
  );
  // Only the shown minute is state, so the ticks in between render nothing.
  const [, setMinutesLeft] = useState<number>();

  useEffect(() => {
    if (state?.type !== "time") {
      return;
    }
    const interval = setInterval(
      () => setMinutesLeft(getSleepTimerMinutesLeft(state, Date.now())),
      1000,
    );
    return () => clearInterval(interval);
  }, [state]);

  const endLabel = t(
    itemKind === "song" ? "sleepTimer.endOfSong" : "sleepTimer.endOfVideo",
  );
  const minutesLeft = getSleepTimerMinutesLeft(state, Date.now());
  const label =
    minutesLeft !== undefined
      ? t("sleepTimer.minutes", {minutes: minutesLeft})
      : state
        ? endLabel
        : undefined;

  return {state, label, endLabel};
}

/** Runs when the time is up; for a player that pauses itself. */
export function useSleepTimerFired(onFired: () => void) {
  const handler = useRef(onFired);
  handler.current = onFired;
  useEffect(() => sleepTimer.onFired(() => handler.current()), []);
}
