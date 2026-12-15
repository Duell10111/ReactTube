# Plan: Zuverlässige lokale Playlists

Stand: 22.10.2026. Status: Planung; die beschriebenen Änderungen sind noch nicht umgesetzt.

## 1. Ziel und verbindliches Verhalten

Lokale Playlists sollen unabhängig von Anmeldung, YouTube-Sitzung und Erreichbarkeit der YouTube-API erstellt und verwaltet werden können. Eine lokale Playlist ist eine gerätebezogene Sammlung von Video-IDs und Metadaten. Sie ist weder an ein Konto gebunden noch automatisch ein Download.

- Eine lokale Playlist lässt sich leer oder direkt mit ausgewählten Titeln erstellen.
- Die Erstellung ist auch bei bestehender Anmeldung ausdrücklich lokal möglich. Vorgeschlagener Standard ist „Auf diesem Gerät“; „Bei YouTube“ bleibt eine explizite zusätzliche Option bei geeigneter Anmeldung.
- Dieselben lokalen Playlists stehen in der Musikbibliothek, der normalen Playlist-Übersicht und allen „Zur Playlist hinzufügen“-Dialogen zur Verfügung. Musik- und Videoansichten verwenden dieselbe Sammlung, ohne sie nach dem Erstellungsort aufzuteilen.
- Änderungen werden unmittelbar in bereits geöffneten Ansichten sichtbar und bleiben nach einem App-Neustart erhalten.
- Anmelden, Abmelden und Kontowechsel verändern oder löschen lokale Playlists nicht.
- Netzwerk-, Sitzungs- und YouTube-Fehler beeinträchtigen ausschließlich die entsprechenden Online-Funktionen. Bereits geladene lokale Inhalte bleiben bedienbar.
- Lokal gespeicherte Playlist-Einträge garantieren keine Offline-Wiedergabe. Dafür müssen die Medien separat heruntergeladen sein.

„Immer verfügbar“ bedeutet hier: auf dem jeweiligen Gerät bei erhaltener App-Datenhaltung. Eine automatische Synchronisation zwischen Telefon, TV und Watch wird daraus nicht abgeleitet.

## 2. Befunde im aktuellen Code

Die folgenden Punkte ergeben sich aus der Codeprüfung. Sie erklären konkrete Fehlerpfade; der ursprünglich beobachtete Fehler wurde damit noch nicht auf einem Gerät reproduziert.

