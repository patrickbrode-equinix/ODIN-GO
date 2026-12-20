import { useEffect, useMemo, useState } from "react";
import type { TvStatusBarConfig } from "../../api/operationsDisplayClient";
import { FieldHelp } from "./OpsUi";
import TvScreenMockup from "./TvScreenMockup";
import { Plus, Loader2 } from "lucide-react";
import TvAccessAdmin from "./TvAccessAdmin";
import TvLayoutEditor from "./TvLayoutEditor";
import { countItems, resolveLayout, type TvLayoutNode } from "./tvLayout";
import { EnterpriseCard } from "../layout/EnterpriseLayout";
import { useLanguage } from "../../context/LanguageContext";
import {
  adminListDisplayProfiles, adminCreateDisplayProfile, adminUpdateDisplayProfile,
  readKpis, readHandovers, readEscalations, readIdeas, readWeeklyActions, readShiftOverview,
  type DisplayProfile, type ScreensaverMode,
} from "../../api/operations";

const SLIDE_CATEGORIES = [
  { key: "shift_overview", label: "Shift Overview", defaultDuration: 20 },
  { key: "operational_performance", label: "Operational Performance", defaultDuration: 25 },
  { key: "workforce_performance", label: "Workforce Performance", defaultDuration: 25 },
  { key: "shift_handover", label: "Shift Handover", defaultDuration: 30 },
  { key: "escalations", label: "Escalations", defaultDuration: 30 },
  { key: "continuous_improvement", label: "Continuous Improvement", defaultDuration: 25 },
  { key: "weekly_actions", label: "Weekly Actions", defaultDuration: 20 },
];

type SlideRow = { category: string; enabled: boolean; order: number; durationSeconds: number };

function defaultSlideConfig(): SlideRow[] {
  return SLIDE_CATEGORIES.map((c, i) => ({ category: c.key, enabled: true, order: i, durationSeconds: c.defaultDuration }));
}

const inputCls = "rounded-md border border-border/40 bg-background/80 px-2 py-1.5 text-sm text-foreground w-full";

/** Persistente Oberleiste am TV: an/aus und welche Teile (Uhrzeit, Wetter, EQIX-Kurs) gezeigt werden. */
function StatusBarSettings({ value, onChange, isGerman }: {
  value: Partial<TvStatusBarConfig> | undefined;
  onChange: (next: Partial<TvStatusBarConfig>) => void;
  isGerman: boolean;
}) {
  const bar = value ?? {};
  const items: Array<{ key: "showClock" | "showWeather" | "showStock"; de: string; en: string; helpDe: string; helpEn: string }> = [
    { key: "showClock", de: "Uhrzeit & Datum", en: "Clock & date", helpDe: "Blendet Uhrzeit und Datum in der Oberleiste ein oder aus.", helpEn: "Shows or hides the clock and date in the top bar." },
    { key: "showWeather", de: "Wetter (Frankfurt)", en: "Weather (Frankfurt)", helpDe: "Blendet das aktuelle Wetter für Frankfurt in der Oberleiste ein oder aus.", helpEn: "Shows or hides the current weather for Frankfurt in the top bar." },
    { key: "showStock", de: "EQIX-Aktie", en: "EQIX stock", helpDe: "Blendet den aktuellen Kurs der EQIX-Aktie in der Oberleiste ein oder aus.", helpEn: "Shows or hides the current EQIX share price in the top bar." },
  ];
  return (
    <div className="mt-4 space-y-2 rounded-xl border border-border/40 p-3">
      <label className="flex items-center gap-2 text-xs font-semibold text-foreground">
        <input type="checkbox" checked={Boolean(bar.enabled)} onChange={(e) => onChange({ ...bar, enabled: e.target.checked })} />
        {isGerman ? "Dauerhafte Oberleiste am TV anzeigen" : "Show a persistent top bar on the TV"}
        <FieldHelp text={isGerman
          ? "Eine feste Leiste oben am TV mit Uhrzeit, Wetter (Frankfurt) und EQIX-Aktie. Die drei Haken schalten einzelne Teile ab. Die Daten kommen aus dem Backend und werden alle paar Minuten neu geladen."
          : "A fixed bar at the top of the TV with clock, weather (Frankfurt) and EQIX stock. The three checkboxes hide single parts. Data comes from the backend and refreshes every few minutes."} />
      </label>
      <div className="flex flex-wrap gap-4 pl-6">
        {items.map((item) => (
          <label key={item.key} className={`flex items-center gap-2 text-xs ${bar.enabled ? "text-muted-foreground" : "text-muted-foreground/50"}`}>
            <input type="checkbox" disabled={!bar.enabled} checked={bar[item.key] ?? true}
              onChange={(e) => onChange({ ...bar, [item.key]: e.target.checked })} />
            {isGerman ? item.de : item.en}
            <FieldHelp text={isGerman ? item.helpDe : item.helpEn} />
          </label>
        ))}
      </div>
      <p className="pl-6 text-[11px] text-muted-foreground">
        {isGerman
          ? "Die Leiste steht oben über allen Zonen und bleibt beim Wechsel der Slides stehen."
          : "The bar sits above all zones and stays in place while slides rotate."}
      </p>
    </div>
  );
}

