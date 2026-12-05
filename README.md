# ReactTube

An ad-free YouTube client built with Expo and React Native for Apple TV, Android TV, phones, and tablets. An experimental native Apple Watch companion is also included.

Main goals:

- A YouTube experience without ads
- General YouTube client features

**Still in development; contributions are welcome!**

This project accesses the YouTube API through
[`@duell10111/youtubei.js`](https://www.npmjs.com/package/@duell10111/youtubei.js), a fork of the
[YouTube.js](https://github.com/LuanRT/YouTube.js) library. To develop against a local checkout of
the library, see [youtubei.js local development](docs/YOUTUBEI_JS_LOCAL_DEVELOPMENT.md).

## Features

| Feature                                          | Status                                                                                                           |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| Basic UI (including channel and playlist views)  | ✅                                                                                                               |
| Video playback                                   | ✅ Progressive, YouTube HLS, and generated HLS modes are available                                               |
| High-resolution playback                         | ⚠️ Generated HLS can offer up to 4K with AV1 enabled, depending on source and hardware                           |
| VLC player                                       | ⚠️ Selectable in Settings; plays VP9/AV1 streams the native player cannot decode                                 |
| Subtitles                                        | ✅ Auto-translated subtitles can be rate-limited by YouTube                                                      |
| SponsorBlock                                     | ✅ Sponsored segments are skipped automatically                                                                  |
| Shorts                                           | ✅ Vertical paging on phones and tablets                                                                         |
| Mini player                                      | ✅ Video and music mini players on phones and tablets                                                            |
| YouTube login via QR code                        | ⚠️ Available; account features require a successful sign-in                                                      |
| History and subscriptions                        | ✅                                                                                                               |
| Social interactions (likes, subscriptions, etc.) | ⏳ Partial support                                                                                               |
| Chapter information                              | ✅ When chapters are provided for a video                                                                        |
| YouTube Music support                            | ✅ Includes synced lyrics and a music video mode in the phone music player                                       |
| Phone and tablet support                         | ✅ iPhone, iPad, and Android                                                                                     |
| Siri media search and playback                   | ⚠️ iPhone and iPad only; requires the optional Siri build and a paid Apple developer team                        |
| Apple Watch companion (alpha)                    | ⚠️ Native watch app with music playback and downloads                                                            |
| Local database storage without login             | ✅                                                                                                               |
| Offline downloads                                | ⚠️ Audio downloads on phones; iPhone can transfer them to Apple Watch. Offline video files are not yet supported |
| Android TV support                               | ⚠️ Experimental; device testing is still needed                                                                  |

The app UI can be switched between English and German in Settings. This is separate from the YouTube content language setting.

### Building

Install dependencies with npm and `npm install --legacy-peer-deps` before running Expo.

For iPhone and iPad, choose a build **without Siri** (`enabled: false`) for a free
Personal Team, or **with Siri** (`enabled: true`) for a paid team with Siri and App
Groups provisioning. See the [iOS build and signing guide](docs/IOS_LOCAL_BUILD.md)
for the local steps, account limits and unsigned GitHub Actions artifacts.
Changing the variant requires a clean iOS prebuild.

For physical Apple devices, configure development signing in Xcode. An unsigned
IPA from CI needs signing before it can be installed. The draft
[sideloading guide](docs/IOS_SIDELOADING.md) describes signing and installing it
with Sideloadly or iloader.

For a local Apple TV build, see the [tvOS build guide](LOCALBUILD.md). It covers the TV-specific `app.json` settings and iOS prebuild step.

For Android phones, every GitHub release includes a release APK. To build it locally, run
`npx expo prebuild -p android --clean` and then `./gradlew assembleRelease` in `android/`. For
Android TV, set `EXPO_TV=1` for both the prebuild and Metro (or set `isTV: true` in `app.json`) so
the TV screens are bundled.

For more information look into:

- [Running on device - Expo](https://docs.expo.dev/build/internal-distribution/)

- [Running on TV - Expo](https://docs.expo.dev/guides/building-for-tv/#build-for-apple-tv)

- [GitHub - react-native-tvos/react-native-tvos: React Native repo with additions for Apple TV and Android TV support.](https://github.com/react-native-tvos/react-native-tvos)

### Development

Run these checks before opening a pull request:

```bash
npm test
npm run lint
npm run typecheck
npm run typecheck:platforms
```

End-to-end flows for phones live in [`maestro/`](maestro/).

## Troubleshooting

- #### App stuck in splash screen (Logo screen).

  Yarn v1 can cause issues with the node dependencies causing the app to never start, using npm instead can solve this issue.
  If you previously used yarn v1 you should delete the _node_modules_ and trigger a fresh npm installation.

  Related issue: https://github.com/Duell10111/ReactTube/issues/49

## ⚠️ Disclaimer

The ReactTube project and its contents are not affiliated with, funded, authorized, endorsed by, or in any way associated with YouTube, Google LLC or any of its affiliates and subsidiaries. The official YouTube website can be found at [www.youtube.com](https://www.youtube.com/).

Any trademark, service mark, trade name, or other intellectual property rights used in the ReactTube project are owned by the respective owners.
