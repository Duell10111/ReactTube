# Plan: Video-Downloads für Phone und Tablet

Stand: 17.12.2026. Status: **Stufe 1 umgesetzt** auf dem Branch
`feat/video-downloads` (Phasen 1–4, Umsetzungsstand in §10). Phase 0 (Spike)
ist auf dem Mac abgeschlossen (§3.1), die Entscheidungen sind getroffen (§8).
Betroffene Oberflächen: **iPhone, iPad und Android-Phone/Tablet**. TV und Watch
bleiben unverändert (siehe §9).

## 1. Ziel

Videos lassen sich wie in der YouTube-App in einer gewählten Qualität
herunterladen und anschließend **ohne Netz** im normalen Video-Player abspielen,
inklusive Mini-Player, Kapitel, Untertitel und Fortsetzen an der letzten
Position.

Verbindliches Verhalten:

- Im Video-Screen und im Video-Menü (Feed, Suche, Kanal, Playlist) gibt es
  „Herunterladen“. Beim ersten Tippen erscheint ein Qualitäts-Sheet
  (z. B. 360p / 720p / 1080p, auf AV1-fähigen Geräten zusätzlich 1440p /
  2160p, jeweils mit geschätzter Größe); vorausgewählt ist 1080p, die Auswahl
  kann als Standard gespeichert werden (§8).
- Laufende Downloads zeigen Fortschritt, lassen sich pausieren, fortsetzen und
  abbrechen und überleben einen App-Neustart. In Stufe 1 laden sie im
  Vordergrund und setzen nach Rückkehr in die App automatisch fort (§8).
- Der Download-Tab trennt **Videos** und **Musik**. Ein Video öffnet den
  Video-Player, kein Musik-Player.
- Ein heruntergeladenes Video spielt **immer** aus der lokalen Datei, auch wenn
  Netz vorhanden ist. Ohne Netz startet es ohne jede YouTube-Anfrage.
- Löschen entfernt Dateien und Datenbankeinträge vollständig; der belegte
  Speicher ist sichtbar.
- Musik-Downloads (Audio) funktionieren unverändert weiter, einschließlich der
  Übertragung auf die Watch.

Nicht im Scope der ersten Ausbaustufe: Playlists als Ganzes als Video
herunterladen, automatische Downloads („Smart Downloads“), Ablauf/Erneuerung
nach 48 h Offline-Zeit, Download auf TV-Geräten, echte Hintergrund-Downloads
(Stufe 2, siehe §3.2), mehrere Audiospuren pro Download.

## 2. Befunde im aktuellen Code

