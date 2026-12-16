# Plan: Spotify- und Amazon-Music-Playlists in YouTube Music importieren

Stand: 16.12.2026. Status: Phasen 1–4 umgesetzt (Branch `feat/music-playlist-import`), Phase 5 offen. Details und Abweichungen in Abschnitt 10.

## 1. Ziel

In der Musik-Sektion soll man eine Playlist aus Spotify oder Amazon Music übernehmen können. Die App liest die Titelliste aus, sucht zu jedem Titel den passenden Eintrag bei YouTube Music, zeigt das Ergebnis zur Prüfung an und speichert es als Playlist:

- **bei YouTube Music** im angemeldeten Konto (privat), oder
- **lokal auf dem Gerät** (`LC-`-Playlist). Das geht auch ohne Anmeldung.

Später soll man eine importierte Playlist **manuell aktualisieren** können, wenn sich die Quelle geändert hat (Abschnitt 5). Nicht Teil des Ziels: automatische Synchronisation im Hintergrund, Import von Likes, Alben oder gefolgten Künstlern, Export in die Gegenrichtung.

## 2. Rechercheergebnisse

### 2.1 Spotify

| Weg                                                            | Befund                                                                                                                                                                                                                                                                                                                                                                                                                                                | Eignung                                                                   |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Offizielle Web API (OAuth PKCE)                                | Seit Februar 2026 gilt für Apps im Development Mode: Der App-Inhaber braucht Premium, eine App hat höchstens **5 Nutzer**, und `GET /playlists/{id}/items` liefert Titel **nur für Playlists, die dem Nutzer gehören oder bei denen er mitarbeitet**. Bei fremden Playlists kommen nur Metadaten. Extended Quota gibt es praktisch nur für große Organisationen. Für eine verteilte Open-Source-App mit einer gemeinsamen Client-ID scheidet das aus. | Nur als optionaler „eigene Client-ID“-Modus für Fortgeschrittene          |
| Öffentliche Embed-Seite `open.spotify.com/embed/playlist/{id}` | Ohne Anmeldung abrufbar. Das eingebettete `__NEXT_DATA__`-JSON enthält `entity.name` und `entity.trackList[]` mit `title`, `subtitle` (Künstler), `duration` (ms), `uri`, `isExplicit`. Am 10.12.2026 getestet: **höchstens 100 Titel** (größere Playlists werden abgeschnitten), kein ISRC, kein Album. Inoffiziell: kann jederzeit brechen, rechtlich eine Grauzone.                                                                                | Gut für den Schnellweg „Link einfügen“, mit klarem Hinweis bei 100 Titeln |
| CSV-Export (Exportify, TuneMyMusic, Soundiiz)                  | Der Export läuft beim jeweiligen Dienst, die App liest nur die Datei. Keine Größengrenze, oft mit ISRC/Album/Dauer. Spaltennamen unterscheiden sich je nach Tool.                                                                                                                                                                                                                                                                                     | Robuster Weg für große Playlists                                          |

### 2.2 Amazon Music

| Weg                                          | Befund                                                                                                                                                                | Eignung                                                                                                              |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Amazon Music Web API (v1/v2)                 | Laut Dokumentation in einer **geschlossenen Beta**, nur für bereits freigeschaltete Entwickler (Login with Amazon, Scope `music::library`). Kein öffentlicher Zugang. | Nicht nutzbar                                                                                                        |
| Share-Link `music.amazon.com/playlists/{id}` | Am 10.12.2026 getestet: Die Antwort ist eine ca. 11 KB große JavaScript-Hülle ohne Titeldaten und ohne `og:`-Metadaten. Die Titel lädt erst die Web-App nach.         | Nur über eine versteckte WebView, die die Seite rendert und den DOM ausliest. Fragil, daher experimentell und später |
| CSV-Export (TuneMyMusic, Soundiiz)           | Beide können Amazon-Music-Playlists als Datei exportieren.                                                                                                            | **Primärer Weg** für Amazon                                                                                          |
| Text einfügen                                | Allgemeiner Fallback: eine Zeile pro Titel, z. B. `Künstler - Titel`.                                                                                                 | Immer verfügbar                                                                                                      |

### 2.3 Was es im Code schon gibt

