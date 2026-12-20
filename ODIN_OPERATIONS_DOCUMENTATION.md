# ODIN Operations – Dokumentation

Stand: 2026-12-19 · Modul für Equinix FR2 / Customer Operations (COPS), gebaut als Erweiterung von
ODIN GO (diesem Repository). Diese Datei ist die in der Spezifikation (Abschnitt 42) geforderte
Abschluss-Dokumentation: Architektur, Datenmodell, Berechtigungen, API, TV-Einrichtung,
Benutzerhandbücher, Test-Protokoll und offene Punkte.

## 1. Einordnung in die reale Architektur

Die Spezifikation ging von vier getrennten Produkten ("ODIN Admin", "ODIN Extension", "ODIN Web",
"ODIN Monitor") aus. Diese existieren in diesem Repository nicht als getrennte Codebasen — es gibt
**eine** React-Anwendung ("ODIN GO" / "ODIN Schichtplaner") plus eine Chrome-Extension. Die vier
Bereiche der Spezifikation wurden entsprechend abgebildet:

| Spezifikation | Tatsächliche Umsetzung |
|---|---|
| ODIN Admin – Operations Management | Neuer Tab `operations-admin` in `ADMIN_TABS` der bestehenden Workspace-App (`OdinGoWorkspace.tsx`), Seite `OperationsAdmin.tsx` |
| ODIN Extension – Operations | Neuer Tab `operations` im Chrome-Extension-Seitenpanel (`ChromeExtension/content.js`), lädt dieselbe Workspace-App im iframe |
| ODIN Web – Operations Dashboard | Dieselbe Workspace-App, Route `/odin-go/operations`, sichtbar für Web-Sessions über `WEB_ALLOWED_TAB_IDS` |
| ODIN Monitor – Operations TV Display | Komplett neue, eigenständige Route `/odin-go/operations/display`, zentrales TV-Passwort mit persistenter Sitzung, kein Bezug zu ODIN-Benutzerkonten |

## 2. Datenmodell

Migration `Backend/db/migrations/115_odin_operations.sql`, 13 neue Tabellen (Präfix `ops_`):

- `ops_kpi_definitions` – alle 19 KPIs (11 operative + 8 Workforce + konfigurierbar erweiterbar), ~29 Felder je KPI, inkl. Schwellenwerte, Sichtbarkeit pro Oberfläche, Datenquelle.
- `ops_kpi_values` – periodische Werte, `status` draft/published, `supersedes_id`/`superseded_at` für nachvollziehbare Korrekturen (nie überschrieben, nie gelöscht).
- `ops_escalation_levels` (+ Seed T1/T2/T3), `ops_escalations`.
- `ops_idea_categories` (+ Seed: Process, Safety, Quality, Tools & IT, Workforce, Customer Experience, Other), `ops_improvement_ideas`, `ops_idea_employees`.
- `ops_shift_handovers` (bewusst getrennt von der bereits existierenden, einfacheren `shift_handovers`-Tabelle, die ein anderes, älteres Feature ist).
- `ops_weekly_actions`, `ops_weekly_action_employees`.
- `ops_display_profiles`; `ops_displays` (Altbestand aus der früheren Token-Lösung, nicht mehr verwendet, Daten bleiben erhalten); `ops_tv_settings`, `ops_tv_sessions` (Migration 118).
- `ops_audit_log`.

**Keine neue Mitarbeiter- oder Schichttabelle.** Schichtdaten kommen ausschließlich aus den
bestehenden Tabellen `shifts`, `shift_definitions`, `shift_definition_day_overrides` und
`weekplan_roles`.

Die Migration wurde ausschließlich manuell auf Syntax und Konventionen geprüft — mangels lokal
erreichbarer Postgres-Instanz in dieser Umgebung **nie live ausgeführt**. Vor dem ersten
produktiven Einsatz muss sie in einer echten Datenbankumgebung angewendet und verifiziert werden
(siehe Abschnitt 7).

## 3. Berechtigungskonzept