| Bereich                    | Aktuelles Verhalten                                                                                                                                                                                                                                                       | Konsequenz                                                                                                                                 |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Download-Knopf am Video    | `PhoneWatchView.tsx` (Zeile ~320) ruft `download(YTVideoInfo.id)` ohne Typ auf. `useDownloadProcessor.download` hat zwar `type: "audio" \| "video"`, lädt aber in beiden Fällen nur Audio (`resolveDownloadSource` mit Profil `audio-download`, `downloadResolvedAudio`). | Der Knopf am Video speichert heute **nur die Tonspur**. Seit #136 heißt er ehrlich „Audio herunterladen“; der echte Video-Download folgt.  |
| Ablage                     | `documents/downloads/videos/<id>/audio.mp4` und `cover.jpg`; `DownloadObject` kennt schon `type: "video"` und einen Pfad `video.mp4`.                                                                                                                                     | Die Verzeichnisstruktur lässt sich pro Video erweitern; der Rest des Prozessors ist auf eine Mediendatei ausgelegt.                        |
| Schema                     | `src/downloader/schema.ts`, Tabelle `video`: `fileUrl`, `coverUrl`, `duration`, `author`, `album`, `loudnessDb`. Kein Feld für Art, Qualität, Größe, Kanal-ID, Zeitpunkt oder Untertitel.                                                                                 | Neue Migration (`0004`) nötig.                                                                                                             |
| Laufende Downloads         | Nur im Speicher (`downloadRefs` als `useRef`), `createDownloadResumable` aus `expo-file-system/legacy` ohne gespeicherten Resume-Zustand. Fortschritt per `DeviceEventEmitter`.                                                                                           | Bei Videos (hunderte MB) gehen Abbruch, App-Wechsel und Neustart verloren. Eine persistente Warteschlange ist Voraussetzung.               |
| Validierung                | `isUsableDownloadedVideo` prüft nur auf `ftyp` (seit #137 wieder funktionsfähig); `assertSuccessfulDownload` erwartet `audio/*` oder Binär-MIME.                                                                                                                          | Muss um `video/*` und um die Größe pro Datei erweitert werden.                                                                             |
| Wiedergabe lokaler Dateien | `localFileUrl` (`DBData.ts`) wird nur vom Musik-Player gelesen (`MusicPlayerContext.tsx`, `useVideoDataGenerator.ts`). `useVideoDetails` kennt keine lokale Quelle; `PlaybackLadder` hat die Arten `sabr-hls`, `generated-hls`, `youtube-hls`, `progressive`, `vlc`.      | Für Videos braucht die Ladder eine neue Quelle `offline`, und `useVideoDetails` braucht einen Weg ohne `getInfo`.                          |
| Lokales HLS                | `GeneratedHls.ts` baut aus den adaptiven Formaten per `info.toHLS({mode: "byterange"})` Media-Playlists, legt sie als `file://` ab und übergibt den Master als `data:`-URI (Patch in `react-native-video+6.19.2.patch`, iOS und Android).                                 | **Kernidee dieses Plans:** dieselben Playlists funktionieren offline, wenn die Segment-URLs auf die heruntergeladenen Dateien zeigen (§4). |
| Vollständige Byte-Bereiche | Laut `GeneratedHls.ts` liefern die meisten Clients nach ~0,37 MB HTTP 403; `PLAYBACK_CLIENTS_FULL_BYTE_RANGE` (u. a. `VISIONOS`) wird für Audio-Downloads schon genutzt.                                                                                                  | Video-Downloads nutzen dieselben Clients.                                                                                                  |
| Download-Liste             | `DownloadScreen.tsx` zeigt alle Einträge mit `fileUrl`; `DownloadListItem` öffnet immer `MusicPlayerScreen`.                                                                                                                                                              | Liste und Navigation müssen nach Art unterscheiden.                                                                                        |
| TV                         | `DownloaderContext.tv.tsx` und `DownloadDatabaseOperations.tv.tsx` sind Platzhalter.                                                                                                                                                                                      | Bleibt so; nur die Typen müssen kompatibel bleiben.                                                                                        |

## 3. Technischer Ansatz

YouTube liefert über 360p nur **getrennte** Video- und Audio-Streams
(adaptive Formate, fragmentiertes MP4 mit `sidx`-Index). Das einzige muxed
Format (itag 18, 360p) reicht nicht für einen YouTube-gleichwertigen Download.

Geprüfte Varianten:

| Variante                                                | Bewertung                                                                                                                                                        |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A. Nur itag 18 (muxed)                                  | Trivial, aber höchstens 360p und nicht für alle Videos vorhanden. Nur als Fallback.                                                                              |
| B. Video + Audio laden und auf dem Gerät muxen (FFmpeg) | Ergibt eine normale MP4, braucht aber eine native FFmpeg-/AVFoundation-/Media3-Muxer-Abhängigkeit pro Plattform, doppelten Speicher beim Muxen und viel Wartung. |
| **C. Video + Audio getrennt laden, lokal per HLS**      | **Gewählt.** Nutzt den vorhandenen `GeneratedHls`-Weg und den `data:`-Patch, kein Muxen, keine neue native Abhängigkeit.                                         |

### Variante C im Detail

1. Formate wählen: eine Video-Spur (`avc1`, Zielhöhe ≤ gewählte Qualität;
   AV1 nur optional, siehe §8) und eine Audio-Spur (`mp4a`, bevorzugt die
   Originalsprache mit `choosePreferredAudioFormat`-Logik).
2. Beide Dateien **byte-identisch vollständig** herunterladen
   (`video.mp4`, `audio.m4a`).
3. **Beim Download** die HLS-Media-Playlists mit `info.toHLS({mode:
"byterange"})` erzeugen und speichern. `toHLS` liest dafür den `sidx`-Index
   über das Netz, das geht offline nicht mehr. Jede Segment-URI zeigt danach
   auf eine lokale Adresse der heruntergeladenen Datei (siehe §3.1). Die
   `EXT-X-BYTERANGE`-Angaben bleiben gültig, weil die Datei identisch ist.
4. Master als `data:`-URI wie in `GeneratedHls.ts`, mit genau einer Variante
   und einer Audio-Rendition; Untertitel als lokale WebVTT-Renditions über das
   vorhandene `addSubtitlesToMasterPlaylist`.

Damit bekommt der Player eine Quelle, die er schon heute versteht; Mini-Player,
Untertitel-Menü und Kapitel funktionieren ohne Sonderweg.

### 3.1 Ergebnisse des Spikes (11.12.2026)

Aufbau: Node-Skript mit `youtubei.js` 18.3.0-beta.3 und Client `VISIONOS`,
Testvideo `aqz-KE-bpKQ` (Big Buck Bunny, 10:34), Formate itag 298
(avc1, 720p60, 160,0 MB) und itag 140 (mp4a, 10,3 MB). Wiedergabe mit
AVFoundation (`AVPlayer`) auf dem Mac (macOS 27), wie schon beim Spike zu
`GeneratedHls.ts`. Gemessen wurde jeweils 8 s Wiedergabe, teils nach einem
Sprung.

**Wiedergabe:**

| Variante                                                              | Ergebnis                                                                   |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Master `file://`, Segmente `file://` (absolut)                        | ❌ lädt nicht, kein Fehler (wie bekannt: Master über `file://` geht nicht) |
| Master `data:`, Playlists `file://`, Segmente `file://` (absolut)     | ❌ `CoreMediaErrorDomain -12881 "custom url not redirect"`                 |
| Master `data:`, Playlists `file://`, Segmente relativ (`video.mp4`)   | ❌ derselbe Fehler `-12881`                                                |
| Alles über `http://127.0.0.1` (lokaler Server mit `Range`)            | ✅ spielt, Sprung auf 590 s spielt weiter                                  |
| Master `data:`, Playlists `file://`, Segmente über `http://127.0.0.1` | ✅ spielt, Sprung auf 400 s spielt weiter                                  |

**AVPlayer lädt HLS-Segmente nicht über `file://`.** Der im Plan vorgesehene
Fallback über einen lokalen Server ist damit Pflicht. Die letzte Variante
entspricht genau dem heutigen Weg aus `GeneratedHls.ts` (`data:`-Master,
`file://`-Playlists); nur der Segment-Host ist lokal statt `googlevideo.com`.

**Lokaler Server:** `modules/media-server` (`LocalMediaServer.swift`) kann
`Range` und `HEAD` bereits, liefert aber nur Text aus dem Speicher
(`registerText`) oder Segmente über JavaScript (`registerStreamPrefix`). Für
Downloads fehlt eine dateibasierte Route, etwa
`registerFile(path, fileUri, contentType)`, die Ausschnitte nativ per
`FileHandle` liest. Über JavaScript sind 160 MB pro Video zu viel. Das Modul
gibt es nur für Apple-Plattformen (`expo-module.config.json`).

**Android:** nicht getestet. ExoPlayer liest `file://` über
`DefaultDataSource`; ob es HLS-Segmente mit `EXT-X-BYTERANGE` über `file://`
akzeptiert, muss auf dem Emulator geprüft werden. Fallback ohne Server: eine
lokale DASH-MPD (ExoPlayer liest `sidx` selbst).

**Download-Geschwindigkeit (gleiche URL, gleicher Client):**

| Art                                  | Video (160,0 MB)       | Audio (10,3 MB)       |
| ------------------------------------ | ---------------------- | --------------------- |
| Eine GET-Anfrage für die ganze Datei | ≈ 6,5 min (≈ 0,4 MB/s) | ≈ 5 min (≈ 0,03 MB/s) |
| `Range`-Anfragen zu je 10 MB         | 13,5 s (11,3 MB/s)     | 0,8 s (12,8 MB/s)     |

Eine einzelne Anfrage wird stark gedrosselt; Stücke zu 10 MB laufen mit
voller Leitung. Beide Läufe ergaben **byte-identische** Dateien, die
Byte-Ranges aus dem Manifest bleiben also gültig.

**Folgen für den Plan:**

- Downloads immer in `Range`-Stücken (Phase 2). Für Musik-Downloads ist das
  seit #137 umgesetzt (`planByteRanges` in `downloadModel.ts`, in der App
  gemessen: eine einzelne Anfrage lief mit ≈ 32 KB/s); der Video-Weg nutzt
  dieselbe Hilfe.
