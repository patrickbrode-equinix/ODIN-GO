# ODIN GO auf der VM aktualisieren

Diese Anleitung bringt die neue Version auf die VM. PostgreSQL, die drei Container und die Volumes bleiben, wie sie sind. Alle Befehle laufen in einer Shell **auf der VM**.

**Niemals ausführen:** `docker compose down -v`, `docker volume rm` und `scripts/reset-clean-install.sh`. Sie löschen die Daten.

Die Befehle sind aus `docker-compose.yml` abgeleitet und wurden **noch nicht auf der VM ausprobiert**.

## 1. Datenbank sichern

Container finden. Beide Zeilen müssen **genau eine** Kennung ausgeben:

```sh
PG=$(docker ps -q --filter label=com.docker.compose.service=postgres --filter name=postgres); echo "$PG"
BE=$(docker ps -q --filter label=com.docker.compose.service=backend --filter ancestor=odin-shiftplanner-backend:local); echo "$BE"
```

Kommt mehr als eine Kennung, läuft auf der VM noch ein anderes Projekt. Suche dann mit `docker ps` den richtigen Container und setze `PG` oder `BE` von Hand. Bleibe bis zum Ende im selben Fenster, sonst musst du beide neu setzen.

Datenbank und hochgeladene Dateien sichern:

```sh
umask 077
SICHERUNG=~/odin-sicherung-$(date +%Y%m%d-%H%M); mkdir -p "$SICHERUNG"; echo "$SICHERUNG"
docker exec "$PG" pg_dump -U shiftplanner_app -d shiftplanner -Fc > "$SICHERUNG/shiftplanner.dump" && echo "Sicherung fertig"
docker cp "$BE":/app/uploads "$SICHERUNG/uploads"
```

Sicherung prüfen. Die Datei darf nicht leer sein, und die Liste muss Tabellen zeigen:

```sh
ls -lh "$SICHERUNG/shiftplanner.dump"
docker exec -i "$PG" pg_restore --list < "$SICHERUNG/shiftplanner.dump" | grep -c "TABLE DATA"
```

Notiere zwei Werte, die sonst nicht gesichert werden, wenn man nur einzelne Migrationen zurücknimmt:

```sh
docker exec "$PG" psql -U shiftplanner_app -d shiftplanner -c "SELECT code, is_active FROM shift_definitions WHERE UPPER(code) = 'NK'" -c "SELECT id, short_night_mode_enabled, night_planning_mode FROM shift_rotation_rules"
```

**Erst weitermachen, wenn die Sicherung geprüft ist.** Sie enthält Personaldaten und gehört nicht ins Git.

## 2. Dateien übertragen

Der Stack auf der VM holt sich den Stand aus dem Git. Am eigenen Rechner im Projektordner ausführen:

```powershell
powershell -ExecutionPolicy Bypass -File .\push-to-github.ps1
```

Das Skript gleicht das Repository mit dem Ordner ab. Dateien, die es im Ordner nicht mehr gibt, werden auch im Repository entfernt. `.env`, `node_modules` und ZIP-Dateien werden nicht übertragen.

**Ohne Portainer:** Aktualisiere den vorhandenen Projektordner auf der VM. Behalte seinen **Namen** und die Datei `.env`. Docker Compose bildet den Namen der Volumes aus dem Projektnamen, der ohne eigene Angabe vom Ordner kommt. In einem anders benannten Ordner startet ODIN GO mit einer leeren Datenbank.

## 3. Container neu bauen und starten

**Mit Portainer:** Den vorhandenen Stack öffnen und **Pull and redeploy** ausführen. Den Stack nicht löschen. Die Umgebungsvariablen bleiben, neue sind nicht nötig.

**Ohne Portainer**, im Projektordner auf der VM:

```sh
docker compose up -d --build
```

