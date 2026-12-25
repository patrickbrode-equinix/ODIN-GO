import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Archive, Gauge, History, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useLanguage } from "../../context/LanguageContext";
import {
  adminArchiveKpiDefinition, adminCreateKpiDefinition, adminDeleteKpiValue, adminListAllKpiValues, adminListKpiDefinitions, adminPermanentlyDeleteAllKpiValues,
  adminPermanentlyDeleteKpiDefinition, adminPermanentlyDeleteKpiValue, adminProbeKpiDefinitionValueCount, adminUpdateKpiDefinition,
  type KpiDefinition, type KpiValueHistoryRow,
} from "../../api/operations";
import { KPI_AREA, formatKpi, goalPhrase, monthWord, say, type Tone, type Words } from "./opsModel";
import { OpsButton, OpsDialog, OpsEmpty, OpsField, OpsIntro, OpsNotice, OpsPill, OpsSkeleton, OpsSwitch } from "./OpsKit";
import { BLANK_KPI, KpiWizard, type KpiDraft } from "./KpiWizard";
import { LoadFailed } from "./TodayBoard";
import { errorText, useOpsData } from "./useOpsData";

type Notice = { tone: "good" | "critical"; text: string } | null;

export default function KpiConfig() {
  const { language } = useLanguage();
  const isGerman = language === "de";
  const { data, failed, reload } = useOpsData(() => adminListKpiDefinitions(), "definitions");
  const [view, setView] = useState<"active" | "archived">("active");
  const [editing, setEditing] = useState<KpiDraft | null>(null);
  const [historyOf, setHistoryOf] = useState<KpiDefinition | null>(null);
  const [removing, setRemoving] = useState<{ kpi: KpiDefinition; count: number } | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [params, setParams] = useSearchParams();

  // "Kennzahl ändern" on the detail page leads straight to the right form.
  const wanted = Number(params.get("kennzahl"));
  useEffect(() => {
    const kpi = data?.find((item) => item.id === wanted);
    if (!kpi) return;
    setEditing(kpi);
    const next = new URLSearchParams(params);
    next.delete("kennzahl");
    setParams(next, { replace: true });
  }, [data, wanted]); // eslint-disable-line react-hooks/exhaustive-deps

  async function run(action: () => Promise<unknown>, done: string) {
    try { await action(); await reload(); setNotice({ tone: "good", text: done }); } catch (error) { setNotice({ tone: "critical", text: errorText(error, isGerman ? "Das hat nicht geklappt." : "That did not work.") }); }
  }

  async function save(draft: KpiDraft): Promise<string | null> {
    try {
      if (draft.id) await adminUpdateKpiDefinition(draft.id, draft); else await adminCreateKpiDefinition(draft);
      setEditing(null);
      await reload();
      setNotice({ tone: "good", text: isGerman ? `„${draft.name}“ ist gespeichert.` : `“${draft.name}” is saved.` });
      return null;
    } catch (error) { return errorText(error, isGerman ? "Speichern hat nicht geklappt." : "Saving failed."); }
  }

  async function askRemove(kpi: KpiDefinition) {
    try { const probe = await adminProbeKpiDefinitionValueCount(kpi.id); setRemoving({ kpi, count: probe.valueCount ?? 0 }); }
    catch (error) { setNotice({ tone: "critical", text: errorText(error, isGerman ? "Das hat nicht geklappt." : "That did not work.") }); }
  }

  const all = data || [];
  const shown = all.filter((kpi) => kpi.active === (view === "active"));
  const archived = all.length - all.filter((kpi) => kpi.active).length;
  const add = <OpsButton icon={Plus} onClick={() => setEditing({ ...BLANK_KPI })}>{isGerman ? "Neue Kennzahl" : "New key figure"}</OpsButton>;

  return (
    <>
      <OpsIntro title={isGerman ? "Kennzahlen einrichten" : "Set up key figures"} text={isGerman ? "Lege fest, was gemessen wird und wann ein Wert gut ist." : "Decide what is measured and when a value is good."} action={add} />
      {notice ? <OpsNotice tone={notice.tone}>{notice.text}</OpsNotice> : null}
      {failed ? <LoadFailed isGerman={isGerman} onRetry={reload} /> : null}
      {!data ? (failed ? null : <OpsSkeleton rows={4} />) : <>
        {archived > 0 ? <OpsSwitch label={isGerman ? "Anzeigen" : "Show"} value={view} onChange={setView} options={[
          { id: "active", label: isGerman ? "In Benutzung" : "In use", count: all.length - archived }, { id: "archived", label: isGerman ? "Abgelegt" : "Archived", count: archived },
        ]} /> : null}
        {shown.length === 0 ? <OpsEmpty icon={Gauge} title={isGerman ? "Noch keine Kennzahlen" : "No key figures yet"} text={isGerman ? "Der Assistent stellt dir vier kurze Fragen, dann ist die erste fertig." : "The assistant asks four short questions, then the first one is ready."} action={view === "active" ? add : undefined} /> : (
          <div className="ops-items">{shown.map((kpi) => {
            const goal = goalPhrase(kpi, isGerman);
            const places = [kpi.visibilityWeb || kpi.visibilityExtension ? (isGerman ? "Seite „Kennzahlen“" : "Page “Key figures”") : null, kpi.visibilityTv ? "TV" : null].filter(Boolean);
            return (
              <article key={kpi.id} className="ops-item">
                <div>
                  <h3>{kpi.name}</h3>
                  {kpi.description ? <p>{kpi.description}</p> : null}
                  <div className="ops-item-facts"><OpsPill tone="info">{say(isGerman, KPI_AREA[kpi.category])}</OpsPill><span>{goal ? `${isGerman ? "Ziel" : "Goal"}: ${goal}` : isGerman ? "Wird nur angezeigt" : "Only shown"}</span><span>{places.length ? `${isGerman ? "Zu sehen" : "Shown"}: ${places.join(", ")}` : isGerman ? "Zurzeit nirgends zu sehen" : "Not shown anywhere"}</span></div>
                </div>
                <div className="ops-item-side">
                  {kpi.active ? <OpsButton kind="plain" icon={Pencil} onClick={() => setEditing(kpi)}>{isGerman ? "Ändern" : "Change"}</OpsButton>
                    : <OpsButton kind="plain" icon={RotateCcw} onClick={() => void run(() => adminUpdateKpiDefinition(kpi.id, { active: true }), isGerman ? `„${kpi.name}“ wird wieder benutzt.` : `“${kpi.name}” is in use again.`)}>{isGerman ? "Wieder benutzen" : "Use again"}</OpsButton>}
                  <button type="button" className="ops-icon-btn" onClick={() => setHistoryOf(kpi)} title={isGerman ? "Bisherige Werte" : "Past values"} aria-label={`${isGerman ? "Bisherige Werte" : "Past values"}: ${kpi.name}`}><History /></button>
                  {kpi.active ? <button type="button" className="ops-icon-btn" onClick={() => void run(() => adminArchiveKpiDefinition(kpi.id), isGerman ? `„${kpi.name}“ ist abgelegt. Alle Werte bleiben erhalten.` : `“${kpi.name}” is archived. All values are kept.`)} title={isGerman ? "Ablegen (Werte bleiben erhalten)" : "Archive (values are kept)"} aria-label={`${isGerman ? "Ablegen" : "Archive"}: ${kpi.name}`}><Archive /></button>
                    : <button type="button" className="ops-icon-btn" onClick={() => void askRemove(kpi)} title={isGerman ? "Endgültig löschen" : "Delete for good"} aria-label={`${isGerman ? "Endgültig löschen" : "Delete for good"}: ${kpi.name}`}><Trash2 /></button>}
                </div>
              </article>
            );
          })}</div>
        )}
      </>}
      {editing ? <KpiWizard key={editing.id ?? "new"} start={editing} taken={all.map((kpi) => kpi.key)} isGerman={isGerman} onSave={save} onClose={() => setEditing(null)} /> : null}
      {historyOf ? <HistoryDialog kpi={historyOf} isGerman={isGerman} onClose={() => setHistoryOf(null)} /> : null}
      {removing ? <CountDialog count={removing.count} isGerman={isGerman} title={isGerman ? `„${removing.kpi.name}“ endgültig löschen?` : `Delete “${removing.kpi.name}” for good?`}
        text={isGerman ? `Die Kennzahl und alle ${removing.count} eingetragenen Werte werden gelöscht. Das kann niemand rückgängig machen.` : `The key figure and all ${removing.count} values will be deleted. Nobody can undo this.`}
        onClose={() => setRemoving(null)} onConfirm={async () => { const { kpi, count } = removing; await adminPermanentlyDeleteKpiDefinition(kpi.id, count); setRemoving(null); await reload(); setNotice({ tone: "good", text: isGerman ? `„${kpi.name}“ ist gelöscht.` : `“${kpi.name}” is deleted.` }); }} /> : null}
    </>
  );
}

