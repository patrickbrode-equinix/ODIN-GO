# Chrome-Erweiterung: Schichtplaner fuer Jarvis

## Lokal installieren

1. In Chrome `chrome://extensions` oeffnen.
2. Den Entwicklermodus aktivieren.
3. `Entpackte Erweiterung laden` waehlen.
4. Diesen Ordner `ChromeExtension` auswaehlen.
5. In den Erweiterungsdetails `Erweiterungsoptionen` oeffnen.
6. `https://eqx-portal.corp.equinix.com` als ODIN-GO-Adresse speichern und den
   App-Schluessel hinterlegen.

Die Erweiterung akzeptiert fuer Jarvis ausschliesslich HTTPS. Eine HTTP-Adresse
wird mit einer verstaendlichen Mixed-Content-Warnung abgelehnt und weder fuer
das iframe noch fuer API-Aufrufe verwendet.

## Bedienung ab 0.9.32 (isolierter Testbetrieb)

Nach dem Laden von Jarvis erscheint ODIN GO als optisch an die untere
Navigationsleiste angepasster Overlay-Button. In Version 0.9.34 werden
die neun vorhandenen Navigationsflächen im lokalen Browser rein optisch mit
CSS `translate` auf zehn gleichmäßige Plätze verteilt. Das ändert weder
Jarvis-Quellcode noch die Mendix-Aktionen oder das Backend. Die Abstände
werden beim Fenster-Resize neu berechnet; bei nicht erkennbarer Navigation
werden die temporären Verschiebungen zurückgenommen. Der ODIN-GO-Button
ist bewusst **nicht verschiebbar**.

Ein Klick öffnet ODIN GO in einem **eigenständigen Chrome-Fenster**. Der
Remote-iframe befindet sich damit nicht mehr im Mendix-Dokument von Jarvis.
Das reduziert das Risiko eines durch Fokus-/Browsing-Context-Wechsel ausgelösten
Jarvis-Aktionshängers. Es ist eine experimentelle Architekturänderung, noch
kein in der echten Unternehmensumgebung bestätigter Fix.

Die angezeigte Fensteradresse enthält keine API-Schlüssel oder Zugriffstoken.
Diese werden nur kurzfristig in `chrome.storage.session` gehalten und bei
Fensterschließung entfernt. Die Remote-App verwendet wie zuvor einen
query-basierten Zugang im eingebetteten iframe.

**Einschränkung:** Falls der Server den Extension-Ursprung per `frame-ancestors`
oder `X-Frame-Options` blockiert, bleibt das Fenster leer. Bitte in diesem
Fall die Fehlermeldung melden, statt die Einbettungssperre zu umgehen.

Die Jarvis-Benutzeridentität wird über die vorhandene SSO-Prüfung verifiziert.
App-Schlüssel und URL werden durch die vorhandene Managed-Policy bzw.
Extension-Einstellungen bereitgestellt. Jarvis, Backend, VM und DB werden
von dieser Version nicht verändert.

## Update-Modell ab Version 0.9

Die Erweiterung ist eine stabile Bruecke zwischen Jarvis und ODIN GO. Sie
uebernimmt nur die Jarvis-Integration, SSO-Verifizierung, Notifications und das
Oeffnen des Kontextfensters. Navigation, Design und Anwendungsfunktionen werden
von der VM ueber `/odin-go` geladen. Dadurch reicht fuer normale Updates ein
Update der VM; die Erweiterung muss nicht erneut auf allen PCs verteilt werden.

Eine neue Erweiterungsversion ist nur noch erforderlich, wenn sich die
Jarvis-Integration, Chrome-Berechtigungen, SSO-Erkennung oder die sichere
Kommunikation zwischen Jarvis und VM selbst aendert.

## Einstellungen zentral verteilen (empfohlen)

Bisher musste jeder Mitarbeiter den App-Schlüssel selbst in den Erweiterungsoptionen eintragen. Fehlt er
oder ist er nach einer Schlüsselrotation veraltet, antwortet das Backend mit „Invalid local application key“
(HTTP 401): Das Profil wird erkannt, aber ODIN GO ist „nicht erreichbar“. Das betrifft nur einzelne PCs.

