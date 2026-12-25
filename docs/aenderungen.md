# Was hat sich geändert?

## Für alle

- **Wünsche nach Anzahl:** Du kannst angeben, wie viele Nacht- und Spätwochen du pro Monat oder Quartal möchtest.
- **Ausnahmen für einzelne Wochen:** Eine Woche kann andere Wünsche haben als der Rest des Jahres.
- **Spätschicht am Wochenende:** Du kannst angeben, dass du am Wochenende lieber spät arbeitest.
- **Entwürfe ändern:** Alle Angemeldeten können Schichten in Entwürfen ändern. Rechtsklick auf einen Tag öffnet die Auswahl. Mit der Umschalttaste wählst du mehrere Tage, mit Strg einzelne dazu.
- **Verlauf:** Jede Änderung am Entwurf zeigt, wer sie gemacht hat.
- **Meeting:** Unter Operations könnt ihr festhalten, wer was gesagt hat, und später Neues ergänzen.
- **Operations und TV:** Übersicht, Eingabe und TV-Folien wurden neu und einfacher aufgebaut.

Ändern zwei Personen denselben Tag, wird die zweite Änderung nicht gespeichert. ODIN GO lädt dann den neuen Stand.

## Für die Planung

- **Fortschreiben:** Der Generator schließt an den vorhandenen Plan an und schlägt den nächsten offenen Monat vor.
- **Feiertage:** Eingeplant wird nur, wer einen langen Block hat. Den Rest planen die Vorgesetzten. Siehe [Feiertage](planungslogik.md#feiertage).
- **Gerechtere Wochenenden:** Frühere Monate zählen mit.
- **Hinweise im Entwurf:** ODIN GO zeigt zu wenig oder zu viel Besetzung, offene Feiertage und auffällig häufige Schichten. Der Plan wird dadurch nicht geändert.
- **Handänderungen behalten:** Bei einer neuen Planerstellung lassen sich von Hand gesetzte Schichten auf Wunsch übernehmen.
- **Freigabe:** Wird ein freigegebener Entwurf geändert, muss er neu geprüft werden.
- **Nicht gelöste Pläne** lassen sich nur mit Bestätigung aktivieren.

## Für Admins

- **Erklärung zum Plan:** Zeigt Schritt für Schritt, wie der Entwurf entstanden ist und woher jede Schicht kommt. Im Entwurf sehen das nur Admins. Im Excel für die Leitung gibt es dafür auf Wunsch zwei weitere Blätter.
- **Generator & Optimierung:** neue Einstellungen für Feiertage, Stunden, Hinweise, Gewichtungen und Wochenenden
- **Personen & Sonderregeln:** feste Regeln und eigene Grenzwerte, siehe [Sonderregeln](sonderregeln.md)
- **Zielbesetzung:** ein gewünschter Wert zwischen Minimum und Maximum

## Entfernt: die kurze Nachtschicht

Die kurze Nachtschicht (NK) wird nicht mehr geplant und nicht mehr angeboten. Betroffene Personen haben jetzt den normalen Block mit sieben Nächten. Alte Pläne bleiben lesbar. Einzelheiten stehen bei [Migration 124](datenbank-migrationen.md#was-124-ändert).

## Meeting im Einzelnen

- Alle mit Zugang zu Operations können lesen, Themen anlegen, Beiträge ergänzen, Themen erledigen und auf den TV bringen.
- Titel, Datum und einen Beitrag ändert oder löscht nur, wer ihn eingetragen hat, oder die Operations-Verwaltung.
- Auf dem TV stehen nur Themen, die dafür freigegeben und noch offen sind.

## Behobene Fehler

- Am Monatsende konnten zu lange Arbeitsblöcke entstehen.
- Nach einem zusätzlichen Samstag gab es manchmal nur einen freien Tag.
- Der Übergang zwischen zwei Monaten berücksichtigte nicht alle Ruhetage.
- Wellbeing-Werte zeigten nach Planänderungen alte Zahlen. Sie werden jetzt immer aus dem aktuellen Plan berechnet.
- Eine Aufgabe, die heute fällig ist, gilt nicht mehr als überfällig.
- Leere Listen erzeugten auf dem TV leere Folien.

## Technische Einzelheiten

**Gelöschte Dateien** (gehörten nur zur kurzen Nachtschicht):

- `Backend/scripts/runNightModelSimulation.mjs`
- `Backend/tests/nightBlockSettings.test.js`

**Nicht mehr benutzt, aber noch vorhanden:**

- in `Frontend/src/components/operations/`: `QuickUpdate`, `EscalationAdmin`, `WeeklyActionsAdmin`, `IdeasAdmin`, `HandoverAdmin`, `OperationsLists`, `KpiStatusGrid`, `StatusBadge`, `TvScreenMockup`, `OpsUi`
- in `Frontend/src/components/shiftplan/`: `DraftDayEditor.tsx`, `draftCellIssues.ts` (nur noch vom eigenen Test verwendet)

**Kleinere Bilder:** `odin-go-hero`, `odin-unavailable` und `odin_worldmap` werden jetzt als WebP geladen, das Symbol im Browser-Tab als `favicon-64.png`. Die alten PNG-Dateien liegen noch im Projekt.

**Datenbank:** siehe [Migrationen 121 bis 126](datenbank-migrationen.md).