- **YouTube-Music-Suche:** `youtube.music.search(query, {type: "song" | "video"})` wird schon von Siri genutzt (`src/siri/resolveSiriRequest.ts`). `src/siri/rankSiriSearchResults.ts` bewertet Treffer nach Titel und Künstler. Das ist eine gute Grundlage für ein allgemeines Matching.
- **Playlist erstellen:** `useYTServerPlaylistManager.createPlaylist(name, videoIds)` ruft `createPlaylistServiceEndpoint` mit dem TV-Client auf (`privacyStatus: "PRIVATE"`). Es **gibt aber keine Playlist-ID zurück**. Für den Import muss sich das ändern, damit man weitere Titel anhängen und die neue Playlist öffnen kann.
- **Titel hinzufügen:** `saveVideoToPlaylist` → `youtube.playlist.addVideos(id, ids, "TV")`.
- **Lokale Playlists:** `useLocalPlaylistManager.createPlaylist` legt `LC-`-Playlists an. Dabei werden fehlende Metadaten über `youtube.music.getInfo()` geholt; bei 100+ Titeln ist das langsam und kann teilweise fehlschlagen (siehe `LOCAL_PLAYLIST_HANDLING_PLAN.md`). Der Import kennt die Metadaten aber schon aus dem Suchergebnis und sollte sie direkt mitgeben.
- **Zwischenablage:** `expo-clipboard` ist installiert. Eine Dateiauswahl (`expo-document-picker`) und eine Share-Extension fehlen noch.

## 3. Architektur

```
Quelle (Link / CSV / Text)
   └─► Parser-Adapter ──► ImportedPlaylist { name, source, tracks: ImportedTrack[] }
                                  └─► Matcher (YouTube-Music-Suche + Scoring)
                                          └─► MatchResult[] (sicher / unsicher / nicht gefunden)
                                                  └─► Prüfansicht (Nutzer korrigiert)
                                                          └─► Speichern (YouTube Music | lokal)
```

### 3.1 Datenmodell (`src/musicImport/types.ts`)

```ts
type ImportSource = "spotify" | "amazon" | "csv" | "text";

interface ImportedTrack {
  title: string;
  artists: string[];
  album?: string;
  durationMs?: number;
  isrc?: string;
  explicit?: boolean;
  sourceUri?: string; // e.g. spotify:track:…
}

interface ImportedPlaylist {
  name: string;
  source: ImportSource;
  tracks: ImportedTrack[];
  truncated?: boolean; // true when the source capped the list (Spotify embed: 100)
}

type MatchConfidence = "high" | "low" | "none";

interface TrackMatch {
  track: ImportedTrack;
  confidence: MatchConfidence;
  selected?: MusicCandidate; // videoId, title, artists, durationMs, thumbnail
  alternatives: MusicCandidate[];
  excluded: boolean;
}
```

### 3.2 Parser-Adapter (reine Funktionen, gut testbar)

Unter `src/musicImport/sources/`:

- `parseSourceInput(text)`: erkennt Spotify-Links (`open.spotify.com/playlist/{id}`, `spotify:playlist:{id}`, mit `?si=…` und Locale-Präfix wie `/intl-de/`), Amazon-Links (`music.amazon.*/playlists/{id}`, `/user-playlists/{id}`) und sonst Freitext.
- `spotifyEmbed.ts`: `fetch` der Embed-URL, `__NEXT_DATA__` herausziehen und `trackList` auf `ImportedTrack` abbilden (`subtitle` an `,` aufteilen). Bei genau 100 Titeln `truncated` setzen und auf CSV hinweisen. Fehlertypen: nicht gefunden, privat, Format geändert. Der Parser bekommt das HTML übergeben; das Abrufen passiert separat, damit der Parser ohne Netz testbar ist.
- `csv.ts`: kleiner CSV-Parser (Anführungszeichen, `,`/`;`, BOM) mit **Spaltenerkennung über Synonyme** statt fester Exportformate, z. B. Titel: `Track Name`, `Track name`, `Title`, `Song`; Künstler: `Artist Name(s)`, `Artist name`, `Artist`; dazu `Album`, `Duration (ms)`, `ISRC`, `Playlist name`. Vor der Umsetzung echte Beispieldateien von Exportify, TuneMyMusic und Soundiiz als Test-Fixtures sammeln.
- `plainText.ts`: eine Zeile pro Titel, erkennt `Künstler - Titel`, `Titel – Künstler` (Gedankenstrich), `Titel by Künstler`; Nummerierungen am Zeilenanfang entfernen.
- `amazonWebView.ts` (Phase 4, experimentell): versteckte `react-native-webview` lädt die Share-Seite, ein injiziertes Skript wartet auf die Titelzeilen und gibt Titel/Künstler/Dauer per `postMessage` zurück; mit Timeout. Nur nach einer Machbarkeitsprüfung auf echten Geräten.

### 3.3 Matching (`src/musicImport/matchTracks.ts`)

