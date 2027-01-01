<div align="center">
  <img src="assets/icon-512-maskable.png" width="120" alt="ReactTube icon" />
  <h1>ReactTube</h1>
  <p>An ad-free YouTube client for Apple TV, Android TV, phones, tablets, and Apple Watch.</p>

<a href="https://github.com/Duell10111/ReactTube/actions/workflows/ci.yml"><img src="https://github.com/Duell10111/ReactTube/actions/workflows/ci.yml/badge.svg" alt="CI status" /></a>
<a href="https://github.com/Duell10111/ReactTube/releases/latest"><img src="https://img.shields.io/github/v/release/Duell10111/ReactTube" alt="Latest release" /></a>
<a href="https://github.com/Duell10111/ReactTube/releases"><img src="https://img.shields.io/github/downloads/Duell10111/ReactTube/total" alt="Total downloads" /></a>
<a href="LICENSE"><img src="https://img.shields.io/github/license/Duell10111/ReactTube" alt="License" /></a>
<img src="https://img.shields.io/badge/Expo_SDK-58-000020?logo=expo" alt="Expo SDK 58" />
<img src="https://img.shields.io/badge/platforms-iOS%20%7C%20tvOS%20%7C%20Android%20%7C%20watchOS-lightgrey" alt="Platforms: iOS, tvOS, Android, watchOS" />

</div>

---

