# Verbleibende Einschränkungen

## Noch nicht geprüft

- **Echtes PostgreSQL 15:** Getestet wurde auf einer nachgebildeten Datenbank (PGlite).
- **Docker:** Die Container wurden mit dem neuen Stand noch nicht gebaut und gestartet.
- **Echte Daten:** Alle Prüfungen liefen mit Testdaten.
- **Befehle zum Zurückgehen:** Sie wurden nicht ausprobiert.

Mache deshalb vor dem Update eine Sicherung und prüfe danach die [Liste in der Anleitung](update-anleitung-vm.md#5-kontrolle-im-browser).

## Planung

- **5 oder 6 Nachtwochen im Quartal** werden meist nicht erreicht. In den Testläufen waren es je nach Wochenendabstand 3 bis 5. Freie Tage nach der Nacht und der Abstand zwischen Wochenenden lassen selten mehr zu.
- **Zwei Nachtwochen in einem Monat** gelingen nicht immer.
- **Wochenenden in Folge** lassen sich nicht ganz vermeiden. ODIN GO verringert sie, schließt sie aber nicht aus.
- **Im Februar** fehlten in den Testläufen im Schnitt etwa 16 Stunden zum Monatssoll. Das war schon vorher so.
- **Geplant werden kann nur 2027.** Andere Jahre lehnt der Generator ab.
- **Einzelne Wochen:** Es gibt dafür nur eine Schnittstelle, keinen Knopf. Wird so ein Entwurf aktiviert, ersetzt er den Plan des **ganzen Monats**. Bitte nicht aktivieren.
- **Kalenderwoche:** Der 01.03.2027 liegt in Woche 9, nicht in Woche 10 wie im Beispiel der Vorgabe.

## Oberfläche

- **Nur Deutsch:** Meldungen des Servers, Auswertung und Erklärung zum Plan sowie die TV-Texte erscheinen auch in der englischen Oberfläche auf Deutsch.
- **TV:** Gespeicherte TV-Profile bekommen die neue Übersichtsfolie nicht von selbst. Sie muss dort hinzugefügt werden.
- **Alte Entwürfe:** Die Erklärung zeigt nur, was damals gespeichert wurde.

## Anmeldung

- Die Webanmeldung über authentik ist nur für Admins möglich.
- Die Signatur des Anmelde-Tokens (`id_token`) wird nicht geprüft. Das war schon vorher so.

## Betrieb und Pakete

- **Öffentliche Paketquelle:** `Backend/package-lock.json` und `Frontend/package-lock.json` verweisen auf ein öffentliches Paketverzeichnis. Das widerspricht der Equinix-Vorgabe. Richtig wäre `https://nexus.equinix.com/repository/Equinix-NPM-Release/`.
- **Gesperrtes Paket:** `rollup` 4.57.1 war über Nexus nicht abrufbar. Ein sauberes `npm ci` für das Frontend war dort deshalb nicht möglich. Eine Ausnahme beantragst du über die [Anleitung zum Nexus-Waiver](https://equinixjira.atlassian.net/wiki/spaces/ISHC/pages/148837761062/How+to+request+a+Nexus+waiver).
- **Basisimage:** Backend und Frontend nutzen `node:20-alpine`. Vorgesehen ist das InfoSec-Basisimage von `https://appsec.docker.equinix.com/` mit fester Version.

Lock-Dateien und `docker-compose.yml` sind gegenüber der vorherigen Version unverändert.
