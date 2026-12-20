import { useEffect, useState } from "react";
import { Loader2, ShieldAlert, ShieldCheck, LogOut } from "lucide-react";
import { EnterpriseCard } from "../layout/EnterpriseLayout";
import { FieldHelp } from "./OpsUi";
import {
  adminGetTvAccess, adminUpdateTvAccess, adminSetTvPassword, adminRevokeTvSessions,
  type DisplayProfile, type TvAccessSettings,
} from "../../api/operations";

const inputCls = "rounded-md border border-border/40 bg-background/80 px-2 py-1.5 text-sm text-foreground w-full";
const buttonCls = "inline-flex items-center justify-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50";

const PASSWORD_ERRORS: Record<string, string> = {
  PASSWORD_TOO_SHORT: "Das Passwort muss mindestens 8 Zeichen lang sein.",
  PASSWORD_TOO_LONG: "Das Passwort ist zu lang.",
  PASSWORD_IS_DEFAULT: "Bitte ein anderes Passwort als das Standardpasswort wählen.",
  PASSWORD_REQUIRED: "Bitte ein Passwort eingeben.",
};

function errorMessage(err: any, fallback: string): string {
  const data = err?.response?.data;
  const code = data?.error as string | undefined;
  if (code && PASSWORD_ERRORS[code]) return PASSWORD_ERRORS[code];
  return typeof code === "string" && code.length > 0 ? code : fallback;
}

/**
 * Administration des TV-Zugangs: aktivieren/deaktivieren, zentrales TV-Passwort,
 * Sitzungen widerrufen, Aktualisierungsintervall und angezeigtes Profil.
 */
