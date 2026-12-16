# Plan: AirPlay für Musikplayer und Phone-Overlay-Videoplayer

## Ziel

Auf iPhone/iPad soll man aus dem **Musikplayer** und aus dem **nativen
Phone-Overlay-Videoplayer** (`PhoneOverlayPlayer` + `VideoPlayerNative`, also
`react-native-video`/AVPlayer) ein AirPlay-Ziel wählen können:

- Musik → AirPlay-2-Lautsprecher, HomePod, Apple TV (Audio).
- Video → Apple TV / AirPlay-fähiger Fernseher mit Bild („AirPlay Video“),
  Steuerung bleibt auf dem Telefon.

Nicht im Scope: Android (kein AirPlay; Chromecast wäre ein eigener Plan),
TV-Oberflächen (tvOS ist selbst AirPlay-Empfänger), Watch, der VLC-Player
(kein AirPlay-Video; nur das Audio folgt der Systemroute).

## Ausgangslage (Stand Code)

| Bereich                           | Befund                                                                                                                                                                                                                                                                                                                        |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Audio-Session                     | `UIBackgroundModes: audio` in `app.json`. `@rntp/player` setzt `AVAudioSession` auf `.playback` (`TrackPlayer.swift`). Voraussetzung für AirPlay-Audio ist damit erfüllt.                                                                                                                                                     |
| Musik (Audio-Modus)               | `MusicPlayerContext.tsx` spielt über `@rntp/player` 5.9.2. Dessen `AVPlayerEngine` setzt bereits `allowsExternalPlayback = true` und beobachtet `routeChangeNotification`. RNTP exportiert eine fertige `AirPlayButton`-Komponente (`AVRoutePickerView`, nur iOS).                                                            |
| Musik (Video-Modus)               | `MusicVideoSurface.tsx` nutzt `useVideoDetails` + `react-native-video`; `playbackOwner` wechselt dann auf `"video"`.                                                                                                                                                                                                          |
| Video-Overlay                     | `VideoPlayerNative.tsx` rendert `react-native-video` 6.19.2 mit `controls={false}`; UI kommt aus `PhoneOverlayPlayer.tsx` (Top-Bar mit Autoplay, CC, Settings).                                                                                                                                                               |
| `react-native-video`              | Natives `allowsExternalPlayback` (Default `true`) und Event `onExternalPlaybackChange` existieren. Das Prop `allowsExternalPlayback` ist in `RCTVideoManager.m` exportiert, **fehlt aber in den TS-Typen/der Codegen-Spec** → für eine gezielte Steuerung ist ein Eintrag in `patches/react-native-video+6.19.2.patch` nötig. |
| Video-Quellen (`useVideoDetails`) | Reihenfolge u. a. `sabr-hls` (lokaler `media-server` auf `127.0.0.1`), `generated-hls` (Master als `data:`-URI, Medienplaylists als `file://`), YouTube-HLS (`hls_manifest_url`), progressive googlevideo-URL, lokale Downloads (`file://`).                                                                                  |

### Kernproblem Video

Bei AirPlay Video gibt AVPlayer die **URL** an das Apple TV weiter; das Apple TV
lädt den Stream selbst. Das funktioniert nur für Quellen, die das Apple TV
erreichen kann:

| Quelle                              | AirPlay Video?                                                                         |
| ----------------------------------- | -------------------------------------------------------------------------------------- |
| YouTube-HLS (`https://`)            | Ja – bester Kandidat (max. 1080p avc1, muxed Audio).                                   |
| Progressive googlevideo             | Ja, solange die `ip=`-Bindung passt (gleiches öffentliches IP; Achtung IPv4/IPv6).     |
| `generated-hls` (`data:`/`file://`) | Nein – Apple TV kann weder `data:`-Master noch `file://`-Playlists des Telefons laden. |
| `sabr-hls` (`127.0.0.1`)            | Nein – `127.0.0.1` ist auf dem Apple TV das Apple TV selbst.                           |
| Lokaler Download (`file://`)        | Vermutlich ja (AVPlayer streamt lokale Dateien selbst) – **verifizieren**.             |

Für Musik ist das unkritisch: Bei einem reinen **Audio**-Ziel (AirPlay 2)
dekodiert das Telefon und streamt PCM; die Quell-URL ist egal.

## Zielbild