Ab Version 0.9.14 liest die Erweiterung ihre Einstellungen in dieser Reihenfolge:

1. **Unternehmens-Richtlinie** (`chrome.storage.managed`, Schema: `managed_schema.json`)
2. Werte, die auf diesem PC in den Optionen gespeichert wurden
3. Chrome-Sync des Profils

Die IT kann `plannerUrl` und `apiKey` per Chrome-Richtlinie für alle PCs setzen (Intune/GPO,
Richtlinie „3rdparty“ der Erweiterung), z. B.:

```json
{
  "3rdparty": {
    "extensions": {
      "<Erweiterungs-ID>": {
        "plannerUrl": "https://eqx-portal.corp.equinix.com",
        "apiKey": "<SHIFTPLANNER_API_KEY>"
      }
    }
  }
}
```

Diese Werte haben Vorrang, die Optionsseite zeigt sie gesperrt an. Bei einer Schlüsselrotation reicht dann
eine einzige Änderung der Richtlinie. Den Schlüssel nicht in das Repository schreiben.

## Jarvis-Benutzer erkennen

Der Benutzer wird zuerst aus dem sichtbaren Jarvis-Profil gelesen. Ist es nicht geöffnet oder anders aufgebaut,
liest die Erweiterung ihn aus der Mendix-Sitzung der Seite (`mx.session`). Dafür braucht sie die
Berechtigung `scripting`.

## Mitarbeiter-Erkennung in Version 0.9.35

Die aktuelle Jarvis-/Mendix-Sitzung hat Vorrang vor einer E-Mail im sichtbaren Profil.
Die Erweiterung speichert Benutzeridentitäten nicht mehr dauerhaft im lokalen Chrome-Speicher.
Sie sendet nur den tatsächlich ermittelten Jarvis-Benutzernamen sowie eine im Profil/Mendix
vorhandene E-Mail an den bestehenden Backend-Endpunkt `standalone-identity/verify`.
Wird ein Benutzer dort als nicht zugeordnet gemeldet, muss die Zuordnung auf der VM
überprüft werden; sie wird niemals in der Erweiterung erfunden oder umgangen.
Ein erneuter Klick auf ODIN GO startet die Prüfung sofort erneut.

## Version 0.9.36 – ODIN-GO-Button im Look der Mendix-Buttons

- Schriftgröße des Labels wird an der real gerenderten Textbreite von „Priority List" kalibriert (unabhängig von Zoom/Transform in Jarvis), Minimum 10 px.
- Icon wird direkt am nativen Footer-Eintrag gemessen (`a > .glyphicon` bzw. `a > img`, ca. 20 px); keine Mindestgröße mehr.
- Hover-Farbe `#7ac558` wie der aktive Jarvis-Eintrag.
- Fallback-Schrift 12 px statt 11 px.

## Version 0.9.37 – Klick auf ODIN GO öffnet das Fenster immer

- Das Öffnen des ODIN-GO-Fensters wartet nicht mehr unbegrenzt auf das Backend. Einstellungen, Identitätsprüfung und Admin-Sitzung bekommen höchstens 2,5–3 Sekunden; danach wird das Fenster trotzdem geöffnet. Bei einem Backend-Ausfall (504) passierte vorher beim Klick scheinbar nichts.
- Übersprungene Schritte stehen als `[ODIN GO][OPEN] …` in der Konsole.

## Version 0.9.38 – Notifications als eigenes Fenster

- Notifications und Anweisungen erscheinen in einem eigenen Chrome-Fenster (`notification.html`) und nicht mehr als Karte innerhalb von Jarvis. Jarvis/Mendix bleibt davon unberührt.
- „Verstanden" bestätigt die Notification (wie bisher serverseitig) und schließt das Fenster; danach folgt die nächste. Wird das Fenster ohne Bestätigung geschlossen (X oder Esc), bleibt die Notification für diese Sitzung ausgeblendet.
- Pro Notification öffnet sich nur ein Fenster; ist es schon offen, wird es nach vorne geholt.
- Fallback: Kann Chrome das Fenster nicht öffnen, wird die Karte wie früher in der Seite gezeigt.
