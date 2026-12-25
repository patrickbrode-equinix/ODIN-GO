import { useState } from "react";
import { Copy, ExternalLink, KeyRound, LogOut } from "lucide-react";
import { adminRevokeTvSessions, adminSetTvPassword, adminUpdateTvAccess, type TvAccessSettings } from "../../api/operations";
import { OpsButton, OpsDialog, OpsField, OpsNotice, OpsPill, OpsToggle } from "./OpsKit";
import { errorText } from "./useOpsData";

/* ------------------------------------------------------------------ */
/* Start a TV in three steps: password, address, done.                  */
/* ------------------------------------------------------------------ */

const PASSWORD_ERRORS: Record<string, [string, string]> = {
  PASSWORD_TOO_SHORT: ["Das Passwort braucht mindestens 8 Zeichen.", "The password needs at least 8 characters."],
  PASSWORD_TOO_LONG: ["Das Passwort ist zu lang.", "The password is too long."],
  PASSWORD_IS_DEFAULT: ["Bitte nimm ein anderes Passwort als das Standardpasswort.", "Please choose something other than the default password."],
  PASSWORD_REQUIRED: ["Bitte gib ein Passwort ein.", "Please enter a password."],
};

type Message = { tone: "good" | "critical"; text: string } | null;

export default function TvAccessAdmin({ tv, onChanged, isGerman }: { tv: TvAccessSettings; onChanged: () => void; isGerman: boolean }) {
  const say = (de: string, en: string) => (isGerman ? de : en);
  const [dialog, setDialog] = useState<"password" | "signout" | "off" | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const address = `${window.location.origin}/TV`;

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await action();
      setDialog(null);
      setMessage({ tone: "good", text: done });
      onChanged();
    } catch (error) {
      setMessage({ tone: "critical", text: errorText(error, say("Das hat nicht geklappt. Bitte versuche es noch einmal.", "That did not work. Please try again.")) });
      setDialog(null);
    } finally { setBusy(false); }
  }

  const screens = tv.activeSessions === 0 ? say("Noch kein Bildschirm angemeldet", "No screen signed in yet")
    : tv.activeSessions === 1 ? say("1 Bildschirm angemeldet", "1 screen signed in") : say(`${tv.activeSessions} Bildschirme angemeldet`, `${tv.activeSessions} screens signed in`);

  return (
    <section className="ops-card ops-card-pad ops-stack">
      <div className="tvp-title"><h2 className="ops-h2">{say("Bildschirm starten", "Start a screen")}</h2><OpsPill tone={tv.enabled && tv.activeSessions ? "good" : "neutral"}>{tv.enabled ? screens : say("Ausgeschaltet", "Switched off")}</OpsPill></div>
      {message ? <OpsNotice tone={message.tone}>{message.text}</OpsNotice> : null}
      <ol className="tvp-steps">
        <li><b>{say("Passwort festlegen", "Set a password")}</b>
          <p>{tv.isDefaultPassword ? say("Noch gilt das Standardpasswort. Lege zuerst ein eigenes fest.", "The default password is still active. Set your own first.") : say("Ein eigenes Passwort ist gesetzt. Es gilt für alle Bildschirme.", "Your own password is set. It applies to all screens.")}</p>
          <OpsButton kind={tv.isDefaultPassword ? "primary" : "plain"} icon={KeyRound} onClick={() => setDialog("password")}>{tv.isDefaultPassword ? say("Passwort festlegen", "Set password") : say("Passwort ändern", "Change password")}</OpsButton></li>
        <li><b>{say("Am Fernseher diese Adresse öffnen", "Open this address on the TV")}</b>
          <p><code>{address}</code></p>
          <div className="ops-inline">
            <OpsButton kind="plain" icon={Copy} onClick={() => void navigator.clipboard?.writeText(address).then(() => setMessage({ tone: "good", text: say("Adresse kopiert.", "Address copied.") })).catch(() => undefined)}>{say("Kopieren", "Copy")}</OpsButton>
            <OpsButton kind="plain" icon={ExternalLink} onClick={() => window.open(address, "_blank", "noopener")}>{say("Hier ansehen", "View here")}</OpsButton>
          </div></li>
        <li><b>{say("Passwort eingeben, fertig", "Enter the password, done")}</b>
          <p>{say("Danach läuft der Bildschirm 30 Tage ohne neue Anmeldung. In der Besprechung: Pfeiltasten blättern, Leertaste hält an, F zeigt das Vollbild.", "The screen then runs for 30 days without signing in again. In the meeting: arrow keys turn pages, space pauses, F shows full screen.")}</p></li>
      </ol>
      <OpsToggle checked={tv.enabled} title={say("TV-Bildschirme eingeschaltet", "TV screens switched on")} text={say("Aus: Alle Bildschirme werden abgemeldet und zeigen nichts mehr.", "Off: all screens are signed out and show nothing.")}
        onChange={(next) => (next ? void run(() => adminUpdateTvAccess({ enabled: true }), say("Eingeschaltet.", "Switched on.")) : setDialog("off"))} />
      {tv.activeSessions > 0 ? <div><OpsButton kind="quiet" icon={LogOut} onClick={() => setDialog("signout")}>{say("Alle Bildschirme abmelden", "Sign out all screens")}</OpsButton></div> : null}

      {dialog === "password" ? <PasswordDialog isGerman={isGerman} onClose={() => setDialog(null)} onDone={(count) => { setDialog(null); setMessage({ tone: "good", text: count ? say("Passwort gespeichert. Alle Bildschirme müssen es jetzt neu eingeben.", "Password saved. All screens must enter it now.") : say("Passwort gespeichert.", "Password saved.") }); onChanged(); }} /> : null}
      {dialog === "signout" || dialog === "off" ? (
        <OpsDialog title={dialog === "off" ? say("TV-Bildschirme ausschalten?", "Switch off the TV screens?") : say("Alle Bildschirme abmelden?", "Sign out all screens?")}
          text={dialog === "off" ? say("Alle Bildschirme zeigen danach nichts mehr. Du kannst sie jederzeit wieder einschalten, das Passwort muss dann neu eingegeben werden.", "All screens then show nothing. You can switch them on again at any time; the password must be entered again.") : say("An jedem Fernseher muss danach das TV-Passwort neu eingegeben werden.", "The TV password must then be entered again on every TV.")}
          onClose={() => setDialog(null)} closeLabel={say("Schließen", "Close")}
          footer={<><OpsButton kind="plain" onClick={() => setDialog(null)}>{say("Abbrechen", "Cancel")}</OpsButton>
            <OpsButton kind="danger" busy={busy} onClick={() => void run(dialog === "off" ? () => adminUpdateTvAccess({ enabled: false }) : adminRevokeTvSessions, dialog === "off" ? say("Ausgeschaltet.", "Switched off.") : say("Alle Bildschirme sind abgemeldet.", "All screens are signed out."))}>{dialog === "off" ? say("Ausschalten", "Switch off") : say("Abmelden", "Sign out")}</OpsButton></>}>{null}</OpsDialog>
      ) : null}
    </section>
  );
}

