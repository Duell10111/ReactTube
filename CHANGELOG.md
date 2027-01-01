## [0.2.0](https://github.com/Duell10111/ReactTube/compare/v0.1.3...v0.2.0) (2025-05-02)

### :sparkles: Features

* add an option to add a music item as next item ([3c8ebb6](https://github.com/Duell10111/ReactTube/commit/3c8ebb64d98a1f8d3448a0f25893319560e68c07))
* add tv endpoints ytjs to allow oauth2 login again and refactor tv app styling ([#42](https://github.com/Duell10111/ReactTube/issues/42)) ([62b7fc1](https://github.com/Duell10111/ReactTube/commit/62b7fc1198a2f85b6079788514d652ed6f99e5c2))

### :bug: Fixes

* adapt watch player ui and fix issues on watch variant starting downloads ([b6f73ed](https://github.com/Duell10111/ReactTube/commit/b6f73eddbadce8e8b5d91e2c86cf80377b89ba7a))

### Minor changes

* add installed check for watch playdata updates ([6e85f57](https://github.com/Duell10111/ReactTube/commit/6e85f57b77a12850433e35dceececf249516332b))
* add opacity touch style for music player buttons ([07b2ad7](https://github.com/Duell10111/ReactTube/commit/07b2ad79476e156fba63981f1ece8d1b27946f3e))
* add shuffle and repeat mode support for music ([c7eb8d9](https://github.com/Duell10111/ReactTube/commit/c7eb8d99bd698517d7dbbc6d8c2efb2d03009431))
* create LICENSE ([329576f](https://github.com/Duell10111/ReactTube/commit/329576fd7f60aca592a588d4558488bf7fa58f97))
* update release upload step to run on tag refs ([c1be27d](https://github.com/Duell10111/ReactTube/commit/c1be27d6129a51d9e2c5384e3894ba3dba7a65a3))

## [0.8.0](https://github.com/Duell10111/ReactTube/compare/v0.7.0...v0.8.0) (2027-01-01)


### ✨ Features

* **history:** pause, resume and clear the watch history ([#181](https://github.com/Duell10111/ReactTube/issues/181)) ([3209daa](https://github.com/Duell10111/ReactTube/commit/3209daaf789e762ed7142875dfc9e9d0ee2a10a2))
* **menu:** add Not interested, Don't recommend channel and removing from history ([#180](https://github.com/Duell10111/ReactTube/issues/180)) ([cefacfe](https://github.com/Duell10111/ReactTube/commit/cefacfe532f38ecae7e12b606ed7917f7559a2d1))
* **music:** edit the queue by dragging, removing and playing entries next ([#163](https://github.com/Duell10111/ReactTube/issues/163)) ([3dec537](https://github.com/Duell10111/ReactTube/commit/3dec537db922c64da4e92f337c5e27dc7e0cdb96))
* **player:** choose which segments SponsorBlock skips ([#187](https://github.com/Duell10111/ReactTube/issues/187)) ([4b60336](https://github.com/Duell10111/ReactTube/commit/4b603366749dfc6bb8f9958200113388570278be))
* **video:** continue phone videos in picture in picture on Android ([#183](https://github.com/Duell10111/ReactTube/issues/183)) ([a8c94e7](https://github.com/Duell10111/ReactTube/commit/a8c94e7b3538f24388232087758d0d76ae26260f))


### 🐛 Bugfixes

* **music:** download songs through HLS when YouTube caps the direct file ([#160](https://github.com/Duell10111/ReactTube/issues/160)) ([8d2c64c](https://github.com/Duell10111/ReactTube/commit/8d2c64c793a7f83d73f47c1f9c688576391b6dab))
* **music:** show the next button in the Android media notification ([#161](https://github.com/Duell10111/ReactTube/issues/161)) ([930235e](https://github.com/Duell10111/ReactTube/commit/930235ef947475805ad27dbf3edf725e2ba553fe))

## [0.7.0](https://github.com/Duell10111/ReactTube/compare/v0.6.0...v0.7.0) (2026-12-29)


### ✨ Features

* **airplay:** AirPlay for the music player and the phone overlay player ([#132](https://github.com/Duell10111/ReactTube/issues/132)) ([14b3b38](https://github.com/Duell10111/ReactTube/commit/14b3b3851618b4c926f2eda652832a41f56f2a3d))
* **downloads:** download videos for offline playback ([#140](https://github.com/Duell10111/ReactTube/issues/140)) ([7087be3](https://github.com/Duell10111/ReactTube/commit/7087be352b01a92e85a15b65ff870a15a438a399))
* **music:** import Spotify, Amazon Music and CSV playlists into YouTube Music ([#139](https://github.com/Duell10111/ReactTube/issues/139)) ([8b1e339](https://github.com/Duell10111/ReactTube/commit/8b1e339b6b3b924fc38217489c8f7b2d6fc8b01d))
* **social:** expand comments and add live chat for streams ([#133](https://github.com/Duell10111/ReactTube/issues/133)) ([765e3e5](https://github.com/Duell10111/ReactTube/commit/765e3e528a92fe30946cb43af36548ca48e94154))


### 🐛 Bugfixes

* **music:** explain why a music download failed and keep the message readable ([#159](https://github.com/Duell10111/ReactTube/issues/159)) ([4c8fb08](https://github.com/Duell10111/ReactTube/commit/4c8fb08bcc16800154c319f0ce9517606250449b))
* **music:** show signed-in account playlists in the music library ([#129](https://github.com/Duell10111/ReactTube/issues/129)) ([e0a7cb6](https://github.com/Duell10111/ReactTube/commit/e0a7cb67c9cb83961b314bba0e2d304655a694df))
* **phone:** keep the player layout intact after unlocking the phone ([#158](https://github.com/Duell10111/ReactTube/issues/158)) ([1cbce21](https://github.com/Duell10111/ReactTube/commit/1cbce21d99842de90b13eafa6b7254a537f8fe56))
* **phone:** stop short swipes from opening media cards ([#149](https://github.com/Duell10111/ReactTube/issues/149)) ([77b1f5c](https://github.com/Duell10111/ReactTube/commit/77b1f5c325f5e96149ed4ac334e22021f6d0f3df))
* **playback:** check whether YouTube serves the whole file ([#154](https://github.com/Duell10111/ReactTube/issues/154)) ([ba779ef](https://github.com/Duell10111/ReactTube/commit/ba779ef945b4b39ebb6666b1afb3621bb466e2a6))
* **playback:** fall back to the alternate googlevideo node when the assigned one is unreachable ([#145](https://github.com/Duell10111/ReactTube/issues/145)) ([4eeac88](https://github.com/Duell10111/ReactTube/commit/4eeac886b39aae4d56cd691b81b9539a6f8cfdb7))
* **tv:** keep paused videos, fixed quality and D-pad focus working on Android TV ([#153](https://github.com/Duell10111/ReactTube/issues/153)) ([9795a9a](https://github.com/Duell10111/ReactTube/commit/9795a9ae85d1aaa805a32fe3098c7b4e441c5ab1))
* **video:** background playback and lock screen controls for phone videos on iOS ([#141](https://github.com/Duell10111/ReactTube/issues/141)) ([8c10ebd](https://github.com/Duell10111/ReactTube/commit/8c10ebd959ec8a2a4db273a342fa6151458a31f5))
* **video:** keep autoplay going on the phone and stop next from bouncing between two videos ([#142](https://github.com/Duell10111/ReactTube/issues/142)) ([265e92b](https://github.com/Duell10111/ReactTube/commit/265e92bb12fb784515cba5ee6096fc7d36cd3662))
* **video:** serialize audio session state on the main queue and release it on returning to the foreground ([#144](https://github.com/Duell10111/ReactTube/issues/144)) ([9a597a7](https://github.com/Duell10111/ReactTube/commit/9a597a72ca62158d8b9c0b84a0f6687468483e1a))
* **video:** stop the Now Playing info from blocking the main thread while a stream loads ([#143](https://github.com/Duell10111/ReactTube/issues/143)) ([4680913](https://github.com/Duell10111/ReactTube/commit/468091348e8b1683529e88e417f740b539f62988))


### 📄 Documentation

* list the Apple TV requirements ([#147](https://github.com/Duell10111/ReactTube/issues/147)) ([9658c3b](https://github.com/Duell10111/ReactTube/commit/9658c3b84d83292d2ef600100fe452c633a2ed2d))
* **plans:** add YouTube parity roadmap and feature plans ([#135](https://github.com/Duell10111/ReactTube/issues/135)) ([efcd0ed](https://github.com/Duell10111/ReactTube/commit/efcd0edb39630a5e657f356c706bc90a626a71ee))

## [0.6.0](https://github.com/Duell10111/ReactTube/compare/v0.5.0...v0.6.0) (2026-12-13)


### ✨ Features

* **account:** guide the device-code sign-in and show the signed-in account ([#131](https://github.com/Duell10111/ReactTube/issues/131)) ([a479054](https://github.com/Duell10111/ReactTube/commit/a4790547e7fd0950bd35c0eb1c1e25f6c33d342e))
* **history:** YouTube-style phone history ([#118](https://github.com/Duell10111/ReactTube/issues/118)) ([53e59b4](https://github.com/Duell10111/ReactTube/commit/53e59b46bcfa2ec2be60d7fddfe12e11b961d987))
* **music:** find the music video of a song for the video mode ([#111](https://github.com/Duell10111/ReactTube/issues/111)) ([915a9c4](https://github.com/Duell10111/ReactTube/commit/915a9c4e0fd35f29978760d8773edfe9114f12df))
* **music:** lyrics tab with synced line highlighting ([#107](https://github.com/Duell10111/ReactTube/issues/107)) ([fc72411](https://github.com/Duell10111/ReactTube/commit/fc72411bcafc1d49e986527204a8092569550d15))
* **music:** play music videos in the music player ([#110](https://github.com/Duell10111/ReactTube/issues/110)) ([66ed5ac](https://github.com/Duell10111/ReactTube/commit/66ed5ac6eb477e2e37706772276b2f1866d80969))
* **music:** playback and buffer progress on the mini player ([#108](https://github.com/Duell10111/ReactTube/issues/108)) ([b38d392](https://github.com/Duell10111/ReactTube/commit/b38d39291a0d457330fa3f71a6d68a9dd1dc8392))
* **phone:** align feed, library, playlist, player and shorts with the YouTube app ([#106](https://github.com/Duell10111/ReactTube/issues/106)) ([5b6ae6a](https://github.com/Duell10111/ReactTube/commit/5b6ae6a809f7b2dd366d660a11d93a1e9c3399a8))
* **phone:** open a video's channel from media cards ([#104](https://github.com/Duell10111/ReactTube/issues/104)) ([0deedee](https://github.com/Duell10111/ReactTube/commit/0deedeefd4ed445a1c13b1e40b0399de1cf9aa47))
* **phone:** redesign the channel screen with a hero and pinned section chips ([#105](https://github.com/Duell10111/ReactTube/issues/105)) ([3d6eb5e](https://github.com/Duell10111/ReactTube/commit/3d6eb5ed9e7c36d75398857e3fb52c02cb2a3f01))
* recover from connection loss and fix curated music playlists ([#128](https://github.com/Duell10111/ReactTube/issues/128)) ([35cce15](https://github.com/Duell10111/ReactTube/commit/35cce15eb2defadd729b3cf45344c5266eda3bc2))
* **subscriptions:** list subscribed channels above the feed ([#101](https://github.com/Duell10111/ReactTube/issues/101)) ([741686d](https://github.com/Duell10111/ReactTube/commit/741686d07b3fe495e2e8ef4fe3ff862011221407))
* **tv:** redesign channel browsing with a collapsible hero and focused navigation ([#102](https://github.com/Duell10111/ReactTube/issues/102)) ([7ec214a](https://github.com/Duell10111/ReactTube/commit/7ec214a01edc8d6f6489fa2fbef1af14222663e7))
* **video:** make links, timestamps and hashtags in descriptions tappable ([#124](https://github.com/Duell10111/ReactTube/issues/124)) ([af82635](https://github.com/Duell10111/ReactTube/commit/af8263521dca9d0715358c1c7bf6bd2e07796469))
* **video:** phone video mini player ([#115](https://github.com/Duell10111/ReactTube/issues/115)) ([1e1c81f](https://github.com/Duell10111/ReactTube/commit/1e1c81fa5b8828d94b790dbfa270738c9cb38996))
* **video:** pin the video quality like YouTube's quality menu ([#116](https://github.com/Duell10111/ReactTube/issues/116)) ([2529737](https://github.com/Duell10111/ReactTube/commit/2529737ac62bc5d4fff06c9748196f682aa155ce))


### 🐛 Bugfixes

* channel header counts and touch library/feed rows ([#125](https://github.com/Duell10111/ReactTube/issues/125)) ([d65c999](https://github.com/Duell10111/ReactTube/commit/d65c9998105833a8ff6bd8507d287f2cc77e2377))
* **downloads:** validate finished files again and fetch audio in Range chunks ([#137](https://github.com/Duell10111/ReactTube/issues/137)) ([4f2a166](https://github.com/Duell10111/ReactTube/commit/4f2a1661a31485a930fbed2ee70f6d3f36081719))
* **history:** record watched videos in the account history again ([#103](https://github.com/Duell10111/ReactTube/issues/103)) ([9909a88](https://github.com/Duell10111/ReactTube/commit/9909a88c4675a5139b96380cac2f3e9286dfacc5))
* **home:** play videos from the weekly music videos shelf ([#134](https://github.com/Duell10111/ReactTube/issues/134)) ([ba98c28](https://github.com/Duell10111/ReactTube/commit/ba98c28ee9428508706ba7961216c727548a7e44))
* **layout:** smooth out orientation changes on phones and tablets ([#123](https://github.com/Duell10111/ReactTube/issues/123)) ([f68290f](https://github.com/Duell10111/ReactTube/commit/f68290f3e145ae14708484308e025bf7a7a92284))
* **music:** give the player cover room above and below ([#109](https://github.com/Duell10111/ReactTube/issues/109)) ([ae4c992](https://github.com/Duell10111/ReactTube/commit/ae4c992c9b4407d2542d557f5a2820c1cd931a55))
* **music:** keep the search bar from covering the mini player ([#114](https://github.com/Duell10111/ReactTube/issues/114)) ([7d1a532](https://github.com/Duell10111/ReactTube/commit/7d1a53252a4e265c8875abc851fe12f45e6b7c0a))
* **phone:** make rotation to full screen more reliable ([#99](https://github.com/Duell10111/ReactTube/issues/99)) ([4a8c2bf](https://github.com/Duell10111/ReactTube/commit/4a8c2bfe3ba52a0325deec439a02e74a514df14b))
* **playback:** route members-only videos into the signed-in fallback ([#130](https://github.com/Duell10111/ReactTube/issues/130)) ([00ee3f1](https://github.com/Duell10111/ReactTube/commit/00ee3f161537780f04b8787448981ec359f2c2c5))
* **search:** request UTF-8 search suggestions so umlauts render ([#113](https://github.com/Duell10111/ReactTube/issues/113)) ([a430db0](https://github.com/Duell10111/ReactTube/commit/a430db001e17c39fca431143f21f390877fa0ae2))
* **settings:** go back to the settings list from a sub-setting on touch ([#127](https://github.com/Duell10111/ReactTube/issues/127)) ([6f8163d](https://github.com/Duell10111/ReactTube/commit/6f8163ddc0db0a8ecb7ad715bcc1387c2a3bef76))
* **shorts:** fit portrait shorts on landscape tablets and phones ([#117](https://github.com/Duell10111/ReactTube/issues/117)) ([b6efb97](https://github.com/Duell10111/ReactTube/commit/b6efb977c5559285c23d202c04b220e9b40ba5a2))
* **video:** label the video download action as audio and report its progress ([#136](https://github.com/Duell10111/ReactTube/issues/136)) ([e2415f2](https://github.com/Duell10111/ReactTube/commit/e2415f2a58af8891ff6e16135639686370883a26))


### 🔧 Chore

* **lint:** fix all ESLint problems ([87844ea](https://github.com/Duell10111/ReactTube/commit/87844ea49fb0258dc0d063cc3353fdbcbe748a9f))


### ⚡️ Performance

* **shorts:** improve phone and tablet reel paging ([#98](https://github.com/Duell10111/ReactTube/issues/98)) ([e835bc6](https://github.com/Duell10111/ReactTube/commit/e835bc66af0123daf148eb279ee2ce618cc07e70))


### 🚀 Continuous Integration

* **release:** attach a SideStore source (apps.json) to releases ([#122](https://github.com/Duell10111/ReactTube/issues/122)) ([427ab4f](https://github.com/Duell10111/ReactTube/commit/427ab4f79ddaa114f277514650607a32d285844c))
* **release:** attach release files automatically and add sideloading guide ([#119](https://github.com/Duell10111/ReactTube/issues/119)) ([9ff2215](https://github.com/Duell10111/ReactTube/commit/9ff2215e57ad976a6af2c49f8922c41ea2761e70))
* **release:** build phone and Android TV APKs with distinct names ([#126](https://github.com/Duell10111/ReactTube/issues/126)) ([0a2f78e](https://github.com/Duell10111/ReactTube/commit/0a2f78ef12bfcfb28bd19e5f5c29821c5a2d826d))


### 📄 Documentation

* **readme:** add Apple TV, iPhone and Apple Watch screenshots ([#121](https://github.com/Duell10111/ReactTube/issues/121)) ([b6dee8a](https://github.com/Duell10111/ReactTube/commit/b6dee8ae03874e28e271f5164595518a922ae8dd))
* **readme:** refresh README with badges, installation and recent features ([#120](https://github.com/Duell10111/ReactTube/issues/120)) ([ef90863](https://github.com/Duell10111/ReactTube/commit/ef90863acbf14eb5cd43a2a292f18777aa6b5d31))


### ⬆️ Upgrade

* upgrade to expo sdk 58 ([#95](https://github.com/Duell10111/ReactTube/issues/95)) ([b4d5321](https://github.com/Duell10111/ReactTube/commit/b4d5321792751a51c540d2bcd2c8f8a5df0830bd))

## [0.5.0](https://github.com/Duell10111/ReactTube/compare/v0.4.1...v0.5.0) (2026-11-01)


### ✨ Features

* add autoplay functionality and "Up Next" overlay for phone video player, including support for localization, tests, and settings integration. ([5c3b384](https://github.com/Duell10111/ReactTube/commit/5c3b3848c54feeaa7e54e548e826949411dc25f0))
* add channel selection for signed-in users and support for age-restricted videos ([761bfcc](https://github.com/Duell10111/ReactTube/commit/761bfcce6355543c720ac99d113cf28747286eb8))
* add current track identification and playback state to music track list ([336dad8](https://github.com/Duell10111/ReactTube/commit/336dad88bfb6bf4582add7a4bddb6bd69031b4e2))
* add playback size tracking and resolution formatting for video components ([bafd570](https://github.com/Duell10111/ReactTube/commit/bafd570235df50569eeaa3f7e56027b6977901e9))
* add resolution badges for videos and tiles ([e067671](https://github.com/Duell10111/ReactTube/commit/e067671bf2889de1abc194ca82cc7534006901f9))
* add shorts preloading for TV shorts player ([af23f51](https://github.com/Duell10111/ReactTube/commit/af23f51a8d4e8f3b026573491a46822a8a1053a2))
* add subtitle support with selection and overlay for video player ([95e6789](https://github.com/Duell10111/ReactTube/commit/95e6789b4ba48152f11753e8f13f4f8a2409b4c0))
* add VLC player support with direct stream handling and playback options ([82edc9f](https://github.com/Duell10111/ReactTube/commit/82edc9f0919d96931345ad731657e1a78035c98b))
* add Watch Phone Remote Plan Phase 0 ([1d92c50](https://github.com/Duell10111/ReactTube/commit/1d92c504e4f5a74260440cd66bcb26f002c81907))
* add Watch Phone Remote Plan Phase 2 ([5e90ad6](https://github.com/Duell10111/ReactTube/commit/5e90ad620571bd23ce3a9242bda5f393655b0e64))
* add Watch Phone Remote Plan Phase 3 ([68c1d37](https://github.com/Duell10111/ReactTube/commit/68c1d37e8f6e0446c430891806c9665ccffcb0fc))
* add Watch Phone Remote Plan Phase 4 ([63354c0](https://github.com/Duell10111/ReactTube/commit/63354c0c8a565da62badadb8eb6194ec4d36ede2))
* add Watch Phone Remote Plan Phase 5 ([e7bed44](https://github.com/Duell10111/ReactTube/commit/e7bed4408b7b2baf441b554e92df8f84159c2ac0))
* **downloads:** enhance download management with failure tracking and retry functionality ([8b1c1c4](https://github.com/Duell10111/ReactTube/commit/8b1c1c493805b740911dfb00ccf7992d4e989960))
* enhance library navigation with menu icon labels and playlist summary ([ba61475](https://github.com/Duell10111/ReactTube/commit/ba614753e1d023f635358028733e32eb2203f0d2))
* ensure current cover image is not replaced by slow-loading previous titles ([9d53ba0](https://github.com/Duell10111/ReactTube/commit/9d53ba0063c6de85f23ef1cdee9f3b693ca3dc62))
* implement automatic scrolling to the current track in the upnext view ([3bda166](https://github.com/Duell10111/ReactTube/commit/3bda1668777bca53b4c389aa49496d11df7b3a0f))
* implement BotGuard runtime for tvOS with headless WKWebView support ([42bc6b1](https://github.com/Duell10111/ReactTube/commit/42bc6b1b4ae1b9047a2af2e3b53436bc2438d13f))
* implement fullscreen swipe gestures and enhance phone seek bar with chapter and storyboard support ([d6acee5](https://github.com/Duell10111/ReactTube/commit/d6acee59f1aada5a7a62261f66ca4e05f2713cf6))
* implement metadata refresh functionality for incomplete downloads ([55d5c12](https://github.com/Duell10111/ReactTube/commit/55d5c120ec54dfb8d79bed92205762b1999955b6))
* implement music loudness normalization settings and functionality ([3abf647](https://github.com/Duell10111/ReactTube/commit/3abf647a2ad3ad77e1205966a8644a01422c39a1))
* implement phone overlay player with customizable playback settings and gestures ([b85e9c5](https://github.com/Duell10111/ReactTube/commit/b85e9c55ab3cbc2c8ee5e70deac6d7f025e5c099))
* implement phone rotation handling for fullscreen mode with customizable settings and tests ([027ac06](https://github.com/Duell10111/ReactTube/commit/027ac06be14e75b19f8a6c852073825c39b72323))
* implement playback support for signed-in users' private videos via TV_DOWNGRADED client ([3e0170d](https://github.com/Duell10111/ReactTube/commit/3e0170dd41f0d4cd40b569f7aa1fff219dc6317f))
* implement PoToken minting with BotGuard integration for streaming clients ([6d40717](https://github.com/Duell10111/ReactTube/commit/6d40717954a419ec22dadf1075fad92904edcd04))
* implement rating override functionality for video interactions on error cases ([e615bdb](https://github.com/Duell10111/ReactTube/commit/e615bdb7cbae9e121e18946867e8db1eb8b23303))
* implement TV shorts player with navigation and subscription features ([e8ef4e6](https://github.com/Duell10111/ReactTube/commit/e8ef4e6a575e32fa319ae54e6e72a2b6086c74b6))
* **siri:** Siri media search and play with optional no-Siri build for free accounts ([#89](https://github.com/Duell10111/ReactTube/issues/89)) ([dbf2d01](https://github.com/Duell10111/ReactTube/commit/dbf2d01c7e3c4fe143d9bcfbb1dd1e15e3275858))
* **tv:** enhance Timer component with improved text readability ([e56006a](https://github.com/Duell10111/ReactTube/commit/e56006a11dc0caa1107d951344b2eeb1528c516f))
* **video:** add automatic playback with a progress watchdog ([021079b](https://github.com/Duell10111/ReactTube/commit/021079b455c58cbd7bfab08cd9c05e3ca99a803e))
* **video:** implement player resolution settings and UI components ([70a99e3](https://github.com/Duell10111/ReactTube/commit/70a99e34f015e1e9a6b5c71bf673cd64cb48db6a))


### 🐛 Bugfixes

* add album cover handling for tracks without artwork ([cb73f57](https://github.com/Duell10111/ReactTube/commit/cb73f57a3ad5f02b7b3a7872b7e119aa34c8c857))
* enhance chapter navigation with asynchronous artwork loading for tvOS ([6dfc9be](https://github.com/Duell10111/ReactTube/commit/6dfc9be5f9a242310d853c499d3c2910d2e3cbba))
* enhance playlist creation functionality and UI improvements ([14e323b](https://github.com/Duell10111/ReactTube/commit/14e323b064901c0ea9bbecdbebd82927990ed567))
* fix playlist management with unique handling and membership checks ([2b43f8f](https://github.com/Duell10111/ReactTube/commit/2b43f8fc510ecf2240cc660d5a065a97c7bf8d56))
* implement audio track selection for SABR playback with multiple formats ([b081a36](https://github.com/Duell10111/ReactTube/commit/b081a36a15ded77c6f52b278b4b7f30653130fbb))
* **ios:** strip bitcode from prebuilt VLCKit frameworks ([74d6641](https://github.com/Duell10111/ReactTube/commit/74d66412f31a1babdfff3e8f69c0417baac968c3))
* **lockup:** add getLockupPlaylistType function and update related logic ([9f882a1](https://github.com/Duell10111/ReactTube/commit/9f882a1bc9f6a0b03654b7203d0da1680117d07d))
* **metadata:** fix lockup metadata parsing for video and playlist rows ([bd187d1](https://github.com/Duell10111/ReactTube/commit/bd187d1373983820a1965cb7877ef156e643db26))
* **music:** update playlist tracks after removing or loading more ([a9f829d](https://github.com/Duell10111/ReactTube/commit/a9f829d742ad8a0d5a1e5f93a196818808b57e21))
* **player:** enhance PhoneOverlayPlayer and PhoneSeekBar with improved layout and accessibility features ([6d14185](https://github.com/Duell10111/ReactTube/commit/6d141855884cf13c6b5efcc64e89a8935f835b77))
* **player:** keep VLC seek target until playback arrives there ([b190a11](https://github.com/Duell10111/ReactTube/commit/b190a1124539921f27300698fc7b503166eee82b))
* **player:** move PhoneOverlayPlayer fullscreen top bar away from the screen corner ([8bc1f03](https://github.com/Duell10111/ReactTube/commit/8bc1f03c64b8598215c0d4241da1db925cf0f49e))
* **playlist:** load private playlists on phone through the TV session ([126f4e6](https://github.com/Duell10111/ReactTube/commit/126f4e68e6030d421297f4da22ba60924fc23c5c))
* **tv:** add TV variant of usePlayerFullscreen ([29c9631](https://github.com/Duell10111/ReactTube/commit/29c96318ab9cf74239ae8478d2cb26c419a467bf))
* tvOS search keyboard, video detail sheets and subtitle rate limits ([#94](https://github.com/Duell10111/ReactTube/issues/94)) ([47f6d66](https://github.com/Duell10111/ReactTube/commit/47f6d6602c9ab8db126b64139d5d1df46b824c92))
* **tv:** preserve playlist context and show it in the end card ([#92](https://github.com/Duell10111/ReactTube/issues/92)) ([b939b83](https://github.com/Duell10111/ReactTube/commit/b939b83e37b79f8d4252c817c37afa706bae14c8))
* **tv:** stop the Siri hooks from crashing TV builds at launch ([aaf8c11](https://github.com/Duell10111/ReactTube/commit/aaf8c111139281fd8853b8849095d25ba1addaa0))
* **watch:** resolve watch app stability findings W01–W09 ([#91](https://github.com/Duell10111/ReactTube/issues/91)) ([13a3483](https://github.com/Duell10111/ReactTube/commit/13a3483d5f1eeae10450e4e94647c67ecdad1970))
* **watch:** start playlist playback by title ID instead of playlist index ([cd27103](https://github.com/Duell10111/ReactTube/commit/cd27103938d7435fb54946af83382b0467c5ab1a))


### ♻️ Refactor

* streamline volume handling and UI updates in MusicPlayer on watch variant ([584b166](https://github.com/Duell10111/ReactTube/commit/584b1669b1edf66b4dd4a49df3dded323b2f5146))


### 🔧 Chore

* enhance video current playlist component with current index tracking and localization support ([1fc0bce](https://github.com/Duell10111/ReactTube/commit/1fc0bce728afbd108cef421a7961643e2967427d))
* implement video chapter navigation with progress tracking and accessibility support ([668625e](https://github.com/Duell10111/ReactTube/commit/668625ef0bf977f28f4f77148c18d8b70e125da6))


### 🚀 Continuous Integration

* check platform variant imports per surface ([0331d8f](https://github.com/Duell10111/ReactTube/commit/0331d8f2308b6958ca397c580981f27727f0454b))


### 📄 Documentation

* **watch:** document stability findings and regression scenarios ([bbaa8bf](https://github.com/Duell10111/ReactTube/commit/bbaa8bfab96cc06ce90c6cf74add29f420df5ca6))
* **watch:** refine stability review findings W03–W06 ([182c0dc](https://github.com/Duell10111/ReactTube/commit/182c0dc4e7c3265f7bdd8811a45ec714344a70d3))

## [0.4.1](https://github.com/Duell10111/ReactTube/compare/v0.4.0...v0.4.1) (2026-10-04)


### 🐛 Bugfixes

* blur search bar after submission to improve suggestion handling ([254f280](https://github.com/Duell10111/ReactTube/commit/254f280923dc6c8d9d9884e01c01cb4f294c1c61))
* refactor navigation structure to ensure proper context handling and safe area integration ([859a31a](https://github.com/Duell10111/ReactTube/commit/859a31a067bb25c8ac9c81c947f54fc326e5adb2))
* repair video and optimize for android tv ([cdeb70b](https://github.com/Duell10111/ReactTube/commit/cdeb70bdae0ce23945a999e7a613d827384e248b))


### 🔧 Chore

* add experimental sabr player resultion support ([#84](https://github.com/Duell10111/ReactTube/issues/84)) ([0f16a60](https://github.com/Duell10111/ReactTube/commit/0f16a60e5f682009064ed487a43bb1e704ef87aa))


### 🚀 Continuous Integration

* add test execution step in CI configuration ([1bb3960](https://github.com/Duell10111/ReactTube/commit/1bb39604ce80862831ba151d2a65da58bcd6a0c3))

## [0.4.0](https://github.com/Duell10111/ReactTube/compare/v0.3.2...v0.4.0) (2026-10-02)


### ✨ Features

* add leading action to AppHeader for quick access to music library ([0e509ea](https://github.com/Duell10111/ReactTube/commit/0e509ea44e2b37465efae415d8577fbcfe11454b))
* add search route support in navigation for music and other destinations ([771de30](https://github.com/Duell10111/ReactTube/commit/771de30650b52bf26cd71f86726e0dc3da3bb7ba))
* enable remote control for next/previous track in MusicPlayerContext ([3c3de9b](https://github.com/Duell10111/ReactTube/commit/3c3de9ba8e9c4e37b165a023625994875be9bc85))
* redesign UI to be more user friendly and more beautiful ([#80](https://github.com/Duell10111/ReactTube/issues/80)) ([56df121](https://github.com/Duell10111/ReactTube/commit/56df12186148da21c49d2410666fe591e31f4378))
* reimplement end screen functionality with creator recommendations and autoplay countdown ([561e52f](https://github.com/Duell10111/ReactTube/commit/561e52fca79e60a0fb4e5d98e8fb6c22cce98567))


### 🐛 Bugfixes

* enhance content ID extraction for LockupView to handle missing IDs ([7462f70](https://github.com/Duell10111/ReactTube/commit/7462f705d654204656491b1201cfea1a7bc441f3))
* enhance music search functionality with top result card and improved layout ([fb261a5](https://github.com/Duell10111/ReactTube/commit/fb261a5a180264f8883b8523b3af2d6896b88a2a))
* ensure unique row keys in feed layout to maintain focus during pagination ([1e89a93](https://github.com/Duell10111/ReactTube/commit/1e89a93a892fac9f83b3f42961f845ca9a97ecc5))
* fix and improve video playback ([cd9db6c](https://github.com/Duell10111/ReactTube/commit/cd9db6ca941969bb7e3d5383225838560cbad106))
* fix possible key prop issue in VideoMenu.tsx ([6b69559](https://github.com/Duell10111/ReactTube/commit/6b6955974e6ef4fb474753ec75b722684eaf42d4))
* improve layout and interaction of music player components with consistent button sizing and scrollable action buttons ([faf565e](https://github.com/Duell10111/ReactTube/commit/faf565e1051af8245d41d857c26cfa16594f0da6))
* improve TV remote seeking and focus handling in native overlay ([5e9f2b8](https://github.com/Duell10111/ReactTube/commit/5e9f2b8330f9ff8987032e18d472fb0b2eed591a))
* refine TV focus handling in BottomControls for improved seek bar interaction ([4a0bcaa](https://github.com/Duell10111/ReactTube/commit/4a0bcaa2992982bd67cc11c8f1c3215d913ce18a))
* update dependencies and fix outdated patch ([dde31bd](https://github.com/Duell10111/ReactTube/commit/dde31bd396402599e154bf925811d526313ee89b))
* update VideoScreen to use styled player root with black background for letterboxing ([650bda2](https://github.com/Duell10111/ReactTube/commit/650bda2a999beae609431896d1b9a4372200b52e))
* update youtubei.js dependency to published version and add local development instructions ([2cbd558](https://github.com/Duell10111/ReactTube/commit/2cbd5582946a72fd4112edf0474ba87151ca9a4f))


### 📄 Documentation

* update local build documentation for Apple TV with streamlined instructions and improved clarity ([63b159d](https://github.com/Duell10111/ReactTube/commit/63b159d3bc886e9f827290d4f35644c887e52ef5))


### ⬆️ Upgrade

* upgrade to expo sdk 54 with old architecture ([#76](https://github.com/Duell10111/ReactTube/issues/76)) ([d75c7be](https://github.com/Duell10111/ReactTube/commit/d75c7be1299d24c75bf21e5403c4f4fe0adb6967))
* upgrade to expo sdk 57 and disable track-player for the moment ([466a756](https://github.com/Duell10111/ReactTube/commit/466a75618d5a7119674dee15d02ddb23e925a620))

## [0.3.2](https://github.com/Duell10111/ReactTube/compare/v0.3.1...v0.3.2) (2025-10-31)


### 🔧 Chore

* small adaptions to watch app ([#71](https://github.com/Duell10111/ReactTube/issues/71)) ([da4a89f](https://github.com/Duell10111/ReactTube/commit/da4a89fcb3ff67b35f543aa5ea1f2f64b999b5a6))
* update release-please-config.json to include upgrade type ([2905cfc](https://github.com/Duell10111/ReactTube/commit/2905cfcb37dda6f31760c2b235e21f63518a59dc))


### ⬆️ Upgrade

* upgrade to expo sdk 53 ([#60](https://github.com/Duell10111/ReactTube/issues/60)) ([3520f70](https://github.com/Duell10111/ReactTube/commit/3520f70153d7a4484c4d00cf9198e14361039a1b))

## [0.3.1](https://github.com/Duell10111/ReactTube/compare/v0.3.0...v0.3.1) (2025-10-25)


### 🐛 Bugfixes

* adapt downloader logic to be less battery intense ([#62](https://github.com/Duell10111/ReactTube/issues/62)) ([d752846](https://github.com/Duell10111/ReactTube/commit/d7528464a7744107a02bb75b98e6f95862dd0126))
* fix issue with subscription page and upgrade yti.js version ([#68](https://github.com/Duell10111/ReactTube/issues/68)) ([81cf8fc](https://github.com/Duell10111/ReactTube/commit/81cf8fcbcf1375c314640fc6106c70dbbd045c3d))


### 🔧 Chore

* add native player history support ([#56](https://github.com/Duell10111/ReactTube/issues/56)) ([33c8884](https://github.com/Duell10111/ReactTube/commit/33c8884689bd4de0a69c13fbfcc9fbf060ab8074))
* add speed and language player settings to overlay player ([#64](https://github.com/Duell10111/ReactTube/issues/64)) ([5d84b6c](https://github.com/Duell10111/ReactTube/commit/5d84b6c34250416e9fbcb932c9889fad2d86e7ae))


### 🚀 Continuous Integration

* add missing github permission to build workflow ([6b8c815](https://github.com/Duell10111/ReactTube/commit/6b8c8150c1c94557e7e6a48751ff988bbec95ac7))


### 📄 Documentation

* update readmes for npm preference over yarn atm ([63f37d8](https://github.com/Duell10111/ReactTube/commit/63f37d8d2570fc1c6b79503d88a2a2d88c7bd6c8))

## [0.3.0](https://github.com/Duell10111/ReactTube/compare/v0.2.0...v0.3.0) (2025-06-25)


### ✨ Features

* add playlist sync functionality and artist metadata support with multiple minor functionality adaptions for apple watch app ([#46](https://github.com/Duell10111/ReactTube/issues/46)) ([3fff181](https://github.com/Duell10111/ReactTube/commit/3fff181081ee43cee72f817258d68546d0dd1f3f))


### 🐛 Bugfixes

* small ui adaptions and bug fixes ([#45](https://github.com/Duell10111/ReactTube/issues/45)) ([333cabf](https://github.com/Duell10111/ReactTube/commit/333cabf8c9a377f8f6be3ab3f0e6806d0d53c5cc))
* upgrade youtubei.js to patched version to fix subscription issue ([#50](https://github.com/Duell10111/ReactTube/issues/50)) ([53ce183](https://github.com/Duell10111/ReactTube/commit/53ce183221b39de088361b17857ee3a33192915c))


### 🔧 Chore

* delete semantic release file ([728f3e6](https://github.com/Duell10111/ReactTube/commit/728f3e60dd63df5d7a18e65e085b60836861cc41))
* migrate to release-please for a better experience ([#54](https://github.com/Duell10111/ReactTube/issues/54)) ([ed249d0](https://github.com/Duell10111/ReactTube/commit/ed249d03bcfda79d2073ec1681c5fa75f800c5eb))

## [0.1.3](https://github.com/Duell10111/ReactTube/compare/v0.1.2...v0.1.3) (2025-01-25)

### :repeat: CI

* do not skip ci on release ([52cbf12](https://github.com/Duell10111/ReactTube/commit/52cbf1262139eb33aa142244e5382c8fa7007714))

### Minor changes

* adapt styles and fix some small issues with small improvements, further update some libraries ([#34](https://github.com/Duell10111/ReactTube/issues/34)) ([2cbf046](https://github.com/Duell10111/ReactTube/commit/2cbf0464f8fc426bbc0687adf50546e127043cac))
* switch to released yti.js v13 version and some minor fixes including new watch playing info for phone plays ([#37](https://github.com/Duell10111/ReactTube/issues/37)) ([25990a3](https://github.com/Duell10111/ReactTube/commit/25990a351244c417f49faa6ff026effc581fca35))

## [0.1.2](https://github.com/Duell10111/ReactTube/compare/v0.1.1...v0.1.2) (2024-10-19)

### Minor changes

* add github build for unsigned ipa (tvOS) and apk phone variant ([#26](https://github.com/Duell10111/ReactTube/issues/26)) ([5798f84](https://github.com/Duell10111/ReactTube/commit/5798f842fdf3be051b5a945d62c8dda2c5f85e09))
* update dependencies, multiple design adaptions for tv and phones, added some minor features like adding playlists to library and new youtube music features ([#33](https://github.com/Duell10111/ReactTube/issues/33)) ([f096a04](https://github.com/Duell10111/ReactTube/commit/f096a0494d10542a04cf60f1e831b5d7906fc074))

## [0.1.1](https://github.com/Duell10111/ReactTube/compare/v0.1.0...v0.1.1) (2024-09-21)

### Minor changes

* migrate to expo dependencies to prepare for new architecture and fix various small issues ([#31](https://github.com/Duell10111/ReactTube/issues/31)) ([94ee573](https://github.com/Duell10111/ReactTube/commit/94ee573283badc1fcc51620d7ecb483c608c0290))

## [0.1.0](https://github.com/Duell10111/ReactTube/compare/v0.0.1...v0.1.0) (2024-08-30)

### :sparkles: Features

* add alpha version of watchos variant of ReactTube and add YT Music sections to phone variant(alpha) ([#29](https://github.com/Duell10111/ReactTube/issues/29)) ([cff8418](https://github.com/Duell10111/ReactTube/commit/cff8418dae517b0d9169a5b1b3813a0d4dfabf92))

### :bug: Fixes

* fix endcard clicks and add progress ui ([e9007c0](https://github.com/Duell10111/ReactTube/commit/e9007c08eaae9ee5e31cf8a9a069c9f66dc2f6ba))
* fix release CI issue ([#18](https://github.com/Duell10111/ReactTube/issues/18)) ([1e86988](https://github.com/Duell10111/ReactTube/commit/1e86988ef33a9a2909346aa97b736380fc6ca264))
* fix various bugs from the latest commits including login bugs ([#30](https://github.com/Duell10111/ReactTube/issues/30)) ([396d5fd](https://github.com/Duell10111/ReactTube/commit/396d5fdb0439f78e2635f60c07c603f971ce5d94))

### :memo: Documentation

* add LOCALBUILD.md readme ([#24](https://github.com/Duell10111/ReactTube/issues/24)) ([4c79d56](https://github.com/Duell10111/ReactTube/commit/4c79d5693f1dcb70d19b2d75ef3de22de318ad1e))

### :repeat: CI

* add semantic release ([#17](https://github.com/Duell10111/ReactTube/issues/17)) ([ba0fea3](https://github.com/Duell10111/ReactTube/commit/ba0fea390c844952782d2ddea62a509a42f94446))

### Minor changes

* add new alpha video player overlay and some minor fixes ([#20](https://github.com/Duell10111/ReactTube/issues/20)) ([e685953](https://github.com/Duell10111/ReactTube/commit/e6859530fee95052248f6b4fe4b05c189f65c7fd))
* fix lint and tv remote issues and add a white selection border  ([#16](https://github.com/Duell10111/ReactTube/issues/16)) ([afc319e](https://github.com/Duell10111/ReactTube/commit/afc319e9351fe0f35ed2e0113aebd8043e28e7b6))
* migrate settings to new style and add language selection for youtube ([#19](https://github.com/Duell10111/ReactTube/issues/19)) ([9ef3ff6](https://github.com/Duell10111/ReactTube/commit/9ef3ff6e2890d540400b92b3e73d10cbf86dd895))
* upgrade and migrate to RN 0.73 with expo native tvos searchbar and small improvements ([#14](https://github.com/Duell10111/ReactTube/issues/14)) ([b8b3ffc](https://github.com/Duell10111/ReactTube/commit/b8b3ffc05302e0a74d5f6848231bc320c695ecb8))
* upgrade react-native-video and react native minor update ([#21](https://github.com/Duell10111/ReactTube/issues/21)) ([26062c8](https://github.com/Duell10111/ReactTube/commit/26062c8fd9bd7447d30f372b60c10479e53336a1))