| Bereich                         | Aktuelles Verhalten                                                                                                                                                                                                                                                      | Konsequenz                                                                                                                                                                                              |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auswahl des Managers            | `src/hooks/playlist/usePlaylistManager.ts` kombiniert bei vorhandenen Konten lokale und entfernte Playlists. `combineLocalWithServerPlaylistManager.ts` bindet `createPlaylist` dann ausschließlich an den Server.                                                       | Angemeldete Nutzer können über diesen Vertrag keine lokale Playlist erstellen; ein Serverfehler verhindert die Erstellung.                                                                              |
| Lokale Erstellung               | `useLocalPlaylistManager.ts` legt zuerst die Playlist an und speichert danach die Starttitel. Fehlende Videos werden über `youtube!.music.getInfo()` aufgelöst.                                                                                                          | Die leere Erstellung funktioniert grundsätzlich lokal. Die Erstellung mit Titeln kann aber nach dem Anlegen an einem API- oder Metadatenfehler scheitern und eine unvollständige Playlist hinterlassen. |
| Erstellungsdialog               | `PlaylistManagerContext.tsx` verlässt das Formular vor Abschluss. `PlaylistManagerCreatePanel.tsx` hat keine Ladeverriegelung und prüft Namen ohne Trimmen.                                                                                                              | Bei Fehlern fehlt ein verlässlicher Wiederholungsweg; Mehrfachklicks und reine Leerzeichen werden nicht ausreichend abgefangen.                                                                         |
| Musikbibliothek                 | `useMusicLibrary.ts` ergänzt lokale Playlists bereits reaktiv. Der Ladeeffekt läuft jedoch nur beim Mounten; beim Zweig für ein vorhandenes Konto ohne angemeldete klassische Sitzung wird das Ergebnis von `fetchPlaylists()` nicht als entfernte Bibliothek verwendet. | Die vorhandene lokale Einbindung soll erhalten bleiben. Sitzungswechsel und der alternative Remote-Ladeweg müssen korrigiert werden.                                                                    |
| Normale Übersicht               | `src/hooks/tv/usePlaylists.ts` lädt ausschließlich YouTube-Playlists. Beim Nachladen ersetzt es die bisherige Liste durch die nächste Seite.                                                                                                                             | Lokale Playlists fehlen; außerdem können frühere Remote-Einträge beim Blättern verschwinden.                                                                                                            |
| Erreichbarkeit am Telefon       | `src/screens/phone/YouScreen.tsx` zeigt die normale Bibliothek nur bei vorhandener Anmeldung. Die Musikbibliothek ist auch ohne Anmeldung erreichbar.                                                                                                                    | Für normale lokale Playlists fehlt ein verlässlicher Einstieg ohne Konto.                                                                                                                               |
| Detailansichten                 | `useMusicPlaylistDetails.ts` erkennt lokale IDs bereits. `src/hooks/usePlaylistDetails.ts` und `src/hooks/tv/usePlaylistDetails.ts` laden dagegen über YouTube.                                                                                                          | Eine lokale Playlist muss auch beim Öffnen in einer normalen Videoansicht ausdrücklich lokal geladen werden.                                                                                            |
| Lokale Mutationen bei Anmeldung | Der kombinierte Manager routet Hinzufügen, Entfernen von Titeln und Sortieren nach ID, aber `removePlaylistFromLibrary` pauschal zum Server.                                                                                                                             | Das Entfernen einer lokalen Playlist aus der Musikbibliothek kann bei Anmeldung den falschen Backend-Pfad nehmen.                                                                                       |
| TV                              | `DownloadDatabaseOperations.tv.tsx` liefert leere lokale Listen; lokale Playlist-Schreiboperationen werfen Fehler.                                                                                                                                                       | Lokale TV-Playlists benötigen eine echte persistente Implementierung. Ein gemeinsamer UI-Fix allein genügt nicht.                                                                                       |
| Auswahlzustand auf TV           | `useVideoPlaylistMembership.ts` ermittelt Zugehörigkeit über YouTube; der Fallback im TV-Dialog lädt Playlist-Details ebenfalls über den TV-Hook.                                                                                                                        | Lokale Mitgliedschaft muss direkt aus dem lokalen Speicher kommen, auch wenn die YouTube-Abfrage erfolgreich ist.                                                                                       |

## 3. Architektur und Datenvertrag

### 3.1 Explizite Herkunft und Fähigkeiten

Einen gemeinsamen typisierten Playlist-Vertrag unter `src/hooks/playlist/` einführen. Lokale und entfernte Implementierungen bleiben getrennte Adapter; die Benutzeroberfläche entscheidet nicht selbst anhand des Anmeldestatus über Schreibziele.

- Herkunft explizit als `local` beziehungsweise `youtube` abbilden; für entfernte Zustände zusätzlich das zugehörige Konto berücksichtigen.
- Fähigkeiten wie Bearbeiten, Löschen und serverseitiges Speichern aus Herkunft, Eigentümerschaft und nutzbarer Sitzung ableiten. Eine vorhandene Anmeldung macht fremde YouTube-Playlists nicht bearbeitbar.
- `createLocalPlaylist(...)` und `createYouTubePlaylist(...)` eindeutig trennen oder ein verpflichtendes Speicherziel im Erstellungsauftrag verwenden. Kein impliziter Wechsel des Speicherziels bei Login oder API-Fehlern.
- Eine erfolgreiche Erstellung gibt mindestens ID und Herkunft zurück. Aufrufer können anschließend gezielt die neue Playlist öffnen oder auswählen.
- Hinzufügen, Entfernen, Sortieren und Löschen immer nach Herkunft routen. „Aus YouTube-Bibliothek entfernen“ und „Lokale Playlist löschen“ fachlich trennen.
- Bestehende `LC-`- und `LC-R-`-IDs erhalten. Die bestehende ID-Erkennung zunächst zentral als Kompatibilitätsgrenze verwenden; neue Herkunftsinformationen daraus ableiten. Keine ID-Neuvergabe und keine Datenmigration nur für diese Typisierung.
- Erzwungene Typumwandlungen wie den Cast des kombinierten Managers auf den Server-Hook durch einen gemeinsamen Vertrag ersetzen.