Wiederverwendet das bestehende binäre Pagekey-System (`requirePageAccess(pageKey, minLevel)`),
keine Parallelstruktur:

- `operations` (view) – reguläre Mitarbeitende: Lesezugriff auf Extension- und Web-Dashboard.
- `operations_admin` (write) – nur Administratoren (`is_root`): vollständiger CRUD-Zugriff im Admin-Bereich.
- TV-Anzeige nutzt **keinen** der beiden Pagekeys und **keine Display-Tokens** mehr. Der Zugang ist ein
  zentrales TV-Passwort (bcrypt-Hash in `ops_tv_settings`, Standard `root` bis zur Änderung). Nach der
  Anmeldung erhält der Browser eine persistente Sitzung als `HttpOnly`, `Secure`, `SameSite=Strict`-Cookie
  (30 Tage, Pfad `/api/operations/display`). Sitzungen werden als SHA-256-Hash in `ops_tv_sessions` gespeichert.
  Eine Passwortänderung widerruft alle Sitzungen. Fehlversuche werden pro IP und global gedrosselt (HTTP 429).
  Eine TV-Sitzung ist ausschließlich lesend und nie eine ODIN-Benutzer- oder Admin-Session.

Zwei Stellen müssen bei einem neuen admin-only Pagekey synchron gehalten werden (beide wurden für
`operations_admin` gepflegt): `Frontend/src/context/AuthContext.tsx` (`ADMIN_PAGE_KEYS`) und
`Frontend/src/router/PageGuard.tsx` (`ADMIN_UNLOCK_PAGE_KEYS`).

## 4. API-Referenz

### 4.1 Admin (`/api/operations/admin/*`, `requireAuth` + `requirePageAccess("operations_admin","write")`)

| Methode | Pfad | Zweck |
|---|---|---|
| GET/POST | `/kpi-definitions` | KPI-Definitionen auflisten / anlegen |
| PUT/DELETE | `/kpi-definitions/:id` | Ändern / archivieren |
| POST | `/kpi-values/draft`, `/kpi-values/bulk-draft` | Entwurf speichern (einzeln / Massenerfassung, "Quick Update") |
| POST | `/kpi-values/publish`, `/kpi-values/bulk-publish` | Veröffentlichen |
| POST | `/kpi-values/copy-previous` | Vorperiode als neuen Entwurf übernehmen (nie automatisch veröffentlicht) |
| GET | `/kpi-values/history` | Verlauf für ein KPI |
| GET/POST | `/escalation-levels`, `/escalations` | Eskalationsstufen / Eskalationen |
| PUT | `/escalations/:id` | Status ändern (berechnet `resolvedAt`/`closedAt`) |
| GET/POST | `/idea-categories`, `/ideas` | Kategorien / Verbesserungsideen |
| PUT | `/ideas/:id` | Status/Zuordnung ändern |
| GET/POST | `/handovers` | Schichtübergaben |
| PUT | `/handovers/:id` | Status ändern |
| GET/POST | `/weekly-actions` | Weekly Actions |
| PUT | `/weekly-actions/:id` | Status/Abschluss ändern |
| GET/POST/PUT | `/display-profiles` | TV-Profile (Slide-Konfiguration) |
| GET/PUT | `/tv-access` | TV-Modus aktivieren/deaktivieren, Profil und Aktualisierungsintervall |
| POST | `/tv-access/password` | Zentrales TV-Passwort festlegen/ändern (widerruft alle TV-Sitzungen) |
| POST | `/tv-access/revoke-sessions` | Alle aktiven TV-Sitzungen beenden |
| GET | `/audit-log` | Änderungsprotokoll |

### 4.2 Mitarbeitende, lesend (`/api/operations/*`, `requireAuth` + `requirePageAccess("operations","view")`)

`GET /kpis`, `/kpis/:id/history`, `/shift-overview`, `/handovers`, `/escalations`, `/ideas`,
`/weekly-actions` — jeweils mit `?surface=web|extension`, filtert nach der passenden
Sichtbarkeits-Spalte (`visibility_web`/`visibility_extension`).