- `media-server` um eine dateibasierte Route erweitern (Phase 3); Android
  getrennt prüfen.
- Media-Playlists beim Download speichern, nicht beim Abspielen erzeugen.
- `toHLS` liefert zu itag 140 zusätzlich eine Rendition „Stable Volume“ (DRC)
  mit derselben itag, aber einem anderen Stream. Beim Download diese
  Rendition weglassen oder ihre Datei getrennt laden; sie darf nicht auf
  `audio.m4a` zeigen.

### 3.2 Geklärte Fragen (17.12.2026, Code-Analyse)

**Android braucht keinen lokalen Server.** `react-native-video` baut die
HLS-Quelle mit `DataSourceUtil.getDefaultDataSourceFactory`, also einer
media3-`DefaultDataSource`. Die liest `file://` über `FileDataSource` und
unterstützt dabei Position und Länge, also genau die `EXT-X-BYTERANGE`-Angaben.
Den `data:`-Master akzeptiert Android seit #116 (Patch in `Source.kt` und
`ReactExoplayerView.isHlsDataUri`), allerdings nur base64-kodiert (§10). Auf Android zeigen die Segmente daher
direkt auf `file://…/video.mp4`; `media-server` bleibt Apple-only, wie heute.
Die lokale DASH-MPD ist nur noch Fallback, falls der Emulatortest (Phase 3)
das widerlegt. `buildOfflineHls` bekommt deshalb pro Plattform eine andere
Basis-URL (`http://127.0.0.1:<port>/dl/<id>/` bzw. das `file://`-Verzeichnis).

**Hintergrund-Downloads gibt es in Stufe 1 nicht** (Entscheidung §8):

- Android: `expo-file-system` 58 lädt über OkHttp im App-Prozess
  (`FileSystemDownloadTask.kt`), ohne Foreground-Service oder WorkManager.
  Nach dem Wechsel in den Hintergrund kann das System den Prozess jederzeit
  beenden.
- iOS: Die Downloads laufen zwar in einer `background`-`URLSession`
  (Standard in `FileSystemDownloadTask.swift`), aber jedes 10-MB-Stück ist eine
  eigene Aufgabe, die JavaScript startet. Ist die App suspendiert, läuft nur
  das aktuelle Stück zu Ende.
- Stufe 1 sichert daher den Byte-Offset nach jedem Stück, zeigt im
  Download-Tab „Downloads laufen nur, solange die App geöffnet ist“ und setzt
  beim Zurückkehren (`AppState` → `active`) und beim Start automatisch fort.
