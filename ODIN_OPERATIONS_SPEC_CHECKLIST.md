# ODIN Operations – Abgleich gegen die Spezifikation

Finaler Abgleich (Spezifikation Abschnitt 43: "jede Anforderung am Ende erneut prüfen"). Gruppiert
nach den Themenblöcken des ursprünglichen 43-Abschnitte-Prompts, mit ehrlichem Status:
**✅ erfüllt** · **⚠️ erfüllt mit Einschränkung** (Grund genannt) · **❌ offen**.

## Integration & Grundprinzipien
- ✅ Keine Duplizierung von Nutzerverwaltung/Mitarbeiter-DB/Schichtplanung — alles greift auf die
  bestehenden Tabellen/Routen zu (`users`, `shifts`, `shift_definitions`, `weekplan_roles`).
- ✅ Bestehende Funktionalität nicht verändert/gebrochen — volle Backend-Testsuite weiterhin grün
  (412/412, inkl. aller 390 vorher bestehenden Tests).
- ✅ Keine Platzhalter/Fake-Interfaces — Shift Overview wurde bewusst erst gebaut, als die echte
  Datenquelle (Phase 5) feststand; kein Bereich zeigt erfundene Daten als echt an.
- ✅ Design folgt der bestehenden Enterprise-Designsprache (`EnterpriseLayout`-Komponenten,
  bestehende Tailwind-Konventionen); Statusfarben immer mit Text-Label kombiniert (`StatusBadge.tsx`).

## Vier Bereiche / ein zentraler Datenspeicher
- ✅ Vier Zugriffsflächen (Admin-Tab, Extension-Tab, Web-Route, TV-Route), ein gemeinsames
  Datenmodell (`ops_*`-Tabellen) und ein gemeinsamer Lesepfad (`getKpiOverview`, `getShiftOverview`
  etc.), keine Datenduplizierung zwischen den Oberflächen.

## Module
- ✅ Operational Performance, Workforce Performance (KPI-Engine, generisch für beide).
- ✅ Shift Overview (Phase 5, echte ODIN-GO-Daten).
- ✅ Shift Handover (strukturierte Felder, keine Freitext-Blase).
- ✅ Escalation Management.
- ✅ Continuous Improvement (Ideen).
- ✅ Weekly Actions.

## KPIs (11 operative + 8 Workforce = 19)
- ✅ Alle 19 als konfigurierbare KPI-Definitionen, rein manuell erfasst (nicht aus ODIN-GO
  berechnet).
- ⚠️ **POE**: keine offizielle Formel existiert — als generisches, undefiniertes KPI-Feld
  umgesetzt; fachliche Definition steht noch aus (siehe Dokumentation Abschnitt 8).
- ✅ ~29 Eigenschaften pro KPI-Definition (siehe Migration `115_...sql`, Tabelle
  `ops_kpi_definitions`).
- ✅ Fehlende Werte zeigen "Keine Daten", nie 0; fehlende Zielwerte/Regeln erzeugen `not_evaluated`,
  nie einen irreführenden Status (`lib/operationsKpiEvaluation.js`).

## Admin Quick Update / KPI-Lebenszyklus
- ✅ Schnellerfassung für alle 19 KPIs, Zähler/Nenner-Modus, Kommentarfeld.
- ✅ Entwurf speichern / Veröffentlichen / Massenerfassung / Vorperiode übernehmen (immer als neuer
  Entwurf, nie automatisch veröffentlicht) / Verlauf.
- ✅ Entwürfe nie für Mitarbeitende/TV sichtbar (nur `getKpiOverview` liest ausschließlich
  `status='published'`).
- ✅ Warnung bei ungespeicherten Änderungen beim Verlassen der Seite (`beforeunload`, solange ein
  Entwurf noch nicht gespeichert wurde).

## KPI-Verlauf
- ✅ Nie überschrieben (`supersedes_id`/`superseded_at`), Status/Trend/Staleness automatisch
  berechnet, nur fiskalisch vergleichbare Perioden werden für den Trend herangezogen.

## Shift Overview
- ✅ Quelle: echte `shifts`/`shift_definitions`/`shift_definition_day_overrides`-Tabellen, keine
  hartkodierten Zeiten (bewusst **nicht** das hartkodierte Muster aus `TagesplanungPage.tsx`
  übernommen).
- ✅ Mitternachts-Übergänge korrekt (lokale Wand-Uhrzeit-Arithmetik, siehe `lib/shiftWindow.js`
  und dessen Tests).
- ✅ "Scheduled" vs. "Present" korrekt benannt — es wird nirgends "Present"/"Anwesend" behauptet,
  da `attendance` bewusst nicht einbezogen wurde (siehe Dokumentation Abschnitt 8).
- ✅ Schichtleitung/Dispatcher aus `weekplan_roles`, keine neue Rollentabelle.
- ✅ Keine automatische Ableitung von Workforce-KPIs aus Schichtdaten.
- ✅ Keine Abwesenheits-/Krankheitsgründe irgendwo im Modul abgefragt oder angezeigt.

## Mitarbeiterverwaltung (geteilt)
- ✅ Wiederverwendung der bestehenden `users`/`/api/admin/users`-Daten; neue wiederverwendbare
  `EmployeePicker.tsx`-Komponente (Suche, Mehrfachauswahl, Chips, stabile IDs).

## Continuous Improvement
- ✅ Schnellerfassung (Titel/Mitarbeitende/Beschreibung/Umsetzungsvorschlag), Zeichenlimits,
  erweiterbare Kategorien (7 Standard-Kategorien geseedet), nachvollziehbarer Statusfluss.