### 4.3 TV-Anzeige (`/api/operations/display/*`, `requireTvSession`, Cookie `odin_tv_session`)

`GET /session` (Status), `POST /login` (Passwort), `POST /logout` sind öffentlich; `/config` und `/data` erfordern die Sitzung.

`GET /config` liefert Display-Identität + Profil. `GET /data` liefert einen einzigen,
vorgefilterten und vorpaginierten Payload (KPIs, Schichtübersicht, Übergaben, Eskalationen, Ideen,
Weekly Actions) — das Display selbst trifft keine Sichtbarkeits- oder Paginierungsentscheidung.

## 5. TV-Einrichtung (Schritt für Schritt)

1. Admin-Bereich → Operations → TV Display → "Neues Profil": Slide-Reihenfolge, Dauer je Kategorie,
   `maxEntriesPerSlide`/`maxKpisPerSlide`/`maxNamesPerSlide`, Namensanzeige-Modus, Aktualisierungsintervall.
2. Admin-Bereich → TV-Zugang: TV-Modus aktiv lassen, Anzeigeprofil und ggf. Aktualisierungsintervall wählen.
   Das Standardpasswort `root` **vor der produktiven Nutzung** unter "TV-Passwort" ändern.
3. Auf dem Kiosk-Gerät `https://<host>/TV` im Vollbild öffnen (Browser-Kiosk-Modus empfohlen), einmal das
   TV-Passwort eingeben. Die Anmeldung bleibt als Cookie erhalten. Die Seite hat
   keine Navigation, keine Scrollbalken, keinen sichtbaren Reload bei Aktualisierung.
4. Passwort kompromittiert → neues TV-Passwort setzen (beendet alle TV-Sitzungen) oder "Alle TV-Sitzungen
   widerrufen". TV-Modus deaktivieren sperrt die Anzeige vollständig.
5. Verbindungsabbruch: Die Seite zeigt weiter die letzten Daten, markiert sie als veraltet, und
   versucht mit steigendem Backoff erneut zu laden — kein endloses Retry-Spam, kein Absturz.
6. Meeting Mode: Mausbewegung/Taste zeigt eine Steuerleiste (Pause/Zurück/Weiter/Auto fortsetzen);
   Leertaste pausiert, Pfeiltasten blättern manuell, Escape kehrt zur Automatik zurück.

## 6. Benutzerhandbücher (Kurzfassung)

**Admin – Quick Update:** Kategorie wählen (Operativ/Workforce), Periode wählen, pro KPI entweder
direkten Wert oder Zähler/Nenner (automatische Prozentberechnung) plus optionalen Kommentar
eingeben, "Entwurf speichern" oder direkt "Speichern & veröffentlichen". "Vorperiode übernehmen"
legt immer einen neuen Entwurf an, nie eine automatische Neuveröffentlichung.

**Admin – KPI-Konfiguration:** Neues KPI anlegen oder bestehendes bearbeiten (Einheit,
Bewertungsrichtung, Schwellenwerte, Sichtbarkeit pro Oberfläche); Verlaufsdiagramm pro KPI
aufklappbar.

**Mitarbeitende (Extension/Web):** Tab "Operations" zeigt eine Übersicht (KPIs außerhalb Ziel,
offene Übergaben, aktive Eskalationen, überfällige Weekly Actions, aktuell im Dienst) sowie
eigene Tabs für Schichtübersicht, Operative/Workforce-Performance, Schichtübergabe, Eskalationen,
Ideen und Weekly Actions. In v1 nur lesend.

## 7. Test-Protokoll (was tatsächlich geprüft wurde)

**Automatisiert, tatsächlich ausgeführt:**
- Backend: `node --check` auf jeder neuen/geänderten Datei; `node --test` komplette Suite:
  **412/412 bestanden** (390 vorher bestehend + 22 neu für dieses Modul).
- Gezielte Unit-Tests: KPI-Status/Trend/Staleness-Bewertung (13 Tests), Schichtfenster-Auflösung
  inkl. Mitternachts- und Monatsübergang (7 Tests), TV-Datenfilterung/Datenschutz (2 Tests).