- Stufe 2 (eigener Plan): iOS gibt beim Wechsel in den Hintergrund den Rest
  der Datei als **eine** Background-Aufgabe mit `Range: bytes=<offset>-` ab.
  Die ist gedrosselt (§3.1: ≈ 0,4 MB/s für Video, etwa 1,6-fache
  Echtzeit), läuft aber weiter; dafür muss die App
  `handleEventsForBackgroundURLSession` bedienen. Android bekommt einen
  eigenen Foreground-Service vom Typ `dataSync` (Android 15 begrenzt ihn auf
  6 h pro 24 h).

**AV1 nur bei Hardware-Decoder.** `src/utils/PlaybackCapabilities.ts` prüft
schon heute: iOS über `MediaServer.supportsAv1()`
(`VTIsHardwareDecodeSupported`, ab A17 Pro bzw. M3), Android über
`VideoDecoderProperties.isCodecSupported("video/av01", 3840, 2160)`. Für
Downloads zählt auf Android nur `"hardware"`, nicht `"software"`: ein
Software-Decoder schafft 2160p nicht dauerhaft (vgl. VLC auf dem Apple TV).
Das Ergebnis ist pro Gerät stabil; ein Download bleibt auf dem Gerät, auf dem
er geprüft wurde.

**Konto:** Der Audio-Weg löst schon heute mit `skipAuth: true` auf
(`useDownloadProcessor.ts`). Für Mitgliedervideos gibt es seit #130 einen
angemeldeten Fallback bei der Wiedergabe; der Download nutzt denselben
Fallback (§8).

**Noch offen (nur Gerätetests, keine Designfragen):**

- iOS-Simulator und iPhone (Release): offline-HLS über `registerFile`,
  Sprung, Untertitel-Rendition, PiP und Hintergrund-Audio (Phase 3).
- Android-Emulator (Release-APK): `file://`-Segmente mit Byte-Range,
  ebenfalls Sprung und Untertitel (Phase 3).
- AV1-Download auf einem Gerät mit Hardware-Decoder (iPhone 15 Pro oder
  neuer) abspielen (Phase 5).

## 4. Datenmodell

Neue Migration `src/downloader/drizzle/0004_*.sql` über `drizzle-kit generate`;
`DatabaseSchemaRecovery.ts` muss die neuen Spalten kennen.

Erweiterung der Tabelle `video` (bestehende Audio-Einträge bleiben gültig):

| Spalte             | Typ     | Zweck                                                                    |
| ------------------ | ------- | ------------------------------------------------------------------------ |
| `kind`             | text    | `"audio"` (Default für Altbestand) oder `"video"`                        |
| `channelId`        | text    | Kanal-Link offline; löst das vorhandene `TODO: Add Author ID?`           |
| `description`      | text    | Beschreibung offline                                                     |
| `qualityHeight`    | integer | z. B. 720                                                                |
| `sizeBytes`        | integer | Summe aller Dateien, für Speicheranzeige                                 |
| `downloadedAt`     | integer | Sortierung im Download-Tab                                               |
| `manifestJson`     | text    | itags, Codecs, Untertitel-Liste; die Media-Playlists liegen als Dateien  |
| `chaptersJson`     | text    | Kapitel offline                                                          |
| `sponsorBlockJson` | text    | SponsorBlock-Segmente zum Zeitpunkt des Downloads (offline überspringen) |

Neue Tabelle `download_job` für die persistente Warteschlange:

| Spalte                    | Zweck                                               |
| ------------------------- | --------------------------------------------------- |
| `videoId` (PK)            | Ziel                                                |
| `kind`, `qualityHeight`   | Auftrag                                             |
| `state`                   | `queued` / `running` / `paused` / `failed` / `done` |
| `bytesDone`, `bytesTotal` | Fortschritt über Neustarts                          |
| `resumeData`              | Byte-Offset je Datei (JSON)                         |
| `error`, `attempts`       | Fehleranzeige und Wiederholungen                    |
| `createdAt`               | Reihenfolge                                         |

Untertitel liegen als Dateien unter `<id>/subtitles/<lang>.vtt`; ihre Liste
steht in `manifestJson`, damit keine weitere Tabelle nötig ist.

Dateilayout pro Video:

```
documents/downloads/videos/<id>/
  video.mp4        # adaptive Videospur
  audio.m4a        # adaptive Audiospur
  video.m3u8       # beim Download erzeugt, Segment-URIs als Platzhalter
  audio.m3u8
  cover.jpg
  subtitles/<lang>.vtt
```

## 5. Phasen

### Phase 0 – Spike (1–2 Tage) – auf dem Mac erledigt, siehe §3.1

- Ein 720p-Video mit `VISIONOS` vollständig laden (Video und Audio) und das
  lokale HLS per Hand bauen.
- Prüfen auf iOS-Simulator, iPhone (Release) und Android-Emulator:
  - `file://`-Segmente mit Byte-Range aus `file://`-Playlist abspielbar?
  - Spulen, Untertitel-Rendition, Hintergrund/PiP.
  - Verhalten ohne Netz (im Simulator per Flag-Datei und Fetch-Wrapper
    simuliert).
- Download-Geschwindigkeit messen: ganze Datei vs. Chunks mit `Range`-Header
  (Drosselung). Ergebnis entscheidet über §5 Phase 2.
- Ergebnis in diesem Dokument festhalten; bei Ablehnung durch AVPlayer
  Fallback `media-server` prüfen.

