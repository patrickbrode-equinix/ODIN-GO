import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { useLanguage } from "../../context/LanguageContext";
import type { TvStatusBarConfig } from "../../api/operationsDisplayClient";
import {
  adminCreateDisplayProfile, adminGetTvAccess, adminListDisplayProfiles, adminUpdateDisplayProfile, adminUpdateTvAccess,
  type DisplayProfile, type ScreensaverMode,
} from "../../api/operations";
import { LoadFailed } from "./TodayBoard";
import { OpsButton, OpsField, OpsIntro, OpsMore, OpsNotice, OpsPill, OpsSkeleton, OpsToggle } from "./OpsKit";
import TvAccessAdmin from "./TvAccessAdmin";
import TvLayoutEditor, { TvLayoutPicture } from "./TvLayoutEditor";
import { countItems, resolveLayout, type TvLayoutNode } from "./tvLayout";
import { errorText, useOpsData } from "./useOpsData";

type Draft = Partial<DisplayProfile>;
const NEW_PROFILE: Draft = {
  name: "", refreshIntervalSeconds: 60, maxEntriesPerSlide: 4, maxKpisPerSlide: 6, maxNamesPerSlide: 8, nameDisplayMode: "first_last_initial",
  showClock: true, showLastUpdated: true, showCompletedEntries: false, showHistoricalInfo: false, emptySlideBehavior: "skip", screensaverMode: "off", statusBarConfig: {},
};

/** The TV page of the administration: start a screen, choose the view, change a view. */
export default function DisplayConfigAdmin() {
  const isGerman = useLanguage().language === "de";
  const say = (de: string, en: string) => (isGerman ? de : en);
  const { data, failed, reload } = useOpsData(async () => {
    const [profiles, tv] = await Promise.all([adminListDisplayProfiles(), adminGetTvAccess()]);
    return { profiles, tv };
  }, "tv");
  const [editing, setEditing] = useState<Draft | null>(null);
  const [notice, setNotice] = useState<{ tone: "good" | "critical"; text: string } | null>(null);

  if (editing) return <ProfileEditor draft={editing} isGerman={isGerman} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setNotice({ tone: "good", text: say("Gespeichert. Der Bildschirm zeigt die Änderung in etwa 10 Sekunden.", "Saved. The screen shows the change in about 10 seconds.") }); reload(); }} />;

  const shownId = data ? data.tv.profileId ?? data.profiles[0]?.id ?? null : null;
  async function show(id: number) {
    try {
      await adminUpdateTvAccess({ profileId: id });
      setNotice({ tone: "good", text: say("Der Bildschirm wechselt in etwa 10 Sekunden.", "The screen changes in about 10 seconds.") });
      reload();
    } catch (error) { setNotice({ tone: "critical", text: errorText(error, say("Das konnte nicht gespeichert werden.", "This could not be saved.")) }); }
  }

  return (
    <div className="ops-stack is-wide-gap">
      <OpsIntro title={say("TV-Bildschirm einrichten", "Set up the TV screen")} text={say("So kommt ODIN GO auf den Fernseher, und das wird dort gezeigt.", "How to bring ODIN GO to the TV, and what it shows there.")} />
      {failed && !data ? <LoadFailed isGerman={isGerman} onRetry={reload} /> : !data ? <OpsSkeleton rows={2} tall /> : (
        <>
          <TvAccessAdmin tv={data.tv} onChanged={reload} isGerman={isGerman} />
          <section className="ops-card ops-card-pad ops-stack">
            <div className="tvp-title"><h2 className="ops-h2">{say("Was zeigt der Bildschirm?", "What does the screen show?")}</h2>
              <OpsButton kind="plain" icon={Plus} onClick={() => { setNotice(null); setEditing(NEW_PROFILE); }}>{say("Neue Ansicht", "New view")}</OpsButton></div>
            {notice ? <OpsNotice tone={notice.tone}>{notice.text}</OpsNotice> : null}
            <div className="tvp-views">
              {data.profiles.length === 0 ? (
                <article className="is-shown">
                  <div className="tvp-screen"><TvLayoutPicture node={resolveLayout(null, null)} isGerman={isGerman} /></div>
                  <b>{say("Tägliche Präsentation", "Daily presentation")}</b><OpsPill tone="good">{say("Läuft gerade", "Showing now")}</OpsPill>
                  <p>{say("Die fertige Standardansicht. Du musst nichts einstellen. Für eigene Themen lege eine neue Ansicht an.", "The ready-made standard view. Nothing to set up. Create a new view for your own topics.")}</p>
                </article>
              ) : data.profiles.map((profile) => (
                <article key={profile.id} className={profile.id === shownId ? "is-shown" : ""}>
                  <div className="tvp-screen"><TvLayoutPicture node={resolveLayout(profile.layoutConfig, profile.slideConfig)} isGerman={isGerman} /></div>
                  <b>{profile.name}</b>{profile.id === shownId ? <OpsPill tone="good">{say("Läuft gerade", "Showing now")}</OpsPill> : null}
                  <div className="ops-inline">
                    {profile.id === shownId ? null : <OpsButton onClick={() => void show(profile.id)}>{say("Diese zeigen", "Show this one")}</OpsButton>}
                    <OpsButton kind="plain" icon={Pencil} onClick={() => { setNotice(null); setEditing(profile); }}>{say("Ändern", "Change")}</OpsButton>
                  </div>
                </article>
              ))}
            </div>
          </section>
          {data.tv.refreshIntervalSeconds ? (
            <OpsNotice tone="info" retryLabel={say("Aufheben", "Remove")} onRetry={() => void adminUpdateTvAccess({ refreshIntervalSeconds: null }).then(reload)}>
              {say(`Für alle Bildschirme gilt: neue Daten alle ${data.tv.refreshIntervalSeconds} Sekunden. Das geht vor der Einstellung in der Ansicht.`, `For all screens: new data every ${data.tv.refreshIntervalSeconds} seconds. This overrides the setting of the view.`)}
            </OpsNotice>
          ) : null}
        </>
      )}
    </div>
  );
}

