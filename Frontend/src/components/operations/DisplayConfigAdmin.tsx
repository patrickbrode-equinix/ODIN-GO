import { useEffect, useMemo, useState } from "react";
import { Plus, Loader2, KeyRound, Ban, Copy } from "lucide-react";
import TvLayoutEditor from "./TvLayoutEditor";
import { countItems, resolveLayout, type TvLayoutNode } from "./tvLayout";
import { EnterpriseCard } from "../layout/EnterpriseLayout";
import { useLanguage } from "../../context/LanguageContext";
import {
  adminListDisplayProfiles, adminCreateDisplayProfile, adminUpdateDisplayProfile,
  adminListDisplays, adminCreateDisplay, adminRotateDisplayToken, adminRevokeDisplay,
  readKpis, readHandovers, readEscalations, readIdeas, readWeeklyActions, readShiftOverview,
  type DisplayProfile, type OpsDisplay, type ScreensaverMode,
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

export default function DisplayConfigAdmin() {
  const { language } = useLanguage();
  const isGerman = language === "de";
  const [profiles, setProfiles] = useState<DisplayProfile[]>([]);
  const [displays, setDisplays] = useState<OpsDisplay[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingProfile, setEditingProfile] = useState<Partial<DisplayProfile> | null>(null);
  const [newDisplayName, setNewDisplayName] = useState("");
  const [newDisplayLocation, setNewDisplayLocation] = useState("");
  const [newDisplayProfileId, setNewDisplayProfileId] = useState<number | "">("");
  const [issuedToken, setIssuedToken] = useState<{ name: string; token: string } | null>(null);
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
    const [p, d] = await Promise.all([adminListDisplayProfiles(), adminListDisplays()]);
    setProfiles(p);
    setDisplays(d);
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

  async function createDisplay() {
    if (!newDisplayName) return;
    const result = await adminCreateDisplay({ name: newDisplayName, location: newDisplayLocation || undefined, profileId: newDisplayProfileId || null });
    setIssuedToken({ name: result.display.name, token: result.token });
    setNewDisplayName("");
    setNewDisplayLocation("");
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
        </div>

        {editingProfile && (
          <EnterpriseCard>
            <div className="grid gap-3 md:grid-cols-3">
              <input className={inputCls} placeholder={isGerman ? "Profilname" : "Profile name"} value={editingProfile.name || ""} onChange={(e) => setEditingProfile({ ...editingProfile, name: e.target.value })} />
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                {isGerman ? "Aktualisierung (s)" : "Refresh (s)"}
                <input type="number" className={inputCls} value={editingProfile.refreshIntervalSeconds ?? 60} onChange={(e) => setEditingProfile({ ...editingProfile, refreshIntervalSeconds: Number(e.target.value) })} />
              </label>
              <select className={inputCls} value={editingProfile.nameDisplayMode || "first_last_initial"} onChange={(e) => setEditingProfile({ ...editingProfile, nameDisplayMode: e.target.value as any })}>
                <option value="full">{isGerman ? "Voller Name" : "Full name"}</option>
                <option value="first_last_initial">{isGerman ? "Vorname + Initial" : "First name + initial"}</option>
                <option value="initials">{isGerman ? "Initialen" : "Initials"}</option>
                <option value="hidden">{isGerman ? "Ausgeblendet" : "Hidden"}</option>
              </select>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">{isGerman ? "Bildschirmschoner (Logo)" : "Screensaver (logo)"}
                <select className={inputCls} value={editingProfile.screensaverMode || "off"} onChange={(e) => setEditingProfile({ ...editingProfile, screensaverMode: e.target.value as ScreensaverMode })}>
                  <option value="off">{isGerman ? "Aus" : "Off"}</option>
                  <option value="when_empty">{isGerman ? "Nur wenn keine Daten" : "Only when no data"}</option>
                  <option value="always">{isGerman ? "Immer (Test)" : "Always (test)"}</option>
                </select></label>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">{isGerman ? "Max. Einträge/Slide" : "Max entries/slide"}
                <input type="number" className={inputCls} value={editingProfile.maxEntriesPerSlide ?? 4} onChange={(e) => setEditingProfile({ ...editingProfile, maxEntriesPerSlide: Number(e.target.value) })} /></label>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">{isGerman ? "Max. KPIs/Slide" : "Max KPIs/slide"}
                <input type="number" className={inputCls} value={editingProfile.maxKpisPerSlide ?? 6} onChange={(e) => setEditingProfile({ ...editingProfile, maxKpisPerSlide: Number(e.target.value) })} /></label>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">{isGerman ? "Max. Namen/Slide" : "Max names/slide"}
                <input type="number" className={inputCls} value={editingProfile.maxNamesPerSlide ?? 8} onChange={(e) => setEditingProfile({ ...editingProfile, maxNamesPerSlide: Number(e.target.value) })} /></label>
            </div>

            <div className="mt-3 flex flex-wrap gap-4">
              {(["showClock", "showLastUpdated", "showCompletedEntries", "showHistoricalInfo"] as const).map((key) => (
                <label key={key} className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input type="checkbox" checked={Boolean((editingProfile as any)[key])} onChange={(e) => setEditingProfile({ ...editingProfile, [key]: e.target.checked })} />
                  {key}
                </label>
              ))}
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
              <button type="button" onClick={() => setEditingProfile(null)} className="rounded-lg border border-border/40 bg-background/80 px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground">{isGerman ? "Abbrechen" : "Cancel"}</button>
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
        <h3 className="text-sm font-bold text-foreground">{isGerman ? "TV-Displays" : "TV displays"}</h3>
        <EnterpriseCard>
          <div className="grid gap-3 md:grid-cols-4">
            <input className={inputCls} placeholder={isGerman ? "Name" : "Name"} value={newDisplayName} onChange={(e) => setNewDisplayName(e.target.value)} />
            <input className={inputCls} placeholder={isGerman ? "Standort" : "Location"} value={newDisplayLocation} onChange={(e) => setNewDisplayLocation(e.target.value)} />
            <select className={inputCls} value={newDisplayProfileId} onChange={(e) => setNewDisplayProfileId(e.target.value ? Number(e.target.value) : "")}>
              <option value="">{isGerman ? "Profil wählen" : "Select profile"}</option>
              {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <button type="button" onClick={() => void createDisplay()} disabled={!newDisplayName}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50">
              <Plus className="h-3.5 w-3.5" /> {isGerman ? "Anlegen" : "Create"}
            </button>
          </div>
        </EnterpriseCard>

        {issuedToken && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
            <div className="font-semibold">{isGerman ? `Zugriffs-Link für "${issuedToken.name}" (wird nur jetzt angezeigt):` : `Access link for "${issuedToken.name}" (shown only now):`}</div>
            <div className="mt-1 flex items-center gap-2">
              <code className="break-all rounded bg-black/30 px-2 py-1">{`${window.location.origin}/TV#token=${issuedToken.token}`}</code>
              <button type="button" onClick={() => { navigator.clipboard?.writeText(`${window.location.origin}/TV#token=${issuedToken.token}`); }} className="rounded border border-amber-500/40 p-1"><Copy className="h-3.5 w-3.5" /></button>
            </div>
          </div>
        )}

        <EnterpriseCard noPadding>
          <div className="divide-y divide-border/30">
            {displays.map((d) => (
              <div key={d.id} className="flex items-center justify-between gap-3 p-3">
                <div>
                  <div className="text-sm font-semibold text-foreground">{d.name} {d.revokedAt && <span className="ml-1 rounded border border-rose-500/40 bg-rose-500/10 px-1.5 py-0.5 text-[10px] text-rose-300">{isGerman ? "widerrufen" : "revoked"}</span>}</div>
                  <div className="text-[11px] text-muted-foreground">{d.location || "–"} · {isGerman ? "zuletzt gesehen" : "last seen"}: {d.lastSeenAt ? new Date(d.lastSeenAt).toLocaleString() : "–"}</div>
                </div>
                <div className="flex gap-1.5">
                  <button type="button" title={isGerman ? "Token erneuern" : "Rotate token"} onClick={() => void adminRotateDisplayToken(d.id).then((r) => setIssuedToken({ name: d.name, token: r.token }))}
                    className="rounded-md border border-border/40 bg-background/80 p-1.5 text-muted-foreground hover:text-foreground"><KeyRound className="h-3.5 w-3.5" /></button>
                  <button type="button" title={isGerman ? "Zugriff widerrufen" : "Revoke access"} disabled={Boolean(d.revokedAt)} onClick={() => void adminRevokeDisplay(d.id).then(reload)}
                    className="rounded-md border border-border/40 bg-background/80 p-1.5 text-muted-foreground hover:text-rose-400 disabled:opacity-30"><Ban className="h-3.5 w-3.5" /></button>
                </div>
              </div>
            ))}
            {displays.length === 0 && <p className="p-4 text-sm text-muted-foreground">{isGerman ? "Noch keine Displays." : "No displays yet."}</p>}
          </div>
        </EnterpriseCard>
      </section>
    </div>
  );
}