## Shift Handover
- ✅ Strukturierte Felder, 10 Kategorien, Prioritäten, kritische Einträge bleiben sichtbar bis
  gelöst, normale Einträge können archivieren.

## Escalation Management
- ✅ Eindeutige ID, konfigurierbare Eskalationsstufe, Statusmodell, überfällig automatisch
  erkannt/hervorgehoben, nie automatisch geschlossen, TV-Ansicht nur mit eingeschränkten Feldern.

## Weekly Actions
- ✅ Zentraler Tracker, mehrere Verantwortliche möglich, unerledigte Einträge bleiben über das
  Wochenende hinaus bestehen (keine automatische Löschung), überfällig automatisch berechnet.

## ODIN Admin – Operations Management
- ⚠️ 11 Unterbereiche aus der Spezifikation auf 8 Tabs konsolidiert (siehe Dokumentation
  Abschnitt 8) — bewusste, offen kommunizierte Vereinfachung, keine fehlende Funktion.

## ODIN Extension / ODIN Web
- ✅ Neuer, read-only "Operations"-Tab in beiden Oberflächen, kompakte vs. volle Ansicht je nach
  Session-Typ.

## ODIN Monitor (TV)
- ✅ Eigenständige, immer-an-Seite ohne Navigation/Eingaben/Scrollbalken, automatische Rotation
  ohne sichtbaren Reload, letzter-Daten-Zeitstempel, lokale Uhr, Auto-Reconnect mit Backoff.
- ✅ 7 konfigurierbare Slide-Kategorien mit Enable/Reihenfolge/Dauer.
- ✅ Automatische Paginierung statt Schriftverkleinerung (`maxEntriesPerSlide`/`maxKpisPerSlide`/
  `maxNamesPerSlide`, feste Slide-Erzeugung pro Seite).
- ✅ TV-Konfigurationsbereich mit Namensanzeige-Modus, Standarddauern (Shift Overview 20s,
  Operational/Workforce 25s, Handover/Escalations 30s, Continuous Improvement 25s, Weekly
  Actions 20s), Live-Vorschau der Gesamtdauer inkl. paginierungsbedingter Zusatz-Slides.
- ✅ Verhindert Null-aktive-Slides-Konfigurationen (Speichern-Button deaktiviert).
- ✅ Meeting Mode (Pause/Zurück/Weiter/Auto fortsetzen).
- ⚠️ Permanente Statusleiste: an `showClock`/`showLastUpdated` gekoppelt, kein separates
  Admin-Feld dafür — funktional vorhanden, nicht als eigener Schalter benannt.

## Berechtigungen
- ✅ Bestehendes Berechtigungssystem wiederverwendet; Mitarbeitende nur lesend; TV mit eigenem,
  widerrufbarem, serverseitig geprüftem Mechanismus (nicht nur UI-Ausblendung).

## Sicherheit/Datenschutz
- ✅ Kundendaten, Zugangsdaten, vertrauliche Vorfalldetails, Krankheits-/Abwesenheitsgründe,
  individuelle Leistungsbewertungen standardmäßig von der TV-Ansicht ausgeschlossen — inkl. des in
  Phase 7 gefundenen und behobenen KPI-Kommentar-Lecks.
- ✅ Serverseitige Validierung; keine XSS-Angriffsfläche identifiziert (React-Escaping, keine
  `dangerouslySetInnerHTML`-Nutzung in neuen Dateien).

## Datenarchitektur / API / Sync
- ✅ Saubere Erweiterung der bestehenden DB, neue Tabellen mit konsistenten Konventionen, sichere
  Migrationen (syntaktisch geprüft, s. u.), referenzielle Integrität über Fremdschlüssel.
- ✅ TV nutzt Polling passend zum konfigurierten Aktualisierungsintervall statt dauerhaft offener
  Verbindungen; bestehender SSE-Mechanismus für authentifizierte Oberflächen bewusst noch nicht
  verdrahtet (kein Bedarf in v1, da Polling ausreicht).

## Zukünftige Integration
- ✅ `dataSource`-Feld (`manual`/`import`/`external_api`) pro KPI-Wert bereits vorhanden, ohne
  dass v1 eine echte Integration vortäuscht.

## Audit Log
- ✅ Nutzer, Zeitstempel, betroffener Datensatz, Änderungstyp, Alt-/Neuwert, Veröffentlichungsstatus.

## Performance/Stabilität
- ✅ Kein unbegrenztes Wachstum (LIMIT-Klauseln, paginierte TV-Antworten), Slide-Engine fängt
  Playlist-Änderungen durch Index-Clamping ab, kein endloses Retry (Backoff, begrenzte Stufen).

## Leerzustände
- ✅ Neutrale Texte statt erfundener Produktionsdaten; TV-Profile können Kategorien überspringen
  oder eine neutrale Nachricht zeigen (`emptySlideBehavior`).

## Tests/Nachweis
- ✅ Nur tatsächlich ausgeführte Tests werden als bestanden gemeldet (412/412 Backend); alles, was
  nicht ausgeführt werden konnte, ist explizit benannt (siehe Dokumentation Abschnitt 7).

## Präsentationsreife
- ❌ Demo-Video / vollständiger Durchklick-Walkthrough: **nicht erstellt** — dafür wird eine
  laufende Datenbank mit Testdaten und eine Browser-Sitzung benötigt (vom Nutzer für später
  zurückgestellt).

## Gesamtfazit
Funktional vollständig gemäß den 8 Entwicklungsphasen umgesetzt, mit zwei offen kommunizierten
Lücken: POE-Formel (keine offizielle Definition existiert) und Demo-Video/visuelle Live-Prüfung
(noch aussteht, vom Nutzer bewusst auf später verschoben). Keine Platzhalter- oder Fake-Daten im Code.