/** Deleting for good needs one deliberate step: typing how many values disappear. */
function CountDialog({ count, title, text, isGerman, onClose, onConfirm }: { count: number; title: string; text: string; isGerman: boolean; onClose: () => void; onConfirm: () => Promise<void> }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <OpsDialog title={title} text={text} onClose={onClose} closeLabel={isGerman ? "Schließen" : "Close"}
      footer={<><OpsButton kind="plain" onClick={onClose}>{isGerman ? "Behalten" : "Keep"}</OpsButton>
        <OpsButton kind="danger" className="is-solid-danger" icon={Trash2} busy={busy} disabled={typed.trim() !== String(count)}
          onClick={async () => { setBusy(true); try { await onConfirm(); } catch (e) { setError(errorText(e, isGerman ? "Löschen hat nicht geklappt." : "Deleting failed.")); setBusy(false); } }}>{isGerman ? "Endgültig löschen" : "Delete for good"}</OpsButton></>}>
      <OpsField label={isGerman ? `Zur Sicherheit: Tippe die Zahl ${count} ein` : `To be safe: type the number ${count}`}><input className="ops-input" inputMode="numeric" autoComplete="off" value={typed} onChange={(event) => setTyped(event.target.value)} /></OpsField>
      {error ? <OpsNotice tone="critical">{error}</OpsNotice> : null}
    </OpsDialog>
  );
}

