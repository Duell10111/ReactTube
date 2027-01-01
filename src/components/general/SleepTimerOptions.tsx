import React from "react";

import {useSleepTimer} from "@/hooks/general/useSleepTimer";
import {useTranslation} from "@/localization";
import {AppListItem} from "@/ui/components";
import {SLEEP_TIMER_MINUTES, sleepTimer} from "@/utils/SleepTimer";

interface SleepTimerOptionsProps {
  itemKind: "song" | "video";
  /** Called after a choice, to close the sheet around the list. */
  onChosen: () => void;
}

/** The choices of the sleep timer, shared by the music and video player. */
export function SleepTimerOptions({
  itemKind,
  onChosen,
}: SleepTimerOptionsProps) {
  const {t} = useTranslation();
  const {state, label, endLabel} = useSleepTimer(itemKind);

  const choose = (action: () => void) => () => {
    action();
    onChosen();
  };

  return (
    <>
      <AppListItem
        onPress={choose(() => sleepTimer.cancel())}
        selected={!state}
        title={t("sleepTimer.off")}
      />
      {SLEEP_TIMER_MINUTES.map(minutes => {
        const selected = state?.type === "time" && state.minutes === minutes;
        return (
          <AppListItem
            key={minutes}
            onPress={choose(() => sleepTimer.startMinutes(minutes))}
            selected={selected}
            title={t("sleepTimer.minutes", {minutes})}
            trailingText={
              selected && label
                ? t("sleepTimer.remaining", {time: label})
                : undefined
            }
          />
        );
      })}
      <AppListItem
        onPress={choose(() => sleepTimer.startEndOfItem())}
        selected={state?.type === "end"}
        title={endLabel}
      />
    </>
  );
}