### 3.2 Gemeinsamer Katalog, getrennte Ladezustände

Ein gemeinsamer Katalog-Hook beziehungsweise Provider liefert allen Ansichten dieselben lokalen Playlists und ergänzt bei nutzbarer Sitzung entfernte Ergebnisse. Die bestehende Live-Query auf Telefon/Tablet bleibt die lokale Datenquelle.

- Lokale Daten sofort und unabhängig vom Start eines Remote-Requests veröffentlichen.
- Für lokale Initialisierung, Remote-Laden, Remote-Fehler und Remote-Paginierung getrennte Zustände führen. Ein YouTube-Fehler darf keine bildschirmfüllende Fehlermeldung über einer nutzbaren lokalen Liste auslösen.
- Entfernte Seiten anhängen und anhand normalisierter IDs deduplizieren. Gleiche Namen sind kein Duplikatkriterium; lokale Kopie und YouTube-Original bleiben unterscheidbar.
- Remote-Daten nach Konto und Sitzung isolieren. Bei Abmeldung oder Kontowechsel alte Remote-Daten und Continuations verwerfen; verspätete Antworten des vorherigen Kontos ignorieren.
- Ladeeffekte an tatsächlich verwendete Konto-/Sitzungsabhängigkeiten binden. Ein gespeichertes Konto allein ist kein Nachweis einer funktionsfähigen Sitzung.
- Nur den Remote-Anteil paginieren. Parallel ausgelöste Fortsetzungen sperren; Fehler sichtbar und wiederholbar machen, ohne lokale Inhalte zu verlieren.
- Musikbibliotheksinhalte wie Alben und Titel erhalten. Gemeinsame Playlist-Selektoren ergänzen die Musikansicht, ohne sie auf eine reine Playlist-Liste zu reduzieren.

### 3.3 Lokale Schreiboperationen ohne API-Abhängigkeit

Die lokale Speicherung benötigt nur Playlist-Name, Video-IDs und optional bereits vorhandene Metadaten. Titel, Cover und sonstige Metadaten sind Ergänzungen und keine Voraussetzung für eine gültige Playlist-Zuordnung.

- Vorhandene `ElementData`-/Track-Metadaten aus den Aufrufern mitgeben; ID-basierte Aufrufer weiterhin unterstützen.
- Fehlende Videos als minimale gültige Datensätze speichern; die vorhandenen nullable Metadatenfelder nutzen. Die Oberfläche zeigt übersetzte Platzhalter und ein Ersatzbild.
- Playlist, neue Videodatensätze und Zuordnungen in einer lokalen Transaktion speichern. Keine Netzwerkaufrufe in dieser Transaktion; die tatsächlich unterstützte synchrone Transaktions-API von Expo SQLite/Drizzle verwenden.
- Bei einem lokalen Schreibfehler vollständig zurückrollen. Erst nach erfolgreichem Commit Erfolg melden und Änderungsereignisse auslösen.
- Spätere Metadatenanreicherung bestmöglich durchführen und begrenzt wiederholen. Fehler dabei dürfen weder Einträge entfernen noch die erfolgreiche Speicherung nachträglich als fehlgeschlagen darstellen.
- Metadaten-Updates dürfen vorhandene Downloadpfade, Coverdateien, Lautheitswerte und andere Downloadinformationen nicht überschreiben.
- Doppelte Video-IDs vor dem Schreiben zusammenführen. Der bestehende zusammengesetzte Primärschlüssel verhindert Mehrfacheinträge zusätzlich. Wiederholtes Hinzufügen bleibt ohne Duplikate erfolgreich.
- Parallele Schreibvorgänge auf dieselbe Playlist serialisieren beziehungsweise innerhalb einer Transaktion absichern. Die Berechnung von `playlistOrder` darf keine kollidierenden Positionen erzeugen.
- Eine Reihenfolge für Einfügen, Lesen und Verschieben festlegen und testen: aktuell werden höhere Werte zuerst gelesen. Die Reihenfolge vorhandener Playlists muss dabei erhalten bleiben.

