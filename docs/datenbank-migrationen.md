# Datenbank-Migrationen 121 bis 126

Eine Migration ergänzt die Datenbank um etwas Neues. Es gibt sechs neue Dateien in `Backend/db/migrations`.

- Es wird **keine Tabelle, keine Spalte und kein Schichtplan gelöscht**.
- Nur **124** ändert vorhandene Daten. Alle anderen ergänzen nur etwas.
- Sie laufen beim Start des Backends **von selbst**, jede genau einmal.
- Es gibt **keinen automatischen Rückweg**. Sichere vorher die Datenbank, siehe [Update auf der VM](update-anleitung-vm.md).

| Datei | Zweck | Neu in der Datenbank | Vorhandene Daten |
| --- | --- | --- | --- |
| `121_shift_wish_periods_and_week_exceptions.sql` | Wünsche nach Anzahl und Woche | `employee_preferences`: Spalten `shift_quotas`, `week_preferences`, `weekend_late_preferred` | Bisherige Wünsche bleiben. Startwert: kein solcher Wunsch. |
| `122_special_planning_rules.sql` | [Sonderregeln](sonderregeln.md) | Tabelle `shiftplan_special_rules`, darin die Regel für Armin Hadic | Unverändert. Ein Konto wird nur bei genau einem Treffer verknüpft. |
| `123_planning_limits_and_staffing_targets.sql` | Eigene Grenzwerte, Zielbesetzung | Tabelle `shiftplan_employee_limits`, Spalte `target_count` in `staffing_rules` und `staffing_day_limits` | Minimum und Maximum bleiben. Leer bedeutet: kein Zielwert. |
| `124_retire_short_night_shift.sql` | Kurze Nachtschicht stilllegen | Tabelle `shiftplan_short_night_archive` | **Wird geändert**, siehe unten |
| `125_shiftplan_draft_changes.sql` | Verlauf der Änderungen an Entwürfen | Tabelle `shiftplan_draft_changes` | Unverändert. Ältere Änderungen haben keinen Verlauf. |
| `126_operations_meetings.sql` | Themen aus dem Meeting | Tabellen `ops_meeting_topics` und `ops_meeting_entries` | Unverändert |

## Was 124 ändert

| Wo | Vorher | Nachher |
| --- | --- | --- |
| Personen mit kurzem Nachtmodell | `SHORT` | `SEVEN_DAY` (Block mit sieben Nächten) |
| Deren Höchstzahl an Nächten im Monat | zum Beispiel 6, 12, 18 | auf ganze Blöcke aufgerundet: 7, 14, 21 |
| Schicht NK | aktiv | nicht aktiv, aber noch vorhanden |
| Rotationsregeln | kurze Nacht möglich | nur Blöcke mit sieben Nächten |

Die Höchstzahl wird aufgerundet, weil mit weniger als sieben Nächten kein Nachtblock mehr möglich wäre. Alte Pläne mit NK bleiben lesbar, NK zählt dort als normale Nachtschicht.

Die alten persönlichen Werte stehen im Archiv. **Nicht archiviert** ist, ob NK aktiv war und wie die Rotationsregeln standen. Die Update-Anleitung zeigt, wie man beides vorher notiert.

## Zurückgehen

**Empfohlen:** die Sicherung von vor dem Update zurückspielen und die alte Programmversion starten. Die Schritte stehen in der [Update-Anleitung](update-anleitung-vm.md#6-weg-zurück).

**Einzelne Migrationen:** Die Befehle sind aus den Dateien abgeleitet und **nicht ausprobiert**. Halte vorher das Backend an, gehe von der höchsten Nummer zur niedrigsten und starte danach die alte Programmversion. Die neue würde die Migrationen sofort wieder ausführen. Was in den neuen Feldern steht, geht verloren.

```sql
BEGIN;
-- 126
DROP TABLE IF EXISTS ops_meeting_entries;
DROP TABLE IF EXISTS ops_meeting_topics;
-- 125
DROP TABLE IF EXISTS shiftplan_draft_changes;
-- 124: persönliche Werte aus dem Archiv, das Archiv selbst bleibt stehen
UPDATE employee_preferences AS wish
   SET night_model = archive.night_model, max_nights_per_month = archive.max_nights_per_month
  FROM shiftplan_short_night_archive AS archive
 WHERE archive.user_id = wish.user_id;
-- 123
DROP TABLE IF EXISTS shiftplan_employee_limits;
ALTER TABLE staffing_rules      DROP COLUMN IF EXISTS target_count;
ALTER TABLE staffing_day_limits DROP COLUMN IF EXISTS target_count;
-- 122
DROP TABLE IF EXISTS shiftplan_special_rules;
-- 121
ALTER TABLE employee_preferences
  DROP COLUMN IF EXISTS shift_quotas,
  DROP COLUMN IF EXISTS week_preferences,
  DROP COLUMN IF EXISTS weekend_late_preferred;
DELETE FROM schema_migrations WHERE filename >= '121_' AND filename < '127_';
COMMIT;
```

Schicht NK und Rotationsregeln musst du danach mit den notierten Werten selbst zurückstellen.

## Technische Einzelheiten

- Erledigte Migrationen stehen in `schema_migrations`, Spalte `filename`, mit vollem Dateinamen.
- Jede Datei läuft in einer eigenen Transaktion. Bei einem Fehler wird sie zurückgenommen, die folgenden laufen nicht.
- Eine Sperre verhindert, dass zwei Backends gleichzeitig Migrationen ausführen.
- Die Einstellungen der Optimierung liegen in `app_settings` unter `shiftplan.optimization`. Ohne Eintrag gelten die Standardwerte aus `Backend/lib/optimizationSettings.js`.
- Geprüft wurde auf einer nachgebildeten Datenbank (PGlite) mit Testdaten, **nicht** auf echtem PostgreSQL 15 und nicht mit echten Daten.
