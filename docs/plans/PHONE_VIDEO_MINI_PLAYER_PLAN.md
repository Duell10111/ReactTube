# Plan: Video-Mini-Player für Phone/Tablet (wie in der YouTube-App)

> Stand: 2026-11-30 · Branch: `main` (Umsetzung auf eigenem Feature-Branch)
> Betroffene Oberflächen: **nur Phone/Tablet**. TV und Watch bleiben unverändert.

## 0. Getroffene Entscheidungen

| #   | Entscheidung                                                                                      | Konsequenz für den Plan                                                                                                                                                                                                                                                      |
| --- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Mini Player ist **auch auf Kanal-, Playlist- und Such-Screens** sichtbar (alle gepushten Screens) | Anker wechselt zwischen „über der Tab-Leiste“ und „am unteren Safe-Area-Rand“ (§4.4); alle gepushten Listen-Screens brauchen unten Platz für den Mini Player (Phase 3).                                                                                                      |
| 2   | Schließen per **✕-Button oder Wischen** (nach unten und zur Seite)                                | Mini-Pan unterscheidet hoch (expand) von runter/seitlich (close); Schwellen in `miniPlayerModel.ts`, mit Tests.                                                                                                                                                              |
| 3   | **Native Controls müssen nicht minimierbar sein**                                                 | Mini Player nur mit dem eigenen Overlay-Player (`PhoneOverlayPlayer`). Mit nativen Controls läuft das Video ebenfalls im Host, aber nur expanded: kein Wisch-Minimieren, kein Chevron; Zurück/Close beendet die Session wie heute. Keine Sonderlogik für `VideoPlayerPhone`. |

## 1. Ziel

Ein laufendes Video lässt sich auf dem Video-Screen **nach unten wischen** und
spielt dann als **Mini Player** über der Tab-Leiste weiter – auch während man
Home, Abos, Musik, Downloads, „Du“ oder gepushte Screens (Kanal, Playlist,
Suche …) benutzt. Wie im Original:

- **Expanded → Mini:** Wisch nach unten auf Player/Detailbereich (der Player
  schrumpft live mit dem Finger), oder Tippen auf den Chevron oben links.
- **Mini → Expanded:** Tippen auf den Mini Player oder Wisch nach oben.
- **Mini schließen:** Wisch nach unten/zur Seite oder ✕-Button → Wiedergabe stoppt.
- Mini Player zeigt Video (Thumbnail-Größe), Titel, Kanal, Play/Pause, ✕ und
  einen dünnen Fortschrittsbalken (analog `MusicMiniPlayerProgress`).
- Wiedergabe, Position, Untertitel, Qualität und Watch-History laufen
  **ohne Unterbrechung** weiter – kein Neuladen, kein Sprung an den Anfang.

Nicht-Ziele (erste Iteration): Shorts/Reels (bleiben eigener Route-Screen, wie
in YouTube), Download-Player, TV, frei verschiebbarer „Corner“-Player.

## 2. Ist-Zustand

| Bereich             | Befund                                                                                                                                                                                                                                                                                                                                          |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Video-Screen        | `VideoScreen` ist eine Route im `RootStackNavigator` (`src/navigation/RootStackNavigator.tsx`); auf dem Phone rendert `VideoScreenWrapper` → `VideoDetailScreen`. Der Player lebt **im Screen** → beim `goBack()` wird er unmounted, die Wiedergabe endet. Das ist die Kernursache, warum ein Mini Player mit der heutigen Struktur nicht geht. |
| Daten/Playback      | `useVideoDetails(...)` (`src/hooks/useVideoDetails.ts`) hält Info, URL, Fallback-Leiter, Watch-Progress, Rating. Wird direkt im Screen aufgerufen.                                                                                                                                                                                              |
| Player              | `PhoneOverlayPlayer` (eigene Controls, Tap/Doppeltap/Halten, Seekbar, Up-Next, Fullscreen) oder `VideoPlayerPhone` (native Controls) – je nach `isOverlayPlayerEnabled`.                                                                                                                                                                        |
| Öffnen eines Videos | `useElementPressableHelper` (`navigate`/`replace`/`reset` auf `VideoScreen`), `useEndscreenElementPress`, `components/playlists/phone/PlaylistScreen.tsx`, Launch-Arg-/Siri-Navigation. Autoplay nutzt `navigation.setParams`.                                                                                                                  |
| Musik-Mini-Player   | `MusicBottomPlayerBar` wird im `tabBar` des `BottomTabBarNavigator` **über** der Tab-Leiste gerendert; Höhe aus `appChromeMetrics.miniPlayerHeight` (64). `useAppChrome().miniPlayerVisible` kennt bisher nur Musik.                                                                                                                            |
| Altlast             | `src/components/corner-video/*` + `VideoProvider` in `App.tsx`: experimenteller Long-Press-Corner-Player mit **zweitem** `react-native-video`-Player (lädt neu, seekt nach). Wird vom neuen Mini Player ersetzt und entfernt.                                                                                                                   |
| Libraries           | `react-native-reanimated` 4.7, `react-native-gesture-handler` 3.3, `react-native-video` 6.19, VLC-Fork – alles für die Animation nötige ist vorhanden.                                                                                                                                                                                          |