## 4. Umsetzung in aufeinander aufbauenden Schritten

### Schritt 1: Reproduzierbare Ausgangslage und gemeinsamer Vertrag

1. Erstellung mit und ohne Konto, mit leerer Auswahl und mit Starttiteln auf dem Telefon nachstellen. API- und lokale Schreibfehler getrennt protokollieren.
2. Herkunft, Fähigkeiten und Mutationsergebnisse wie in Abschnitt 3.1 typisieren.
3. Alle Aufrufer von `usePlaylistManager()` und des Speicherdialogs erfassen; insbesondere Musikmenüs, Videomenüs und TV-Kontextmenü berücksichtigen.
4. Bestehende lokale Daten und Downloads als Regressionstest vorbereiten, einschließlich `LC-R-`-Kopien.

**Abnahme:** Der Vertrag erlaubt eine lokale Erstellung ausdrücklich auch bei Anmeldung; jede Mutation hat ein eindeutiges Ziel.

### Schritt 2: Lokale Persistenz und Mutationen absichern

1. Die transaktionale Erstellung mit Starttiteln implementieren.
2. Das zwingende `music.getInfo()` aus dem lokalen Speicherpfad entfernen und Metadatenanreicherung entkoppeln.
3. Lokales Hinzufügen, Entfernen, Sortieren und Löschen über denselben fachlichen Vertrag bereitstellen.
4. Löschverhalten absichern: Playlist und zugehörige Verknüpfungen entfernen, gemeinsam verwendete Videodatensätze und Downloads erhalten. Keine implizite Dateilöschung durch eine Playlist-Aktion.
5. Benachrichtigungen für Erstellung, Änderung und Löschung nach dem Commit vereinheitlichen. Fehler in nachgelagerten Listenern dürfen einen bereits abgeschlossenen Schreibvorgang nicht als Speicherfehler erscheinen lassen.

**Abnahme:** Offline eine Playlist mit bekannten Video-IDs erstellen, App neu starten und die Einträge unverändert laden. Ein simuliertes lokales Schreibversagen hinterlässt keine Teilanlage.

### Schritt 3: Katalog und alle Ansichten verbinden

1. Den gemeinsamen Katalog aus Abschnitt 3.2 implementieren und `useMusicLibrary.ts` sowie die normale Übersicht daran anbinden.
2. Am Telefon unter „Du“ einen immer sichtbaren Einstieg „Playlists“ vorsehen. Dafür eine normale Playlist-Übersicht in der Root-Navigation bereitstellen; bestehende TV-Navigation und Musikbibliothek bleiben erhalten.
3. In beiden Bibliotheksansichten und Speicherdialogen lokale Playlists sofort anzeigen, einschließlich leerer Playlists. Herkunft sichtbar kennzeichnen und lokale Einträge stabil zuerst anbieten.
4. Normale Telefon- und TV-Detail-Hooks um lokales Laden vor jedem YouTube-Zugriff erweitern. Lokale Details reaktiv aktualisieren; eine inzwischen gelöschte Playlist als übersetzten Zustand behandeln statt auf fehlende Daten zuzugreifen.
5. Lokale Playlist-Zugehörigkeit direkt aus den Zuordnungen lesen. Remote-Zugehörigkeit und lokale Zugehörigkeit zusammenführen, ohne lokale Daten von einem erfolgreichen YouTube-Dialog abhängig zu machen.
6. Den lokalen Playlist-Kontext bis zur Wiedergabe erhalten: Musik nutzt bereits `localPlaylistId`; normale Videonavigation und Video-Queue müssen die lokale Reihenfolge ebenfalls übernehmen. Einzelwiedergabe darf nicht versehentlich in eine unverbundene YouTube-Empfehlungsliste wechseln.