### Phase 1 – Datenmodell und reine Logik

- Migration `0004`, Schema-Typen, `DatabaseSchemaRecovery`.
- Neues Modul `src/downloader/videoDownloadModel.ts` (reine Funktionen, mit
  Tests unter `test/`):
  - `chooseDownloadFormats(info, qualityHeight, {av1})` → Video- +
    Audio-Format. Bis 1080p immer `avc1`; über 1080p `av01`, nur wenn `av1`
    gesetzt ist. Fehlt die gewünschte Höhe, die nächstniedrigere. Audio: nur
    die Originalsprache bzw. die bevorzugte Sprache. Fallback auf itag 18.
  - `availableDownloadQualities(info, {av1})` für das Qualitäts-Sheet.
  - `estimateDownloadSize(formats)` für das Qualitäts-Sheet.
  - `buildOfflineHls(playlists, baseUrl, subtitles)` → Master-Text und
    Media-Playlists, deren Segmente auf `baseUrl` zeigen (iOS: lokaler
    Server, Android: `file://`-Verzeichnis, §3.2); ohne DRC-Rendition.
  - Zustandsübergänge der Warteschlange (`nextJob`, `onJobError` mit
    Wiederholungslimit).

### Phase 2 – Download-Prozessor

- `useDownloadProcessor` aufteilen: Audio-Weg bleibt, neuer Video-Weg
  `downloadVideoFiles` daneben; gemeinsame Hilfen (`assertSuccessfulDownload`
  mit `video/*`, Verzeichnisse, Aufräumen) bleiben geteilt.
- Persistente Warteschlange (`download_job`): ein Download gleichzeitig
  (Video), Audio-Jobs dürfen parallel laufen.
- Download in `Range`-Stücken zu 10 MB (§3.1: rund 30-mal schneller als eine
  Anfrage). Fortschritt und Fortsetzen ergeben sich aus der Zahl fertiger
  Stücke; `resumeData` speichert nur den Byte-Offset je Datei. Beim App-Start
  laufende Jobs als `paused` wiederherstellen und automatisch fortsetzen.
- Stufe 1 lädt nur im Vordergrund (§3.2, §8): Byte-Offset nach jedem Stück
  in `download_job` sichern, bei `AppState` → `active` und beim Start
  fortsetzen, Hinweis in der UI. Echte Hintergrund-Downloads folgen als
  Stufe 2.