## 3. Architekturentscheidung

### Empfehlung: Persistenter „Watch-Host“ über der Navigation

Der Player darf nicht mehr Teil eines Stack-Screens sein. Stattdessen:

```
NavigationContainer
└─ PlaylistManagerContext / VideoMenuProvider
   ├─ RootStackNavigator           (Home-Tabs, Kanal, Playlist, …)
   └─ PhoneWatchHost               ← NEU, absolut positioniert, über allem
      └─ WatchSheet (expanded ⇄ mini, Reanimated)
         ├─ Player-Slot            (immer derselbe React-Knoten!)
         └─ Detail-Inhalt          (Header, Watch-Next-Feed, Sheets)
```

- **`VideoSessionContext`** (`src/context/VideoSessionContext.tsx`, Phone-only;
  `.tv.tsx` als No-op-Variante): hält die aktive Session
  `{videoId, navEndpoint, startSeconds, presentation: "expanded" | "mini"}` und
  bietet `open()`, `replace()` (Autoplay/Up-Next), `minimize()`, `expand()`,
  `close()`.
- **`PhoneWatchHost`** rendert, solange eine Session existiert, den bisherigen
  Inhalt von `VideoDetailScreen` (dorthin umgezogen bzw. als Komponente
  wiederverwendet). `useVideoDetails` läuft im Host → Playback und Tracking
  überleben jeden Tab- und Screen-Wechsel.
- Der Host liegt **innerhalb** des `NavigationContainer`, damit Watch-Next-Items,
  Kanal-Tap, Playlist-Manager und Video-Menü weiterhin navigieren können
  (siehe Kommentar in `Navigation.tsx`).

**Verworfene Alternativen:**

- _Route behalten + Player-Portal:_ Player per Portal aus dem Screen heraus
  rendern – React unmountet trotzdem beim Screen-Unmount; reparenting nativer
  Video-Views ist auf beiden Plattformen fehleranfällig.
- _`transparentModal`-Route, die nie gepoppt wird:_ Stack-Screens darunter sind
  dann nicht bedienbar bzw. die Navigation darüber wird unübersichtlich.
- _Zweiter Player im Mini-Modus (wie `corner-video`):_ Neuladen, Ruckler,
  doppelte Netzwerklast, PoToken/Fallback-Leiter müsste doppelt laufen.

### Kompatibilität mit der Route `VideoScreen`

- Neuer Hook **`useOpenVideo()`** (`src/hooks/video/useOpenVideo.ts`): Phone +
  nicht-Reel → `VideoSession.open()`; TV oder Reel → wie bisher `navigate`.
  Alle Aufrufer (Liste in §2) werden darauf umgestellt; die
  `replace`/`reset`-Sonderlogik in `useElementPressableHelper` entfällt für
  Phone, weil es nur noch genau eine Session gibt.
- Die Route `VideoScreen` bleibt bestehen (TV, Reels, Deep-/Launch-Links,
  Siri). Auf dem Phone wird `VideoScreenWrapper` für Nicht-Reels zum
  **Redirect**: `open()` aufrufen und die Route sofort wieder entfernen. So
  funktionieren externe Einstiege ohne Sonderfälle.

## 4. Kernprobleme und Lösungen

### 4.1 Player darf beim Übergang nie remounten

Wie bei der Rotation (siehe Kommentar in `VideoDetailScreen`) muss der
Player-Knoten seine Position im Baum behalten. Expanded und Mini unterscheiden
sich **nur durch animierte Styles** eines absolut positionierten Containers.
Keine bedingten Branches um den Player.

### 4.2 Animation