**Abnahme:** Eine Playlist im Musikbereich erstellen, unmittelbar im normalen Bereich öffnen und dort ergänzen; der neue Inhalt erscheint ohne Neustart wieder im Musikbereich und in beiden Speicherdialogen.

### Schritt 4: Erstellen und Speichern fehlertolerant gestalten

1. Eine gemeinsame Erstellungsaktion für leere Playlists und den Dialog mit Starttiteln anbieten. Sie muss in Musik- und normaler Playlist-Übersicht auch bei leerer Bibliothek erreichbar sein.
2. Speicherziel anzeigen: „Auf diesem Gerät“ immer verfügbar; „Bei YouTube“ nur bei entsprechender Sitzung. Eine fehlerhafte Online-Erstellung verändert das gewählte Ziel nicht automatisch.
3. Namen trimmen und leere Eingaben ablehnen. Gleiche Namen zulassen, aber anhand Herkunft und ID getrennt behandeln.
4. Während der Speicherung den Auslöser sperren und einen Ladezustand anzeigen. Mehrfachklicks dürfen keine mehrfachen Erstellungen auslösen.
5. Formular erst nach Erfolg schließen; Name, Ziel und Starttitel bei Fehlern erhalten. Verständlichen übersetzten Fehler mit Wiederholungsaktion anzeigen; interne Fehlerdetails gehören ins Logging.
6. Nach Erfolg die neue Playlist unmittelbar im Katalog führen. Bei Erstellung aus dem Speicherdialog sind die ausgewählten Titel bereits enthalten und werden nicht nochmals hinzugefügt.
7. Dialogzustand beim erneuten Öffnen zurücksetzen. Spät eintreffende Ergebnisse dürfen nicht die Auswahl oder das Formular einer neu begonnenen Aktion überschreiben.
8. Im TV-Dialog Speichern nicht ausschließlich an das Verlassen der Ansicht koppeln: eine fokussierbare Bestätigungsaktion mit Ladezustand und Fehlerbehandlung vorsehen. Bereits erfolgreiche Änderungen bei teilweisem Remote-Fehler erhalten und beim Wiederholen nur offene Änderungen ausführen.
9. Alle neuen und veränderten Texte inklusive Herkunft, Leerzuständen und Accessibility-Labels über die vorhandene Lokalisierung in `src/localization/en.ts` und `de.ts` bereitstellen. Den separaten UI-Locale-Mechanismus beibehalten.

**Abnahme:** Bei absichtlich verursachtem Fehler bleibt die Eingabe erhalten. Nach Wiederholung entsteht genau eine lokale Playlist mit genau den ausgewählten Titeln.

### Schritt 5: Lokale Playlists auf TV ermöglichen

Dieser Schritt gehört zur vollständigen Umsetzung des geräteübergreifenden Funktionsumfangs. Der aktuelle TV-Datenbankersatz kann die Anforderungen nicht erfüllen.

1. Lokale Playlist-Metadaten hinter einem Speicheradapter vom Downloader trennen. Der Telefonadapter verwendet die bestehende SQLite-Datenbank weiter.
2. Vor dem TV-Adapter die Verfügbarkeit und das Persistenzverhalten der vorhandenen Speicherbausteine auf Apple TV und Android TV prüfen. Vorgeschlagener Ansatz ist ein separater versionierter MMKV-Speicher für Playlist- und Titelmetadaten; seine Eignung muss auf beiden Plattformen bestätigt werden.
3. Für den TV-Adapter atomare Zustandsersetzung, serialisierte Mutationen und reaktive Änderungsbenachrichtigung gewährleisten. Falls der vorgeschlagene Speicher das nicht zuverlässig ermöglicht, einen geeigneten persistenten Adapter wählen, bevor lokale Erstellung freigeschaltet wird.
4. Gemeinsamen Katalog und Detailansichten mit dem TV-Adapter verbinden. Lokale Playlist-Operationen dürfen nicht mehr in die nicht implementierten Downloader-Schreibfunktionen laufen.
5. TV-taugliche Erstellung und Auswahl mit Texteingabe, sichtbarem Fokus, Fernbedienungsnavigation und Rückkehr zum Auslöser implementieren. Telefon-Bottom-Sheets nicht als TV-Bedienoberfläche voraussetzen.
6. Downloader-Funktionen auf TV bleiben ein eigener Funktionsbereich. Lokale Playlist-Speicherung benötigt keine Medien-Downloads.