Beim Bauen lädt Docker Pakete aus dem Internet. Schlägt das fehl, siehe [Verbleibende Einschränkungen](einschraenkungen.md#betrieb-und-pakete). Solange der Bau scheitert, laufen die alten Container normalerweise weiter.

## 4. Migrationen prüfen

Die Container haben neue Kennungen. Setze sie deshalb neu:

```sh
PG=$(docker ps -q --filter label=com.docker.compose.service=postgres --filter name=postgres); echo "$PG"
BE=$(docker ps -q --filter label=com.docker.compose.service=backend --filter ancestor=odin-shiftplanner-backend:local); echo "$BE"
docker logs "$BE" 2>&1 | grep MIGRATIONS
docker exec "$PG" psql -U shiftplanner_app -d shiftplanner -c "SELECT filename, applied_at FROM schema_migrations ORDER BY filename DESC LIMIT 6"
```

Richtig ist: Die Liste zeigt **121 bis 126**, und im Protokoll steht `All migrations applied successfully`. Fehlt eine Nummer, sieh mit `docker logs "$BE"` nach dem Fehler und gehe bei Bedarf zu Schritt 6.

```sh
docker ps --format 'table {{.Names}}\t{{.Status}}'
curl -fsS http://127.0.0.1:8080/healthz; echo
curl -fsS http://127.0.0.1:8080/api/health/ready; echo
```

Alle drei Container müssen `healthy` sein. Die letzte Antwort muss `ready: true` enthalten.

## 5. Kontrolle im Browser

Öffne `https://eqx-portal.corp.equinix.com/odin-go/start` und lade die Seite einmal mit Strg+F5 neu.

- [ ] Anmelden klappt.
- [ ] Der bisherige Schichtplan ist vollständig da.
- [ ] Vorhandene Wünsche sind da.
- [ ] Die Schichtplanung zeigt den nächsten Monat ohne Plan an.
- [ ] Unter **Admin → Einstellungen → Einzelne Personen** ist bei Armin Hadic das richtige Konto verknüpft.
- [ ] Ein Testentwurf lässt sich erstellen und ansehen. **Nicht aktivieren**, sonst ersetzt er den gültigen Plan des Monats.
- [ ] Operations, der Bereich Meeting und die TV-Ansicht öffnen sich.
- [ ] Das ODIN-GO-Fenster in Jarvis öffnet sich.

## 6. Weg zurück

Alles, was seit der Sicherung eingegeben wurde, geht dabei verloren. Sichere den neuen Stand vorher wie in Schritt 1 in einen eigenen Ordner, falls du noch etwas daraus brauchst.

**a) Backend anhalten**, damit niemand mehr schreibt:

```sh
docker stop "$BE"
```

**b) Datenbank zurückspielen.** `SICHERUNG` muss auf den Ordner von vor dem Update zeigen. Der erste Befehl prüft das. Fahre nur fort, wenn er „Datei gefunden“ meldet, denn der zweite löscht die aktuelle Datenbank:

```sh
test -s "$SICHERUNG/shiftplanner.dump" && echo "Datei gefunden"
```

```sh
docker exec "$PG" dropdb -U shiftplanner_app --force shiftplanner
docker exec "$PG" createdb -U shiftplanner_app shiftplanner
docker exec -i "$PG" pg_restore -U shiftplanner_app -d shiftplanner --exit-on-error < "$SICHERUNG/shiftplanner.dump" && echo "Zurückgespielt"
```

**c) Alte Programmversion holen.** In einer Kopie des Repositorys am eigenen Rechner den Update-Commit rückgängig machen. `<COMMIT>` ist seine Kennung aus `git log --oneline`:

```sh
git revert --no-edit <COMMIT>
git push
```

Danach in Portainer wieder **Pull and redeploy**. Ohne Portainer den alten Dateistand in denselben Ordner legen und `docker compose up -d --build` ausführen.

**d) Prüfen:** Die Liste der Migrationen aus Schritt 4 endet jetzt mit **120**, und der Plan ist da.

Die Reihenfolge ist wichtig: Startet die neue Version noch einmal mit der alten Datenbank, führt sie die Migrationen sofort wieder aus.

Hochgeladene Dateien liegen in einem eigenen Volume und bleiben bei alldem erhalten. Die Kopie aus Schritt 1 ist nur für den Notfall.