Ein Shared Value `progress` (0 = expanded, 1 = mini), daraus interpoliert:

- Sheet-`translateY` (Finger folgt), Hintergrund-Opacity des Detailbereichs,
- Player: Breite von 100 % → ca. 40 % (16:9) **über Layout (width/height)**,
  nicht über `scale`-Transform – siehe Risiko Android-`SurfaceView` (§6),
- Mini-Leiste (Titel, Buttons) blendet erst ab ca. `progress > 0.7` ein.

Snap-Entscheidung (Schwelle + Geschwindigkeit) als **reine Funktion** in
`src/components/video/phone/miniPlayerModel.ts` → mit Node-Tests testbar,
analog `phoneOverlayGestures.ts`.

### 4.3 Gesten-Koordination

- Expanded: `Gesture.Pan()` mit `activeOffsetY([-∞, 12])`/`failOffsetX`, damit
  horizontale Seeks, Taps, Doppeltaps und „Halten = 2×“ in `PhoneOverlayPlayer`
  unverändert funktionieren. Die **Seekbar blockiert** den Pan
  (`blocksExternalGesture`).
- Im Detailbereich nur auslösen, wenn der Feed oben steht (`scrollY <= 0`),
  sonst scrollt die Liste – wie bei YouTube. Offene Sheets (Beschreibung,
  Kommentare, Queue, Einstellungen) haben Vorrang und werden beim Minimieren
  geschlossen.
- Fullscreen: kein Minimieren per Wisch (Wisch nach unten verlässt dort
  Fullscreen, wie im Original).
- Mini: Tap → expand, Pan hoch → expand, Pan runter oder seitlich → close
  (Mini folgt dem Finger und blendet aus; unterhalb der Schwelle federt er
  zurück). Der ✕-Button schließt ebenfalls.
- Native-Controls-Modus (`VideoPlayerPhone`): **kein Mini** (Entscheidung 3).
  Der Pan-Gesture-Handler und der Chevron werden gar nicht erst aktiviert;
  `minimize()` ist in diesem Modus ein No-op, Zurück/Close ruft `close()`.

### 4.4 Position des Mini Players

- Auf den Home-Tabs: direkt über der Tab-Leiste (wie `MusicBottomPlayerBar`).
- Auf gepushten Screens ohne Tab-Leiste (Kanal, Playlist, Suche, Musik-Screens,
  Verlauf, Bibliothek, Einstellungen …): am unteren Safe-Area-Rand
  (Entscheidung 1). Beim Push/Pop zwischen Tab-Screen und gepushtem Screen
  gleitet der Mini Player mit einer kurzen Animation zur neuen Position.
- Die Tab-Leisten-Sichtbarkeit wird aus dem Navigations-State abgeleitet
  (`navigationRef`, aktuelle Root-Route `Home` ja/nein); Höhe aus
  `appChromeMetrics`. Ein reines Helfer-Modul berechnet den Anker.
- `useAppChrome().miniPlayerVisible` / `getChromeLayout` werden um den
  Video-Mini-Player erweitert, damit Feeds unten genug Padding bekommen und
  der letzte Eintrag nicht verdeckt wird.

### 4.5 Zusammenspiel mit dem Musik-Player

Heute pausiert das Öffnen eines Videos bereits die Musik. Regel:

- Video-Session aktiv → `MusicBottomPlayerBar` ausblenden, Video-Mini hat den Platz.
- Musik startet während Video-Mini → Video-Session schließen.
- Video schließen → Musikleiste erscheint wieder (pausiert).
  Die Logik gehört in den `VideoSessionContext` bzw. einen kleinen Hook, nicht
  in die Views.

### 4.6 Navigation aus dem expanded Player heraus

Tap auf Kanal, Hashtag, Playlist, Endscreen-Element etc. → **erst `minimize()`,
dann navigieren** (YouTube-Verhalten). Tap auf ein anderes Video im
Watch-Next-Feed → `replace()` in derselben Session (ersetzt das heutige
`setParams`/`replace`).

### 4.7 Android-Zurück-Taste & iOS-Swipe-Back

- Android: `BackHandler` im Host – expanded → minimize; Fullscreen → Fullscreen
  verlassen; Mini → normale Navigation.
- iOS: Es gibt keinen Stack-Swipe-Back mehr für das Video; der Chevron und der
  Wisch nach unten ersetzen ihn. Das bisherige `onClose={navigation.goBack}`
  wird zu `minimize()`.