**Abnahme:** Auf Apple TV und Android TV jeweils ohne Konto eine Playlist erstellen, die App neu starten und die Playlist wieder öffnen sowie bearbeiten. Eine zuerst ausgelieferte Telefon-Teilumsetzung darf noch nicht als vollständige TV-Unterstützung bezeichnet werden.

### Schritt 6: Watch-Anbindung und bestehende Integrationen prüfen

1. `playlistChangeEvents.ts`, `useLinkedPlaylists.ts` und bestehende Watch-Merge-Logik mit dem neuen lokalen Vertrag abgleichen.
2. Bereits verknüpfte lokale Playlists behalten ihre IDs; Inhaltsänderungen und Löschungen werden nach den bestehenden Synchronisationsregeln verarbeitet.
3. Sicherstellen, dass Login-/Logout-Wechsel weder lokale Telefon-Playlists noch bestehende Watch-Verknüpfungen entfernen.
4. Eine neue Playlist wird nicht automatisch an die Watch übertragen. Das bestehende ausdrückliche Verknüpfen beziehungsweise Übertragen bleibt maßgeblich.
5. Bestehende Verbraucher wie Siri sowie heruntergeladene und lokal kopierte Playlists auf Kompatibilität prüfen.

**Abnahme:** Eine bestehende lokale Playlist auf der Watch verknüpfen, am Telefon ändern und erneut synchronisieren; ID und Verknüpfung bleiben erhalten.

## 5. Testplan

### Automatisierte Regressionstests

- **Routing:** lokale Erstellung und sämtliche lokalen Mutationen mit und ohne Konto erreichen ausschließlich den lokalen Adapter. Remote-Schreiboperationen ohne nutzbare Sitzung melden einen eindeutigen Fehler.
- **Persistenz:** leere Playlist, Erstellung mit Starttiteln, Rollback bei Fehler, Neustart, wiederholtes Hinzufügen, konkurrierendes Hinzufügen, Entfernen und Sortieren prüfen. Datenbanktests um bestehende Downloadreferenzen und gemeinsam genutzte Titel ergänzen.
- **Metadaten:** fehlende Sitzung, fehlgeschlagener Metadatenabruf und unvollständige Metadaten verhindern keine lokale Speicherung. Spätere Anreicherung erhält Downloadinformationen.
- **Katalog:** lokale Playlists bleiben bei Remote-Laden, Remote-Fehler und Paginierung sichtbar. Gleiche Namen bleiben getrennt; normalisierte Remote-IDs erscheinen nur einmal.
- **Kontowechsel:** alte Remote-Listen und verspätete Antworten erscheinen nach Abmeldung oder Wechsel nicht erneut. Lokale Playlists bleiben unverändert.
- **Details und Auswahl:** lokale IDs lösen keine Remote-Detail- oder Zugehörigkeitsabfrage aus. Fehlende beziehungsweise gelöschte Playlists und Änderungen in bereits geöffneten Ansichten werden korrekt verarbeitet.
- **Dialog:** Leerzeichenvalidierung, Mehrfachklickschutz, Erhalt der Eingabe bei Fehler und Erstellung mit Starttiteln ohne erneutes Hinzufügen prüfen.
- **Wiedergabe:** Musik- und Video-Queue erhalten denselben lokalen Playlist-Kontext und dieselbe gespeicherte Reihenfolge.
- **TV und Integrationen:** Speicheradapter nach Neustart prüfen; vorhandene Playlist-Merge-, Auswahl-, Watch- und Siri-Tests erweitern, soweit der Vertrag betroffen ist. Bestehende Tests unter anderem in `test/playlist-selection.test.mjs`, `test/playlist-merge.test.mjs`, `test/database-recovery.test.mjs` und `test/watch-playlist-merge.test.mjs` weiterverwenden.

