/**
 * Decisions behind the TV device-code sign-in (OAuth2 device flow).
 *
 * Kept free of React Native imports so the Node test runner can load it.
 */

import {isNetworkError} from "./network/connectivity.ts";

/** Why a device-code sign-in ended without an account. */
export type LoginFailure = "denied" | "expired" | "network" | "unknown";

/** Device code as handed out by youtubei.js with `auth-pending`. */
export interface DeviceCodeResponse {
  verification_url: string;
  user_code: string;
  device_code: string;
  /** Lifetime of the code in seconds. */
  expires_in?: number;
}

/** A device code the user can currently enter. */
export interface PendingLogin {
  /** The page to open, with the user code already filled in. */
  verification_url: string;
  /** The verification page without scheme and query, for display. */
  display_url: string;
  user_code: string;
  device_code: string;
  /** Epoch milliseconds after which the code is no longer accepted. */
  expires_at?: number;
}

/**
 * Builds the pending sign-in from the device code. The user code is appended
 * to the verification URL so the page opens with the code already entered.
 */
export function toPendingLogin(
  data: DeviceCodeResponse,
  now = Date.now(),
): PendingLogin {
  const separator = data.verification_url.includes("?") ? "&" : "?";
  return {
    user_code: data.user_code,
    device_code: data.device_code,
    verification_url: `${data.verification_url}${separator}user_code=${encodeURIComponent(data.user_code)}`,
    display_url: toDisplayUrl(data.verification_url),
    expires_at:
      typeof data.expires_in === "number" && data.expires_in > 0
        ? now + data.expires_in * 1000
        : undefined,
  };
}

/** `https://www.google.com/device?x=y` → `google.com/device`. */
export function toDisplayUrl(url: string): string {
  return url
    .replace(/^[a-z]+:\/\//i, "")
    .replace(/^www\./i, "")
    .replace(/[?#].*$/, "")
    .replace(/\/$/, "");
}

/** Whether the code may still be entered. */
export function isPendingLoginValid(
  login: PendingLogin | undefined,
  now = Date.now(),
): login is PendingLogin {
  return !!login && (login.expires_at === undefined || login.expires_at > now);
}

/** Whole seconds left before the code expires, or undefined if unknown. */
export function secondsUntilExpiry(
  login: PendingLogin | undefined,
  now = Date.now(),
): number | undefined {
  if (!login?.expires_at) {
    return undefined;
  }
  return Math.max(0, Math.ceil((login.expires_at - now) / 1000));
}

/** `125` → `2:05`. */
export function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${minutes}:${rest.toString().padStart(2, "0")}`;
}

/** Groups a device code for reading, e.g. `ABCDEFGHI` → `ABC-DEF-GHI`. */
export function formatUserCode(code: string): string {
  if (/[\s-]/.test(code) || code.length < 6) {
    return code;
  }
  return code.match(/.{1,3}/g)?.join("-") ?? code;
}

/**
 * Maps a failed sign-in to what the user can do about it. youtubei.js reports
 * the token endpoint's error (`access_denied`, `expired_token`) in
 * `OAuth2Error.info.error`.
 */
export function classifyLoginFailure(error: unknown): LoginFailure {
  if (isNetworkError(error)) {
    return "network";
  }
  const info = (error as {info?: {error?: unknown}} | undefined)?.info;
  switch (info?.error) {
    case "access_denied":
      return "denied";
    case "expired_token":
      return "expired";
  }
  const message = (error as {message?: unknown} | undefined)?.message;
  if (typeof message === "string") {
    if (/denied/i.test(message)) {
      return "denied";
    }
    if (/expired/i.test(message)) {
      return "expired";
    }
  }
  return "unknown";
}

/**
 * Whether Google no longer accepts an account's tokens, e.g. because access
 * was revoked. A connection problem or a server error says nothing about them.
 */
export function isRejectedSignIn(error: unknown): boolean {
  const message = (error as {message?: unknown} | undefined)?.message;
  return (
    typeof message === "string" &&
    (/failed to refresh access token: 40[01]\b/i.test(message) ||
      /failed with status code 401\b/i.test(message))
  );
}

/**
 * Lets a device-code sign-in be abandoned. youtubei.js polls the token endpoint
 * until it gets a final answer and cannot be stopped, so once cancelled this
 * answers the next poll itself. That also keeps the code from being redeemed.
 */
export function withCancellableLogin(
  fetchFunction: typeof fetch,
  isCancelled: () => boolean,
): typeof fetch {
  return async (input, init) => {
    const url =
      typeof input === "object" && "url" in input ? input.url : String(input);
    if (isCancelled() && /\/o\/oauth2\/token\b/.test(url)) {
      return new Response(JSON.stringify({error: "access_denied"}), {
        status: 200,
        headers: {"Content-Type": "application/json"},
      });
    }
    return fetchFunction(input, init);
  };
}
