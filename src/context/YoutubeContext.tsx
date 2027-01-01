import React, {createContext, useContext} from "react";

import useYoutube, {type YoutubeSession} from "../hooks/useYoutube";

interface YoutubeContext {
  classicSession?: YoutubeSession;
  tvSession?: YoutubeSession;
}

const Context = createContext<YoutubeContext>({});

interface Props {
  children: React.ReactNode;
}

export default function YoutubeContextProvider({children}: Props) {
  const classicSession = useYoutube();
  const tvSession = useYoutube();

  return (
    <Context.Provider
      value={{
        classicSession,
        tvSession,
      }}>
      {children}
    </Context.Provider>
  );
}

export function useYoutubeContext() {
  return useContext(Context).classicSession?.instance;
}

export function useYoutubeTVContext() {
  return useContext(Context).tvSession?.instance;
}

/** Swaps the signed-in session; undefined outside of the provider. */
export function useReplaceTVSession() {
  return useContext(Context).tvSession?.replace;
}

/**
 * Whether the sessions are still being created or failed to be. Screens use it
 * to tell "still starting" from "cannot reach YouTube".
 */
export function useYoutubeSessionStatus() {
  const {classicSession, tvSession} = useContext(Context);
  const failed =
    classicSession?.status === "failed" || tvSession?.status === "failed";

  return {
    classic: classicSession?.status ?? "loading",
    tv: tvSession?.status ?? "loading",
    failed,
    error: classicSession?.error ?? tvSession?.error,
    retry: () => {
      if (classicSession?.status === "failed") classicSession.retry();
      if (tvSession?.status === "failed") tvSession.retry();
    },
  };
}