export default function DisplayConfigAdmin() {
  const { language } = useLanguage();
  const isGerman = language === "de";
  const [profiles, setProfiles] = useState<DisplayProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingProfile, setEditingProfile] = useState<Partial<DisplayProfile> | null>(null);
  const [liveCounts, setLiveCounts] = useState<Record<string, number> | null>(null);

  // Live preview: how many real entries each slide category currently holds, so the total
  // rotation duration accounts for the extra slides large entry counts auto-generate.
  useEffect(() => {
    if (!editingProfile) { setLiveCounts(null); return; }
    let active = true;
    Promise.all([
      readKpis("web", "operational"),
      readKpis("web", "workforce"),
      readShiftOverview(),
      readHandovers("web"),
      readEscalations("web"),
      readIdeas("web"),
      readWeeklyActions("web"),
    ]).then(([operational, workforce, shiftOverview, handovers, escalations, ideas, weeklyActions]) => {
      if (!active) return;
      setLiveCounts({
        shift_overview: shiftOverview.active.length + shiftOverview.upcoming.length,
        operational_performance: operational.length,
        workforce_performance: workforce.length,
        shift_handover: handovers.length,
        escalations: escalations.length,
        continuous_improvement: ideas.length,
        weekly_actions: weeklyActions.length,
      });
    }).catch(() => { if (active) setLiveCounts(null); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(editingProfile)]);

  function pageSizeFor(category: string): number {
    if (category === "shift_overview") return editingProfile?.maxNamesPerSlide || 8;
    if (category === "operational_performance" || category === "workforce_performance") return editingProfile?.maxKpisPerSlide || 6;
    return editingProfile?.maxEntriesPerSlide || 4;
  }

  async function reload() {
    setLoading(true);
    const p = await adminListDisplayProfiles();
    setProfiles(p);
    setLoading(false);
  }
  useEffect(() => { void reload(); }, []);

  // The TV layout shown in the editor: the stored layout, or the classic full-screen rotation.
  const layout = useMemo<TvLayoutNode>(
    () => resolveLayout(editingProfile?.layoutConfig ?? null, editingProfile?.slideConfig as any),
    [editingProfile],
  );
  const hasContent = countItems(layout) > 0;

  async function saveProfile() {
    if (!editingProfile?.name) return;
    const payload = { ...editingProfile, layoutConfig: layout };
    if (editingProfile.id) await adminUpdateDisplayProfile(editingProfile.id, payload);
    else await adminCreateDisplayProfile(payload);
    setEditingProfile(null);
    await reload();
  }

  if (loading) return <div className="flex items-center justify-center py-12 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /></div>;

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-foreground">{isGerman ? "Display-Profile" : "Display profiles"}</h3>
          <button type="button" onClick={() => setEditingProfile({ name: "", refreshIntervalSeconds: 60, maxEntriesPerSlide: 4, maxKpisPerSlide: 6, maxNamesPerSlide: 8, nameDisplayMode: "first_last_initial", showClock: true, showLastUpdated: true, emptySlideBehavior: "skip", screensaverMode: "off", slideConfig: defaultSlideConfig() as any })}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500">
            <Plus className="h-3.5 w-3.5" /> {isGerman ? "Neues Profil" : "New profile"}
          </button>
          <FieldHelp text={isGerman ? "Legt ein neues Anzeigeprofil an. Ein Profil beschreibt, was auf einem TV-Bildschirm zu sehen ist und wie oft es aktualisiert wird." : "Creates a new display profile. A profile describes what is shown on a TV screen and how often it refreshes."} />
        </div>

        {editingProfile && (
          <EnterpriseCard>
            <div className="grid gap-3 md:grid-cols-3">
              <input className={inputCls} placeholder={isGerman ? "Profilname" : "Profile name"} value={editingProfile.name || ""} onChange={(e) => setEditingProfile({ ...editingProfile, name: e.target.value })} />
              <FieldHelp text={isGerman ? "Der Name des Profils, z. B. „Schichtleitung Frankfurt“. Pflichtfeld, ohne Namen kann nicht gespeichert werden." : "The name of the profile, e.g. „Shift lead Frankfurt“. Required, the profile cannot be saved without a name."} />
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                {isGerman ? "Aktualisierung (s)" : "Refresh (s)"}
                <FieldHelp text={isGerman ? "Wie oft der TV neue Daten nachlädt, in Sekunden. 60 bedeutet eine Minute." : "How often the TV reloads new data, in seconds. 60 means one minute."} />
                <input type="number" className={inputCls} value={editingProfile.refreshIntervalSeconds ?? 60} onChange={(e) => setEditingProfile({ ...editingProfile, refreshIntervalSeconds: Number(e.target.value) })} />
              </label>
              <select className={inputCls} value={editingProfile.nameDisplayMode || "first_last_initial"} onChange={(e) => setEditingProfile({ ...editingProfile, nameDisplayMode: e.target.value as any })}>
                <option value="full">{isGerman ? "Voller Name" : "Full name"}</option>
                <option value="first_last_initial">{isGerman ? "Vorname + Initial" : "First name + initial"}</option>
                <option value="initials">{isGerman ? "Initialen" : "Initials"}</option>
                <option value="hidden">{isGerman ? "Ausgeblendet" : "Hidden"}</option>
              </select>
              <FieldHelp text={isGerman ? "Legt fest, wie Namen auf dem TV erscheinen: voll, nur Vorname mit Initial, nur Initialen oder gar nicht. Bei Datenschutz-Fragen lieber Initialen oder ausblenden." : "Decides how names appear on the TV: full, first name with initial, initials only, or hidden. For privacy reasons, initials or hidden are the safer choice."} />
              <label className="flex items-center gap-2 text-xs text-muted-foreground">{isGerman ? "Bildschirmschoner (Logo)" : "Screensaver (logo)"}<FieldHelp text={isGerman ? "Zeigt ein Logo statt der Slides. „Nur wenn keine Daten“ wechselt nur, wenn nichts anliegt. „Immer“ dient nur zum Testen." : "Shows a logo instead of the slides. „Only when no data“ switches only when nothing is available. „Always“ is for testing only."} />
                <select className={inputCls} value={editingProfile.screensaverMode || "off"} onChange={(e) => setEditingProfile({ ...editingProfile, screensaverMode: e.target.value as ScreensaverMode })}>
                  <option value="off">{isGerman ? "Aus" : "Off"}</option>
                  <option value="when_empty">{isGerman ? "Nur wenn keine Daten" : "Only when no data"}</option>
                  <option value="always">{isGerman ? "Immer (Test)" : "Always (test)"}</option>
                </select></label>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">{isGerman ? "Max. Einträge/Slide" : "Max entries/slide"}<FieldHelp text={isGerman ? "Wie viele Einträge (z. B. Übergaben, Eskalationen) höchstens auf einer Folie stehen. Mehr Einträge werden auf weitere Folien verteilt." : "How many entries (e.g. handovers, escalations) may appear on one slide at most. More entries are spread across further slides."} />
                <input type="number" className={inputCls} value={editingProfile.maxEntriesPerSlide ?? 4} onChange={(e) => setEditingProfile({ ...editingProfile, maxEntriesPerSlide: Number(e.target.value) })} /></label>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">{isGerman ? "Max. KPIs/Slide" : "Max KPIs/slide"}<FieldHelp text={isGerman ? "Wie viele KPIs höchstens auf einer Performance-Folie stehen. Mehr KPIs werden auf weitere Folien verteilt." : "How many KPIs may appear on one performance slide at most. More KPIs are spread across further slides."} />
                <input type="number" className={inputCls} value={editingProfile.maxKpisPerSlide ?? 6} onChange={(e) => setEditingProfile({ ...editingProfile, maxKpisPerSlide: Number(e.target.value) })} /></label>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">{isGerman ? "Max. Namen/Slide" : "Max names/slide"}<FieldHelp text={isGerman ? "Wie viele Namen höchstens auf einer Schichtübersicht stehen. Mehr Namen werden auf weitere Folien verteilt." : "How many names may appear on one shift overview at most. More names are spread across further slides."} />
                <input type="number" className={inputCls} value={editingProfile.maxNamesPerSlide ?? 8} onChange={(e) => setEditingProfile({ ...editingProfile, maxNamesPerSlide: Number(e.target.value) })} /></label>
            </div>

            <div className="mt-3 flex flex-wrap gap-4">
              {(["showClock", "showLastUpdated", "showCompletedEntries", "showHistoricalInfo"] as const).map((key) => (
                <label key={key} className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input type="checkbox" checked={Boolean((editingProfile as any)[key])} onChange={(e) => setEditingProfile({ ...editingProfile, [key]: e.target.checked })} />
                  {({
                    showClock: isGerman ? "Uhrzeit & Datum" : "Clock & date",
                    showLastUpdated: isGerman ? "Stand der Daten" : "Last updated",
                    showCompletedEntries: isGerman ? "Erledigte Einträge" : "Completed entries",
                    showHistoricalInfo: isGerman ? "Historische Infos" : "Historical info",
                  } as Record<string, string>)[key]}
                  <FieldHelp text={
                    key === "showClock" ? (isGerman ? "Blendet Uhrzeit und Datum auf dem TV ein oder aus." : "Shows or hides the clock and date on the TV.")
                      : key === "showLastUpdated" ? (isGerman ? "Zeigt an, wann die Daten zuletzt aktualisiert wurden. Damit erkennt man, ob der Stand aktuell ist." : "Shows when the data was last updated, so you can see whether it is current.")
                      : key === "showCompletedEntries" ? (isGerman ? "Blendet auch bereits erledigte Einträge auf dem TV ein. Ohne Haken werden nur offene gezeigt." : "Also shows entries that are already completed. Without the tick only open entries are shown.")
                        : (isGerman ? "Blendet zusätzliche historische Informationen ein, z. B. Vergleiche zu früheren Zeiträumen." : "Adds extra historical information, e.g. comparisons to earlier periods.")
                  } />
                </label>
              ))}
            </div>

            <StatusBarSettings
              value={editingProfile.statusBarConfig as Partial<TvStatusBarConfig> | undefined}
              onChange={(next) => setEditingProfile({ ...editingProfile, statusBarConfig: next })}
              isGerman={isGerman}
            />

            <div className="mt-4">
              <TvScreenMockup layout={layout} statusBar={editingProfile.statusBarConfig as any} isGerman={isGerman} />
            </div>

            <div className="mt-4">
              <TvLayoutEditor
                value={layout}
                onChange={(next) => setEditingProfile((prev) => ({ ...prev, layoutConfig: next }))}
                isGerman={isGerman}
                pageSizeFor={pageSizeFor}
                liveCounts={liveCounts}
              />
            </div>

            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => void saveProfile()} disabled={!hasContent}
                className="rounded-lg border border-emerald-500/40 bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50">{isGerman ? "Speichern" : "Save"}</button>
              <FieldHelp text={isGerman ? "Speichert das Profil für die TV-Anzeige. Das geht nur, wenn mindestens ein Inhalt in einer Zone platziert ist." : "Saves the profile for the TV display. This only works if at least one item is placed in a zone."} />
              <button type="button" onClick={() => setEditingProfile(null)} className="rounded-lg border border-border/40 bg-background/80 px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground">{isGerman ? "Abbrechen" : "Cancel"}</button>
              <FieldHelp text={isGerman ? "Schließt das Formular, ohne die Änderungen am Profil zu speichern." : "Closes the form without saving changes to the profile."} />
              {!hasContent && <span className="self-center text-xs text-rose-400">{isGerman ? "Mindestens ein Inhalt muss in einer Zone stehen" : "At least one item must be placed in a zone"}</span>}
            </div>
          </EnterpriseCard>
        )}

        <EnterpriseCard noPadding>
          <div className="divide-y divide-border/30">
            {profiles.map((p) => (
              <button key={p.id} type="button" onClick={() => setEditingProfile(p)} className="flex w-full items-center justify-between p-3 text-left hover:bg-background/40">
                <span className="text-sm font-semibold text-foreground">{p.name}</span>
                <span className="text-[11px] text-muted-foreground">{p.refreshIntervalSeconds}s {isGerman ? "Aktualisierung" : "refresh"}</span>
              </button>
            ))}
            {profiles.length === 0 && <p className="p-4 text-sm text-muted-foreground">{isGerman ? "Noch keine Profile." : "No profiles yet."}</p>}
          </div>
        </EnterpriseCard>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-bold text-foreground">{isGerman ? "TV-Zugang & Steuerung" : "TV access & control"}</h3>
        <TvAccessAdmin profiles={profiles} isGerman={isGerman} />
      </section>
    </div>
  );
}
