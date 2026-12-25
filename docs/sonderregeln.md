# Sonderregeln für einzelne Personen

Manche Personen haben eine feste Vereinbarung, die immer gelten muss. Dafür gibt es Sonderregeln. Sie gehen allen Wünschen und der Optimierung vor.

Eine Sonderregel sagt: **In jedem Monat arbeitet die Person eine bestimmte Zahl ganzer Wochen in einer Schicht und sonst in einer anderen. Am Wochenende hat sie keinen regulären Dienst.**

| Angabe | Erlaubt |
| --- | --- |
| Person | ein Konto aus der Benutzerverwaltung |
| Schicht der Blockwoche | E1, E2, L1 oder L2 |
| Schicht der übrigen Wochen | E1, E2, L1 oder L2, aber eine andere |
| Blockwochen pro Monat | 1 bis 3 |
| Notiz | freiwillig |

Eine Blockwoche geht von Montag bis Freitag. Nachtschichten sind mit Sonderregeln nicht möglich.

## Die Regel für Armin Hadic

- In jedem Kalendermonat eine vollständige Woche **L2**, Montag bis Freitag
- An allen übrigen Arbeitstagen **E1**
- Kein regulärer Wochenenddienst

Die Regel ist fest verankert. Sie lässt sich nicht ändern, ausschalten oder löschen. Ändern lässt sich nur das verknüpfte Benutzerkonto. Sie ist zusätzlich im Programm eingebaut und gilt auch, wenn der Eintrag in der Datenbank fehlt.

**Bitte nach dem Update prüfen,** ob das richtige Konto verknüpft ist. Ohne Konto sucht ODIN GO nach dem Namen. Passen mehrere Personen, wirkt die Regel bei niemandem.

## Eine Regel anlegen

1. In den Einstellungen der Schichtplanung **Personen & Sonderregeln** öffnen.
2. Auf **Sonderregel hinzufügen** klicken.
3. Person, beide Schichten und Zahl der Blockwochen wählen.
4. Auf **Sonderregel speichern** klicken.

Die Regel gilt ab der nächsten Planerstellung. Vorhandene Pläne ändern sich nicht. Jede Person kann nur eine Sonderregel haben. Selbst angelegte Regeln lassen sich bearbeiten, ausschalten und löschen. Nötig ist das Schreibrecht für die Schichtplanung.

## Welche Woche wird zur Blockwoche?

Montag bis Freitag müssen ganz im selben Monat liegen, ohne Feiertag und ohne Abwesenheit. Davon nimmt ODIN GO die Woche, die etwa vier Wochen nach der letzten Blockwoche liegt. Ist keine frühere bekannt, nimmt es die zweite mögliche Woche.

## Was passiert bei Konflikten?

| Situation | Was ODIN GO macht |
| --- | --- |
| Urlaub, Krankheit, Abwesenheit, Feiertag | Der Tag bleibt frei. |
| Keine passende Woche im Monat | Die Regel wird nicht erzwungen. Der Plan meldet den Konflikt mit dem Grund je Woche. |
| Wunsch passt nicht zur Regel | Die Regel gilt. |
| Optimierung möchte Wochen tauschen | Die Wochen dieser Person sind gesperrt. |
| Vergleich der Wochenenden | Die Person wird nicht mit anderen verglichen. |

## Technische Einzelheiten

Berechnung: `Backend/lib/specialRules.js`. Schnittstelle: `/api/shift-config/special-rules`. Tabelle: `shiftplan_special_rules`. Regeltyp: `monthly_block`. Anlegen, Ändern und Löschen stehen im Änderungsprotokoll.