1. **Normalisieren:** Kleinschreibung, Unicode-NFKD, Akzente entfernen; Zusätze wie `(feat. …)`, `- Remastered 2011`, `(Radio Edit)`, `[Explicit]` abtrennen und separat merken. Live/Remix/Acoustic dürfen nur passen, wenn die Quelle sie auch hat.
2. **Suchen:** `music.search("<titel> <hauptkünstler>", {type: "song"})`; wenn nichts sicher passt, `type: "video"` als Fallback, so wie bei Siri. Hat ein Titel eine ISRC, zuerst danach suchen. YouTube Music findet ISRCs oft, das muss aber im Spike geprüft werden.
3. **Scoring:** Ähnlichkeit von Titel und Künstler (Tokens, Jaro-Winkler o. ä.), Abweichung der Dauer (±3 s bringt einen Bonus, über 15 s ein starker Abzug), Explicit-Übereinstimmung. Gemeinsame Logik mit `rankSiriSearchResults` nach `src/utils/music/trackMatching.ts` verschieben, damit Siri und Import dieselbe Bewertung nutzen.
4. **Einstufung:** `high` ab einem festgelegten Schwellwert, sonst `low` mit den besten 3 als Alternativen, ohne Treffer `none`.
5. **Ablauf:** 2–3 Anfragen gleichzeitig, kurze Pause dazwischen, abbrechbar (`AbortController`), Fortschritt pro Titel. Bei Bot-Check- oder 429-Antworten das Tempo drosseln und am Ende einen „Erneut versuchen“-Weg anbieten, statt alles abzubrechen. Ergebnisse pro Sitzung nach normalisiertem Schlüssel cachen (doppelte Titel in einer Playlist).

### 3.4 Speichern (`src/musicImport/saveImportedPlaylist.ts`)

- **Ziel YouTube Music** (nur mit nutzbarer Sitzung):
  - `createPlaylist` erweitern, sodass es die neue Playlist-ID aus der Antwort zurückgibt (`playlistId` im Response prüfen; sonst als Fallback die Bibliothek neu laden und nach Name und Zeitpunkt suchen).
  - Mit den ersten N Titeln erstellen, den Rest in Blöcken über `addVideos` anhängen. Die sichere Blockgröße für den TV-Client (Startwert 50) und das Limit von 5.000 Einträgen pro Playlist im Spike prüfen.
  - Schlägt ein Block fehl, bleibt die Playlist erhalten. Der Nutzer sieht, wie viele Titel gespeichert sind, und kann den Rest erneut versuchen. Kein stilles Zurückrollen.
  - Danach `notifyPlaylistChanged` aufrufen, damit Musikbibliothek und Playlist-Ansichten aktualisieren.
- **Ziel lokal:** `LC-`-Playlist anlegen und die schon bekannten Metadaten (Titel, Künstler, Dauer, Thumbnail) aus den Treffern direkt speichern, damit nicht für jeden Titel `getInfo()` nötig ist. Dafür braucht `useLocalPlaylistManager` bzw. `DBData` eine Variante, die Metadaten annimmt.
- Gewählt wird das Ziel über den gemeinsamen Playlist-Vertrag aus `LOCAL_PLAYLIST_HANDLING_PLAN.md` (explizites Speicherziel, kein automatischer Wechsel bei Fehlern).

### 3.5 Hook und Zustand

`src/hooks/music/usePlaylistImport.ts` steuert den Ablauf als Zustandsmaschine: `idle → loadingSource → matching → review → saving → done | error`. Bildschirme zeigen nur an; Logik bleibt in Hook und `src/musicImport/`.

## 4. UI und Plattformen

| Oberfläche     | Umfang                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Telefon/Tablet | Einstieg „Playlist importieren“ in `MusicLibraryScreen` (Kopfzeile oder Aktionsblatt). Neuer Screen `MusicPlaylistImportScreen` mit Schritten: **Quelle** (Link einfügen mit Zwischenablage-Vorschlag, CSV-Datei wählen, Text einfügen) → **Abgleich** (Fortschritt, Abbrechen) → **Prüfen** (Filter „Unsicher“/„Nicht gefunden“, pro Zeile Treffer vorhören, Alternative wählen, manuell suchen, ausschließen) → **Speichern** (Name, Ziel YouTube Music/lokal). |
| TV             | Zunächst nicht. Text- und Dateieingabe sind per Fernbedienung unpraktisch. Später möglich: Import am Telefon starten, Ergebnis landet als YouTube-Playlist ohnehin im Konto und erscheint auf dem TV.                                                                                                                                                                                                                                                             |
| Watch          | Nicht betroffen. Importierte YouTube-/lokale Playlists erscheinen über die bestehende Synchronisation.                                                                                                                                                                                                                                                                                                                                                            |
| Später         | Share-Ziel (aus der Spotify-/Amazon-App „Teilen → ReactTube“) und Deep-Link. Braucht native Konfiguration (Share-Extension bzw. Intent-Filter über ein Config-Plugin), daher eigene Phase.                                                                                                                                                                                                                                                                        |