1. Ein eigener kleiner Expo-Native-Modul-Baustein `modules/airplay-route`
   (Swift, iOS only) mit

   - View `AirPlayRouteButton` (`AVRoutePickerView`, Props `tintColor`,
     `activeTintColor`, `prioritizesVideoDevices`),
   - Status-API: `isExternalRouteActive`, Name des aktuellen Ziels
     (`AVAudioSession.currentRoute.outputs` mit `portType == .airPlay`) und ein
     Event bei `routeChangeNotification`,
   - optional `AVRouteDetector.multipleRoutesDetected`, um den Button nur bei
     verfügbaren Zielen zu zeigen.

   Begründung statt RNTP-`AirPlayButton`: Der Videoplayer soll nicht von der
   Musik-Engine abhängen, wir brauchen den Routenstatus in JS, und
   `prioritizesVideoDevices` ist dort nicht konfigurierbar. Kurzfristig (Phase 1)
   kann der RNTP-Button für Musik trotzdem genutzt werden.

2. Ein Hook `useAirPlayRoute()` in `src/hooks/airplay/` kapselt Modul + Status
   (auf Android/TV ein No-op mit `available: false`), plus `.ios.ts`-/Default-
   Variante nach Projektkonvention.
3. Für Video entscheidet eine **reine Funktion** in
   `src/utils/AirPlaySource.ts`, welche Quelle bei aktivem externen Playback
   verwendet wird (testbar mit `node:test`).

## Fallback-Strategie für Video

AirPlay Video im Übergabemodus (AVPlayer gibt die URL an das Apple TV weiter)
ist die **generelle Lösung**. Nur wenn sie für ein Video nicht funktioniert,
greift die Notlösung über Bildschirmspiegelung.

| Stufe | Weg                                                                    | Wann                                                                                                       | Qualität                                                                                      |
| ----- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| 1     | **URL-Übergabe** (v1, Phase 3)                                         | Standard. Quelle wird bei aktiver Route auf YouTube-HLS → progressive → Download umgestellt.               | Sehr gut: Apple TV dekodiert selbst, kein Neukodieren, iPhone darf gesperrt werden.           |
| 2     | **Spiegelung + eigenes Fenster für den externen Bildschirm** (Phase 4) | Stufe 1 schlägt fehl: keine übergabefähige Quelle, 403/Fehler am Empfänger, kein Fortschritt nach Timeout. | Mittel: iPhone dekodiert, Bild wird für die Spiegelung neu kodiert; dafür gehen alle Formate. |

Zurückgestellt (nicht geplant): `media-server` im WLAN erreichbar machen, damit
das Apple TV `generated-hls`/SABR direkt lädt. Das Apple TV 4K (A15) kann VP9
und AV1 in AVFoundation nicht abspielen, über AirPlay bleibt also ohnehin avc1
bis 1080p. Dem stehen ein offener Port im LAN, eine lokale
Netzwerkberechtigung und das Risiko gegenüber, dass iOS die App im Hintergrund
anhält und der Stream abbricht. Wird nur neu bewertet, falls direkte Formate
und YouTube-HLS wegfallen und SABR die einzige Quelle bleibt.