### Manuelle Abnahmematrix

Die Kernfälle auf iOS und Android sowie jeweils auf Telefon- und Tablet-Layout prüfen. TV erhält zusätzlich die Plattformabnahme aus Schritt 5.

| Ausgangslage                                           | Aktion                                                                  | Erwartetes Ergebnis                                                             |
| ------------------------------------------------------ | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Ohne Konto, online                                     | Leere lokale Playlist in der normalen Übersicht erstellen               | Sofort in Musikansicht, normaler Übersicht und Speicherdialog sichtbar.         |
| Ohne Konto, offline                                    | Playlist mit bekannten Video-IDs erstellen                              | Lokal erfolgreich; fehlende Metadaten erscheinen als Platzhalter.               |
| Angemeldet                                             | Im Musikmenü lokal mit Starttitel erstellen                             | Lokal gespeichert; keine Erstellung bei YouTube.                                |
| Angemeldet, YouTube nicht erreichbar                   | Lokale Playlist erstellen und bearbeiten                                | Lokale Aktionen funktionieren; Online-Fehler ist separat sichtbar.              |
| Bestehende lokale Playlist                             | Zwischen Musik- und Videoansicht wechseln, Titel ergänzen und entfernen | Beide Ansichten zeigen denselben aktuellen Inhalt.                              |
| Bestehende lokale Playlist                             | App beenden und neu starten                                             | ID, Name, Einträge und Reihenfolge bleiben erhalten.                            |
| Bestehende lokale Playlist                             | Anmelden, abmelden und Konto wechseln                                   | Lokale Sammlung unverändert; entfernte Daten passen zum aktuellen Konto.        |
| Erstellungsformular                                    | Speicherfehler auslösen und wiederholen                                 | Eingabe bleibt erhalten; genau eine vollständige Playlist entsteht.             |
| Mehrere Playlists teilen einen heruntergeladenen Titel | Eine lokale Playlist löschen                                            | Andere Playlists und die heruntergeladene Datei bleiben erhalten.               |
| Remote-Playlist mit mehreren Seiten                    | Mehrfach nachladen                                                      | Vorherige Seiten und lokale Playlists bleiben ohne Duplikate erhalten.          |
| Leere lokale Playlist                                  | In Musik- und normaler Detailansicht öffnen                             | Name und Leerzustand sichtbar; Wiedergabe ist deaktiviert.                      |
| Verknüpfte lokale Watch-Playlist                       | Inhalt am Telefon ändern                                                | Bestehende Verknüpfung bleibt gültig; Synchronisation verarbeitet die Änderung. |

Bei der Implementierung alle geänderten unterstützten Dateien mit Prettier formatieren und prüfen; anschließend `npm run lint`, `npm run typecheck`, `npm run typecheck:platforms` und `npm test` ausführen. Für erforderliche Swift-Änderungen zusätzlich einen verfügbaren gezielten Xcode-Build beziehungsweise Test durchführen. Diese Planungsdatei allein erfordert keine Änderung am Anwendungscode.

## 6. Reihenfolge und Umfang

Empfohlene Reihenfolge: gemeinsamer Vertrag → lokale Persistenz → gemeinsamer Katalog und Details → Bedienabläufe → TV-Persistenz und TV-Oberfläche → Integrationsabnahme. Tests werden jeweils mit dem betroffenen Schritt ergänzt.

Die erste nutzbare Etappe umfasst Schritt 1–4 auf Telefon und Tablet einschließlich Login-/Logout- und Neustarttests. Vollständig abgeschlossen ist der hier geplante Umfang nach der TV- und Integrationsabnahme aus Schritt 5–6.

Nicht Bestandteil dieses Vorhabens sind eine automatische bidirektionale YouTube-Synchronisation, ein Cloud-Backup, eine automatische Migration vorhandener YouTube-Playlists in lokale Kopien, eine neue Watch-Bibliotheksarchitektur oder eine neue Downloadfunktion für TV. Bestehende `LC-R-`-Kopien und Downloads müssen kompatibel bleiben.