Lokalisierung: alle neuen Texte unter `musicImport.*` in `src/localization/en.ts` und `de.ts` (Schritte, Fehler, Hinweis bei 100 Titeln, Zusammenfassung mit Interpolation, z. B. `{{matched}} von {{total}} Titeln gefunden`, Accessibility-Labels). Titel und Künstler aus den Quellen nicht übersetzen.

## 5. Nachträglicher manueller Sync

### 5.1 Was die Quellen dafür hergeben

| Quelle                               | Erneut abrufbar?                                             | Stabile Titel-ID                                  | Änderung erkennbar ohne vollen Abruf?                                                                                                                               |
| ------------------------------------ | ------------------------------------------------------------ | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Spotify-Link (Embed)                 | Ja, ohne Login über dieselbe URL                             | `spotify:track:…` (`uri`), dazu `uid` pro Eintrag | Nein. Das Embed-JSON enthält keine `snapshot_id` (am 10.12.2026 geprüft); die App muss die Liste neu laden und einen eigenen Hash vergleichen. Höchstens 100 Titel. |
| Spotify (eigene Client-ID, optional) | Ja                                                           | `spotify:track:…`                                 | Ja, über `snapshot_id` der Playlist; nur für eigene oder gemeinsame Playlists.                                                                                      |
| CSV (Amazon, Spotify)                | Nein, der Nutzer muss eine neue Datei exportieren und wählen | Nur wenn das Tool ISRC oder Track-URI mitliefert  | Nein                                                                                                                                                                |
| Amazon-WebView (Phase 4)             | Ja, falls der Spike funktioniert                             | Amazon-ASIN, wenn im DOM vorhanden                | Nein                                                                                                                                                                |
| Text                                 | Nein, neu einfügen                                           | Keine                                             | Nein                                                                                                                                                                |

Ein Sync ist also für **Spotify-Links nahezu mit einem Tippen** möglich. Für Amazon und CSV heißt „Sync“: neue Datei wählen, die App gleicht sie mit dem letzten Stand ab und übernimmt nur die Unterschiede. Das ist trotzdem viel besser als ein kompletter Neuimport, weil bekannte Zuordnungen und manuelle Korrekturen erhalten bleiben.

### 5.2 Gespeicherte Verknüpfung

Beim ersten Import merkt sich die App, woher die Playlist stammt. Neue Tabellen im Drizzle-Schema (`src/downloader/schema.ts`, neue Migration unter `src/downloader/drizzle/`):

```ts
// One row per imported playlist that can be synced again.
playlistImportLinks: {
  id: text primaryKey,
  targetPlaylistId: text,        // YouTube playlist id or LC-… id
  targetKind: "youtube" | "local",
  accountId: text | null,        // YouTube target only; sync is blocked for other accounts
  source: "spotify" | "amazon" | "csv" | "text",
  sourceRef: text | null,        // Spotify playlist id, Amazon playlist id; null for files
  sourceName: text,
  syncMode: "addOnly" | "mirror",
  lastSyncedAt: integer,
  lastSourceHash: text,          // hash over the ordered source keys
}

// The source snapshot of the last sync, plus how each entry was resolved.
playlistImportEntries: {
  linkId: text,
  position: integer,
  sourceKey: text,               // spotify:track:…, isrc:…, or norm:<artist>|<title>
  occurrence: integer,           // distinguishes duplicates of the same sourceKey
  title, artists, durationMs,    // to show the diff without fetching again
  videoId: text | null,
  status: "matched" | "manual" | "excluded" | "unmatched",
}
```

- `sourceKey` wird in dieser Reihenfolge gebildet: Track-URI/ASIN → ISRC → normalisierter `Künstler|Titel` (gleiche Normalisierung wie beim Matching). So funktioniert der Abgleich auch bei CSVs ohne IDs, nur weniger genau.
- `manual` und `excluded` sind Entscheidungen des Nutzers. Ein Sync fragt dafür nicht noch einmal nach.
- Die Tabellen gibt es nur auf Telefon/Tablet. Die TV-Datenbank ist heute ein Platzhalter (`DownloadDatabaseOperations.tv.tsx`); der Sync startet dort ohnehin nicht.

### 5.3 Abgleich als Dreiwege-Vergleich

Beim Sync gibt es drei Stände:

1. **Basis:** der zuletzt synchronisierte Quellstand (`playlistImportEntries`).
2. **Quelle neu:** die frisch geladene Spotify-Liste oder die neue Datei.
3. **Ziel aktuell:** die Playlist, wie sie jetzt bei YouTube Music bzw. lokal aussieht. Der Nutzer kann sie inzwischen selbst geändert haben.

Aus Basis gegen Quelle neu ergibt sich die Änderung an der Quelle (Vergleich als Multimenge über `sourceKey` + `occurrence`):

| Fall                                               | Verhalten                                                                                                                                                                                   |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Neu in der Quelle                                  | Nur diese Titel durch das Matching schicken, in der Prüfansicht zeigen, dann anhängen.                                                                                                      |
| Aus der Quelle entfernt                            | `addOnly` (Standard): nichts tun, nur anzeigen. `mirror`: zum Entfernen vorschlagen, aber nur, wenn das Video noch im Ziel ist **und** nicht von einem anderen Quelleintrag gebraucht wird. |
| In der Quelle verschoben                           | Zunächst ignorieren (siehe 5.5).                                                                                                                                                            |
| Im Ziel vom Nutzer gelöscht, in der Quelle noch da | Nicht wieder hinzufügen. Der Eintrag wird als `excluded` gemerkt. In der Prüfansicht kann der Nutzer das zurücknehmen.                                                                      |
| Im Ziel vom Nutzer ergänzt (kein Quelleintrag)     | Nie anfassen, auch nicht im `mirror`-Modus.                                                                                                                                                 |
| Basis war gekürzt (Spotify-Embed mit 100 Titeln)   | Für Positionen ab 100 keine Entfernungen ableiten, da die App den Rest nie gesehen hat.                                                                                                     |

Die Logik kommt als reine Funktion nach `src/musicImport/diffPlaylistSync.ts` (Eingabe: Basis, Quelle neu, Video-IDs im Ziel; Ausgabe: `toAdd`, `toRemove`, `unchanged`, `skippedByUser`). Damit ist sie ohne Netz vollständig testbar.

### 5.4 Ablauf in der App

1. In der Detailansicht einer importierten Playlist (`MusicPlaylistScreen` bzw. `useMusicPlaylistDetails`) erscheint „Mit Spotify abgleichen“ bzw. „Mit neuer Datei abgleichen“ und ein Hinweis wie „Zuletzt abgeglichen am …“.
2. Spotify-Link: Quelle neu laden. Ist der Hash gleich, „Keine Änderungen“ melden und fertig. CSV/Amazon/Text: Datei wählen bzw. Text einfügen. Weicht der Playlist-Name in der Datei deutlich ab, nachfragen, ob es die richtige Datei ist.
3. Zielstand laden (YouTube-Playlist vollständig mit Fortsetzungen, oder lokal aus SQLite).
4. Prüfansicht der Änderungen: „N neu“, „M entfernt“, „vom Nutzer übersprungen“. Neue Titel gehen durch dieselbe Trefferprüfung wie beim Import.
5. Anwenden: hinzufügen über `addVideos` in Blöcken, entfernen über den vorhandenen `ACTION_REMOVE_VIDEO_BY_VIDEO_ID`-Weg. Danach Basis und Hash aktualisieren, aber erst, wenn alle Schritte geklappt haben. Bei einem Teilfehler bleibt die alte Basis plus eine Liste der bereits angewendeten Schritte, damit ein erneuter Versuch nichts doppelt hinzufügt.

`usePlaylistImport` aus 3.5 bekommt dafür einen zweiten Einstieg `startSync(linkId)`; die Zustände `matching → review → saving` werden wiederverwendet.

### 5.5 Grenzen und Fallstricke