- Auflösen ohne Konto (`skipAuth`); nur wenn YouTube das Video als
  Mitgliedervideo ablehnt, erneut mit der angemeldeten Sitzung (gleiche
  Erkennung wie seit #130 bei der Wiedergabe).
- Abgelaufene Stream-URL (HTTP 403 nach ~6 h): Job erneut auflösen und mit
  Byte-Offset fortsetzen, statt neu zu beginnen.
- Untertitel (Originalsprache + Gerätesprache, **keine** `tlang`-Spuren wegen
  des 429-Problems) und SponsorBlock-Segmente mitspeichern.
- Optional: nur über WLAN laden (Einstellung, siehe Phase 4).

### Phase 3 – Wiedergabe

- iOS: `modules/media-server` bekommt eine dateibasierte Route
  (`registerFile`) mit `Range` über `FileHandle`; Downloads beim Abspielen
  unter einem eigenen Präfix registrieren und danach wieder freigeben.
- Android: kein Server, die Segmente zeigen auf `file://` (§3.2). Zuerst auf
  dem Emulator bestätigen; schlägt das fehl, lokale DASH-MPD.
- `PlaybackLadder`: neue Art `"offline"` an erster Stelle, unabhängig vom
  Modus. VLC bekommt die lokalen Dateien nicht (kann den `data:`-Master nicht
  öffnen, siehe Kommentar in `PlaybackLadder.ts`); bei VLC-Auswahl spielt
  ein heruntergeladenes Video mit dem nativen Player.
- `useVideoDetails`: vor `getInfo` in der DB nachsehen. Ist ein
  Video-Download vorhanden:
  - Online: Metadaten wie bisher laden (Kommentare, Empfehlungen), Quelle
    aber `offline`.
  - Offline: `YTVideoInfo` aus der DB bauen (Titel, Kanal, Beschreibung,
    Kapitel, Cover), keine API-Aufrufe, Empfehlungen/Kommentare ausblenden
    statt Fehler zu zeigen.
- Wiedergabeposition und Watch-History: lokal sofort speichern, beim nächsten
  Online-Gang nachreichen (vorhandene `PlaybackPosition.ts` /
  `watchHistory.ts` prüfen).
- Fehlt eine Datei oder ist sie beschädigt: Eintrag als defekt markieren,
  online normal streamen und „Erneut herunterladen“ anbieten.

### Phase 4 – Oberfläche (Phone/Tablet)

- Video-Screen (`PhoneWatchView`) und Video-Menü (`videoMenuModel.ts`,
  `useVideoMenuActions.ts`): Knopf zeigt Zustand
  (Herunterladen / Fortschritt / Heruntergeladen); Tippen auf
  „Heruntergeladen“ öffnet „Download löschen“.
- Qualitäts-Sheet (Bottom Sheet, wie `PhoneVideoSettingsSheet`) mit Größe je
  Stufe und „Auswahl merken“; 1080p vorausgewählt, 1440p/2160p nur auf
  AV1-fähigen Geräten. Accessibility-Hinweis aus
  `gorhom-sheet-accessibility` beachten.
- Download-Tab (`DownloadScreen.tsx`): Segmente „Videos“ / „Musik“, Sortierung
  nach `downloadedAt`, Gesamtgröße und freier Speicher oben, Mehrfachauswahl
  zum Löschen. `DownloadListItem` öffnet je nach `kind` Video- oder
  Musik-Player.
- `ActiveDownloadScreen`: Pause, Fortsetzen, Abbrechen, Fehlergrund,
  „Erneut versuchen“.
- Einstellungen: Standardqualität (Default 1080p), „Nur über WLAN“, „Alle
  Downloads löschen“.
- Hinweis, dass Downloads nur bei geöffneter App laufen (Stufe 1).
- Offline-Hinweis (`OfflineNotice`) verlinkt auf den Download-Tab.
- Alle neuen Texte in `src/localization/en.ts` und `de.ts` mit stabilen Keys
  unter `downloads.*`; keine zusammengesetzten Sätze, Größen über
  locale-abhängige Formatierung.

### Phase 5 – Prüfung

- Unit-Tests für `videoDownloadModel.ts` (Formatwahl, Größenschätzung,
  HLS-Erzeugung, Warteschlangen-Übergänge) und die Migration.
- Maestro-Flow in `maestro/phone`: Video herunterladen, Flugmodus-Simulation,
  aus dem Download-Tab abspielen, löschen.
- Manuell: iPhone (Release, physisch), iPad, Android-Emulator
  (Release-APK), jeweils Hintergrund, Neustart während des Downloads,
  volles Gerät (Fehlermeldung statt halber Datei), Videos mit/ohne Kapitel,
  Untertitel und mehreren Audiospuren.
- Regression: Musik-Download, Musik-Offline-Wiedergabe, Watch-Übertragung.
- Quality Gates aus `AGENTS.md` (Prettier, Lint, `typecheck`,
  `typecheck:platforms`, `npm test`).

## 6. Reihenfolge und Aufwand (grob)

| Phase | Inhalt                    | Aufwand  | Abhängigkeit      |
| ----- | ------------------------- | -------- | ----------------- |
| 0     | Spike                     | 1–2 Tage | –                 |
| 1     | Schema + reine Logik      | 1–2 Tage | 0                 |
| 2     | Prozessor + Warteschlange | 3–4 Tage | 1                 |
| 3     | Wiedergabe                | 2–3 Tage | 1, Ergebnis aus 0 |
| 4     | UI + Lokalisierung        | 2–3 Tage | 2, 3              |
| 5     | Prüfung                   | 2 Tage   | alle              |

Der Hotfix für den Video-Knopf ist mit #136 erledigt (er heißt bis zur
Fertigstellung „Audio herunterladen“), Range-Downloads für Musik mit #137.

## 7. Risiken

| Risiko                                             | Gegenmaßnahme                                                                       |
| -------------------------------------------------- | ----------------------------------------------------------------------------------- |
| AVPlayer akzeptiert `file://`-Segmente nicht       | Bestätigt (§3.1); Segmente über `media-server` auf `127.0.0.1`                      |
| ExoPlayer akzeptiert `file://`-Segmente nicht      | Laut Code unwahrscheinlich (§3.2); Emulatortest in Phase 3, sonst lokale DASH-MPD   |
| YouTube drosselt vollständige Downloads            | Bestätigt (§3.1); `Range`-Stücke zu 10 MB mit `VISIONOS`                            |
| Stream-URLs laufen während langer Downloads ab     | Neu auflösen und mit Offset fortsetzen                                              |
| Bot-Check / PoToken verhindert das Auflösen        | Gleiche Diagnose wie bei Wiedergabefehlern; Job bleibt `failed` mit Grund und Retry |
| Speicher läuft voll                                | Freien Speicher vor dem Start mit `estimateDownloadSize` vergleichen                |
| Migration auf bestehenden Installationen           | Additive Spalten mit Default, Recovery-Pfad testen                                  |
| Download bricht beim Wechsel in den Hintergrund ab | Stufe 1: Offset je Stück persistent, Fortsetzen bei Rückkehr; Stufe 2 nativ         |
| AV1-Download spielt ruckelig oder gar nicht        | Nur bei Hardware-Decoder anbieten (§3.2); avc1 bis 1080p bleibt Standard            |

## 8. Entscheidungen (17.12.2026)

1. **Standardqualität: 1080p.** Höchste `avc1`-Stufe; fehlt sie, wird die
   nächstniedrigere vorausgewählt. Die Größe steht im Sheet.
2. **AV1 für 1440p/2160p: ja, auf fähigen Geräten.** Nur mit
   Hardware-Decoder (§3.2); sonst endet das Sheet bei 1080p.
3. **Mehrere Audiospuren:** nur die Originalsprache bzw. die bevorzugte
   Sprache; weitere Spuren später. (Vorschlag übernommen.)
4. **Konto:** ohne Konto auflösen (`skipAuth` wie bei Audio), damit
   Downloads nicht an die Sitzung gebunden sind; nur Mitgliedervideos über
   die angemeldete Sitzung, wie bei der Wiedergabe seit #130.
