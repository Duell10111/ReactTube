# Roadmap: Funktionsgleichstand mit der YouTube-App

Stand: 11.12.2026. Status: Sammlung von Verbesserungsvorschlägen; noch nichts
davon ist umgesetzt, sofern nicht anders vermerkt.

Grundlage ist eine Stichwortsuche im Code (`src/`), kein Test in der laufenden
App. Einzelne Punkte können deshalb teilweise schon existieren und sollten vor
der Umsetzung kurz in der App geprüft werden.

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
| AirPlay / Chromecast                           | Keine Treffer im Code                                                                                                    | AirPlay: [`AIRPLAY_SUPPORT_PLAN.md`](AIRPLAY_SUPPORT_PLAN.md). Chromecast für Android fehlt ganz und braucht einen eigenen Plan.           |
| Hintergrundwiedergabe / Bild-in-Bild (Android) | PiP nur auf iOS (`enterPictureInPictureOnLeave={Platform.OS === "ios"}` in `VideoPlayerPhone.tsx`, `PhoneWatchView.tsx`) | Android-Nutzer verlieren beim App-Wechsel das Video.                                                                                       |
| Live-Chat bei Livestreams                      | Keine Treffer; Livestreams werden erkannt (`isLive`)                                                                     | Signed-out lesbar; auf TV liefert `/next` mit TV-OAuth HTTP 400.                                                                           |
| Kommentare schreiben, liken, Antworten öffnen  | Nur Lesen (`src/ui/patterns/CommentList.tsx`, `src/hooks/comments/`)                                                     | Mit TV-OAuth-Anmeldung sind Bewerten und Schreiben eingeschränkt (`prepareAccountCommand`); die Machbarkeit am Phone vorher prüfen.        |
| Benachrichtigungen                             | Keine Treffer                                                                                                            | Neue Videos abonnierter Kanäle per Hintergrundabruf und lokaler Benachrichtigung. Größter Aufwand, besonders unter iOS (Background Fetch). |

## 2. Feed und Personalisierung

- **„Kein Interesse“ / „Kanal nicht empfehlen“** im Video-Menü
  (`src/hooks/general/videoMenuModel.ts`, `useVideoMenuActions.ts`), damit der
  Home-Feed lernt. Keine Treffer im Code.
- **Verlauf verwalten:** einzelne Einträge entfernen, ganzen Verlauf löschen,
  Verlauf pausieren. Heute gibt es nur Suche und Filter.
- **Suchfilter für Videos:** Upload-Datum, Dauer, Typ (Video, Kanal, Playlist,
  Live), Sortierung. Bisher nur in der Musiksuche
  (`MusicSearchFilterHeader.tsx`).
- **Kanal-Tabs vervollständigen:** Community-Beiträge, Live, Podcasts, Shorts
  prüfen.
- **Mehrere Konten / Kontowechsel:** keine Treffer im Code.

## 3. Player-Komfort

- **Sleep-Timer**, vor allem für Musik und Podcasts.
- **Transkript** als Panel mit Sprung zur Textstelle.
- **Teilen mit Zeitstempel:** Teilen gibt es bisher nur bei Shorts
  (`PhoneShortPage.tsx`, `shortActionsModel.ts`).
- **Deep Links:** `youtube.com`- und `youtu.be`-Links sowie eine
  Share-Extension öffnen ReactTube direkt (Universal Links bzw.
  Android-Intent-Filter in `app.json`).
- **Untertitel-Darstellung** anpassen (Größe, Hintergrund).
- **Schleife** für ein einzelnes Video.
- Prüfen: **Vorschaubilder beim Spulen** (Storyboards). Code existiert, aktiv
  auf allen Oberflächen?

## 4. YouTube Music

- **Warteschlange bearbeiten:** umsortieren, „Als Nächstes spielen“,
  entfernen.
- **Playlist-Import:** [`MUSIC_PLAYLIST_IMPORT_PLAN.md`](MUSIC_PLAYLIST_IMPORT_PLAN.md).
- **Radio** aus Song oder Künstler überall anbieten.
- Gegen die offizielle App testen: nahtlose Übergänge und
  Lautstärke-Normalisierung (Loudness ist teilweise vorhanden).

## 5. Plattformen und Reife

- **Android TV** stabil bekommen; laut README experimentell, Gerätetests
  fehlen.
- **iPad-Layout:** im Querformat Video und Kommentare bzw. Empfehlungen
  nebeneinander.
- **Anmeldung auf dem Phone:** bisher nur QR-/Gerätecode; ein direkter
  Web-Login wäre bequemer.
- **Verteilung:** Ohne Store-Build bleibt Sideloading die größte Einstiegshürde.
  Kein App-Feature, wirkt sich aber am stärksten auf den Eindruck aus.

## 6. Empfohlene Reihenfolge

| #   | Thema                                  | Begründung                                                  | Status / Plan                                        |
| --- | -------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------- |
| 1   | AirPlay                                | Plan liegt fertig vor                                       | [`AIRPLAY_SUPPORT_PLAN.md`](AIRPLAY_SUPPORT_PLAN.md) |
| 2   | Video-Downloads                        | Download-Infrastruktur und lokales HLS sind schon da        | [`VIDEO_DOWNLOADS_PLAN.md`](VIDEO_DOWNLOADS_PLAN.md) |
| 3   | „Kein Interesse“ und Verlauf verwalten | Kleiner Aufwand, große Wirkung auf den Feed                 | offen                                                |
| 4   | Deep Links und Teilen                  | Macht ReactTube im Alltag zum Ersatz für die offizielle App | offen                                                |
| 5   | Live-Chat und Kommentare schreiben     | Machbarkeit mit der Anmeldung vorher prüfen                 | offen                                                |
| 6   | Benachrichtigungen                     | Größter Aufwand wegen Hintergrundabruf, besonders unter iOS | offen                                                |

Die übrigen Punkte aus §2 bis §5 können zwischendurch als kleinere PRs
umgesetzt werden. Für jedes größere Thema einen eigenen Plan unter
`docs/plans/` anlegen und hier verlinken.
