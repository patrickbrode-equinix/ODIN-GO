/* ------------------------------------------------ */
/* ADMIN SETTINGS PAGE                              */
/* One grouped menu for all planning settings       */
/* ------------------------------------------------ */

import { useMemo, useState, type FormEvent } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { BellRing, Building2, CalendarClock, KeyRound, LayoutDashboard, MoonStar, Search, Settings, Sliders, UserCog, Users, Scale, type LucideIcon } from "lucide-react";
import { EnterpriseCard } from "../layout/EnterpriseLayout";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { api } from "../../api/api";
import { OpsIntro } from "../operations/OpsKit";
import { ShiftPlanningSettingsPanel } from "./ShiftAdminSettings";
import StaffingLimitsTab from "./StaffingLimitsTab";
import AccessDenied from "./AccessDenied";
import { FieldHelp } from "../ui/FieldHelp";
import { findPages, resolveSection, SETTINGS_PAGES, SETTINGS_SECTIONS, type SettingsPageId } from "../settings/settingsMenu";
import "../../styles/settings.css";

const ICONS: Record<SettingsPageId, LucideIcon> = {
  start: LayoutDashboard, shifts: CalendarClock, staffing: Users, rules: MoonStar, wishes: Scale, generator: Sliders,
  people: UserCog, exceptions: BellRing, special: Building2, password: KeyRound,
};

