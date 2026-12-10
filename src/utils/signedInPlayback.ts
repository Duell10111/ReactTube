/**
 * Playback that only the signed-in account can get: the user's private videos,
 * age-restricted videos, and videos behind the account's channel memberships.
 *
 * Kept free of React Native imports so the Node test runner can load it.
 *
 * Measured on 2026-10-04 with the TV OAuth session:
 *
 * - Anonymous clients answer a private video with `LOGIN_REQUIRED (This video
 *   is private)` and an age-restricted one with `LOGIN_REQUIRED (Sign in to
 *   confirm your age)` (`IOS`: "This video may be inappropriate for some
 *   users.").
 * - Signed in, `TV` stays `UNPLAYABLE (The page needs to be reloaded.)` with or
 *   without a PoToken, and `WEB`/`MWEB` reject the TV token with HTTP 400.
 *   Only `TV_DOWNGRADED` returns the formats, with URLs and uncapped byte ranges
 *   across the whole file (16 s and 82 min private videos, an age-restricted
 *   video; 206 at every offset). No YouTube HLS and no SABR URL come with it,
 *   so the app's own HLS generator plays it.
 * - The account matters: a brand account has no age, so age-restricted videos
 *   need the primary Google account; the brand channel's private videos then
 *   need `onBehalfOfUser` set to that channel (see `accountChannels.ts`).
 *
 * Members-only videos: the anonymous chain answers them with `UNPLAYABLE`
 * (measured on every client, 2026-12-09) and a channel-membership reason
 * ("Join this channel to get access to members-only content and other
 * exclusive perks." / "This video is available to this channel's members on
 * level: …"). They are the same kind of account-gated playback as private
 * videos, so they route into the signed-in `TV_DOWNGRADED` fallback as well.
 *
 * The reason is localized: the session is created with the YouTube content
 * language (`useYoutube.ts`), and the player response carries no
 * language-independent marker for these gates (`errorScreen` is a generic
 * interstitial, no offer renderer; measured 2026-12-10). The patterns
 * therefore cover every content language in `YTLanguages.ts` (en, de); a new
 * content language needs its phrasings added here.
 */

// German wording not measured (no private test video at hand); kept narrow to
// "privat" / "privates" / "private" so it cannot match "Privatsphäre".
const PRIVATE_VIDEO_REASON = /\bprivat(?:e|es)?\b/i;

// German (measured 2026-12-10): "Melde dich an, um dein Alter zu bestätigen",
// IOS: "Dieses Video ist eventuell für einige Nutzer unangemessen."
const AGE_RESTRICTED_REASON =
  /confirm your age|inappropriate for some users|age[- ]restricted|dein alter zu bestätigen|für einige nutzer unangemessen/i;

// Anchored on the measured phrasings only (2026-12-09 en, 2026-12-10 de):
// "… channel's members on level: …" / "… members-only content …" and
// "Dieses Video ist nur für Kanalmitglieder mit der Mitgliedschaftsstufe …".
const MEMBERS_ONLY_REASON =
  /members-only content|channel.?s members on level|nur für kanalmitglieder|mitgliedschaftsstufe/i;

/** Whether a playability reason says the video is private. */
export function isPrivateVideoReason(reason?: string | null): boolean {
  return !!reason && PRIVATE_VIDEO_REASON.test(reason);
}

/** Whether a playability reason is YouTube's age gate. */
export function isAgeRestrictedReason(reason?: string | null): boolean {
  return !!reason && AGE_RESTRICTED_REASON.test(reason);
}

/** Whether a playability reason is a channel-membership gate. */
export function isMembersOnlyReason(reason?: string | null): boolean {
  return !!reason && MEMBERS_ONLY_REASON.test(reason);
}

type PlaybackAttemptLike = {status?: string; reason?: string};

/**
 * Whether the anonymous chain failed on a channel-membership gate.
 *
 * Members-only videos arrive as `UNPLAYABLE` on every client (measured
 * 2026-12-09). `UNPLAYABLE` is also YouTube's status for ordinary unavailable
 * content, and a positive answer stops the remaining playback modes with an
 * access error. So every client that answered must name the membership gate;
 * requests that failed outright carry no status and say nothing about the
 * video.
 */
export function isMembersOnlyFailure(
  attempts: PlaybackAttemptLike[] | undefined,
): boolean {
  if (
    attempts?.some(
      attempt =>
        attempt.status === "LOGIN_REQUIRED" &&
        isMembersOnlyReason(attempt.reason),
    )
  ) {
    return true;
  }

  const answered = attempts?.filter(attempt => attempt.status) ?? [];
  return (
    answered.length > 0 &&
    answered.every(
      attempt =>
        (attempt.status === "UNPLAYABLE" ||
          attempt.status === "LOGIN_REQUIRED") &&
        isMembersOnlyReason(attempt.reason),
    )
  );
}

/**
 * Whether the anonymous chain failed because only a signed-in account may
 * watch the video — then the failure says nothing about the session, and a
 * signed-in attempt makes sense.
 */
export function needsSignedInPlayback(
  attempts: PlaybackAttemptLike[] | undefined,
): boolean {
  // Private and age-restricted videos: one `LOGIN_REQUIRED` with that reason
  // is enough (private videos come back `UNPLAYABLE` on some clients).
  return (
    !!attempts?.some(
      attempt =>
        attempt.status === "LOGIN_REQUIRED" &&
        (isPrivateVideoReason(attempt.reason) ||
          isAgeRestrictedReason(attempt.reason)),
    ) || isMembersOnlyFailure(attempts)
  );
}