5. **Hintergrund:** Stufe 1 lädt im Vordergrund und setzt automatisch fort;
   echte Hintergrund-Downloads (iOS-Background-Session, Android
   Foreground-Service) sind Stufe 2.

## 9. Abgrenzung zu anderen Oberflächen

- **TV:** kein Download; die `.tv`-Varianten bleiben Platzhalter. Wenn ein
  geteiltes Modul neue Exporte bekommt, braucht die `.tv`-Variante einen
  passenden Platzhalter, damit `typecheck:platforms` grün bleibt.
- **Watch:** keine Video-Übertragung. Die Watch-Übertragung
  (`WatchLibraryContext.ios.tsx`, `useWatchSync`) muss auf `kind = "audio"`
  filtern, damit Videos nicht versehentlich übertragen werden.
- **AirPlay:** ein lokales HLS wird nicht per AirPlay-Video übertragen (das
  Apple TV erreicht keine `file://`-URLs); siehe `AIRPLAY_SUPPORT_PLAN.md`.
  Bei Downloads gilt dort derselbe Fallback wie für das generierte HLS.

## 10. Umsetzungsstand (17.12.2026)

Branch `feat/video-downloads`, drei Commits (Schema/Modell, Prozessor/
Wiedergabe, Oberfläche).

| Baustein                         | Datei                                                                     | Stand                                                                                                                                       |
| -------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Migration `0005_video_downloads` | `src/downloader/drizzle/`, `schema.ts`                                    | Neue Spalten in `video`, Tabelle `download_job`; Altbestand wird `kind = audio` (Test in `database-recovery.test.mjs`).                     |
| Reine Logik                      | `src/downloader/videoDownloadModel.ts`                                    | Formatwahl, Größe, Offline-Playlists, Master, Warteschlange, UI-Zustand; Tests in `video-download-model.test.mjs`.                          |
| Prozessor                        | `src/downloader/VideoDownloadManager.ts`, `chunkedDownload.ts`            | Persistente Warteschlange, `Range`-Stücke mit Fortsetzen ab Dateigröße, Neuauflösen bei HTTP 403, Untertitel, Cover, Speicherprüfung.       |
| Wiedergabe                       | `src/downloader/OfflinePlayback.ts`, `useVideoDetails.ts`                 | Download hat Vorrang vor jeder Quelle; offline keine YouTube-Anfrage; defekter Download → Streaming.                                        |
| Lokaler Server (iOS)             | `modules/media-server` (`registerFile`), `src/utils/MediaServerLease.ts`  | Datei-Route liest Byte-Bereiche in 1-MB-Schritten per `FileHandle`; SABR und Downloads teilen sich den Server über eine Lease.              |
| Oberfläche                       | `VideoDownloadSheetContext.tsx`, `VideoDownloadSheetContent.tsx`, Screens | Sheet (Qualität, Größe, merken), Zustand am Knopf, Download-Tab Videos/Musik, aktive Downloads, Einstellungen, Offline-Hinweis → Downloads. |

Abweichungen und bewusste Lücken gegenüber den Phasen:

- **Playlists aus dem lokalen `sidx`:** statt `info.toHLS()` beim Download
  liest der Prozessor den Segment-Index aus der heruntergeladenen Datei
  (`Mp4SidxParser`) und schreibt die Media-Playlists selbst. Das braucht kein
  Netz und umgeht die DRC-Rendition aus §3.1 vollständig.
- **iOS spielt alles über den lokalen Server** (auch Master und Playlists),
  Android über einen base64-`data:`-Master und `file://`-Playlists und
  -Segmente.
- **`fileUrl` eines Video-Downloads zeigt auf `audio.m4a`.** Der Musik-Player
  und Siri spielen ihn so offline als Audio. Die Watch-Übertragung filtert
  `kind = video` heraus (§9).
- **Nicht umgesetzt in Stufe 1:** SponsorBlock-Segmente speichern (Spalte
  `sponsorBlockJson` entfällt vorerst), „Nur über WLAN“, Wiedergabeposition
  und Watch-History offline puffern und nachreichen, Mehrfachauswahl zum
  Löschen im Download-Tab, Maestro-Flow.
- **Neu:** „Erneut herunterladen“ im Sheet eines fertigen Downloads.

Prüfstand (17.12.2026):

- Lint, `typecheck`, `typecheck:platforms` und `npm test` (897 Tests) grün.
- **Mac, AVFoundation:** ein mit dem neuen Modell geladener Download
  (`aqz-KE-bpKQ`, 480p, 42 MB in 5 s über `Range`-Stücke) spielt über
  `LocalMediaServer.registerFile`, sowohl mit HTTP-Master als auch mit
  `data:`-Master; Sprung auf 400 s spielt weiter, `Range`-Antwort korrekt
  (`206 bytes 4-11/…`). Eine WebVTT-Rendition erscheint in der
  Legible-Gruppe und lässt sich auswählen.