- **Duplikate beim Entfernen:** `ACTION_REMOVE_VIDEO_BY_VIDEO_ID` entfernt alle Vorkommen eines Videos. Kommt ein Video mehrfach vor, im `mirror`-Modus nur entfernen, wenn alle zugehörigen Quelleinträge weg sind; sonst überspringen und anzeigen.
- **Reihenfolge:** Umsortieren bei YouTube braucht `moveVideo` mit Set-Video-IDs, und das Laden über den TV-Client hat dabei schon Probleme gemacht (siehe Kommentar in `useYTServerPlaylistManager.removeVideoFromPlaylist`). Neue Titel werden daher angehängt; „Reihenfolge der Quelle übernehmen“ ist eine eigene spätere Option, lokal deutlich einfacher als bei YouTube.
- **Kontowechsel:** Eine YouTube-verknüpfte Playlist ist nur mit demselben Konto synchronisierbar (`accountId`). Wurde die Ziel-Playlist bei YouTube gelöscht, die Verknüpfung als verwaist anzeigen und „neu importieren“ oder „Verknüpfung entfernen“ anbieten.
- **Grenze von 100 Titeln bei Spotify:** Wächst eine Playlist über 100 Titel, sieht der Sync die neuen Titel am Ende nicht. Das wird klar angezeigt, mit Verweis auf CSV oder den Modus mit eigener Client-ID.
- **Geräte:** Die Verknüpfung liegt nur auf dem Gerät, auf dem importiert wurde. Ein Sync von einem zweiten Telefon wäre ein späterer Schritt (z. B. die Verknüpfung in der Playlist-Beschreibung bei YouTube ablegen); das ist bewusst nicht Teil dieses Plans.
- **Kein Hintergrund-Sync:** Alles passiert nur nach einem Tippen. Ein späterer, optionaler Hinweis „Quelle hat sich geändert“ würde beim Öffnen der Playlist nur den Spotify-Hash prüfen und nichts selbst ändern.

## 6. Phasen

1. **Spike (1–2 Tage):** echte CSV-Exporte sammeln; Embed-Parser gegen 3–4 öffentliche Playlists prüfen; Trefferquote der Suche mit und ohne ISRC an ca. 50 Titeln messen; Playlist-ID-Rückgabe und Blockgröße von `addVideos` mit dem TV-Client testen.
2. **MVP:** Text- und CSV-Parser, Spotify-Embed-Link, Matcher, Prüfansicht, Speichern bei YouTube Music und lokal; nur Telefon. **Schon hier die Verknüpfung aus 5.2 mitspeichern**, damit sich auch früh importierte Playlists später abgleichen lassen. Tests für Parser, Normalisierung, Scoring und Blockaufteilung.
3. **Feinschliff:** manuelle Suche pro Zeile, Wiederaufnahme nach Abbruch (Zwischenstand in AsyncStorage), Ranking mit Siri zusammenführen, Maestro-Flow mit Text-Import.
4. **Manueller Sync:** `diffPlaylistSync`, Sync-Einstieg in der Playlist-Detailansicht, Prüfansicht der Änderungen, Modi `addOnly` und `mirror`.
5. **Optional:** Amazon über WebView (nach Machbarkeitsprüfung), Share-Ziel und Deep-Links, Modus „eigene Spotify-Client-ID“ für eigene Playlists über 100 Titel.

## 7. Tests

- `test/music-import-parsers.test.mjs`: Link-Erkennung (Varianten von Spotify und Amazon), Embed-JSON-Fixture (gekürzt, ohne Vorschau-URLs), CSV-Fixtures je Tool, Freitext-Formate, BOM/Semikolon.
- `test/music-import-matching.test.mjs`: Normalisierung (feat., Remaster, Live), Scoring-Grenzfälle (gleicher Titel, anderer Künstler; Cover; Dauer weicht ab), Einstufung.
- `test/music-import-save.test.mjs`: Blockaufteilung, Fortsetzen nach teilweisem Fehler, Wahl des Speicherziels.
- `test/music-import-sync.test.mjs`: Dreiwege-Abgleich (neu, entfernt, vom Nutzer gelöscht, vom Nutzer ergänzt), Duplikate und `occurrence`, gekürzte Basis mit 100 Titeln, Bildung des `sourceKey` (URI → ISRC → normalisiert), Fortsetzen nach teilweise angewendetem Sync.
- Manuell: iPhone- und Android-Release-Build, Playlist mit 30 und mit 250 Titeln, abgemeldet (nur lokal möglich) und angemeldet.

## 8. Risiken und offene Fragen

- **Nutzungsbedingungen:** Das Auslesen der Spotify-Embed-Seite und der Amazon-Seite ist inoffiziell. Es muss jederzeit ausfallen dürfen, ohne dass der Import insgesamt unbrauchbar wird; CSV und Text bleiben als stabile Wege. Keine Spotify- oder Amazon-Logos oder Markenoptik verwenden, nur die Namen als Quellenangabe.
- **Formatänderungen:** Embed-JSON und CSV-Spalten können sich ändern. Erkennungsfehler sauber melden („Link konnte nicht gelesen werden – CSV verwenden“) und mit Fixtures absichern.
- **YouTube-Drosselung:** Viele Suchanfragen in kurzer Zeit können Bot-Checks auslösen (siehe Playback-Triage). Daher wenig Parallelität, Pausen und Wiederholen statt Abbruch.
- **Falsche Versionen:** Live, Remaster, Karaoke und Cover sind der häufigste Fehler. Darum gibt es die Prüfansicht mit Filter auf unsichere Treffer, und gespeichert wird nie ohne Bestätigung.
- **Offen:** Soll der Import standardmäßig bei YouTube Music oder lokal speichern, wenn eine Anmeldung besteht? Vorschlag: YouTube Music, weil das der Kern der Anfrage ist; lokal bleibt wählbar.
- **Offen:** Soll der Modus „eigene Spotify-Client-ID“ überhaupt angeboten werden? Er braucht Premium und ein eigenes Entwicklerkonto und taugt nur für eigene Playlists.
- **Offen:** Standardmodus beim Sync. Vorschlag: `addOnly`, weil dabei nie etwas gelöscht wird; `mirror` als ausdrückliche Einstellung pro Playlist.