const STATE: Record<"live" | "draft" | "old" | "deleted", Words & { tone: Tone }> = {
  live: { de: "Sichtbar", en: "Visible", tone: "good" }, draft: { de: "Zwischengespeichert", en: "Saved for later", tone: "warning" },
  old: { de: "Durch neuen Wert ersetzt", en: "Replaced by a newer value", tone: "neutral" }, deleted: { de: "Gelöscht", en: "Deleted", tone: "critical" },
};
const stateOf = (row: KpiValueHistoryRow) => row.deletedAt ? "deleted" as const : row.status === "draft" ? "draft" as const : row.supersededAt ? "old" as const : "live" as const;

function HistoryDialog({ kpi, isGerman, onClose }: { kpi: KpiDefinition; isGerman: boolean; onClose: () => void }) {
  const { data, failed, reload } = useOpsData(() => adminListAllKpiValues(kpi.id), String(kpi.id));
  const [all, setAll] = useState(false);
  const [error, setError] = useState("");
  const [clearing, setClearing] = useState(false);
  const rows = data || [];
  const shown = all ? rows : rows.filter((row) => stateOf(row) === "live");

  async function remove(row: KpiValueHistoryRow) {
    const live = stateOf(row) === "live";
    const month = monthWord(row.periodStart, isGerman);
    if (!window.confirm(live ? (isGerman ? `Wert für ${month} löschen? Er bleibt unter „Alle Einträge“ sichtbar.` : `Delete the value for ${month}? It stays visible under “All entries”.`)
      : isGerman ? `Diesen Eintrag für ${month} endgültig entfernen?` : `Remove this entry for ${month} for good?`)) return;
    try { if (live) await adminDeleteKpiValue(row.id); else await adminPermanentlyDeleteKpiValue(row.id); await reload(); setError(""); }
    catch (e) { setError(errorText(e, isGerman ? "Löschen hat nicht geklappt." : "Deleting failed.")); }
  }

  if (clearing) return <CountDialog count={rows.length} isGerman={isGerman} title={isGerman ? "Alle Werte endgültig löschen?" : "Delete all values for good?"}
    text={isGerman ? `Alle ${rows.length} Einträge von „${kpi.name}“ werden gelöscht. Die Kennzahl selbst bleibt.` : `All ${rows.length} entries of “${kpi.name}” will be deleted. The key figure itself stays.`} onClose={() => setClearing(false)}
    onConfirm={async () => { const result = await adminPermanentlyDeleteAllKpiValues(kpi.id, rows.length); if (!result.ok) throw { response: { data: result } }; setClearing(false); await reload(); }} />;

  return (
    <OpsDialog wide title={isGerman ? `Bisherige Werte: ${kpi.name}` : `Past values: ${kpi.name}`} onClose={onClose} closeLabel={isGerman ? "Schließen" : "Close"}
      footer={rows.length ? <OpsButton kind="danger" icon={Trash2} className="is-first" onClick={() => setClearing(true)}>{isGerman ? "Alle Werte löschen" : "Delete all values"}</OpsButton> : undefined}>
      <div className="ops-stack">
        {error ? <OpsNotice tone="critical">{error}</OpsNotice> : null}
        {failed ? <LoadFailed isGerman={isGerman} onRetry={reload} /> : null}
        {!data ? (failed ? null : <OpsSkeleton />) : <>
          <OpsSwitch label={isGerman ? "Anzeigen" : "Show"} value={all ? "all" : "live"} onChange={(id) => setAll(id === "all")} options={[{ id: "live", label: isGerman ? "Gültige Werte" : "Current values", count: rows.filter((row) => stateOf(row) === "live").length }, { id: "all", label: isGerman ? "Alle Einträge" : "All entries", count: rows.length }]} />
          {shown.length === 0 ? <p className="ops-muted">{isGerman ? "Noch keine Werte." : "No values yet."}</p> : <div className="ops-scroll"><table className="ops-table">
            <thead><tr><th>{isGerman ? "Monat" : "Month"}</th><th className="is-num">{isGerman ? "Wert" : "Value"}</th><th>{isGerman ? "Stand" : "Status"}</th><th>{isGerman ? "Von" : "By"}</th><th /></tr></thead>
            <tbody>{shown.map((row) => { const state = STATE[stateOf(row)]; return (
              <tr key={row.id}><td>{monthWord(row.periodStart, isGerman)}</td><td className="is-num">{formatKpi(row.value, kpi, isGerman)}</td><td><OpsPill tone={state.tone}>{say(isGerman, state)}</OpsPill></td><td>{row.enteredBy}</td>
                <td className="is-num"><button type="button" className="ops-icon-btn" onClick={() => void remove(row)} title={isGerman ? "Löschen" : "Delete"} aria-label={`${isGerman ? "Löschen" : "Delete"}: ${monthWord(row.periodStart, isGerman)}`}><Trash2 /></button></td></tr>
            ); })}</tbody>
          </table></div>}
        </>}
      </div>
    </OpsDialog>
  );
}