function ProfileEditor({ draft: initial, isGerman, onClose, onSaved }: { draft: Draft; isGerman: boolean; onClose: () => void; onSaved: () => void }) {
  const say = (de: string, en: string) => (isGerman ? de : en);
  const [draft, setDraft] = useState<Draft>(() => ({ ...initial, layoutConfig: resolveLayout(initial.layoutConfig, initial.slideConfig as never) }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (part: Draft) => setDraft((old) => ({ ...old, ...part }));
  const layout = draft.layoutConfig as TvLayoutNode;
  const bar = (draft.statusBarConfig ?? {}) as Partial<TvStatusBarConfig>;
  // The stored bar needs "enabled"; the page only asks what should be visible.
  const setBar = (part: Partial<TvStatusBarConfig>) => {
    const next = { enabled: true, showClock: true, showWeather: Boolean(bar.enabled && (bar.showWeather ?? true)), showStock: Boolean(bar.enabled && (bar.showStock ?? true)), ...part };
    set({ statusBarConfig: { ...bar, ...next, enabled: next.showWeather || next.showStock } });
  };
  const count = (key: "maxEntriesPerSlide" | "maxKpisPerSlide", fallback: number, max: number) => (
    <select className="ops-input" value={draft[key] ?? fallback} onChange={(e) => set({ [key]: Number(e.target.value) })}>
      {[...new Set([...Array.from({ length: max }, (_, i) => i + 1), draft[key] ?? fallback])].map((n) => <option key={n} value={n}>{n}</option>)}
    </select>
  );

  async function save() {
    const name = draft.name?.trim();
    if (!name) { setError(say("Bitte gib der Ansicht einen Namen.", "Please give the view a name.")); return; }
    if (countItems(layout) === 0) { setError(say("Bitte wähle mindestens ein Thema.", "Please choose at least one topic.")); return; }
    setBusy(true);
    setError(null);
    try {
      const payload = { ...draft, name, layoutConfig: layout };
      if (draft.id) await adminUpdateDisplayProfile(draft.id, payload);
      else await adminCreateDisplayProfile(payload);
      onSaved();
    } catch (err) {
      setError(errorText(err, say("Die Ansicht konnte nicht gespeichert werden.", "The view could not be saved.")));
      setBusy(false);
    }
  }

  return (
    <div className="ops-stack is-wide-gap">
      <OpsIntro title={initial.id ? say("Ansicht ändern", "Change view") : say("Neue Ansicht", "New view")} text={say("Wähle die Themen. Alles Weitere ist schon sinnvoll eingestellt.", "Choose the topics. Everything else is already set sensibly.")} />
      <section className="ops-card ops-card-pad ops-stack is-wide-gap">
        <OpsField label={say("Name der Ansicht", "Name of the view")} hint={say("Zum Beispiel „Besprechung am Morgen“ oder „Flur“.", "For example “Morning meeting” or “Hallway”.")}>
          <input className="ops-input" value={draft.name || ""} maxLength={120} onChange={(e) => set({ name: e.target.value })} />
        </OpsField>
        <TvLayoutEditor value={layout} onChange={(next) => set({ layoutConfig: next })} isGerman={isGerman} />
        <OpsMore label={say("Weitere Einstellungen", "More settings")}>
          <div className="tvp-settings">
            <OpsField label={say("Namen von Personen", "Names of people")}>
              <select className="ops-input" value={draft.nameDisplayMode} onChange={(e) => set({ nameDisplayMode: e.target.value as DisplayProfile["nameDisplayMode"] })}>
                <option value="full">{say("Vor- und Nachname", "First and last name")}</option>
                <option value="first_last_initial">{say("Vorname und Anfangsbuchstabe", "First name and initial")}</option>
                <option value="initials">{say("Nur Anfangsbuchstaben", "Initials only")}</option>
                <option value="hidden">{say("Keine Namen", "No names")}</option>
              </select>
            </OpsField>
            <OpsField label={say("Neue Daten laden", "Load new data")}>
              <select className="ops-input" value={draft.refreshIntervalSeconds} onChange={(e) => set({ refreshIntervalSeconds: Number(e.target.value) })}>
                {[...new Set([30, 60, 120, 300, 600, draft.refreshIntervalSeconds ?? 60])].sort((a, b) => a - b).map((s) => <option key={s} value={s}>{s < 60 ? say(`alle ${s} Sekunden`, `every ${s} seconds`) : s === 60 ? say("jede Minute", "every minute") : say(`alle ${Math.round(s / 6) / 10} Minuten`.replace(".", ","), `every ${Math.round(s / 6) / 10} minutes`)}</option>)}
              </select>
            </OpsField>
            <OpsField label={say("Einträge pro Seite", "Entries per page")} hint={say("Probleme, Aufgaben, Hinweise und Ideen", "Problems, tasks, notes and ideas")}>{count("maxEntriesPerSlide", 4, 6)}</OpsField>
            <OpsField label={say("Kennzahlen pro Seite", "Key figures per page")}>{count("maxKpisPerSlide", 6, 6)}</OpsField>
            <OpsField label={say("Bildschirmschoner", "Screensaver")}>
              <select className="ops-input" value={draft.screensaverMode || "off"} onChange={(e) => set({ screensaverMode: e.target.value as ScreensaverMode })}>
                <option value="off">{say("Aus", "Off")}</option>
                <option value="when_empty">{say("Wenn es nichts zu zeigen gibt", "When there is nothing to show")}</option>
                <option value="always">{say("Immer, zum Testen", "Always, for testing")}</option>
              </select>
            </OpsField>
          </div>
          <div className="tvp-toggles">
            <OpsToggle checked={Boolean(draft.showClock)} onChange={(next) => set({ showClock: next, ...(next ? {} : { statusBarConfig: { ...bar, showClock: false } }) })} title={say("Uhrzeit und Datum", "Time and date")} />
            <OpsToggle checked={Boolean(bar.enabled && (bar.showWeather ?? true))} onChange={(next) => setBar({ showWeather: next, showClock: bar.showClock ?? true })} title={say("Wetter in Frankfurt", "Weather in Frankfurt")} />
            <OpsToggle checked={Boolean(bar.enabled && (bar.showStock ?? true))} onChange={(next) => setBar({ showStock: next, showClock: bar.showClock ?? true })} title={say("Aktienkurs von Equinix", "Equinix share price")} />
            <OpsToggle checked={Boolean(draft.showLastUpdated)} onChange={(next) => set({ showLastUpdated: next })} title={say("Zeitpunkt der letzten Aktualisierung", "Time of the last update")} />
            <OpsToggle checked={Boolean(draft.showCompletedEntries)} onChange={(next) => set({ showCompletedEntries: next })} title={say("Auch Erledigtes zeigen", "Also show what is done")} />
            <OpsToggle checked={draft.emptySlideBehavior === "show_message"} onChange={(next) => set({ emptySlideBehavior: next ? "show_message" : "skip" })} title={say("Themen ohne Inhalt trotzdem zeigen", "Show topics without content")} text={say("Zum Beispiel „Zurzeit gibt es keine offenen Probleme“.", "For example “No open problems at the moment”.")} />
          </div>
        </OpsMore>
        {error ? <OpsNotice tone="critical">{error}</OpsNotice> : null}
        <div className="ops-inline"><OpsButton busy={busy} onClick={() => void save()}>{say("Ansicht speichern", "Save view")}</OpsButton><OpsButton kind="plain" onClick={onClose}>{say("Abbrechen", "Cancel")}</OpsButton></div>
      </section>
    </div>
  );
}