**Manuell geprüft, nicht automatisiert ausführbar:**
- Frontend-Typsicherheit: **kein TypeScript-Compiler verfügbar** (Equinix-Nexus-Policy blockiert
  `registry.npmjs.org`, worüber dieses Projekt ansonsten `tsc`/`vitest` bezieht). Stattdessen:
  manuelle Code-Durchsicht jeder neuen/geänderten `.tsx`/`.ts`-Datei plus eine
  Klammern-/Bracket-Balance-Prüfung. Das deckt keine Typfehler, keine falschen Prop-Namen und
  keine Laufzeitfehler ab.
- Datenbank-Migration `115_odin_operations.sql`: **nie gegen eine echte Postgres-Instanz
  ausgeführt** (keine lokal erreichbare Datenbank in dieser Umgebung). Muss vor dem ersten
  Einsatz in einer echten Umgebung verifiziert werden.
- Visuelle/End-to-End-Prüfung im Browser (inkl. TV-Seite live): **noch nicht durchgeführt** —
  dafür wird eine laufende Datenbank mit echten (als Test markierten) Daten benötigt.
- Last-/Performance-Tests, Penetrationstests: nicht durchgeführt.

**Sicherheitsrelevanter Befund + Fix (Phase 7):** Die KPI-Übersicht reichte interne
Admin-Kommentarfelder (`comment`, `createdBy`, `updatedBy`, `enteredBy`, `responsibleUserId`)
ungefiltert auch an die TV-Ansicht weiter. Behoben in `Backend/routes/operationsDisplay.js`
(`sanitizeKpiForTv`), mit Regressionstest.

## 8. Bekannte Einschränkungen und offene Punkte

- **POE (Productivity/Operational Efficiency):** Es gibt keine offizielle Equinix-Definition dieser
  Kennzahl. Sie wurde als vollständig generisches, administrierbares KPI-Feld umgesetzt (wie jedes
  andere KPI), **ohne** eine erfundene Formel. Die konkrete Berechnungslogik/Zieldefinition muss
  fachlich festgelegt werden, bevor echte POE-Werte erfasst werden.
- Shift Overview kombiniert aktuell **nicht** mit der vorhandenen `attendance`-Tabelle (manuell
  erfasste, nicht durchgängig vollständige Anwesenheit) — alle Einträge sind bewusst als
  "Scheduled" (geplant), nie als "Present" (anwesend) beschriftet, um keine falsche Aussage zu
  treffen. Eine spätere Erweiterung um echte Anwesenheit ist möglich, aber nicht gebaut.
  (Absenz-/Krankheitsgründe werden an keiner Stelle dieses Moduls abgefragt oder angezeigt.)
- Admin-Oberfläche konsolidiert die in der Spezifikation genannten 11 Unterbereiche auf 8 Tabs
  (KPI-Verlauf ist Teil der KPI-Konfiguration, Archiv ist Teil der jeweiligen Status-Filter,
  Schichtübersicht-Konfiguration entfällt, da Schichtzeiten bereits im bestehenden
  Schichtkonfigurations-Bereich verwaltet werden).
- Keine Excel/CSV/API-Integration für KPI-Werte in v1 (laut Spezifikation bewusst nur manuelle
  Erfassung); jeder KPI-Wert trägt aber bereits ein `dataSource`-Feld (`manual`/`import`/
  `external_api`), sodass eine spätere Integration das Datenmodell nicht ändern muss.
- Dieses Dokument und der gesamte Code wurden ohne produktive Equinix-Daten erstellt; alle
  Beispiele/Platzhalter in der UI sind neutral, nie mit erfundenen "echten" FR2-Kennzahlen gefüllt.

## 9. Abgleich gegen die 43 Spezifikationsabschnitte

Siehe `ODIN_OPERATIONS_SPEC_CHECKLIST.md` für die abschnittsweise Prüfung (erfüllt / mit
Einschränkung erfüllt / offen) gegen den ursprünglichen 43-Abschnitte-Prompt.
