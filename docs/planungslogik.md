# Wie ein Plan entsteht

## Kurz gesagt

ODIN GO setzt zuerst alles, was fest ist. Danach teilt es Tag für Tag ein, gleicht Stunden aus und tauscht zum Schluss ganze Wochen, damit der Plan gerechter wird. Am Ende prüft es den Plan und meldet, was nicht ging. Das Ergebnis ist ein **Entwurf**. Gültig wird er erst, wenn ihn die Planung aktiviert.

## Welche Regel geht vor?

1. **Gesetz und Sicherheit:** Ruhezeiten, Arbeitstage in Folge, höchstens zwei Nachtwochen im Monat
2. **Abwesenheiten, Sperren und [Sonderregeln](sonderregeln.md)**
3. **Verbindliche Vorgaben der Admins**
4. **Wünsche:** Woche vor Monat, Monat vor allgemein
5. **Ziele der Optimierung**, zum Beispiel gerechte Wochenenden

Ein Wunsch kann nie eine Regel darüber aufheben. Innerhalb der Wünsche geht ein Ausschluss („möchte ich nicht“) einer Vorliebe vor. Widersprüchliche Wünsche lassen sich speichern, die Wunschseite erklärt aber den Widerspruch.

## Die Schritte

1. **Ausgangslage:** Personen, Abwesenheiten, Wünsche und Regeln laden
2. **Übergang:** laufende Blöcke und nötige freie Tage aus dem Vormonat übernehmen
3. **Festes zuerst:** Sonderregeln, DBS und auf Wunsch von Hand gesetzte Schichten
4. **Tag für Tag einteilen:** zuerst das Minimum jeder Schicht, dann weitere Plätze
5. **Ausgleichen:** fehlende Stunden, Nacht, Colo und Lücken füllen
6. **Wochen tauschen:** Zwei Personen tauschen ganze Kalenderwochen. Die Besetzung bleibt gleich. Ein Tausch, der eine harte Regel verschlechtert, wird abgelehnt.
7. **Prüfen und erklären**

Wochen, die zu einer Sonderregel, zu Colo, zu DBS oder zu einer Handänderung gehören, werden nicht getauscht.

## Nacht- und Spätwochen

- **Nachtwoche:** eine Kalenderwoche mit mindestens einer Nachtschicht
- **Spätwoche:** mindestens die Hälfte der Arbeitstage ist Spätschicht

| Wunsch | Pro Monat | Pro Quartal |
| --- | --- | --- |
| Nachtwochen | 0 bis 2 | 0 bis 6 |
| Spätwochen | 0 bis 4 | 0 bis 12 |

Je Art gilt entweder ein Monats- oder ein Quartalswunsch, nie beide. Quartalswünsche werden möglichst gleichmäßig auf drei Monate verteilt. Was in einem Monat fehlt, wandert in die folgenden. Die Menge ist im Standard ein Ziel und keine Garantie.

**Eine Woche gehört zu dem Monat, in dem ihr Donnerstag liegt.** So wird eine Woche über den Monatswechsel nur einmal gezählt. Beispiel: Der 01.03.2027 ist ein Montag und beginnt Kalenderwoche 9.

## Wochenenden gerecht verteilen

ODIN GO berechnet für jede Person einen fairen Anteil. Wer oft abwesend war, muss Wochenenden nicht nachholen. Im Standard zählen die letzten sechs Monate mit. Samstag und Sonntag zusammen sind **ein** Wochenende.

Der **Gerechtigkeitswert** geht bis 100. 100 heißt: genau der faire Anteil.

`Wert = 100 × max(0, 1 − |Abweichung| ÷ max(2, erwartete Wochenenden))`

Beispiel: Erwartet sind 4, gearbeitet wurden 5. Der Wert ist 75.

Personen mit Sonderregel, Ausschluss oder Befreiung werden nicht verglichen.

## Über mehrere Monate fortschreiben

Jeder Plan schließt an den Vormonat an. ODIN GO nimmt dafür den gültigen Schichtplan. Gibt es keinen, nimmt es den aktivierten oder sonst den neuesten Entwurf.

Beispiel: Der Plan ist bis Februar fertig. Der Generator schlägt März vor, führt laufende Blöcke weiter und hält freie Tage nach Nacht- und Wochenendarbeit ein.

Werden mehrere Monate zusammen erstellt, plant ODIN GO sie als einen durchgehenden Zeitraum.

## Feiertage

Im Standard arbeitet am Feiertag nur, wer in dieser Woche ohnehin einen langen Block hat: **sieben Tage oder sechs Tage mit Samstag**. Für alle anderen bleibt der Tag frei. Offene Plätze planen die Vorgesetzten selbst. ODIN GO meldet sie als Hinweis, nicht als Fehler.

Heiligabend und Silvester zählen im Standard mit. Auch der DBS-Dienst über die ganze Woche mit Wochenende zählt als langer Block. In den Einstellungen lässt sich die Regel auf „nur ganze Woche“ oder „alle“ umstellen.

**Stunden:**

- Ein freier Feiertag von Montag bis Freitag zählt mit 8 Stunden. Niemand bekommt durch die Regel Minusstunden.
- Ein gearbeiteter Feiertag zählt doppelt.
- An Heiligabend und Silvester zählt die Zeit ab 12 Uhr doppelt.

## Was „nicht gelöst“ bedeutet

Manchmal lassen sich nicht alle verbindlichen Anforderungen gleichzeitig erfüllen, etwa wenn zu viele Personen Urlaub haben. ODIN GO erstellt trotzdem einen Entwurf und kennzeichnet ihn.

| Liste im Entwurf | Bedeutung |
| --- | --- |
| Erfüllte Vorgaben | Diese verbindlichen Punkte stimmen. |
| Nicht vollständig erreichte Ziele | Wünsche oder Ziele, die nicht ganz erreicht wurden |
| Kritische Konflikte | Wichtige Punkte, die du ansehen solltest |
| Nicht lösbare Pflichtvorgaben | Mindestens eine verbindliche Anforderung fehlt |

Beispiele für „nicht gelöst“: Mindestbesetzung fehlt, Ruhezeit verletzt, mehr als zwei Nachtwochen, Sonderregel nicht möglich. Ein solcher Plan lässt sich nur nach ausdrücklicher Bestätigung aktivieren. Das wird protokolliert.

## Technische Einzelheiten

| Thema | Datei in `Backend/` |
| --- | --- |
| Tag für Tag einteilen | `routes/shiftplanControl.js` (`generateShiftPlan`) |
| Abschluss und Reihenfolge | `services/planFinalizer.js` |
| Wochentausch | `lib/planOptimizer.js` |
| Kalender | `lib/planningCalendar.js` |
| Mengenwünsche, Wochenwünsche | `lib/wishQuotas.js`, `lib/weekPreferences.js` |
| Wochenenden, Feiertage | `lib/weekendFairness.js`, `lib/holidayPlanning.js` |
| Zusammenfassung | `lib/planEvaluation.js` |

Beim Aktivieren eines nicht gelösten Plans antwortet das Backend mit `409 UNSOLVED_REQUIREMENTS`, bis `acceptUnsolved: true` mitgeschickt wird.