- **Android-Emulator (Pixel_10_Pro_XL, API 37, Release-APK):**
  - Sheet über das Video-Menü: Qualitäten 1080p bis 144p mit Größe, 1080p
    vorausgewählt, keine 1440p/2160p (kein AV1-Hardware-Decoder).
  - 720p-Download (48 MB) in unter 30 s fertig; offline (WLAN und Mobilfunk
    aus) startet er aus dem Download-Tab mit Titel, Beschreibung,
    CC-Knopf und „Heruntergeladen“-Zustand. ExoPlayer spielt die
    `file://`-Segmente mit Byte-Range.
  - 1080p-Download (292 MB) bei 22 % pausiert, App beendet und neu
    installiert: Zustand „Pausiert · 22 %“ bleibt, Fortsetzen läuft ab
    66 MB weiter (rund 2 MB/s) bis 100 %. Offline-Sprung auf 10:02 spielt,
    also ist die über den Neustart angehängte Datei intakt.
  - Dabei gefundene und behobene Fehler:
    1. Der Download-Eintrag fehlte im Video-Menü: gorhoms `BottomSheetModal`
       rendert über den Portal-Host im `PlaylistManagerContext`, also
       oberhalb des `VideoDownloadSheetProvider`; der Kontext kam leer an.
       Der Menü-Provider reicht den Callback jetzt als Prop durch.
    2. ExoPlayer lehnte jeden `data:`-Master ab („Unexpected URI format“):
       `DataSchemeDataSource` dekodiert die URI und trennt dann an `,`, die
       kodierten Kommas der Playlist zerlegen sie. Android bekommt den
       Master jetzt base64-kodiert (`hlsMasterDataUri(master, "base64")`).
       Das betrifft auch das generierte HLS beim Streamen (#116), das auf
       Android damit bisher nie lief und auf den Fallback fiel.
    3. Der Knopf „Aktive Downloads“ war nicht erreichbar (schon auf `main`):
       der eigene Tab-Header ignorierte `headerLeft`/`headerRight`.
       `AppHeader` hat dafür jetzt `leading`/`trailing`.
- **iOS-Simulator (iPhone 18 Pro, Release-Build, angemeldet):** Offline
  simuliert über eine temporäre Flag-Datei, die `fetch` blockiert und jeden
  Versuch protokolliert (nicht committet).
  - Sheet über das Video-Menü (auch im Watch-View), 720p-Download (85 MB)
    in wenigen Sekunden; der Download-Tab zeigt Videos mit Größe.
  - Offline-Wiedergabe über `LocalMediaServer.registerFile` läuft, auch nach
    einer Neuinstallation (neuer Daten-Container, die gespeicherten Pfade
    sind relativ). Seek per Seekbar bis 8:45 spielt weiter. Online kommen
    Aufrufe und Kanalbild über `getInfo` dazu, die Quelle bleibt die Datei.
  - 1080p-Download (292 MB) nach 115 MB per App-Kill abgebrochen: beim
    nächsten Start lief er von selbst ab 115 MB weiter und war nach 6 s
    fertig; die Datei spielt offline bis 9:56 von 10:34.
  - Dabei gefundene und behobene Fehler (Fortsetzung der Android-Liste):
    - Beim Abspielen eines Downloads ohne Netz liefen weiter Anfragen:
      SponsorBlock (`skipSegments`), das Kanalbild (`browse` über
      `useChannelDetails`) und alle 30 s der signierte `/player`-Aufruf der
      Watch-History (`TVHTML5`). Alle drei setzen jetzt aus, solange die App
      offline ist; Kanal und SponsorBlock laden nach dem Reconnect.
      History-Meldungen ohne Netz entfallen (Puffern bleibt Stufe 2).
      Danach: 80 s Offline-Wiedergabe ohne einen einzigen Netzversuch.
      Übrig bleibt nur der App-weite `iframe_api`-Retry von
      `Innertube.create`, wenn die App offline startet.
    - Untertitel fehlten offline im eigenen Overlay: es lädt Spuren nur als
      JSON von YouTube, `offlineVideoInfo` setzte keine Spurliste. Jetzt
      baut `offlineSubtitleTrackList` die Liste aus dem Manifest mit
      `file://`-URLs, `useSubtitleCues` liest sie von der Platte und
      `parseWebVttSubtitles` wandelt WebVTT in Cues (inklusive der rollenden
      ASR-Spuren). Wirkt auch für bestehende Downloads; neue Downloads
      merken sich zusätzlich `autoGenerated`. Geprüft: manuelle Spur
      („(EPIC MUSIC)“ bei 4:15) und ASR-Spur („[music]“).
    - Das Offline-Banner blieb stehen und verdeckte die obere Player-Leiste
      (Untertitel, Einstellungen). Solange der Player aufgeklappt ist,
      blendet `setOfflineNoticeCovered` das Banner aus bzw. hält es zurück;
      beim Einklappen oder Schließen kommt es wieder, wenn die App noch
      offline ist. Ein vom Nutzer weggetipptes Banner bleibt weg, andere
      Hinweise bleiben unberührt. Geprüft: Banner im Download-Tab
      verschwindet beim Öffnen des Downloads und kommt beim Einklappen
      zurück; weggetippt bleibt es nach erneutem Auf- und Zuklappen weg;
      fällt das Netz bei offenem Player weg, erscheint es nicht.
- Offen außerdem: physisches iPhone, PiP und Hintergrund-Audio,
  AV1-Download auf einem Gerät mit Hardware-Decoder.
