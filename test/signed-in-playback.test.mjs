import assert from "node:assert/strict";
import test from "node:test";

import {PLAYBACK_CLIENTS_SIGNED_IN} from "../src/utils/PlaybackClientProfiles.ts";
import {
  isAgeRestrictedReason,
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
  // Private videos arrive as UNPLAYABLE on some clients; the reason still
  // marks them as account-gated.
  assert.equal(
    needsSignedInPlayback([{status: "UNPLAYABLE", reason: "private"}]),
    true,
  );
  assert.equal(needsSignedInPlayback(undefined), false);
});

test("the signed-in fallback asks TV_DOWNGRADED only", () => {
  assert.deepEqual(PLAYBACK_CLIENTS_SIGNED_IN, ["TV_DOWNGRADED"]);
});
