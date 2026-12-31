# Plan: Einstellungen für SponsorBlock (Issue #172)

Stand: 2026-12-31. Status: Phase 1 bis 3 umgesetzt.

## Ziel

Nutzer legen auf Phone und TV fest, ob SponsorBlock läuft und welche
Segmenttypen automatisch übersprungen werden.

## Ausgangslage

- Es gibt keine Einstellung; in `src/utils/SponsorBlockProvider.tsx` steht nur
  ein TODO.
- Die Abfrage schickt keine `categories`. Die API liefert dann nur `sponsor`
  (am 2026-12-31 geprüft: ein Video mit `music_offtopic`- und
  `filler`-Segmenten antwortet ohne Parameter mit 404, mit Parameter mit 200).
  Heute werden also **nur bezahlte Sponsor-Segmente** übersprungen, die aber
  ohne Abschaltmöglichkeit.
- `useSponsorBlock` hat zwei Aufrufer: `VideoPlayer.tsx` (Overlay/VLC) und
  `PhoneOverlayPlayer.tsx`. Der Player-Typ „Native“ überspringt nie.
- Schwächen im Hook, die mit mehr Kategorien stärker auffallen:
  - Beim Videowechsel bleiben alte Segmente bis zur neuen Antwort aktiv, und
    eine verspätete Antwort kann die des neuen Videos überschreiben.
  - Ein vorwärts laufender Index setzt sortierte, nicht überlappende Segmente
    voraus. Mit mehreren Kategorien sind Überlappungen normal (im Testvideo
    liegt `filler` innerhalb von `music_offtopic`).
  - Der Kategoriename in der Meldung ist nicht übersetzt.

## Verhalten

| Kategorie                      | Standard |
| ------------------------------ | -------- |
| `sponsor`                      | an       |
| `selfpromo` (Eigenwerbung)     | aus      |
| `interaction` (Abo-Aufrufe)    | aus      |
| `intro`                        | aus      |
| `outro` (Abspann/Endcards)     | aus      |
| `preview` (Vorschau/Rückblick) | aus      |
| `hook` (Aufhänger)             | aus      |
| `filler` (Abschweifungen)      | aus      |
| `music_offtopic`               | aus      |

Die Standardwerte entsprechen dem heutigen Verhalten, ein Update ändert also
für niemanden etwas. Nur `actionType=skip`; `mute`, `full`, `poi_highlight` und
`chapter` bleiben außen vor.

## Umsetzung

### Phase 1: Kategorien ein- und ausschalten (löst das Issue)

1. **Modell** `src/utils/sponsorBlockModel.ts`, ohne React-Native-Importe:
   Kategorienliste, `parseSponsorBlockSettings`, URL-Aufbau, Mapping und
   Sortierung der Antwort sowie
   `findSegmentToSkip(segments, time, handledIds)`.
   Überlappende Segmente werden zu einem Sprung zusammengefasst. Bereits
   übersprungene Segmente (nach `UUID`) werden nicht erneut übersprungen, damit
   Zurückspulen weiterhin funktioniert.
2. **Einstellungen** in `AppSettings`:

   ```ts
   sponsorBlockEnabled?: boolean; // Unset means on.
   sponsorBlockCategories?: Partial<Record<SponsorBlockCategory, "auto" | "off">>;
   ```

   Ein Modus statt eines Booleans, damit Phase 2 `"ask"` ohne Migration ergänzt.
   `updateSettings` merged nur die oberste Ebene: beim Ändern einer Kategorie
   immer das ganze Objekt schreiben.

3. **Hook**: Einstellungen lesen; ausgeschaltet oder ohne aktive Kategorie keine
   Anfrage senden. Segmente beim Videowechsel leeren, veraltete Antworten
   verwerfen. Alle Kategorien laden und lokal filtern, dann wirkt eine Änderung
   sofort im laufenden Video.
4. **UI**: Screen `SponsorBlockSettings.tsx`, Eintrag in `SettingsNavigator` und
   `SettingsScreen` (Wert: „Aus“ oder Anzahl aktiver Kategorien). Hauptschalter
   oben, darunter je Kategorie eine Zeile mit kurzer Erklärung über
   `SettingsToggleItem` (Checkbox statt `Switch`, damit der TV-Fokus auf der
   Zeile bleibt). In einer `ScrollView`, zehn Zeilen passen nicht auf den TV.
   Hinweis, dass der Player-Typ „Native“ SponsorBlock nicht unterstützt.
5. **Texte** in `en.ts` und `de.ts`, auch die Kategorienamen der Meldung
   `sponsorBlock.skipping`. README-Zeile anpassen.

### Phase 2: „Fragen“ statt automatisch

- Modus `"ask"`: Ein Druck auf eine Kategorie wechselt zwischen Aus, Automatisch
  und Fragen.
- Der Button „Überspringen“ steht zehn Sekunden Videozeit ab Eintritt in das
  Segment, „Rückgängig“ fünf Sekunden nach einem automatischen Sprung.
- Auf dem TV nimmt der Button den Fokus nicht weg. Solange er bei ausgeblendeter
  Steuerung sichtbar ist, löst OK ihn aus. Das läuft über das
  Fernbedienungs-Event, weil die ausgeblendete Leiste keinen `onPress` bekommt.

### Phase 3: Zeitleiste und Player-Menü

- Aktive Segmente sind auf der Zeitleiste in den Farben der
  SponsorBlock-Browsererweiterung markiert, auf dem Phone nur bei sichtbarer
  Steuerung.
- Kategorien lassen sich im Player-Menü ändern und wirken sofort im laufenden
  Video. Einstellungen und Player-Menüs teilen sich `SponsorBlockItems.tsx`.

## Tests

- Neu `test/sponsorblock.test.mjs`: Standardwerte, unbekannte Kategorien,
  Sortierung, Überlappung, Zurückspulen, Filterung, URL.
- `test/ui-localization.test.mjs` deckt gleiche Schlüssel in en/de ab.
- Manuell auf Apple TV, Android TV und Phone: Kategorie aus, Kategorie an,
  Änderung während der Wiedergabe, schneller Videowechsel, D-Pad durch die Liste.

## Risiken

- PR #168 (Sleep-Timer) ändert `VideoPlayer.tsx` und `PhoneOverlayPlayer.tsx`,
  PR #170 `AppDataContext`, `SettingsNavigator` und `SettingsScreen`. Die
  Überschneidung ist klein, solange die Logik im Hook bleibt.
