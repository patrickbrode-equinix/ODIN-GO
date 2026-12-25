# Dokumentation zu ODIN GO

Jede Seite beginnt in einfacher Sprache. Technische Einzelheiten stehen in eigenen Abschnitten.

| Seite | Für wen | Inhalt |
| --- | --- | --- |
| [Update auf der VM](update-anleitung-vm.md) | Betrieb | Sichern, aktualisieren, prüfen, zurückgehen |
| [Änderungen](aenderungen.md) | alle | Was ist neu, was wurde entfernt, was wurde behoben? |
| [Planungslogik](planungslogik.md) | Planung, Admins | Wie entsteht ein Plan, und welche Regel geht vor? |
| [Sonderregeln](sonderregeln.md) | Planung, Admins | Feste Regeln für einzelne Personen |
| [Datenbank-Migrationen](datenbank-migrationen.md) | Betrieb | Was sich in der Datenbank ändert |
| [Testbericht](testbericht.md) | alle | Was geprüft ist, Vergleich alter und neuer Planer |
| [Verbleibende Einschränkungen](einschraenkungen.md) | alle | Was noch nicht geht oder noch nicht geprüft ist |

ODIN GO besteht aus drei Containern: PostgreSQL (Daten), Backend (Planung und Regeln, nur intern erreichbar) und Frontend (Oberfläche, Port 8080). Datenbank und hochgeladene Dateien liegen in eigenen Volumes und bleiben beim Neubau der Container erhalten.
