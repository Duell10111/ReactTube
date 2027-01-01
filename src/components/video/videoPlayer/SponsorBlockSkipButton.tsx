import {useEffect, useRef} from "react";

import {AppButton} from "@/ui/components";
import type {SponsorBlockPrompt} from "@/utils/SponsorBlockProvider";

interface SponsorBlockSkipButtonProps {
  prompt: SponsorBlockPrompt;
  onFocus: () => void;
  /** Moves the focus elsewhere before the button disappears. */
  returnFocus: () => void;
}

/** The skip button inside the open controls of the TV player. */
export default function SponsorBlockSkipButton({
  prompt,
  onFocus,
  returnFocus,
}: SponsorBlockSkipButtonProps) {
  const focused = useRef(false);
  const returnFocusRef = useRef(returnFocus);
  returnFocusRef.current = returnFocus;

  // Playback can leave the segment while the button has the focus.
  useEffect(
    () => () => {
      if (focused.current) {
        returnFocusRef.current();
      }
    },
    [],
  );

  return (
    <AppButton
      label={prompt.label}
      variant={"secondary"}
      onBlur={() => {
        focused.current = false;
      }}
      onFocus={() => {
        focused.current = true;
        onFocus();
      }}
      onPress={prompt.run}
    />
  );
}