## 9. Quellen

- Spotify: [February 2026 Migration Guide](https://developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide), [Changelog Februar 2026](https://developer.spotify.com/documentation/web-api/references/changes/february-2026), [Quota-Update Juli 2026](https://developer.spotify.com/blog/2026-07-23-web-api-quota-updates), [TechCrunch zu Premium-Pflicht und 5 Nutzern](https://techcrunch.com/2026/02/06/spotify-changes-developer-mode-api-to-require-premium-accounts-limits-test-users/)
- Amazon: [Amazon Music Web API Overview (closed beta)](https://developer.amazon.com/docs/music/API_web_overview.html), [Playlist API](https://developer.amazon.com/docs/music/API_web_playlist.html)
- CSV-Werkzeuge: [TuneMyMusic Amazon Music → Datei](https://www.tunemymusic.com/transfer/amazon-music-to-file), [Soundiiz CSV-Import](https://soundiiz.com/tutorial/import-excel-to-amazon-music)
- Eigene Tests am 10.12.2026: Spotify-Embed-Seite (`__NEXT_DATA__`, höchstens 100 Titel), Amazon-Share-Seite (JavaScript-Hülle ohne Daten).

## 10. Umsetzungsstand (16.12.2026)

### 10.1 Ergebnisse des Spikes

- **Spotify-Embed:** Struktur wie in 2.1 beschrieben bestätigt (`props.pageProps.state.data.entity.trackList`). Künstler im `subtitle` sind mit `,` plus geschütztem Leerzeichen getrennt. Eine nicht existierende Playlist liefert HTTP 200 mit `pageProps.status = 404`. Podcast-Folgen haben `entityType` ≠ `track` und werden übersprungen.
- **Trefferquote:** 50 Titel aus „Today’s Top Hits“ ergaben 50 × „sicher“ (ca. 0,3 s pro Titel, eine Anfrage pro Titel). Ein schwierigerer Textsatz mit 17 Zeilen (Remaster, Live, vertauschte Reihenfolge, deutsche Titel, ein erfundener Titel) ergab 15 sicher, „Take On Me“ ohne Künstler und der erfundene Titel als „unsicher“.
- **ISRC-Suche:** YouTube Music findet Titel über die ISRC **nicht** zuverlässig; die Suche nach einer ISRC liefert überwiegend fremde Titel. Die ISRC wird deshalb nur als `sourceKey` für den Sync genutzt, nicht für die Suche.
- **CSV-Fixtures:** Die Test-Fixtures unter `test/fixtures/music-import/` sind aus den dokumentierten Spaltenformaten von Exportify, TuneMyMusic und Soundiiz nachgebaut, nicht aus echten Exporten. Sobald echte Dateien vorliegen, sollten sie ergänzt werden.
- **Speichern bei YouTube Music (gemessen am 16.12.2026, angemeldetes Konto):** Der TV-Client kann keine Playlists anlegen: `playlist/create` antwortet mit HTTP 400 `FAILED_PRECONDITION`, auch ohne Videos, und der Speichern-Dialog des TV-Clients bietet keinen Eintrag „Neue Playlist“. Andere Clients lehnen das TV-Token ab (`INVALID_ARGUMENT`), nur `TV_EMBEDDED` nimmt es an. Die App legt Playlists deshalb mit `TV_EMBEDDED` an; das betrifft auch die bestehende Aktion „Neue Playlist“ im Playlist-Sheet. Die Antwort enthält `playlistId` (neue, kurze Form wie `PLxxxxxxxxxxx`), die Suche nach Namen bleibt nur als Rückfall. `addVideos` mit dem TV-Client funktioniert; 250 Titel in Blöcken zu 50 kamen vollständig, ohne Dubletten und in der richtigen Reihenfolge an (ca. 1 s pro Block). Ein Block mit 200 Videos beim Anlegen ging ebenfalls; die Blockgröße 50 bleibt als vorsichtiger Wert. Löschen geht ebenfalls nur über `TV_EMBEDDED` (`playlist/delete`).

### 10.2 Umgesetzt

- Reine Module unter `src/musicImport/` (Parser, Matching, Speichern, Sync-Diff, Quell-Schlüssel) mit Tests in `test/music-import-*.test.mjs`. Die Titel-/Künstler-Ähnlichkeit liegt in `src/utils/music/trackMatching.ts`; Siris Ranking nutzt sie mit.
- `usePlaylistImport` (Zustandsmaschine für Import und Sync), `MusicPlaylistImportScreen` und Komponenten unter `src/components/music/import/`. Einstieg über das Symbol in der Kopfzeile der Musikbibliothek und die Aktion im Leerzustand; Sync über den Hinweis in `MusicPlaylistScreen`.
- Lokale Playlists werden mit den bekannten Metadaten in einer synchronen Transaktion angelegt (`createLocalPlaylistWithTracks`), ohne `getInfo` pro Titel.
- Verknüpfung in `playlist_import_link`/`playlist_import_entry` (Migration `0004_music_playlist_import`), auch für Datei- und Textimporte.
- Wiederaufnahme: Zwischenstand in MMKV (`music-import`), statt AsyncStorage, weil die App MMKV bereits nutzt. Ein abgebrochener Speichervorgang setzt dieselbe YouTube-Playlist fort.
- Sync: Spotify mit einem Tippen; CSV/Text über neue Datei bzw. neuen Text. Modi `addOnly` (Standard) und `mirror` pro Playlist umschaltbar. Ein erneuter Versuch nach Teilfehler lädt den Zielstand neu und fügt nur fehlende Videos hinzu.

### 10.3 Entscheidungen zu den offenen Fragen

- Standardziel bei Anmeldung: **YouTube Music**; lokal bleibt wählbar. Ohne nutzbare TV-Sitzung nur lokal.
- Standardmodus beim Sync: **`addOnly`**.
- Modus „eigene Spotify-Client-ID“: **nicht angeboten** (siehe Phase 5).
- `accountId` ist die `pageId` des aktiven Brand-Kanals bzw. `primary`. Die App speichert keine stabile Konto-ID; ein Wechsel auf ein anderes Google-Konto wird daher nicht erkannt, solange es ebenfalls als `primary` erscheint. Die Ziel-Playlist ist dann meist nicht lesbar und wird als verwaist gemeldet.
- Amazon-Links werden erkannt und mit einem Hinweis auf den CSV-Export beantwortet.

### 10.4 Offen

- Phase 5: Amazon über WebView, Share-Ziel und Deep-Links, eigene Spotify-Client-ID.
- Maestro-Flow `maestro/phone/music-import.yaml` (Textimport, lokal speichern, Sync-Hinweis) am 16.12.2026 auf dem Android-Emulator (Pixel 10 Pro XL, Release-Build, nicht angemeldet) bestanden. Auf den angemeldeten iOS-Simulatoren nicht ausgeführt, weil `clearState` deren Anmeldung löschen würde.
- Manuell geprüft am 11.12.2026 (iPad-Simulator, Debug-Build): Textimport mit Prüfansicht (Alternativen, Ausschließen), lokales Speichern mit Metadaten und Reihenfolge, Sync mit neuer Liste im Modus `mirror` (entfernt und angehängt, Ansicht lädt neu), Spotify-Link mit 50 Titeln (50 sicher), Wiederaufnahme und Verwerfen eines Entwurfs. Der Button „Einfügen“ ließ sich dort nicht prüfen, weil `simctl pbcopy` die Simulator-Zwischenablage nicht füllte.
- Manuell geprüft am 16.12.2026 (iPad-Simulator, Debug-Build, angemeldet): Spotify-Link mit 50 Titeln (50 gefunden) bei YouTube Music gespeichert, Playlist geöffnet (Titel, Cover, Hinweis „Imported from Spotify“) und abgeglichen („No changes“). Die Test-Playlists wurden danach gelöscht.
- Android-Release-Build geprüft am 16.12.2026 (Pixel-10-Pro-XL-Emulator, API 37, nicht angemeldet): Spotify-Link über den Button „Einfügen“ übernommen, 50 von 50 gefunden, Alternativen und manuelle Suche aufgeklappt, einen Titel ausgeschlossen, 49 Titel lokal gespeichert (Cover, Metadaten, Reihenfolge), Abgleich „No changes“ ohne den ausgeschlossenen Titel erneut anzubieten, CSV über den System-Dateiauswahldialog gewählt (3 von 3 gefunden). Keine JS-Fehler im Logcat.