### 4.8 Fullscreen, Rotation, Tablet

- `usePlayerFullscreen` und `useOrientationChange` nur im expanded-Zustand
  aktiv; im Mini wird `followRotation` deaktiviert und kein Fullscreen erlaubt.
- Tablet-Split-Layout (`getVideoDetailLayout`) bleibt im expanded-Zustand
  gleich; Mini-Größe orientiert sich an der kürzeren Bildschirmseite.
- Header: Es gibt **keine** Nutzereinstellung dafür. `hidesVideoScreenHeader`
  (`src/hooks/video/videoScreenHeader.ts`) blendet den Stack-Header heute
  automatisch aus, sobald der Overlay-Player aktiv ist, weil dessen
  Schließen-Pfeil zurückführt. Mit nativen Controls bleibt der Header sichtbar,
  weil `controls: true` keinen Zurück-Weg mitbringt.
- Der Host hat keinen Stack-Header mehr; er nutzt immer den bestehenden
  „headerHidden“-Pfad (Safe-Area-Top, Zurück-Button bei Lade-/Fehlerzustand):
  - Overlay-Player: Chevron im Overlay → `minimize()`.
  - Native Controls: ein eigener `AppIconButton` („Zurück“/„Schließen“) über
    dem Player bzw. in einer schmalen Leiste darüber, wie heute schon bei
    Lade-/Fehlerzustand (`withBack` in `VideoDetailScreen`) → `close()`.
    Android-Zurück-Taste → `close()`.
- `hidesVideoScreenHeader` wird danach nur noch für die Route `VideoScreen`
  gebraucht (Reels behalten ihren transparenten Header; auf TV ist der Header
  ohnehin aus) und kann auf den Reel-Fall vereinfacht werden.

### 4.9 Hintergrund & PiP

`playInBackground` (Android) und `enterPictureInPictureOnLeave` (iOS) bleiben am
selben Player und wirken jetzt auch im Mini-Zustand. Zu prüfen: iOS-PiP aus dem
Mini heraus und zurück in Expanded.

## 5. Umsetzung in Phasen

### Phase 0 – Spike (Risiko klären, ½–1 Tag)

- Prototyp: bestehender `PhoneOverlayPlayer` in einem absolut positionierten
  `Animated.View`, Größe per Reanimated zwischen Vollbreite und Mini animieren.
- Prüfen auf **iOS** (AVPlayerLayer) und **Android** (react-native-video
  Default-`SurfaceView` vs. `viewType: TEXTURE`) sowie mit **VLC**:
  kein Schwarzbild, kein Neustart, keine Artefakte während der Animation.
- Ergebnis entscheidet: Layout-Animation vs. Transform, ggf. `TextureView`
  auf Android für den Phone-Player.

### Phase 1 – Session-Host ohne Mini (Verhaltensgleichheit)

1. `VideoSessionContext` (+ `.tv.tsx` No-op) und `useOpenVideo()`.
2. Inhalt von `VideoDetailScreen` in eine host-fähige Komponente
   (`PhoneWatchView`) überführen; `route.params`/`navigation` durch Session-API
   ersetzen (Autoplay → `replace`, Close → vorerst `close`).
3. `PhoneWatchHost` in `Navigation.tsx` neben dem `RootStackNavigator`.
4. Alle Video-Öffner auf `useOpenVideo()` umstellen; `VideoScreenWrapper` als
   Redirect für Phone-Nicht-Reels.
5. Ergebnis: Video öffnet sich wie bisher (von unten einfahrend), alle Features
   funktionieren – noch ohne Mini.

### Phase 2 – Mini-Zustand, Animation, Gesten

1. `miniPlayerModel.ts` (Snap-Logik expanded/mini, Close-Schwellen für Wisch
   nach unten und zur Seite, Interpolationsgrenzen, Anker-Geometrie) mit
   Node-Tests in `test/`.
2. `WatchSheet` mit Reanimated-Progress, Pan-Gesten nach §4.3; nur aktiv, wenn
   der Overlay-Player läuft (Entscheidung 3).
3. `PhoneMiniPlayerBar` (Titel, Kanal, Play/Pause, ✕, Fortschritt), rein
   präsentational; Steuerung über einen schmalen Player-Controller (Play/Pause/
   Position), den nur `PhoneOverlayPlayer` bereitstellen muss.
4. Sheets schließen beim Minimieren; Fullscreen/Rotation im Mini sperren.

