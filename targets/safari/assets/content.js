/* eslint-env browser */

// Only pages the app can show; the same addresses as `intentFilters` in
// app.json. Everything else (home page, account pages) stays in Safari.
const paths =
  location.hostname === "music.youtube.com"
    ? /^\/(?:watch|playlist|search|channel\/|browse\/)/
    : /^\/(?:watch|playlist|results|shorts\/|live\/|embed\/|channel\/|c\/|user\/|hashtag\/|@)/;

// Runs once per page load, so browsing within YouTube is not interrupted.
// Safari asks the user before it leaves for the app.
if (location.hostname === "youtu.be" || paths.test(location.pathname)) {
  location.href = `reacttube://open?url=${encodeURIComponent(location.href)}`;
}
