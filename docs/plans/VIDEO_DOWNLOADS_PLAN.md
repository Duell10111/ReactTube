# Plan: Video-Downloads für Phone und Tablet

Stand: 11.12.2026. Status: Planung. Phase 0 (Spike) ist auf dem Mac
abgeschlossen, Ergebnisse in §3.1; Gerätetests stehen noch aus.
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
  (z. B. 360p / 720p / 1080p, jeweils mit geschätzter Größe); die Auswahl kann
  als Standard gespeichert werden.
- Laufende Downloads zeigen Fortschritt, lassen sich pausieren, fortsetzen und
  abbrechen und überleben einen App-Neustart.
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
nach 48 h Offline-Zeit, Download auf TV-Geräten.

## 2. Befunde im aktuellen Code

| Bereich                    | Aktuelles Verhalten                                                                                                                                                                                                                                                       | Konsequenz                                                                                                                                 |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Download-Knopf am Video    | `PhoneWatchView.tsx` (Zeile ~320) ruft `download(YTVideoInfo.id)` ohne Typ auf. `useDownloadProcessor.download` hat zwar `type: "audio" \| "video"`, lädt aber in beiden Fällen nur Audio (`resolveDownloadSource` mit Profil `audio-download`, `downloadResolvedAudio`). | Der Knopf am Video speichert heute **nur die Tonspur**. Für Nutzer ist das ein verdeckter Fehler, der mit diesem Plan behoben wird.        |
| Ablage                     | `documents/downloads/videos/<id>/audio.mp4` und `cover.jpg`; `DownloadObject` kennt schon `type: "video"` und einen Pfad `video.mp4`.                                                                                                                                     | Die Verzeichnisstruktur lässt sich pro Video erweitern; der Rest des Prozessors ist auf eine Mediendatei ausgelegt.                        |
| Schema                     | `src/downloader/schema.ts`, Tabelle `video`: `fileUrl`, `coverUrl`, `duration`, `author`, `album`, `loudnessDb`. Kein Feld für Art, Qualität, Größe, Kanal-ID, Zeitpunkt oder Untertitel.                                                                                 | Neue Migration (`0004`) nötig.                                                                                                             |
| Laufende Downloads         | Nur im Speicher (`downloadRefs` als `useRef`), `createDownloadResumable` aus `expo-file-system/legacy` ohne gespeicherten Resume-Zustand. Fortschritt per `DeviceEventEmitter`.                                                                                           | Bei Videos (hunderte MB) gehen Abbruch, App-Wechsel und Neustart verloren. Eine persistente Warteschlange ist Voraussetzung.               |
| Validierung                | `isUsableDownloadedVideo` prüft nur auf `ftyp`; `assertSuccessfulDownload` erwartet `audio/*` oder Binär-MIME.                                                                                                                                                            | Muss um `video/*` und um die Größe pro Datei erweitert werden.                                                                             |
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

- Downloads immer in `Range`-Stücken (Phase 2). Das betrifft vermutlich auch
  die **heutigen Musik-Downloads**: `useDownloadProcessor` lädt mit einer
  einzigen `createDownloadResumable`-Anfrage. Ein eigener kleiner Fix lohnt
  sich, unabhängig von Video-Downloads (erst in der App messen).
- `media-server` um eine dateibasierte Route erweitern (Phase 3); Android
  getrennt prüfen.
- Media-Playlists beim Download speichern, nicht beim Abspielen erzeugen.
- `toHLS` liefert zu itag 140 zusätzlich eine Rendition „Stable Volume“ (DRC)
  mit derselben itag, aber einem anderen Stream. Beim Download diese
  Rendition weglassen oder ihre Datei getrennt laden; sie darf nicht auf
  `audio.m4a` zeigen.