export default function TvAccessAdmin({ profiles, isGerman }: { profiles: DisplayProfile[]; isGerman: boolean }) {
  const [tv, setTv] = useState<TvAccessSettings | null>(null);
  const [refreshInput, setRefreshInput] = useState<string>("");
  const [profileInput, setProfileInput] = useState<string>("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const de = isGerman;

  async function reload() {
    const settings = await adminGetTvAccess();
    setTv(settings);
    setRefreshInput(settings.refreshIntervalSeconds ? String(settings.refreshIntervalSeconds) : "");
    setProfileInput(settings.profileId ? String(settings.profileId) : "");
  }

  useEffect(() => {
    reload().catch(() => setMessage({ kind: "error", text: de ? "TV-Einstellungen konnten nicht geladen werden." : "Could not load TV settings." }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function run(action: () => Promise<unknown>, okText: string, errorFallback: string) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      await reload();
      setMessage({ kind: "ok", text: okText });
    } catch (err: any) {
      setMessage({ kind: "error", text: errorMessage(err, errorFallback) });
    } finally {
      setBusy(false);
    }
  }

  async function toggleEnabled() {
    if (!tv) return;
    await run(
      () => adminUpdateTvAccess({ enabled: !tv.enabled }),
      tv.enabled
        ? (de ? "TV-Modus deaktiviert. Aktive TV-Sitzungen wurden beendet." : "TV mode disabled. Active TV sessions ended.")
        : (de ? "TV-Modus aktiviert." : "TV mode enabled."),
      de ? "Speichern fehlgeschlagen." : "Save failed.",
    );
  }

  async function saveSettings() {
    const refresh = refreshInput.trim() === "" ? null : Number(refreshInput);
    if (refresh !== null && (!Number.isInteger(refresh) || refresh < 10 || refresh > 3600)) {
      setMessage({ kind: "error", text: de ? "Das Aktualisierungsintervall muss zwischen 10 und 3600 Sekunden liegen." : "Refresh interval must be between 10 and 3600 seconds." });
      return;
    }
    await run(
      () => adminUpdateTvAccess({ refreshIntervalSeconds: refresh, profileId: profileInput ? Number(profileInput) : null }),
      de ? "TV-Einstellungen gespeichert. Das TV übernimmt sie innerhalb von ca. 10 Sekunden." : "TV settings saved. The TV applies them within about 10 seconds.",
      de ? "Speichern fehlgeschlagen." : "Save failed.",
    );
  }

  async function changePassword() {
    if (newPassword !== confirmPassword) {
      setMessage({ kind: "error", text: de ? "Die Passwörter stimmen nicht überein." : "The passwords do not match." });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const res = await adminSetTvPassword({ newPassword, confirmPassword });
      setNewPassword("");
      setConfirmPassword("");
      await reload();
      setMessage({
        kind: "ok",
        text: de
          ? `TV-Passwort geändert. ${res.sessionsRevoked} bestehende TV-Sitzung(en) wurden widerrufen.`
          : `TV password changed. ${res.sessionsRevoked} existing TV session(s) revoked.`,
      });
    } catch (err: any) {
      setMessage({ kind: "error", text: errorMessage(err, de ? "Passwort konnte nicht geändert werden." : "Password could not be changed.") });
    } finally {
      setBusy(false);
    }
  }

  async function revokeSessions() {
    const question = de
      ? "Alle aktiven TV-Sitzungen beenden? Die TVs müssen sich danach erneut mit dem Passwort anmelden."
      : "End all active TV sessions? The TVs will have to sign in again with the password.";
    if (!window.confirm(question)) return;
    await run(
      () => adminRevokeTvSessions(),
      de ? "Alle TV-Sitzungen wurden widerrufen." : "All TV sessions revoked.",
      de ? "Widerrufen fehlgeschlagen." : "Revoke failed.",
    );
  }

  if (!tv) {
    return (
      <EnterpriseCard>
        <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> {de ? "Lade TV-Einstellungen…" : "Loading TV settings…"}</div>
      </EnterpriseCard>
    );
  }

  const passwordValid = newPassword.length >= 8 && newPassword === confirmPassword;

  return (
    <div className="space-y-4">
      {tv.isDefaultPassword && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {de
              ? "Es ist noch das Standardpasswort aktiv. Bitte unten ein eigenes TV-Passwort festlegen, bevor der TV produktiv genutzt wird."
              : "The default password is still active. Please set your own TV password below before using the TV in production."}
          </span>
        </div>
      )}

      <EnterpriseCard>
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              {tv.enabled ? <ShieldCheck className="h-4 w-4 text-emerald-400" /> : <ShieldAlert className="h-4 w-4 text-rose-400" />}
              {de ? "TV-Modus" : "TV mode"}: {tv.enabled ? (de ? "aktiv" : "active") : (de ? "deaktiviert" : "disabled")}
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground">
              {de ? "Aufruf am TV:" : "Open on the TV:"} <code>/TV</code> · {de ? "aktive Sitzungen" : "active sessions"}: {tv.activeSessions}
            </div>
          </div>
          <button type="button" disabled={busy} onClick={() => void toggleEnabled()} className={buttonCls}>
            {tv.enabled ? (de ? "TV-Modus deaktivieren" : "Disable TV mode") : (de ? "TV-Modus aktivieren" : "Enable TV mode")}
          </button>
          <FieldHelp text={tv.enabled
            ? (de ? "Schaltet den TV-Zugang aus. Alle aktiven TV-Sitzungen werden dabei beendet, die Bildschirme zeigen danach nichts mehr an." : "Turns TV access off. All active TV sessions end, and the screens stop showing content.")
            : (de ? "Schaltet den TV-Zugang ein, damit sich die Bildschirme unter /TV anmelden können. Ohne Aktivierung bleiben die TVs gesperrt." : "Turns TV access on so the screens can sign in at /TV. Without activation the TVs stay locked.")} />
        </div>
      </EnterpriseCard>

      <EnterpriseCard>
        <div className="grid gap-3 p-4 md:grid-cols-3">
          <label className="space-y-1 text-xs text-muted-foreground">
            {de ? "Angezeigtes Profil" : "Displayed profile"}
            <FieldHelp text={de
              ? "Welches Display-Profil das TV anzeigt: Layout, Oberleiste und Anzeigezeiten. Ohne Auswahl wird das erste Profil genommen."
              : "Which display profile the TV shows: layout, top bar and timings. Without a choice the first profile is used."} />
            <select className={inputCls} value={profileInput} onChange={(e) => setProfileInput(e.target.value)}>
              <option value="">{de ? "Erstes Profil (Standard)" : "First profile (default)"}</option>
              {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-xs text-muted-foreground">
            {de ? "Aktualisierungsintervall (Sek.)" : "Refresh interval (sec.)"}
            <FieldHelp text={de ? "Wie oft die TVs ihre Daten neu laden, in Sekunden (10 bis 3600). Leer lassen, dann gilt der Wert aus dem Profil." : "How often the TVs reload their data, in seconds (10 to 3600). Leave empty to use the value from the profile."} />
            <input className={inputCls} type="number" min={10} max={3600} placeholder={de ? "wie im Profil" : "as in profile"}
              value={refreshInput} onChange={(e) => setRefreshInput(e.target.value)} />
          </label>
          <div className="flex items-end">
            <button type="button" disabled={busy} onClick={() => void saveSettings()} className={buttonCls}>
              {de ? "Einstellungen speichern" : "Save settings"}
            </button>
            <FieldHelp text={de ? "Speichert Profil und Aktualisierungsintervall für alle TVs. Das TV übernimmt die Werte innerhalb von ca. 10 Sekunden." : "Saves profile and refresh interval for all TVs. The TV applies the values within about 10 seconds."} />
          </div>
        </div>
      </EnterpriseCard>

      <EnterpriseCard>
        <div className="space-y-3 p-4">
          <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            {de ? "TV-Passwort" : "TV password"}
            <FieldHelp text={de
              ? "Ein zentrales Passwort für alle TV-Bildschirme. Wer es eingibt, bekommt eine Sitzung für 30 Tage. Das Passwort mindestens 8 Zeichen, „root“ ist nicht erlaubt. Ein Wechsel meldet alle TV-Sitzungen ab."
              : "One shared password for all TV screens. Whoever enters it gets a session for 30 days. At least 8 characters, „root“ is not allowed. Changing it signs out all TV sessions."} />
          </div>
          <p className="text-[11px] text-muted-foreground">
            {de
              ? "Ein zentrales Passwort für alle TVs. Unabhängig von ODIN-Benutzerkonten. Mindestens 8 Zeichen. Eine Änderung beendet alle bestehenden TV-Sitzungen."
              : "One central password for all TVs, independent of ODIN user accounts. At least 8 characters. Changing it ends all existing TV sessions."}
          </p>
          <div className="grid gap-3 md:grid-cols-3">
            <div className="flex items-center gap-1.5">
              <input className={inputCls} type="password" autoComplete="new-password" placeholder={de ? "Neues Passwort" : "New password"}
                value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
              <FieldHelp text={de ? "Das neue TV-Passwort. Es muss mindestens 8 Zeichen lang sein und darf nicht „root“ sein." : "The new TV password. It must be at least 8 characters long and must not be „root“."} />
            </div>
            <div className="flex items-center gap-1.5">
              <input className={inputCls} type="password" autoComplete="new-password" placeholder={de ? "Neues Passwort bestätigen" : "Confirm new password"}
                value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
              <FieldHelp text={de ? "Hier das neue Passwort noch einmal eintippen. Nur wenn beide Eingaben gleich sind, lässt sich das Passwort festlegen." : "Type the new password once more. The password can only be set if both entries are identical."} />
            </div>
            <div className="flex items-center gap-1.5">
              <button type="button" disabled={busy || !passwordValid} onClick={() => void changePassword()} className={buttonCls}>
                {de ? "Passwort festlegen" : "Set password"}
              </button>
              <FieldHelp text={de ? "Übernimmt das neue TV-Passwort. Danach werden alle bestehenden TV-Sitzungen beendet und die TVs müssen sich neu anmelden." : "Applies the new TV password. All existing TV sessions are then ended and the TVs must sign in again."} />
            </div>
          </div>
          <div className="pt-2">
            <button type="button" disabled={busy || tv.activeSessions === 0} onClick={() => void revokeSessions()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-background/80 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/10 disabled:opacity-40">
              <LogOut className="h-3.5 w-3.5" /> {de ? "Alle TV-Sitzungen widerrufen" : "Revoke all TV sessions"}
            </button>
            <FieldHelp text={de ? "Meldet alle TVs sofort ab. Sie müssen sich danach mit dem TV-Passwort neu anmelden. Das Passwort selbst bleibt gleich." : "Signs out all TVs immediately. They must sign in again with the TV password. The password itself stays the same."} />
          </div>
        </div>
      </EnterpriseCard>

      {message && (
        <div role="status" className={`rounded-lg border p-3 text-xs ${message.kind === "ok" ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200" : "border-rose-500/40 bg-rose-500/10 text-rose-200"}`}>
          {message.text}
        </div>
      )}
    </div>
  );
}