function PasswordDialog({ isGerman, onClose, onDone }: { isGerman: boolean; onClose: () => void; onDone: (revoked: number) => void }) {
  const say = (de: string, en: string) => (isGerman ? de : en);
  const [first, setFirst] = useState("");
  const [second, setSecond] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    if (first.length < 8) { setError(say(...PASSWORD_ERRORS.PASSWORD_TOO_SHORT)); return; }
    if (first !== second) { setError(say("Die beiden Eingaben sind nicht gleich.", "The two entries are not the same.")); return; }
    setBusy(true);
    setError(null);
    try { onDone((await adminSetTvPassword({ newPassword: first, confirmPassword: second })).sessionsRevoked); }
    catch (err: any) {
      const known = PASSWORD_ERRORS[err?.response?.data?.error];
      setError(known ? say(...known) : errorText(err, say("Das Passwort konnte nicht gespeichert werden.", "The password could not be saved.")));
    } finally { setBusy(false); }
  }
  return (
    <OpsDialog title={say("TV-Passwort festlegen", "Set the TV password")} text={say("Ein Passwort für alle Bildschirme, mindestens 8 Zeichen. Angemeldete Bildschirme müssen es danach neu eingeben.", "One password for all screens, at least 8 characters. Signed-in screens must enter it again.")} onClose={onClose} closeLabel={say("Schließen", "Close")}
      footer={<><OpsButton kind="plain" onClick={onClose}>{say("Abbrechen", "Cancel")}</OpsButton><OpsButton busy={busy} onClick={() => void save()}>{say("Speichern", "Save")}</OpsButton></>}>
      <form className="ops-stack" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {error ? <OpsNotice tone="critical">{error}</OpsNotice> : null}
        <OpsField label={say("Neues Passwort", "New password")}><input className="ops-input" type="password" autoComplete="new-password" value={first} onChange={(e) => setFirst(e.target.value)} /></OpsField>
        <OpsField label={say("Noch einmal eingeben", "Enter it again")}><input className="ops-input" type="password" autoComplete="new-password" value={second} onChange={(e) => setSecond(e.target.value)} /></OpsField>
        <button type="submit" hidden />
      </form>
    </OpsDialog>
  );
}
