/**
 * State of the phone video session: which video the persistent watch host
 * plays and whether it is expanded or minimized. Pure, so the transitions and
 * the coordination with the music player can be tested without React.
 */

export type VideoPresentation = "expanded" | "mini";

export interface VideoSessionTarget<E = unknown> {
  videoId: string;
  navEndpoint?: E;
  startSeconds?: number;
}

export interface VideoSession<E = unknown> {
  /** Changes only when a session starts from nothing; replacing keeps it. */
  id: number;
  target: VideoSessionTarget<E>;
  presentation: VideoPresentation;
  /** Asks the running video to jump; a new object for every request. */
  seekRequest?: {seconds: number};
}

export interface VideoSessionState<E = unknown> {
  session?: VideoSession<E>;
  nextId: number;
}

export type VideoSessionAction<E = unknown> =
  | {
      type: "open";
      target: VideoSessionTarget<E>;
      /** Jump to the target's start when its video already plays. */
      seekIfPlaying?: boolean;
    }
  | {type: "replace"; target: VideoSessionTarget<E>}
  | {type: "minimize"; allowed: boolean}
  | {type: "expand"}
  | {type: "close"};

export const initialVideoSessionState: VideoSessionState = {nextId: 1};

export function reduceVideoSession<E>(
  state: VideoSessionState<E>,
  action: VideoSessionAction<E>,
): VideoSessionState<E> {
  const {session} = state;

  switch (action.type) {
    case "open":
      if (!session) {
        return {
          nextId: state.nextId + 1,
          session: {
            id: state.nextId,
            target: action.target,
            presentation: "expanded",
          },
        };
      }
      // Opening the video that already plays only brings it back up, so it
      // keeps its position instead of starting over, unless a start was asked
      // for explicitly, as by a link with a timestamp.
      if (session.target.videoId === action.target.videoId) {
        if (action.seekIfPlaying && action.target.startSeconds !== undefined) {
          return {
            ...state,
            session: {
              ...session,
              presentation: "expanded",
              seekRequest: {seconds: action.target.startSeconds},
            },
          };
        }
        return session.presentation === "expanded"
          ? state
          : {...state, session: {...session, presentation: "expanded"}};
      }
      return {
        ...state,
        session: {
          ...session,
          target: action.target,
          presentation: "expanded",
          seekRequest: undefined,
        },
      };
    case "replace":
      // Autoplay and the up-next button swap the video in place and keep the
      // presentation: a video that ends in the mini player continues there.
      if (!session) {
        return reduceVideoSession(state, {
          type: "open",
          target: action.target,
        });
      }
      return {
        ...state,
        session: {...session, target: action.target, seekRequest: undefined},
      };
    case "minimize":
      if (!session || !action.allowed || session.presentation === "mini") {
        return state;
      }
      return {...state, session: {...session, presentation: "mini"}};
    case "expand":
      if (!session || session.presentation === "expanded") {
        return state;
      }
      return {...state, session: {...session, presentation: "expanded"}};
    case "close":
      return session ? {nextId: state.nextId} : state;
  }
}

/**
 * Music that starts while a video session runs ends the session: two players
 * sharing the output would talk over each other, and the music bar needs the
 * place of the video mini player.
 */
export function shouldCloseSessionForMusic(
  wasPlaying: boolean,
  playing: boolean,
  sessionActive: boolean,
): boolean {
  return sessionActive && playing && !wasPlaying;
}

/** The music bar gives way to the video mini player while a video runs. */
export function showsMusicMiniPlayer(
  hasMusicItem: boolean,
  sessionActive: boolean,
): boolean {
  return hasMusicItem && !sessionActive;
}

/**
 * Whether a video opens in the persistent phone session. TV keeps its video
 * route, and shorts keep their own full-screen route, as on YouTube.
 */
export function opensInVideoSession(options: {
  isTV: boolean;
  reel?: boolean;
}): boolean {
  return !options.isTV && !options.reel;
}

/**
 * Whether a navigation change has to move an expanded session out of the way.
 * The host covers every screen while expanded, so a screen that comes to the
 * front came from inside the player (channel, playlist, hashtag, end card) or
 * from outside (Siri), and would otherwise open invisibly underneath it. The
 * video route only redirects into the session, so arriving there or leaving
 * it again is ignored.
 */
export function shouldYieldToNavigation(input: {
  previousRouteKey: string | undefined;
  previousRouteName: string | undefined;
  routeKey: string | undefined;
  routeName: string | undefined;
}): boolean {
  return (
    input.previousRouteKey !== undefined &&
    input.routeKey !== input.previousRouteKey &&
    input.routeName !== "VideoScreen" &&
    input.previousRouteName !== "VideoScreen"
  );
}
