# Opening YouTube links in ReactTube

Supported are videos (with start time and playlist), Shorts, playlists, channels,
hashtags and searches on `youtube.com` and `youtu.be`, and the matching pages on
`music.youtube.com`, which open in the music player on phones and tablets.

## Android

- **Tapped links:** Android opens YouTube links in ReactTube only after you allow
  it. In ReactTube choose **Settings > Open YouTube links in ReactTube**, then
  **Open by default > Add link** and select the addresses. If the YouTube app is
  installed, it keeps the links until you turn off **Open supported links** for it.
- **Share:** choose ReactTube in the share menu of any app.

## iPhone and iPad

iOS lets only the owner of `youtube.com` decide which app opens its links, so a
tapped link cannot go straight to ReactTube. With the YouTube app installed, iOS
sends it there.

- **Share:** choose ReactTube in the share sheet of any app, including YouTube.
  If it is missing, add it under **More**.
- **Safari:** turn on **Settings > Apps > Safari > Extensions > ReactTube** and
  set the YouTube addresses listed there to **Allow**. They start as **Ask**, and
  nothing happens until you change that; `m.youtube.com` matters most on an
  iPhone. YouTube pages that load in Safari then offer
  to open in ReactTube. This covers tapped links when the YouTube app is not
  installed and links opened with **Open in Safari**.

## URL scheme

All platforms, including Apple TV, accept links for shortcuts and automations:

- `reacttube://www.youtube.com/watch?v=<id>`: a YouTube link with `https`
  replaced.
- `reacttube://open?url=<encoded>`: an encoded link, or a text containing one.

## For developers

| Part                           | Location                                       |
| ------------------------------ | ---------------------------------------------- |
| Which URL opens what           | `src/navigation/deepLinks.ts`                  |
| Receiving links and navigating | `src/navigation/DeepLinkHost.tsx`              |
| URL scheme and Android filters | `app.json` (`scheme`, `android.intentFilters`) |
| Android share target           | `modules/share-link/`                          |
| iOS share extension            | `targets/share/`                               |
| Safari extension               | `targets/safari/`                              |

A new kind of address has to be added to the parser, the Android filters and
`targets/safari/assets/content.js`. The iOS extensions use no App Groups or other
capabilities, so builds with a free Apple Account keep working.