### Phase 3 – Integration in die App-Shell

1. Anker über Tab-Leiste vs. Safe-Area inkl. Übergang bei Push/Pop (§4.4),
   `useAppChrome` erweitern, Feed-Paddings prüfen. Tab-Screens: Home, Abos,
   Musik, Downloads, „Du“. Gepushte Screens (Entscheidung 1): Kanal,
   Playlist, Suche, Musik-Kanal/-Album/-Playlist/-Suche, Verlauf, Bibliothek,
   Watch-Bibliothek, Einstellungen.
2. Musik-Koordination (§4.5).
3. Navigation aus dem Player (§4.6), `BackHandler` (§4.7).
4. Siri-/Launch-Arg-Einstiege über den Redirect testen.

### Phase 4 – Aufräumen & Feinschliff

1. `src/components/corner-video/` und `VideoProvider` aus `App.tsx` entfernen;
   `VideoPlayerPhone` ohne `VideoWrapper`/Long-Press.
2. Lokalisierung: neue Keys in `en` **und** `de`, z. B.
   `video.miniPlayer.expand`, `video.miniPlayer.close`,
   `video.miniPlayer.minimize`, Play/Pause-Accessibility-Labels.
   Keine zusammengesetzten Sätze; Titel/Kanal kommen unübersetzt von der API.
3. Accessibility: Mini Player als Button mit Label, Aktionen
   „Erweitern“/„Schließen“ als `accessibilityActions`, damit VoiceOver/TalkBack
   ohne Wischgesten auskommen. `reduceMotion` aus `useAppTheme` → Übergang
   ohne Feder-Animation.
4. Maestro-Flow `maestro/phone/video-mini-player.yaml`: Video öffnen →
   minimieren → Tab wechseln → Mini sichtbar → Kanal öffnen → Mini weiterhin
   sichtbar → expandieren → minimieren → per ✕ schließen.

## 6. Risiken

| Risiko                                                                   | Gegenmaßnahme                                                                                             |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| Android `SurfaceView` rendert bei Transform/Clipping falsch oder schwarz | Phase-0-Spike; Layout- statt Scale-Animation; ggf. `TextureView`                                          |
| VLC-View verhält sich beim Resize anders als der native Player           | Im Spike mit `vlcEnabled` prüfen; notfalls Mini nur mit Poster + Audio weiter                             |
| Gestenkonflikte mit Overlay-Player (Seek, Doppeltap, Halten)             | `activeOffsetY`/`failOffsetX`, Seekbar blockiert; bestehende Tests in `phoneOverlayGestures` bleiben grün |
| Performance: Detail-Feed bleibt im Mini gemountet                        | Feed im Mini per `display: none`/`pointerEvents` ruhigstellen, nicht unmounten (Scrollposition bleibt)    |
| Navigations-Annahmen (`useIsFocused`, `route.params`) im Detail-Code     | In Phase 1 systematisch durch Session-State ersetzen                                                      |
| Doppelte Wahrheit über „was läuft“ (Musik vs. Video)                     | Eine Koordinationsregel im Context, mit Tests                                                             |

## 7. Tests & Qualitätschecks

- Node-Tests: Snap-Logik, Anker-Geometrie, Session-Reducer (open/replace/
  minimize/expand/close, Musik-Koordination), `useOpenVideo`-Routing-Entscheidung.
- Manuell: iPhone (Simulator + physisch), Android-Emulator, iPad Portrait/
  Landscape/Split, VLC an/aus, Hintergrund, PiP, Autoplay im Mini,
  Playlist-Queue im Mini, Mini auf Tab- und gepushten Screens, Schließen per ✕,
  Wisch nach unten und Wisch zur Seite.
- Native-Controls-Modus: Video öffnet und schließt wie heute, es gibt keinen
  Mini Player und keinen Absturz durch Minimier-Gesten.
- TV-Regression: TV öffnet Videos unverändert über die Route
  (`npm run typecheck:platforms`).
- Pflicht laut `AGENTS.md`: Prettier, `npm run lint`, `npm run typecheck`,
  `npm run typecheck:platforms`, `npm test`.

## 8. Offene Fragen

Keine. Die Fragen 1–3 sind entschieden (siehe §0). Die Header-Frage hat sich
erledigt: Es gibt keine Einstellung dafür, und der Native-Controls-Modus
bekommt statt des Stack-Headers einen eigenen Zurück-Button (§4.8).