export default function AdminSettings() {
  const { language } = useLanguage();
  const isGerman = language === "de";
  const { canAccess } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const pages = useMemo(() => SETTINGS_PAGES.filter((page) => canAccess(page.access, "view")), [canAccess]);

  const target = resolveSection(searchParams.get("section"));
  if (target.route) {
    // Team workload and logs have their own pages now; old links still lead there.
    const rest = new URLSearchParams(searchParams);
    rest.delete("section");
    const text = rest.toString();
    return <Navigate to={`/odin-go/${target.route}${text ? `?${text}` : ""}`} replace />;
  }
  if (pages.length === 0) return <AccessDenied />;

  const active = pages.find((page) => page.id === target.page) ?? pages[0];
  const open = (id: SettingsPageId) => {
    setQuery("");
    if (id === active.id) return;
    setSearchParams((current) => { const next = new URLSearchParams(current); next.set("section", id); return next; });
    api.post("/activity/log", { action: "TAB_SELECT", module: "ADMIN_SETTINGS", details: { tab: id, location: "/admin-settings" } }).catch(() => {});
  };
  const found = findPages(pages, query);
  const planning = pages.some((page) => page.group);

  return (
    <div className="ops-page">
      <OpsIntro icon={Settings} area="admin" title={isGerman ? "Einstellungen" : "Settings"} text={isGerman ? "Hier legst du fest, wie ODIN den Dienstplan erstellt. Wähle links ein Thema oder suche danach." : "This is where you decide how ODIN creates the shift plan. Choose a topic on the left or search for it."} />
      <div className="set-layout">
        <aside className="set-menu">
          <label className="plan-search">
            <Search aria-hidden="true" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && query.trim() && found[0]) open(found[0].id); }} placeholder={isGerman ? "Suchen, z. B. Nacht" : "Search, e.g. night"} aria-label={isGerman ? "Einstellung suchen" : "Search settings"} />
          </label>
          <select className="ops-input set-menu-select" aria-label={isGerman ? "Thema wählen" : "Choose a topic"} value={active.id} onChange={(event) => open(event.target.value as SettingsPageId)}>
            {pages.map((page) => <option key={page.id} value={page.id}>{isGerman ? page.de : page.en}</option>)}
          </select>
          <nav aria-label={isGerman ? "Einstellungsbereiche" : "Settings areas"} data-searching={query.trim() ? "" : undefined}>
            {SETTINGS_SECTIONS.map((section) => {
              const items = found.filter((page) => page.section === section.id);
              return items.length === 0 ? null : (
                <div key={section.id}>
                  <h2>{isGerman ? section.de : section.en}</h2>
                  {items.map((page) => {
                    const Icon = ICONS[page.id];
                    return (
                      <button key={page.id} type="button" aria-current={page.id === active.id ? "page" : undefined} onClick={() => open(page.id)}>
                        <Icon aria-hidden="true" />
                        <span><b>{isGerman ? page.de : page.en}</b><small>{isGerman ? page.textDe : page.textEn}</small></span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
            {found.length === 0 ? <p>{isGerman ? "Nichts gefunden. Versuche ein anderes Wort." : "Nothing found. Try another word."}</p> : null}
          </nav>
        </aside>
        <main className="set-content">
          {/* Pages stay mounted, so that unsaved changes survive a change of the topic. */}
          {planning ? <div hidden={!active.group}><ShiftPlanningSettingsPanel embedded group={active.group ?? "overview"} /></div> : null}
          {planning ? <div hidden={active.id !== "staffing"}><StaffingLimitsTab /></div> : null}
          {active.id === "password" ? <AdminPasswordTab /> : null}
        </main>
      </div>
    </div>
  );
}

function AdminPasswordTab() {
  const { language } = useLanguage();
  const isGerman = language === "de";
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setMessage(null);
    if (!currentPassword || !newPassword || !confirmPassword) {
      setMessage({ ok: false, text: isGerman ? "Bitte alle Felder ausfüllen." : "Please fill in all fields." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setMessage({ ok: false, text: isGerman ? "Die neuen Passwörter stimmen nicht überein." : "The new passwords do not match." });
      return;
    }
    setBusy(true);
    try {
      await api.post("/standalone-admin/change-password", { currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setMessage({ ok: true, text: isGerman ? "Admin-Passwort erfolgreich geändert." : "Admin password changed successfully." });
    } catch (error: any) {
      setMessage({ ok: false, text: error?.response?.data?.message || (isGerman ? "Passwort konnte nicht geändert werden." : "Password could not be changed.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <EnterpriseCard>
      <div className="mb-5 flex items-start gap-3">
        <KeyRound className="mt-0.5 h-5 w-5 text-slate-500" />
        <div>
          <h3 className="text-lg font-semibold text-foreground">{isGerman ? "Admin-Passwort ändern" : "Change admin password"}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{isGerman ? "Patrick Brode wird über SSO automatisch erkannt. Alle anderen Admin-Zugriffe bleiben passwortgeschützt." : "Patrick Brode is recognized automatically through SSO. All other admin access remains password protected."}</p>
        </div>
      </div>
      <form onSubmit={submit} className="max-w-xl space-y-4">
        <label className="block text-sm text-muted-foreground">{isGerman ? "Altes Passwort" : "Current password"}<FieldHelp text={isGerman ? "Gib dein aktuelles Admin-Passwort ein. Nur wenn es stimmt, kann das neue Passwort gesetzt werden." : "Enter your current admin password. The new password can only be set if this one is correct."} /><input type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground" /></label>
        <label className="block text-sm text-muted-foreground">{isGerman ? "Neues Passwort" : "New password"}<FieldHelp text={isGerman ? "Das neue Admin-Passwort. Wähle ein sicheres Passwort, das du sonst nirgends verwendest." : "The new admin password. Choose a strong password that you do not use anywhere else."} /><input type="password" autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground" /></label>
        <label className="block text-sm text-muted-foreground">{isGerman ? "Neues Passwort wiederholen" : "Repeat new password"}<FieldHelp text={isGerman ? "Gib das neue Passwort noch einmal ein. Beide Eingaben müssen gleich sein, sonst wird nichts gespeichert." : "Type the new password again. Both entries must match, otherwise nothing is saved."} /><input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground" /></label>
        {message && <div className={`rounded-lg border px-3 py-2 text-sm ${message.ok ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" : "border-red-500/40 bg-red-500/10 text-red-300"}`}>{message.text}</div>}
        <button type="submit" disabled={busy} className="min-h-10 rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-60">{busy ? (isGerman ? "Wird gespeichert..." : "Saving...") : (isGerman ? "Passwort speichern" : "Save password")}</button><FieldHelp label={isGerman ? "Hilfe zu Passwort speichern" : "Help for save password"} text={isGerman ? "Speichert das neue Admin-Passwort. Danach gilt es sofort beim nächsten Admin-Login." : "Saves the new admin password. It applies right away at the next admin login."} />
      </form>
    </EnterpriseCard>
  );
}
