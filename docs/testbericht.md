# Testbericht, Stand 25.12.2026

## Ergebnis

| Prüfung | Ergebnis |
|---|---|
| Backend-Tests auf Node 20 (wie im Container) | 615 von 616 grün |
| Oberflächentests (Vitest) | 166 grün, 1 übersprungen |
| Test des Oberflächen-Servers | 6 von 6 grün |
| Typprüfung | 1 bekannte alte Meldung in `src/api/api.ts` |
| Produktions-Build | erfolgreich |
| Migrationen 121 bis 126 mit künstlichen Bestandsdaten | zweimal gelaufen, gleiche Zeilenzahl in allen 87 Tabellen |
| Alle Seiten als Admin geöffnet (hell, 1440 px) | kein Absturz, kein seitliches Scrollen der Seite |

Der eine rote Test (`shiftCountdown.test.js`) lädt eine TypeScript-Datei. Das kann Node 20 nicht. Er war schon vorher in GitHub, betrifft nur den Test und ist auf Node 26 grün.

Die Tests liefen gegen eine PGlite-Testdatenbank mit künstlichen Daten, nicht gegen echtes PostgreSQL und nicht gegen echte Daten.

## Vergleich alter und neuer Planer

12 Monate, 40 Personen, 4 Startwerte. Mengenwünsche und Wochenausnahmen fehlen im Vergleich, weil der alte Stand sie nicht kennt.

| Kennzahl | Lauf 1 | Lauf 2 | Lauf 3 | Lauf 4 |
|---|---|---|---|---|
| Wochenenden je Person | 13–19 → 9–19 | 14–21 → 7–19 | 13–20 → 6–19 | 11–20 → 6–19 |
| Größte Abweichung (schlechter) | 6,02 → 9,75 | 5,82 → 11,04 | 6,11 → 8,23 | 7,53 → 8,08 |
| Mittlere Abweichung | 2,59 → 1,76 | 2,23 → 2,28 | 2,24 → 1,62 | 2,59 → 1,62 |
| Wochenenden in Folge | 8 → 4 | 5 → 4 | 8 → 3 | 8 → 4 |
| Erfüllte Wünsche | 100 → 100 % | 100 → 100 % | 100 → 100 % | 100 → 100 % |
| Regelverstöße gesamt | 229 → 151 | 254 → 194 | 200 → 143 | 204 → 148 |
| davon „Schicht nicht zulässig“ (schlechter) | 25 → 30 | 42 → 82 | 14 → 26 | 13 → 24 |
| Ungelöste Konflikte | 34 → 25 | 30 → 22 | 31 → 26 | 29 → 28 |
| Laufzeit (länger, Rechner war ausgelastet) | 8 → 59 s | 9 → 62 s | 6 → 63 s | 3 → 35 s |

Die größte Abweichung hat jeweils eine Person, die einen Wochentag (Dienstag oder Mittwoch) gesperrt hat. Sie bekommt deutlich weniger Wochenenden.

## Bekannte Mängel der Planung

- Die Wochenausnahme „Nacht“ wird oft nicht erfüllt, meist weil die Person im selben Monat schon eine andere Nachtwoche hat. Der Plan nennt den Grund.
- Wer 5 oder 6 Nachtwochen im Quartal wünscht, bekam in den Proben 4.
- Im Probelauf Mai 2027 fehlte an einem Tag eine Person in der Frühschicht. Ab Oktober gab es 5 kritische Hinweise auf zu wenig Stunden.

## Nicht getestet

- Start der Container und Migration auf echtem PostgreSQL mit einer Kopie der echten Daten.
- Die Chrome-Erweiterung in Jarvis mit der neuen Oberfläche.
- Englische Oberfläche und Bedienung nur mit der Tastatur.
- Abrechnung nach dem Entsperren.
- Der Sprung vom Tageshinweis zum richtigen Tag im Entwurf auf dem Handy war nicht zuverlässig zu bestätigen.
- Speichern auf jeder einzelnen Seite der Einstellungen. Geprüft sind „Regeln & Erholung“ und „Planerstellung“.
- TV: Bildschirmschoner, Pause und 4K.