Offen bleibt: Test in der App auf iOS-Simulator und iPhone (Release),
Hintergrund/PiP, Untertitel-Rendition, Android-Emulator.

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
  - `chooseDownloadFormats(info, qualityHeight)` → Video- + Audio-Format,
    Fallback auf itag 18.
  - `estimateDownloadSize(formats)` für das Qualitäts-Sheet.
  - `buildOfflineHls(playlists, baseUrl, subtitles)` → Master-Text und
    Media-Playlists, deren Segmente auf den lokalen Server zeigen; ohne
    DRC-Rendition.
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
- iOS: `sessionType: BACKGROUND` für die Medien-Downloads, damit sie im
  Hintergrund weiterlaufen. Android: Foreground-Service-Benachrichtigung
  prüfen (Phase 0); falls `expo-file-system` keinen anbietet, läuft der
  Download nur im Vordergrund und das wird in der UI gesagt.
- Abgelaufene Stream-URL (HTTP 403 nach ~6 h): Job erneut auflösen und mit
  Byte-Offset fortsetzen, statt neu zu beginnen.
- Untertitel (Originalsprache + Gerätesprache, **keine** `tlang`-Spuren wegen
  des 429-Problems) und SponsorBlock-Segmente mitspeichern.
- Optional: nur über WLAN laden (Einstellung, siehe Phase 4).

### Phase 3 – Wiedergabe

- `modules/media-server`: dateibasierte Route (`registerFile`) mit `Range`
  über `FileHandle`; Downloads beim Abspielen unter einem eigenen Präfix
  registrieren und danach wieder freigeben.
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
  Stufe und „Auswahl merken“. Accessibility-Hinweis aus
  `gorhom-sheet-accessibility` beachten.
- Download-Tab (`DownloadScreen.tsx`): Segmente „Videos“ / „Musik“, Sortierung
  nach `downloadedAt`, Gesamtgröße und freier Speicher oben, Mehrfachauswahl
  zum Löschen. `DownloadListItem` öffnet je nach `kind` Video- oder
  Musik-Player.
- `ActiveDownloadScreen`: Pause, Fortsetzen, Abbrechen, Fehlergrund,
  „Erneut versuchen“.
- Einstellungen: Standardqualität, „Nur über WLAN“, „Alle Downloads löschen“.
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

Ein sinnvoller erster PR nach Phase 0: **Hotfix für den Video-Knopf**, der
bis zur Fertigstellung entweder ausgeblendet wird oder ehrlich „Audio
herunterladen“ heißt.

## 7. Risiken

| Risiko                                              | Gegenmaßnahme                                                                       |
| --------------------------------------------------- | ----------------------------------------------------------------------------------- |
| AVPlayer akzeptiert `file://`-Segmente nicht        | Bestätigt (§3.1); Segmente über `media-server` auf `127.0.0.1`                      |
| ExoPlayer akzeptiert `file://`-Segmente nicht       | Auf dem Emulator prüfen; sonst lokale DASH-MPD                                      |
| YouTube drosselt vollständige Downloads             | Bestätigt (§3.1); `Range`-Stücke zu 10 MB mit `VISIONOS`                            |
| Stream-URLs laufen während langer Downloads ab      | Neu auflösen und mit Offset fortsetzen                                              |
| Bot-Check / PoToken verhindert das Auflösen         | Gleiche Diagnose wie bei Wiedergabefehlern; Job bleibt `failed` mit Grund und Retry |
| Speicher läuft voll                                 | Freien Speicher vor dem Start mit `estimateDownloadSize` vergleichen                |
| Migration auf bestehenden Installationen            | Additive Spalten mit Default, Recovery-Pfad testen                                  |
| iOS-Hintergrund-Downloads werden vom System beendet | Resume-Daten persistent; beim Start automatisch fortsetzen                          |

## 8. Offene Entscheidungen

1. **Standardqualität:** Vorschlag 720p (gute Balance aus Größe und Bild).
2. **AV1 für 1440p/2160p:** Vorschlag nein in Stufe 1; Phone-Decoder sind
   uneinheitlich, und ein heruntergeladenes Video muss sicher abspielen.
3. **Mehrere Audiospuren (Synchronisation):** Vorschlag nur die
   Originalsprache bzw. die bevorzugte Sprache; weitere Spuren später.
4. **Signierte Wiedergabe:** Downloads ohne Konto auflösen (`skipAuth` wie bei
   Audio), damit sie nicht an die Sitzung gebunden sind. Mitgliedervideos sind
   dann nicht ladbar; das ist akzeptabel.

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
