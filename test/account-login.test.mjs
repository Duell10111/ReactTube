/* global Response, URL */
import assert from "node:assert/strict";
import test from "node:test";

import {
  classifyLoginFailure,
  formatCountdown,
  formatUserCode,
  isPendingLoginValid,
  isRejectedSignIn,
  secondsUntilExpiry,
  toDisplayUrl,
  toPendingLogin,
  withCancellableLogin,
} from "../src/utils/accountLogin.ts";

const NOW = 1_700_000_000_000;

/** Device code as emitted by youtubei.js with `auth-pending`. */
const DEVICE_CODE = {
  verification_url: "https://www.google.com/device",
  user_code: "ABC-DEF-GHI",
  device_code: "device-123",
  expires_in: 1800,
  interval: 5,
};

test("pending login prefills the user code in the verification URL", () => {
  const login = toPendingLogin(DEVICE_CODE, NOW);

  assert.equal(
    login.verification_url,
    "https://www.google.com/device?user_code=ABC-DEF-GHI",
  );
  assert.equal(login.display_url, "google.com/device");
  assert.equal(login.expires_at, NOW + 1800 * 1000);
});

test("pending login appends to an existing query string", () => {
  const login = toPendingLogin(
    {...DEVICE_CODE, verification_url: "https://example.com/device?hl=de"},
    NOW,
  );

  assert.equal(
    login.verification_url,
    "https://example.com/device?hl=de&user_code=ABC-DEF-GHI",
  );
});

test("pending login without a lifetime never expires on its own", () => {
  const login = toPendingLogin({...DEVICE_CODE, expires_in: undefined}, NOW);

  assert.equal(login.expires_at, undefined);
  assert.equal(secondsUntilExpiry(login, NOW + 10_000_000), undefined);
  assert.equal(isPendingLoginValid(login, NOW + 10_000_000), true);
});

test("expiry countdown rounds up and stops at zero", () => {
  const login = toPendingLogin(DEVICE_CODE, NOW);

  assert.equal(secondsUntilExpiry(login, NOW), 1800);
  assert.equal(secondsUntilExpiry(login, NOW + 500), 1800);
  assert.equal(secondsUntilExpiry(login, NOW + 1800 * 1000 + 1), 0);
  assert.equal(isPendingLoginValid(login, NOW + 1800 * 1000 - 1), true);
  assert.equal(isPendingLoginValid(login, NOW + 1800 * 1000), false);
  assert.equal(isPendingLoginValid(undefined, NOW), false);
});

test("display URL drops scheme, www, query and trailing slash", () => {
  assert.equal(
    toDisplayUrl("https://www.youtube.com/activate/"),
    "youtube.com/activate",
  );
  assert.equal(toDisplayUrl("http://google.com/device#x"), "google.com/device");
});

test("countdown is formatted as minutes and seconds", () => {
  assert.equal(formatCountdown(0), "0:00");
  assert.equal(formatCountdown(65), "1:05");
  assert.equal(formatCountdown(1800), "30:00");
  assert.equal(formatCountdown(-3), "0:00");
});

test("user code is grouped only when it has no separators yet", () => {
  assert.equal(formatUserCode("ABCDEFGHI"), "ABC-DEF-GHI");
  assert.equal(formatUserCode("ABC-DEF-GHI"), "ABC-DEF-GHI");
  assert.equal(formatUserCode("ABCD"), "ABCD");
});

test("sign-in failures are classified from youtubei.js OAuth2 errors", () => {
  const oauthError = (message, error) =>
    Object.assign(new Error(message), {info: {error}});

  assert.equal(
    classifyLoginFailure(oauthError("Access was denied.", "access_denied")),
    "denied",
  );
  assert.equal(
    classifyLoginFailure(
      oauthError("The device code has expired.", "expired_token"),
    ),
    "expired",
  );
  assert.equal(
    classifyLoginFailure(new Error("The device code has expired.")),
    "expired",
  );
  assert.equal(
    classifyLoginFailure(new TypeError("Network request failed")),
    "network",
  );
  assert.equal(
    classifyLoginFailure(
      oauthError("Server returned an unexpected error.", "invalid_client"),
    ),
    "unknown",
  );
  assert.equal(classifyLoginFailure(undefined), "unknown");
});

test("only answers that reject the tokens ask for a new sign-in", () => {
  for (const message of [
    "Failed to refresh access token: 400",
    "Failed to refresh access token: 401",
    "Request to https://youtube.com/x failed with status code 401",
  ]) {
    assert.equal(isRejectedSignIn(new Error(message)), true, message);
  }
  for (const message of [
    "Failed to refresh access token: 503",
    "Request to https://youtube.com/x failed with status code 400",
    "Network request failed",
  ]) {
    assert.equal(isRejectedSignIn(new Error(message)), false, message);
  }
  assert.equal(isRejectedSignIn(undefined), false);
});

test("a cancelled sign-in stops polling without redeeming the code", async () => {
  const requested = [];
  let cancelled = false;
  const fetchFunction = withCancellableLogin(
    async input => {
      requested.push(String(input));
      return new Response("{}");
    },
    () => cancelled,
  );
  const tokenUrl = new URL("https://www.youtube.com/o/oauth2/token");

  await fetchFunction(tokenUrl, {method: "POST"});
  assert.equal(requested.length, 1);

  cancelled = true;
  const response = await fetchFunction(tokenUrl, {method: "POST"});
  // youtubei.js ends its polling on this answer.
  assert.deepEqual(await response.json(), {error: "access_denied"});
  assert.equal(requested.length, 1);

  await fetchFunction("https://www.youtube.com/youtubei/v1/browse");
  assert.equal(requested.length, 2);
});