ReactTube is built with Expo and React Native ([react-native-tvos](https://github.com/react-native-tvos/react-native-tvos)).
Its goal is a YouTube experience without ads that still offers the features of a full YouTube
client. An experimental native Apple Watch companion is also included.

> [!NOTE]
> ReactTube is still in development; contributions are welcome!

## Contents

- [Screenshots](#screenshots)
- [Installation](#installation)
- [Features](#features)
- [Building from source](#building-from-source)
- [Contributing](#contributing)
- [Troubleshooting](#troubleshooting)
- [Disclaimer](#disclaimer)

## Screenshots

### Apple TV

<p align="center">
  <img src="docs/images/tv-home.jpg" width="49%" alt="Apple TV home feed with a focused video card" />
  <img src="docs/images/tv-player.jpg" width="49%" alt="Apple TV player overlay with chapters" />
</p>

### iPhone and Apple Watch

<p align="center">
  <img src="docs/images/phone-home.jpg" width="19%" alt="iPhone home feed" />
  <img src="docs/images/phone-video.jpg" width="19%" alt="iPhone video player with channel and actions" />
  <img src="docs/images/phone-miniplayer.jpg" width="19%" alt="iPhone video mini player above the home feed" />
  <img src="docs/images/phone-music-home.jpg" width="19%" alt="iPhone YouTube Music home" />
  <img src="docs/images/watch-playlists.jpg" width="19%" alt="Apple Watch playlists" />
</p>

## Installation

Download the files from the [latest release](https://github.com/Duell10111/ReactTube/releases/latest):

| Platform        | File                         | Notes                                                                                             |
| --------------- | ---------------------------- | ------------------------------------------------------------------------------------------------- |
| Android phone   | `reacttube-android.apk`      | Install directly on the device; attached to releases after v0.5.0                                 |
| iPhone and iPad | `reacttube-ios-no-siri.ipa`  | Unsigned; see the draft [sideloading guide](docs/IOS_SIDELOADING.md) for signing and installation |
| Apple TV        | `reacttube-tvos-no-siri.ipa` | Unsigned; needs signing before installation on a physical Apple TV                                |
| Android TV      | `reacttube-android-tv.apk`   | Experimental; sideload with `adb install`; attached to releases after v0.5.0                      |
| Apple Watch     | —                            | No prebuilt files yet; [build from source](#building-from-source)                                 |

### Apple TV requirements

- tvOS 16.4 or later, so an Apple TV HD (4th generation) or any Apple TV 4K.
- Tested on the Apple TV 4K (3rd generation). The Apple TV HD and the 1st and 2nd generation Apple TV 4K
  should work but are untested; the Apple TV HD may perform noticeably worse.
- Older Apple TV models (1st to 3rd generation, Apple TV Software) can't install third-party apps and are not
  supported.

## Features

✅ supported · ⚠️ experimental or limited · ⏳ partial

### Playback

| Feature                  | Status                                                                                    |
| ------------------------ | ----------------------------------------------------------------------------------------- |
| Video playback           | ✅ Progressive, YouTube HLS, and generated HLS modes are available                        |
| High-resolution playback | ⚠️ Generated HLS can offer up to 4K with AV1 enabled, depending on source and hardware    |
| VLC player               | ⚠️ Selectable in Settings; plays VP9/AV1 streams the native player cannot decode          |
| Subtitles                | ✅ Auto-translated subtitles can be rate-limited by YouTube                               |
| Chapter information      | ✅ When chapters are provided for a video                                                 |
| SponsorBlock             | ✅ Skips or asks per segment type; segments are marked on the seek bar                    |
| Shorts                   | ✅ Vertical paging on phones and tablets                                                  |
| Mini player              | ✅ Video and music mini players on phones and tablets                                     |
| Offline downloads        | ⚠️ Audio downloads on phones; iPhone can transfer them to Apple Watch. No video files yet |

### Account and library

| Feature                                          | Status                                                                                                    |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| Basic UI (including channel and playlist views)  | ✅                                                                                                        |
| YouTube login via QR code                        | ⚠️ Available; account features require a successful sign-in                                               |
| History and subscriptions                        | ✅                                                                                                        |
| Notifications about new videos                   | ⚠️ Phones and tablets; the system decides when it checks                                                  |
| Social interactions (likes, subscriptions, etc.) | ⏳ Partial support                                                                                        |
| Local database storage without login             | ✅                                                                                                        |
| Opening YouTube links                            | ✅ From the share sheet, Safari, and on Android directly; see [Opening YouTube links](docs/DEEP_LINKS.md) |

### YouTube Music

| Feature               | Status                                                                     |
| --------------------- | -------------------------------------------------------------------------- |
| YouTube Music support | ✅ Includes synced lyrics and a music video mode in the phone music player |

### Platforms

| Feature                        | Status                                                                                    |
| ------------------------------ | ----------------------------------------------------------------------------------------- |
| Phone and tablet support       | ✅ iPhone, iPad, and Android                                                              |
| Apple TV support               | ✅                                                                                        |
| Android TV support             | ⚠️ Experimental; device testing is still needed                                           |
| Apple Watch companion (alpha)  | ⚠️ Native watch app with music playback and downloads                                     |
| Siri media search and playback | ⚠️ iPhone and iPad only; requires the optional Siri build and a paid Apple developer team |

The app UI can be switched between English and German in Settings. This is separate from the
YouTube content language setting.

ReactTube accesses the YouTube API through
[`@duell10111/youtubei.js`](https://www.npmjs.com/package/@duell10111/youtubei.js), a fork of the
[YouTube.js](https://github.com/LuanRT/YouTube.js) library.

## Building from source

Install dependencies with npm and `npm install --legacy-peer-deps` before running Expo.

### iPhone and iPad

Choose a build **without Siri** (`enabled: false`) for a free Personal Team, or **with Siri**
(`enabled: true`) for a paid team with Siri and App Groups provisioning. See the
[iOS build and signing guide](docs/IOS_LOCAL_BUILD.md) for the local steps, account limits and
unsigned GitHub Actions artifacts. Changing the variant requires a clean iOS prebuild.

For physical Apple devices, configure development signing in Xcode.

### Apple TV

See the [tvOS build guide](LOCALBUILD.md). It covers the TV-specific `app.json` settings and iOS
prebuild step.

### Android

Run `npx expo prebuild -p android --clean` and then `./gradlew assembleRelease` in `android/`. For
Android TV, set `EXPO_TV=1` for both the prebuild and Metro (or set `isTV: true` in `app.json`) so
the TV screens are bundled.

### Further reading

- [Running on device - Expo](https://docs.expo.dev/build/internal-distribution/)
- [Running on TV - Expo](https://docs.expo.dev/guides/building-for-tv/#build-for-apple-tv)
- [react-native-tvos: React Native with additions for Apple TV and Android TV](https://github.com/react-native-tvos/react-native-tvos)

## Contributing

Contributions are welcome! Project conventions (structure, localization, platform boundaries and
quality gates) are described in [`AGENTS.md`](AGENTS.md). Run these checks before opening a pull
request:

```bash
npm test
npm run lint
npm run typecheck
npm run typecheck:platforms
```

End-to-end flows for phones live in [`maestro/`](maestro/). To develop against a local checkout of
youtubei.js, see [youtubei.js local development](docs/YOUTUBEI_JS_LOCAL_DEVELOPMENT.md).

## Troubleshooting

<details>
<summary><b>App stuck in splash screen (logo screen)</b></summary>

Yarn v1 can cause issues with the node dependencies, so the app never starts. Using npm instead
can solve this issue. If you previously used Yarn v1, delete `node_modules` and run a fresh npm
installation.

Related issue: [#49](https://github.com/Duell10111/ReactTube/issues/49)

</details>

## Disclaimer

> [!WARNING]
> The ReactTube project and its contents are not affiliated with, funded, authorized, endorsed by,
> or in any way associated with YouTube, Google LLC or any of its affiliates and subsidiaries. The
> official YouTube website can be found at [www.youtube.com](https://www.youtube.com/).
>
> Any trademark, service mark, trade name, or other intellectual property rights used in the
> ReactTube project are owned by the respective owners.