Langfristig ersetzt „Abspielen auf ReactTube TV“ (siehe
[Ausblick](#ausblick-abspielen-auf-reacttube-tv-variante-c)) beide Stufen für
Fernseher, auf denen die App installiert ist.

## Umsetzung

### Phase 1 – Musik (Audio-Modus), geringes Risiko

1. `AirPlay`-Button in `MusicPlayerScreen.tsx` neben die bestehenden
   `MusicPlayerActionButton`s bzw. in die Kopfzeile des Players setzen, erst mit
   RNTP-`AirPlayButton`, nach Phase 2 mit `AirPlayRouteButton`.
2. Optional im `MusicBottomPlayerBar` ein kleines AirPlay-Symbol nur dann, wenn
   eine externe Route aktiv ist (Status aus `useAirPlayRoute`), damit sichtbar
   ist, wohin gerade gespielt wird.
3. Prüfen, dass Titelwechsel (RNTP hält aktuell genau einen Track, `load` pro
   Titel) die AirPlay-Route nicht verliert und Lock-Screen/Remote-Commands auf
   dem Telefon weiterhin funktionieren.
4. Musik-**Video**-Modus (`MusicVideoSurface`): Hier spielt
   `react-native-video` den Ton. Empfehlung für v1: Ist eine externe Route
   aktiv, `allowsExternalPlayback={false}` setzen (Bild bleibt auf dem Telefon,
   Ton geht trotzdem über die Audio-Route) **oder** automatisch auf den
   Audio-Owner zurückfallen. Entscheidung nach Gerätetest; beides verhindert,
   dass AVPlayer versucht, eine `generated-hls`/SABR-Quelle an das Apple TV zu
   übergeben.

### Phase 2 – Native-Modul `modules/airplay-route`

1. Expo-Modul analog zu `modules/media-server` anlegen (`expo-module.config.json`,
   nur `apple`-Plattform, tvOS ausschließen).
2. `AVRoutePickerView` als Expo-View, Status-Funktionen und Event
   `onRouteChange` (`{active: boolean, name?: string, isVideo: boolean}`).
3. JS-Wrapper mit `requireOptionalNativeModule`, damit Android/TV-Builds und
   Tests ohne natives Modul laufen.
4. `useAirPlayRoute()` + Tests für das Mapping der Route-Events.

### Phase 3 – Phone-Overlay-Videoplayer

1. **Patch `react-native-video`**: `allowsExternalPlayback?: boolean` in
   `VideoNativeComponent.ts` (Codegen-Spec) und `types/video.ts` ergänzen und in
   `Video.tsx` durchreichen. In `patches/react-native-video+6.19.2.patch`
   aufnehmen, nicht nur in `node_modules`.
2. `VideoPlayerNative.tsx`: `allowsExternalPlayback` und
   `onExternalPlaybackChange` durchreichen; Status an `PhoneOverlayPlayer`
   melden (`VideoComponentType`-Props erweitern).
3. `PhoneOverlayPlayer.tsx`: `AirPlayRouteButton` mit
   `prioritizesVideoDevices` in die Top-Bar vor CC/Settings (normal und
   Fullscreen; `FULLSCREEN_TOP_BAR_OFFSET` beachten). Accessibility-Label über
   `t("video.player.airplay")`.
4. **Quellwahl bei AirPlay** (`src/utils/AirPlaySource.ts` +
   `useVideoDetails`): Wird externe Wiedergabe aktiv und die aktuelle Quelle ist
   `sabr-hls` oder `generated-hls`, auf YouTube-HLS (`hls_manifest_url`, sonst
   progressive URL) wechseln – mit Startposition und Play/Pause-Zustand, über
   den vorhandenen `playbackAttemptKey`-Mechanismus. Beim Verlassen von AirPlay
   wieder zur bevorzugten Quelle zurück (optional, kann Ruckler erzeugen → erst
   beim nächsten Video).
   - Alternative, falls Apple-TV-Wechsel zu langsam ist: Solange AirPlay
     aktiv ist, die Automatik-Reihenfolge gleich mit YouTube-HLS beginnen.
   - **Fehlererkennung für Stufe 2**: `onExternalPlaybackChange` meldet aktiv,
     aber danach `onError` oder kein Fortschritt innerhalb eines Timeouts
     (Wert im Gerätetest bestimmen), oder es gibt gar keine übergabefähige
     Quelle. Dann externe Wiedergabe beenden (`allowsExternalPlayback={false}`),
     lokal an derselben Position weiterspielen und den Spiegelungs-Hinweis aus
     Phase 4 anbieten. Die Entscheidung gehört als reine Funktion in
     `AirPlaySource.ts`.
5. **Overlay-UI bei externem Playback**: Videofläche durch Platzhalter
   „Wird auf <Gerät> abgespielt“ ersetzen (Gerätename aus dem Modul), Controls
   dauerhaft sichtbar lassen, Doppeltipp-Seek/Hold-2x weiter unterstützen.
   2x-Rate muss am Empfänger getestet werden.
6. **Untertitel**: `SubtitleOverlay` ist in JS gezeichnet und erscheint nicht
   auf dem Fernseher. v1: Hinweis im Untertitel-Menü/Toast; später ggf.
   Untertitel als WebVTT-Rendition im HLS (geht nur mit YouTube-HLS nicht).
7. **SponsorBlock, Kapitel, Endcards, Autoplay** laufen über
   Fortschritts-Events und Seeks und sollten funktionieren – explizit testen.
8. **Mini-Player / Hintergrund**: Bei aktivem externen Playback darf der Player
   beim Minimieren oder App-Wechsel nicht pausieren
   (`RCTVideo.swift` prüft `isExternalPlaybackActive` bereits). PiP bei aktivem
   AirPlay deaktivieren.
9. VLC-Player: AirPlay-Button ausblenden oder nur als Audio-Route anbieten;
   eventuell Hinweis „AirPlay Video nur mit nativem Player“.

### Phase 4 – Notlösung: Spiegelung mit Video auf dem externen Bildschirm

1. **Hinweis statt Automatik**: Spiegelung lässt sich aus der App nicht
   starten. Schlägt Stufe 1 fehl, zeigt das Overlay einen Dialog: „AirPlay
   Video ist für dieses Video nicht möglich. Bildschirmspiegelung im
   Kontrollzentrum starten?“ mit kurzer Anleitung.
2. **Externen Bildschirm erkennen**: Im Modul `airplay-route` zusätzlich
   Verbindung und Trennung externer Bildschirme melden (`UIScene` mit Rolle
   `windowExternalDisplayNonInteractive`). Bibliothek wie
   `react-native-external-display` oder eigener Code im Modul; die Expo-
   App-Konfiguration muss dafür mehrere Scenes unterstützen (Config-Plugin
   unter `plugins/`, nicht in `ios/` ändern).
3. **Darstellung**: Auf dem externen Bildschirm nur die Videofläche im
   Vollbild (inkl. `SubtitleOverlay`), auf dem iPhone die Bedienelemente und
   ein Platzhalter. Es läuft derselbe Player; kein zweiter Player, damit Ton
   und Bild synchron bleiben.
4. **URL-Übergabe unterdrücken**: In diesem Modus `allowsExternalPlayback`
   aus und `usesExternalPlaybackWhileExternalScreenIsActive = false`, sonst
   wechselt AVPlayer zurück zur Übergabe. Prüfen, ob `react-native-video` das
   zweite Flag setzt, und ggf. im bestehenden Patch ergänzen.
5. **Funktioniert für alle Quellen** inklusive SABR, `generated-hls`, VP9 und
   des VLC-Players. Einschränkungen in der UI nennen: iPhone muss entsperrt und
   die App im Vordergrund bleiben, höherer Akkuverbrauch, sichtbar geringere
   Bildqualität.

**Umgesetzt (v1, Branch `feat/airplay-support`) – bewusst abweichend:** Die
App hat kein eigenes Scene-Fenster für externe Bildschirme. Ein Eintrag für
`UIWindowSceneSessionRoleExternalDisplayNonInteractive` im Scene-Manifest würde
jede Spiegelung für die ganze App übernehmen (der TV zeigt dann nur noch, was
die App dort zeichnet) und ließe sich ohne Gerät nicht prüfen. Stattdessen:

- `airplay-route` meldet Spiegelung (`UIScreen.screens.count > 1` bzw.
  `isCaptured` bei aktiver AirPlay-Route).
- Nach dem Hinweis wechselt der Overlay-Player beim Start der Spiegelung einmal
  automatisch in den Vollbildmodus, sodass auf dem TV nur das Video zu sehen ist.
- `usesExternalPlaybackWhileExternalScreenIsActive` muss nicht gepatcht werden:
  `react-native-video` setzt es nicht, der AVPlayer-Standard ist `false`.

Ein eigenes Fenster auf dem externen Bildschirm (zweite `AVPlayerLayer` am selben
`AVPlayer`) bleibt ein Folgeschritt nach den Gerätetests.

### Phase 5 – Lokalisierung, Tests, Doku

- Neue Keys in `src/localization/en.ts` und `de.ts`, z. B.
  `video.player.airplay`, `video.player.airplayPlayingOn` (mit Interpolation
  `{{device}}`), `video.player.airplaySubtitlesUnavailable`,
  `video.player.airplayMirroringHint`,
  `music.player.airplay`.
- `node:test`-Tests für `AirPlaySource` (Quellwahl je Quelltyp/Route) und das
  Route-Event-Mapping.
- Manuelle Gerätetests (Simulator hat keine AirPlay-Ziele) auf dem
  physischen iPhone im Release-Build:
  - Musik → HomePod/Lautsprecher, Titelwechsel, Lock-Screen, Pause aus
    Kontrollzentrum, Route-Wechsel zurück aufs Telefon.
  - Musik-Video-Modus mit aktiver Route.
  - Video → Apple TV: YouTube-HLS, progressive, Download, Start aus SABR- und
    generated-HLS-Quelle (Umschalten), Seek, SponsorBlock-Skip, Autoplay ins
    nächste Video, Minimieren, App in den Hintergrund.
  - Fehlschlag von Stufe 1 provozieren (z. B. Video ohne YouTube-HLS) und
    prüfen, dass lokal weitergespielt und der Spiegelungs-Hinweis gezeigt
    wird; Spiegelung mit SABR-, `generated-hls`- und VLC-Quelle.
  - Apple TV mit kaputtem IPv6 (siehe Memory zu Apple-TV-Streaming):
    progressive URLs mit `ip=`-Bindung gezielt prüfen.
- Qualitätsgates laut `AGENTS.md` (Prettier, Lint, `typecheck` +
  `typecheck:platforms`, `npm test`).

## Risiken und offene Fragen

- **Quellwechsel auf YouTube-HLS** bedeutet max. 1080p avc1 und keine
  Audiosprachwahl beim Streamen. Akzeptabel für v1?
- **`ip=`-gebundene URLs**: Apple TV und iPhone können je nach IPv4/IPv6
  unterschiedliche öffentliche Adressen haben → 403. Fallback auf HLS nötig.
- **Lokaler HTTP-Server im LAN**: zurückgestellt, Begründung siehe
  [Fallback-Strategie](#fallback-strategie-für-video).
- **Spiegelung (Stufe 2)**: Qualität und Latenz hängen vom WLAN ab; wie gut
  das für Video reicht, zeigt erst der Gerätetest. Unterstützung mehrerer
  Scenes kann Seiteneffekte auf Navigation, Fullscreen und Orientierung haben.
- **RNTP-Lizenz**: Nutzung des RNTP-`AirPlayButton` ist durch die bestehende
  Lizenzklärung (siehe `MUSIC_PLAYER_RNTP_MIGRATION_PLAN.md`) gedeckt; mit dem
  eigenen Modul entfällt die Abhängigkeit ohnehin.
- **Zwei Player gleichzeitig** (RNTP + `react-native-video` im
  Musik-Video-Modus) bei aktiver Route: klare Owner-Regel nötig, sonst springt
  die Route oder beide spielen.

## Reihenfolge / Aufwand (grob)

| Phase | Inhalt                                     | Aufwand     |
| ----- | ------------------------------------------ | ----------- |
| 1     | Musik-Button mit RNTP-`AirPlayButton`      | klein       |
| 2     | `modules/airplay-route` + Hook             | mittel      |
| 3     | Video-Overlay inkl. Quellwechsel und UI    | groß        |
| 4     | Notlösung Spiegelung + externer Bildschirm | mittel–groß |
| 5     | Lokalisierung, Tests, Gerätetests          | mittel      |

Phase 1 kann eigenständig gemergt werden; Phase 3 setzt Phase 2 voraus.
Phase 4 kommt erst, wenn Gerätetests zeigen, wie oft Stufe 1 tatsächlich
fehlschlägt.

## Ausblick: „Abspielen auf ReactTube TV“ (Variante C)

Eigener, plattformunabhängiger Cast-Weg zwischen den ReactTube-Apps, **nicht
Teil von v1**, aber so geplant, dass AirPlay-Code nicht im Weg steht.

### Idee

Das Telefon schickt keinen Stream, sondern nur Befehle wie
`{videoId, playlistId?, position}`. Die TV-App löst den Stream selbst mit der
vorhandenen Logik auf (inkl. VLC für VP9 4K60, Untertitel, SponsorBlock).
Dadurch funktioniert es in alle Richtungen:

| Sender  | Empfänger  |
| ------- | ---------- |
| iOS     | Apple TV   |
| iOS     | Android TV |
| Android | Apple TV   |
| Android | Android TV |

Vorteile gegenüber AirPlay: beste Qualität, kein Problem mit IP-gebundenen
URLs, Telefon darf gesperrt werden oder die App beenden, auch Android als
Sender.

### Architektur

- **Discovery**: mDNS/Bonjour-Dienst `_reacttube._tcp` (iOS/tvOS `NWListener`
  und `NWBrowser`, Android/Android TV `NsdManager`), z. B. als eigenes
  Expo-Modul `modules/reacttube-cast` mit Apple- und Android-Teil.
- **Transport**: WebSocket oder TCP mit versionierten JSON-Nachrichten.
  Befehle: `play`, `pause`, `seek`, `next`, `previous`, `queue`, `stop`;
  Status vom TV: Titel, Position, Zustand, Fehler.
- **Gemeinsame JS-Schicht** in `src/cast/`: Nachrichten-Codec,
  Kopplungs-Zustandsautomat und Befehlslogik als reine, mit `node:test`
  getestete Module; die TV-Seite steuert darüber den vorhandenen Player.
- **Konten bleiben getrennt**: Das TV nutzt seine eigene Session/sein eigenes
  Konto. Es werden nie Tokens, Cookies oder Kontodaten übertragen, nur IDs und
  Positionen.

### Sicherheit und Abschaltbarkeit

Ziel: In fremden Netzen (Hotel, Café, Firmen-WLAN) darf niemand den eigenen
Fernseher sehen oder steuern, und man kann alles ausschalten.

1. **Standardmäßig aus.** Empfang in der TV-App über eine Einstellung
   „Steuerung durch andere Geräte erlauben“ aktivieren, Senden in der
   Telefon-App ebenfalls. Ist der Empfang aus, wird weder ein Port geöffnet
   noch ein Bonjour-Dienst angekündigt.
2. **Nur gekoppelte Geräte.** Neue Geräte lassen sich nur koppeln, solange auf
   dem TV der Kopplungsbildschirm offen ist. Dort steht ein kurzlebiger Code
   oder QR-Code (z. B. 6 Ziffern, 2 Minuten gültig, wenige Versuche,
   danach Sperre). Aus dem Code wird per PAKE-Verfahren oder
   Challenge-Response ein dauerhafter Geräteschlüssel abgeleitet und im
   Schlüsselbund bzw. Android Keystore gespeichert (`expo-secure-store`).
3. **Jede Nachricht authentifiziert und verschlüsselt** (z. B. libsodium
   `secretbox` bzw. Noise-Handshake mit dem Geräteschlüssel), mit Nonce/Zähler
   gegen Wiederholungsangriffe. Auch wer im gleichen WLAN mitliest, sieht weder
   Befehle noch, was geschaut wird.
4. **Keine persönlichen Daten in der Ankündigung.** Bonjour-TXT-Records enthalten
   nur eine zufällige Geräte-ID und einen vom Nutzer gewählten Namen
   (Standard generisch, z. B. „ReactTube TV“), keinen Kontonamen.
5. **Geräteverwaltung.** Liste der gekoppelten Geräte auf TV und Telefon mit
   „Entfernen“; „Alle Kopplungen zurücksetzen“ in den TV-Einstellungen.
6. **Optional: Netzwerkbindung.** Empfang nur in Netzwerken, in denen gekoppelt
   wurde, sonst automatisch pausiert. SSID-Zugriff braucht auf iOS/Android
   Standortberechtigung, daher optional und erst prüfen; die Kopplungspflicht
   allein schützt bereits vor fremden Geräten.
7. **Optional: Gastmodus.** Ungekoppelte Geräte nur mit Bestätigung auf dem TV
   („iPhone möchte abspielen – Erlauben?“), standardmäßig aus.
8. **Berechtigungen**: iOS `NSLocalNetworkUsageDescription` und
   `NSBonjourServices` (`_reacttube._tcp`) per Config-Plugin; Android
   Multicast-Lock nur, solange gesucht wird.

### Zu bewerten

- **YouTube Lounge/DIAL** („Mit TV-Code verknüpfen“ der offiziellen Apps):
  würde Interoperabilität mit der offiziellen YouTube-App bringen, ist aber
  undokumentiert und kann jederzeit brechen. Erst nach einer eigenen
  Protokollversion prüfen.
- Ob Hotel-Netze mit Client-Isolation mDNS ohnehin blockieren, spielt für die
  Sicherheit keine Rolle; darauf darf sich das Design nicht verlassen.
- Watch als Fernbedienung für eine laufende TV-Wiedergabe (Anknüpfung an
  `WATCH_PHONE_REMOTE_PLAN.md`).
