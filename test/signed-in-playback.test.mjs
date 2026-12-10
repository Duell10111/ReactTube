import assert from "node:assert/strict";
import test from "node:test";

import {PLAYBACK_CLIENTS_SIGNED_IN} from "../src/utils/PlaybackClientProfiles.ts";
import {
  isAgeRestrictedReason,
  isMembersOnlyFailure,
  isMembersOnlyReason,
  isPrivateVideoReason,
  needsSignedInPlayback,
} from "../src/utils/signedInPlayback.ts";

test("recognises the private-video reason", () => {
  assert.equal(isPrivateVideoReason("This video is private"), true);
  assert.equal(isPrivateVideoReason("Private video"), true);
  assert.equal(
    isPrivateVideoReason("Sign in to confirm you're not a bot"),
    false,
  );
  assert.equal(isPrivateVideoReason("Please sign in"), false);
  assert.equal(isPrivateVideoReason(undefined), false);
});

test("recognises the age gate but not the bot gate", () => {
  // Reasons measured for an age-restricted video on 2026-10-04.
  assert.equal(isAgeRestrictedReason("Sign in to confirm your age"), true);
  assert.equal(
    isAgeRestrictedReason("This video may be inappropriate for some users."),
    true,
  );
  assert.equal(
    isAgeRestrictedReason("Sign in to confirm you're not a bot"),
    false,
  );
  assert.equal(isAgeRestrictedReason("This video is private"), false);
});

test("recognises the members-only gate", () => {
  // YouTube's wording for a members-only video on the anonymous client chain.
  assert.equal(
    isMembersOnlyReason(
      "Join this channel to get access to members-only content and other exclusive perks.",
    ),
    true,
  );
  assert.equal(
    isMembersOnlyReason(
      "This video is available to this channel's members on level: Member (or any later level).",
    ),
    true,
  );
  assert.equal(isMembersOnlyReason("This video is private"), false);
  assert.equal(
    isMembersOnlyReason("Sign in to confirm you're not a bot"),
    false,
  );
  assert.equal(isMembersOnlyReason(undefined), false);
});

test("a signed-in-only failure is told apart from a session problem", () => {
  assert.equal(
    needsSignedInPlayback([
      {status: "LOGIN_REQUIRED", reason: "This video is private"},
      {status: "LOGIN_REQUIRED", reason: "Please sign in"},
    ]),
    true,
  );
  assert.equal(
    needsSignedInPlayback([
      {status: "UNPLAYABLE", reason: "This video is unavailable"},
      {status: "LOGIN_REQUIRED", reason: "Sign in to confirm your age"},
    ]),
    true,
  );
  // A members-only video rejects the anonymous chain; the signed-in
  // TV_DOWNGRADED fallback must get a chance.
  assert.equal(
    needsSignedInPlayback([
      {
        status: "LOGIN_REQUIRED",
        reason:
          "Join this channel to get access to members-only content and other exclusive perks.",
      },
    ]),
    true,
  );
  // Measured 2026-12-09: members-only arrives as UNPLAYABLE, not
  // LOGIN_REQUIRED. The status gate must not swallow it.
  assert.equal(
    needsSignedInPlayback([
      {
        status: "UNPLAYABLE",
        reason:
          "This video is available to this channel's members on level: Premium Access (or any higher level). Join this YouTube channel from your computer or mobile app to get access.",
      },
    ]),
    true,
  );
  // An ordinary unplayable video stays a plain failure — no signed-in retry.
  assert.equal(
    needsSignedInPlayback([
      {status: "UNPLAYABLE", reason: "This video is unavailable"},
    ]),
    false,
  );
  // The bot gate and a rejected visitorData must still reach the session
  // self-healing.
  assert.equal(
    needsSignedInPlayback([
      {status: "LOGIN_REQUIRED", reason: "Sign in to confirm you're not a bot"},
    ]),
    false,
  );
  // A lone UNPLAYABLE mentioning "private" is not an account gate: private
  // videos are recognised through their LOGIN_REQUIRED clients.
  assert.equal(
    needsSignedInPlayback([{status: "UNPLAYABLE", reason: "private"}]),
    false,
  );
  assert.equal(needsSignedInPlayback(undefined), false);
  assert.equal(needsSignedInPlayback([]), false);
});

