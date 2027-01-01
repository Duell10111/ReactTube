# Roadmap: Funktionsgleichstand mit der YouTube-App

Stand: 11.12.2026. Status: Sammlung von Verbesserungsvorschlägen. Was schon in
Arbeit ist, steht in §0 und in der Spalte „Status“ in §6.

Grundlage ist eine Stichwortsuche im Code (`src/`), kein Test in der laufenden
App. Einzelne Punkte können deshalb teilweise schon existieren und sollten vor
der Umsetzung kurz in der App geprüft werden.

## 0. Stand der Umsetzung

Stand der Pull Requests und Branches am 11.12.2026:

| Thema                          | Stand                                                                                                                                                                                             |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AirPlay                        | PR #132 offen (`feat/airplay-support`): Musikplayer und Phone-Overlay-Player, Fallback auf Bildschirmspiegelung                                                                                   |
| Kommentare und Live-Chat       | PR #133 offen (`feat/social-comments-live-chat`): Sortierung, Antworten, Bewerten und Schreiben (Touch, angemeldet), Live-Chat lesen und senden; auf TV nur lesen; keine Replays                  |
| Video-Downloads                | Plan in PR #135; Hotfix PR #136 offen: Knopf am Video heißt „Audio herunterladen“ und meldet Start, Abschluss und Fehler; Spike: Segmente brauchen den lokalen Server, Downloads in 10-MB-Stücken |
| Anmeldung und Konto            | PR #131 offen (`feat/login-experience`): geführte Gerätecode-Anmeldung, „Anmeldeseite öffnen“ mit vorausgefülltem Code, Kontoansicht mit Kanalwechsel (Brand-Kanäle), Abmelden                    |
| Music-Warteschlange bearbeiten | Branch `feat/music-queue-editing` angelegt, noch ohne eigene Commits                                                                                                                              |
| Music-Playlist-Import          | Branch `feat/music-playlist-import` angelegt; enthält bisher nur die Bibliotheks-Fixes aus PR #129, noch keinen Import                                                                            |
| Mini-Player                    | Erledigt mit PR #115; `PHONE_VIDEO_MINI_PLAYER_PLAN.md` beschreibt noch den Planungsstand                                                                                                         |
| Verteilung                     | Teilweise erledigt: Release-Dateien inkl. Sideloading-Anleitung (#119), SideStore-Quelle (#122), Android-APKs für Phone und TV (#126)                                                             |

## Bereits vorhanden (zur Abgrenzung)

Mini-Player, Doppeltipp-Spulen, Wiedergabetempo und Qualität, Kapitel,
Untertitel, Bild-in-Bild auf iOS, Autoplay mit „Als Nächstes“, Shorts,
Kommentare lesen, YouTube Music mit synchronisierten Songtexten, SponsorBlock,
lokale Playlists, Verlauf mit Suche und Filter, Audio-Downloads mit
Watch-Übertragung, deutsche und englische Oberfläche.

## 1. Größte Lücken

| Funktion                                       | Stand im Code                                                                                                            | Anmerkung                                                                                                                                  |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Video-Downloads                                | Laut README nur Audio; der Knopf am Video lädt ebenfalls nur Audio                                                       | Eigener Plan: [`VIDEO_DOWNLOADS_PLAN.md`](VIDEO_DOWNLOADS_PLAN.md)                                                                         |
| AirPlay / Chromecast                           | AirPlay in PR #132; Chromecast: keine Treffer im Code                                                                    | AirPlay: [`AIRPLAY_SUPPORT_PLAN.md`](AIRPLAY_SUPPORT_PLAN.md). Chromecast für Android fehlt ganz und braucht einen eigenen Plan.           |
| Hintergrundwiedergabe / Bild-in-Bild (Android) | PiP nur auf iOS (`enterPictureInPictureOnLeave={Platform.OS === "ios"}` in `VideoPlayerPhone.tsx`, `PhoneWatchView.tsx`) | Android-Nutzer verlieren beim App-Wechsel das Video.                                                                                       |
| Live-Chat bei Livestreams                      | In PR #133 (Phone als Sheet, TV als Tab im Seitenpanel)                                                                  | Replays beendeter Streams fehlen (youtubei.js bietet keinen synchronisierten Replay).                                                      |
| Kommentare schreiben, liken, Antworten öffnen  | In PR #133: Antworten, Sortierung, Bewerten und Schreiben auf Touch-Geräten                                              | Auf TV bewusst nur Lesen, wie in YouTubes TV-App.                                                                                          |
| Benachrichtigungen                             | Keine Treffer                                                                                                            | Neue Videos abonnierter Kanäle per Hintergrundabruf und lokaler Benachrichtigung. Größter Aufwand, besonders unter iOS (Background Fetch). |

## 2. Feed und Personalisierung

- **„Kein Interesse“ / „Kanal nicht empfehlen“** im Video-Menü
  (`src/hooks/general/videoMenuModel.ts`, `useVideoMenuActions.ts`), damit der
  Home-Feed lernt. Keine Treffer im Code.
- **Verlauf verwalten:** einzelne Einträge entfernen, ganzen Verlauf löschen,
  Verlauf pausieren. Heute gibt es nur Suche und Filter.
- **Suchfilter für Videos:** Upload-Datum, Dauer, Typ (Video, Kanal, Playlist,
  Live), Sortierung. Umgesetzt in `SearchFilterBar.tsx`; YouTube bietet nur noch
  Relevanz und Beliebtheit als Sortierung an, nicht mehr das Upload-Datum.
- **Kanal-Tabs vervollständigen:** Community-Beiträge, Live, Podcasts, Shorts
  prüfen.
- **Mehrere Konten / Kontowechsel:** Wechsel zwischen Brand-Kanälen eines
  Kontos kommt mit PR #131; mehrere Google-Konten fehlen weiterhin.

## 3. Player-Komfort

- **Sleep-Timer**, vor allem für Musik und Podcasts.
- **Transkript** als Panel mit Sprung zur Textstelle.
- **Teilen mit Zeitstempel:** Teilen gibt es bisher nur bei Shorts
  (`PhoneShortPage.tsx`, `shortActionsModel.ts`).
- **Deep Links:** umgesetzt, siehe [`DEEP_LINKS.md`](../DEEP_LINKS.md):
  Android-Intent-Filter und Teilen-Ziel, unter iOS Share- und
  Safari-Erweiterung. Universal Links für `youtube.com` sind unter iOS nicht
  möglich, weil nur der Betreiber der Domain sie freigeben kann.
- **Untertitel-Darstellung** anpassen (Größe, Hintergrund).
- **Schleife** für ein einzelnes Video.
- Prüfen: **Vorschaubilder beim Spulen** (Storyboards). Code existiert, aktiv
  auf allen Oberflächen?

## 4. YouTube Music

- **Warteschlange bearbeiten:** umsortieren, „Als Nächstes spielen“,
  entfernen. Branch `feat/music-queue-editing` ist angelegt.
- **Playlist-Import:** [`MUSIC_PLAYLIST_IMPORT_PLAN.md`](MUSIC_PLAYLIST_IMPORT_PLAN.md);
  Branch `feat/music-playlist-import` ist angelegt.
- **Radio** aus Song oder Künstler überall anbieten.
- Gegen die offizielle App testen: nahtlose Übergänge und
  Lautstärke-Normalisierung (Loudness ist teilweise vorhanden).

## 5. Plattformen und Reife

- **Android TV** stabil bekommen; laut README experimentell, Gerätetests
  fehlen.
- **iPad-Layout:** im Querformat Video und Kommentare bzw. Empfehlungen
  nebeneinander.
- **Anmeldung auf dem Phone:** weiterhin Gerätecode, aber mit PR #131 geführt
  und mit „Anmeldeseite öffnen“ samt vorausgefülltem Code. Ein direkter
  Web-Login bleibt optional.
- **Verteilung:** Ohne Store-Build bleibt Sideloading die größte Einstiegshürde.
  Kein App-Feature, wirkt sich aber am stärksten auf den Eindruck aus.
  Release-Dateien, Sideloading-Anleitung, SideStore-Quelle und Android-APKs
  gibt es bereits (#119, #122, #126).

## 6. Empfohlene Reihenfolge

| #   | Thema                                  | Begründung                                                  | Status / Plan                                                                                                              |
| --- | -------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| 1   | AirPlay                                | Plan liegt fertig vor                                       | PR #132 offen; [`AIRPLAY_SUPPORT_PLAN.md`](AIRPLAY_SUPPORT_PLAN.md)                                                        |
| 2   | Video-Downloads                        | Download-Infrastruktur und lokales HLS sind schon da        | Plan [`VIDEO_DOWNLOADS_PLAN.md`](VIDEO_DOWNLOADS_PLAN.md); Hotfix PR #136 offen; Spike auf dem Mac erledigt (§3.1 im Plan) |
| 3   | „Kein Interesse“ und Verlauf verwalten | Kleiner Aufwand, große Wirkung auf den Feed                 | offen                                                                                                                      |
| 4   | Deep Links und Teilen                  | Macht ReactTube im Alltag zum Ersatz für die offizielle App | Deep Links umgesetzt; Teilen mit Zeitstempel offen                                                                         |
| 5   | Live-Chat und Kommentare schreiben     | Machbarkeit mit der Anmeldung vorher prüfen                 | PR #133 offen                                                                                                              |
| 6   | Benachrichtigungen                     | Größter Aufwand wegen Hintergrundabruf, besonders unter iOS | umgesetzt (Phone/Tablet, Abruf im Hintergrund ohne Server): [`NEW_VIDEO_NOTIFICATIONS.md`](../NEW_VIDEO_NOTIFICATIONS.md)  |

Die übrigen Punkte aus §2 bis §5 können zwischendurch als kleinere PRs
umgesetzt werden. Für jedes größere Thema einen eigenen Plan unter
`docs/plans/` anlegen und hier verlinken.