test("recognises the German content-language gates", () => {
  // Measured 2026-12-10 with the session language set to "de".
  assert.equal(
    isMembersOnlyReason(
      "Dieses Video ist nur für Kanalmitglieder mit der Mitgliedschaftsstufe „Premium Access“ oder höher verfügbar. Du kannst auf einem Computer oder in der App Mitglied dieses YouTube-Kanals werden.",
    ),
    true,
  );
  assert.equal(
    isMembersOnlyReason(
      "Dieses Video ist nur für Kanalmitglieder mit der Mitgliedschaftsstufe Premium Access oder höher verfügbar. Werde jetzt Kanalmitglied und du erhältst Zugang zu Inhalten, auf die nur Mitglieder Zugriff haben. Dazu gibt es noch weitere exklusive Vorteile!",
    ),
    true,
  );
  assert.equal(
    isAgeRestrictedReason("Melde dich an, um dein Alter zu bestätigen"),
    true,
  );
  assert.equal(
    isAgeRestrictedReason(
      "Dieses Video ist eventuell für einige Nutzer unangemessen.",
    ),
    true,
  );
  assert.equal(isPrivateVideoReason("Dieses Video ist privat."), true);
  assert.equal(isPrivateVideoReason("Privates Video"), true);
  assert.equal(isPrivateVideoReason("Privatsphäre-Einstellungen"), false);
  assert.equal(
    isMembersOnlyReason(
      "Melde dich an, um zu bestätigen, dass du kein Bot bist",
    ),
    false,
  );

  assert.equal(
    needsSignedInPlayback([
      {
        status: "UNPLAYABLE",
        reason:
          "Dieses Video ist nur für Kanalmitglieder mit der Mitgliedschaftsstufe „Premium Access“ oder höher verfügbar.",
      },
    ]),
    true,
  );
});

test("a stray membership mention does not stop the other playback modes", () => {
  const members = {
    status: "UNPLAYABLE",
    reason:
      "This video is available to this channel's members on level: Member (or any later level).",
  };
  // Every client that answered names the membership gate; failed requests
  // carry no status and are ignored.
  assert.equal(
    needsSignedInPlayback([
      members,
      {error: "Request failed with status 400"},
      members,
    ]),
    true,
  );
  // One client disagrees: the video is not clearly members-only, so the
  // remaining playback modes must still get their turn.
  assert.equal(
    needsSignedInPlayback([
      members,
      {status: "UNPLAYABLE", reason: "This video is unavailable"},
    ]),
    false,
  );
  assert.equal(needsSignedInPlayback([members, {status: "OK"}]), false);
  // Loose wording that is not one of the measured membership phrasings.
  assert.equal(
    needsSignedInPlayback([
      {status: "UNPLAYABLE", reason: "Join this channel for exclusive perks"},
    ]),
    false,
  );
});

test("only a membership gate is reported as members-only", () => {
  const members = {
    status: "UNPLAYABLE",
    reason:
      "This video is available to this channel's members on level: Member (or any later level).",
  };
  assert.equal(isMembersOnlyFailure([members, {error: "HTTP 400"}]), true);
  // Private and age-restricted videos need sign-in, but not a membership.
  assert.equal(
    isMembersOnlyFailure([
      {status: "LOGIN_REQUIRED", reason: "This video is private"},
    ]),
    false,
  );
  assert.equal(
    isMembersOnlyFailure([
      {status: "LOGIN_REQUIRED", reason: "Sign in to confirm your age"},
    ]),
    false,
  );
  assert.equal(
    isMembersOnlyFailure([
      members,
      {status: "UNPLAYABLE", reason: "This video is unavailable"},
    ]),
    false,
  );
  assert.equal(isMembersOnlyFailure(undefined), false);
});

test("the signed-in fallback asks TV_DOWNGRADED only", () => {
  assert.deepEqual(PLAYBACK_CLIENTS_SIGNED_IN, ["TV_DOWNGRADED"]);
});
