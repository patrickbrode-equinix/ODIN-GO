import { useEffect, useState } from "react";
import { Plus, Archive, ChevronDown, ChevronUp, Flame, Loader2, Trash2 } from "lucide-react";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EnterpriseCard } from "../layout/EnterpriseLayout";
import { FieldHelp } from "./OpsUi";
import { KpiWizard } from "./KpiWizard";
import { useLanguage } from "../../context/LanguageContext";
import {
  adminListKpiDefinitions, adminCreateKpiDefinition, adminUpdateKpiDefinition, adminArchiveKpiDefinition,
  adminDeleteKpiValue, adminPermanentlyDeleteKpiDefinition, adminProbeKpiDefinitionValueCount,
  adminListAllKpiValues, adminPermanentlyDeleteKpiValue, adminPermanentlyDeleteAllKpiValues,
  type KpiDefinition, type KpiValueHistoryRow,
} from "../../api/operations";

interface PermanentDeleteTarget {
  kpi: KpiDefinition;
  valueCount: number;
  liveValueCount: number;
}

const inputCls = "rounded-md border border-border/40 bg-background/80 px-2 py-1.5 text-sm text-foreground disabled:opacity-50";

const BLANK: Partial<KpiDefinition> = {
  key: "", name: "", shortLabel: "", description: "", category: "operational", unit: "percent", dataType: "decimal",
  decimals: 1, step: 1, evaluationDirection: "none", reportingInterval: "monthly", dataSource: "manual",
  visibilityExtension: true, visibilityWeb: true, visibilityTv: true, active: true,
};

function describeDirection(kpi: KpiDefinition, de: boolean): string {
  const labels: Record<string, [string, string]> = {
    higher_better: ["Höher ist besser", "Higher is better"],
    lower_better: ["Niedriger ist besser", "Lower is better"],
    target_range: ["Zielbereich", "Target range"],
    exact_target: ["Zielwert", "Exact target"],
    none: ["Ohne Bewertung", "Not evaluated"],
  };
  const pair = labels[kpi.evaluationDirection] ?? labels.none;
  return de ? pair[0] : pair[1];
}

export default function KpiConfig() {
  const { language } = useLanguage();
  const isGerman = language === "de";
  const [definitions, setDefinitions] = useState<KpiDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Partial<KpiDefinition> | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [permanentTarget, setPermanentTarget] = useState<PermanentDeleteTarget | null>(null);
  const [permanentError, setPermanentError] = useState<string | null>(null);
  const [permanentBusy, setPermanentBusy] = useState(false);

  async function reload() {
    setLoading(true);
    setDefinitions(await adminListKpiDefinitions());
    setLoading(false);
  }

  useEffect(() => { void reload(); }, []);

  async function save() {
    if (!editing?.key || !editing?.name) {
      setSaveError(isGerman ? "Key und Name sind erforderlich" : "Key and name are required");
      return;
    }
    setSaveError(null);
    try {
      if (editing.id) await adminUpdateKpiDefinition(editing.id, editing);
      else await adminCreateKpiDefinition(editing);
      setEditing(null);
      await reload();
    } catch (error: any) {
      setSaveError(error?.response?.data?.error || error?.message || "Fehler");
    }
  }

  async function archive(kpi: KpiDefinition) {
    const question = isGerman
      ? `KPI „${kpi.name}“ archivieren? Es wird nicht mehr in Übersicht und TV angezeigt. Bereits erfasste Werte bleiben erhalten.`
      : `Archive KPI "${kpi.name}"? It will no longer appear in overview and TV. Recorded values are kept.`;
    if (!window.confirm(question)) return;
    await adminArchiveKpiDefinition(kpi.id);
    await reload();
  }

  /* Step 1: ask the server for the real value count (nothing is deleted by this probe). */
  async function openPermanentDelete(kpi: KpiDefinition) {
    setPermanentError(null);
    try {
      const probe = await adminProbeKpiDefinitionValueCount(kpi.id);
      setPermanentTarget({ kpi, valueCount: probe.valueCount ?? 0, liveValueCount: probe.liveValueCount ?? 0 });
    } catch (error: any) {
      window.alert(error?.response?.data?.error || error?.message || (isGerman ? "Fehler" : "Error"));
    }
  }

  /* Step 2: after the user typed the key, delete with the confirmed count. */
  async function confirmPermanentDelete(target: PermanentDeleteTarget) {
    setPermanentBusy(true);
    setPermanentError(null);
    try {
      await adminPermanentlyDeleteKpiDefinition(target.kpi.id, target.valueCount);
      setPermanentTarget(null);
      await reload();
    } catch (error: any) {
      setPermanentError(error?.response?.data?.error || error?.message || (isGerman ? "Fehler" : "Error"));
    } finally {
      setPermanentBusy(false);
    }
  }

  if (loading) return <div className="flex items-center justify-center py-12 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /></div>;

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button type="button" onClick={() => setEditing({ ...BLANK })}
          className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500">
          <Plus className="h-3.5 w-3.5" /> {isGerman ? "Neues KPI" : "New KPI"}
        </button>
        <FieldHelp text={isGerman ? "Legt eine neue Kennzahl an. Du füllst Name, Key und Einstellungen aus und speicherst sie danach." : "Creates a new KPI. Fill in name, key and settings, then save it."} />
      </div>

      {editing && (
        <EnterpriseCard>
          <KpiWizard
            value={editing}
            onChange={setEditing}
            isGerman={isGerman}
            saveError={saveError}
            onSave={() => void save()}
            onCancel={() => setEditing(null)}
          />
        </EnterpriseCard>
      )}

      <EnterpriseCard noPadding>
        <div className="divide-y divide-border/30">
          {definitions.map((kpi) => (
            <div key={kpi.id}>
              <div className="flex items-center justify-between gap-3 p-3">
                <button type="button" className="flex flex-1 items-center gap-2 text-left" onClick={() => setExpandedId(expandedId === kpi.id ? null : kpi.id)}>
                  {expandedId === kpi.id ? <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" /> : <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />}
                  <div>
                    <div className="text-sm font-semibold text-foreground">{kpi.name}</div>
                    <div className="text-[11px] text-muted-foreground">{kpi.category === "operational" ? (isGerman ? "Operativ" : "Operational") : "Workforce"} · {describeDirection(kpi, isGerman)}</div>
                  </div>
                </button>
                <div className="flex items-center gap-1.5">
                  <button type="button" onClick={() => setEditing(kpi)} className="rounded-md border border-border/40 bg-background/80 px-2.5 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground">
                    {isGerman ? "Bearbeiten" : "Edit"}
                  </button>
                  <FieldHelp text={isGerman ? "Öffnet das Formular, um Name, Einstellungen und Sichtbarkeit dieser KPI zu ändern." : "Opens the form to change name, settings and visibility of this KPI."} />
                  <button type="button" onClick={() => void archive(kpi)} title={isGerman ? "Archivieren" : "Archive"}
                    className="rounded-md border border-border/40 bg-background/80 p-1.5 text-muted-foreground hover:text-rose-400">
                    <Archive className="h-3.5 w-3.5" />
                  </button>
                  <FieldHelp text={isGerman ? "Archivieren blendet die KPI in Übersicht und TV aus. Die erfassten Werte bleiben erhalten und die KPI kann später wieder aktiviert werden. Das ist die sichere Option." : "Archiving hides the KPI in overview and TV. Recorded values are kept and the KPI can be reactivated later. This is the safe option."} />
                  <span className="mx-1 h-5 w-px bg-border/40" aria-hidden="true" />
                  <button type="button" onClick={() => void openPermanentDelete(kpi)}
                    title={isGerman ? "Endgültig löschen (inkl. aller Werte)" : "Delete permanently (including all values)"}
                    className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/5 px-2 py-1 text-[11px] font-semibold text-rose-400 hover:bg-rose-500/15">
                    <Trash2 className="h-3.5 w-3.5" />
                    {isGerman ? "Endgültig löschen" : "Delete permanently"}
                  </button>
                  <FieldHelp text={isGerman ? "Löscht die KPI samt aller erfassten Werte unwiderruflich. Du musst den KPI-Key zur Bestätigung eintippen. Wenn du die Historie behalten willst, nimm lieber Archivieren." : "Permanently deletes the KPI together with all recorded values. You must type the KPI key to confirm. If you want to keep the history, use Archive instead."} />
                </div>
              </div>
              {expandedId === kpi.id && <KpiHistory kpi={kpi} />}
            </div>
          ))}
          {definitions.length === 0 && <p className="p-4 text-sm text-muted-foreground">{isGerman ? "Noch keine KPIs angelegt." : "No KPIs defined yet."}</p>}
        </div>
      </EnterpriseCard>

      {permanentTarget && (
        <PermanentDeleteDialog
          target={permanentTarget}
          busy={permanentBusy}
          error={permanentError}
          isGerman={isGerman}
          onCancel={() => { setPermanentTarget(null); setPermanentError(null); }}
          onConfirm={() => void confirmPermanentDelete(permanentTarget)}
        />
      )}
    </div>
  );

}

/* Confirmation for the permanent delete. The user must type the KPI key; the
   dialog states how many entered values are removed together with the KPI. */
function PermanentDeleteDialog({ target, busy, error, isGerman, onCancel, onConfirm }: {
  target: PermanentDeleteTarget;
  busy: boolean;
  error: string | null;
  isGerman: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const [typedKey, setTypedKey] = useState("");
  const keyMatches = typedKey.trim() === target.kpi.key;
  const { kpi, valueCount, liveValueCount } = target;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-md rounded-xl border border-rose-500/40 bg-background p-5 shadow-2xl">
        <div className="flex items-center gap-2 text-rose-400">
          <Trash2 className="h-4 w-4" />
          <h3 className="text-sm font-bold">{isGerman ? "KPI endgültig löschen" : "Delete KPI permanently"}</h3>
        </div>
        <p className="mt-3 text-sm text-foreground">
          <span className="font-semibold">{kpi.name}</span>{" "}
          <span className="text-muted-foreground">({kpi.key})</span>
        </p>
        <p className="mt-2 text-sm text-rose-300">
          {isGerman
            ? <>Dabei werden auch <strong>{valueCount}</strong> erfasste Werte mit gelöscht ({liveValueCount} davon nicht gelöscht, {valueCount - liveValueCount} bereits gelöscht). Das kann nicht rückgängig gemacht werden.</>
            : <>This also permanently removes <strong>{valueCount}</strong> entered values ({liveValueCount} not deleted, {valueCount - liveValueCount} already deleted). This cannot be undone.</>}
        </p>
        <p className="mt-2 text-xs text-muted-foreground">
          {isGerman
            ? "Zum Bestätigen den KPI-Key eingeben. Archivieren ist die sichere Alternative, wenn die Historie erhalten bleiben soll."
            : "Type the KPI key to confirm. Archiving is the safe option if history should be kept."}
        </p>
        <label className="mt-3 block text-xs font-semibold text-muted-foreground">
          {isGerman ? "KPI-Key" : "KPI key"}: <code className="text-foreground">{kpi.key}</code>
          <FieldHelp text={isGerman ? "Tippe den KPI-Key exakt so ein, wie er oben steht. Erst dann wird der Löschen-Button aktiv. Das ist eine Sicherung gegen versehentliches Löschen." : "Type the KPI key exactly as shown above. Only then the delete button becomes active. This protects against deleting by accident."} />
          <input
            type="text"
            value={typedKey}
            onChange={(e) => setTypedKey(e.target.value)}
            disabled={busy}
            autoFocus
            autoComplete="off"
            className={`${inputCls} mt-1 w-full`}
          />
        </label>
        {error && <p className="mt-2 text-xs text-rose-400">{error}</p>}
        <div className="mt-4 flex justify-end gap-2 border-t border-border/30 pt-3">
          <button type="button" onClick={onCancel} disabled={busy}
            className="rounded-lg border border-border/40 bg-background/80 px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground disabled:opacity-50">
            {isGerman ? "Abbrechen" : "Cancel"}
          </button>
          <FieldHelp text={isGerman ? "Schließt diesen Dialog, ohne die KPI zu löschen." : "Closes this dialog without deleting the KPI."} />
          <button type="button" onClick={onConfirm} disabled={!keyMatches || busy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-40">
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {isGerman ? "Endgültig löschen" : "Delete permanently"}
          </button>
          <FieldHelp text={isGerman ? "Löscht die KPI samt aller Werte endgültig. Der Knopf ist erst aktiv, wenn der KPI-Key richtig eingetippt wurde. Das kann nicht rückgängig gemacht werden." : "Permanently deletes the KPI with all its values. The button is only active once the KPI key is typed correctly. This cannot be undone."} />
        </div>
      </div>
    </div>
  );
}

/* Verlauf + Löschen veröffentlichter Werte. Aktuelle Werte können gelöscht werden,
   ältere (ersetzte) Werte bleiben als Historie sichtbar und sind nicht löschbar. */
type ValueState = "live" | "draft" | "superseded" | "deleted";

const VALUE_STATE_TAG: Record<ValueState, { de: string; en: string; cls: string }> = {
  live: { de: "Veröffentlicht", en: "Published", cls: "border-emerald-400/40 text-emerald-400" },
  draft: { de: "Entwurf", en: "Draft", cls: "border-amber-400/40 text-amber-400" },
  superseded: { de: "Ersetzt", en: "Superseded", cls: "border-border/40 text-muted-foreground" },
  deleted: { de: "Gelöscht (Papierkorb)", en: "Deleted (soft)", cls: "border-rose-400/40 text-rose-400" },
};

function valueStateOf(entry: KpiValueHistoryRow): ValueState {
  if (entry.deletedAt) return "deleted";
  if (entry.status === "draft") return "draft";
  if (entry.supersededAt) return "superseded";
  return "live";
}

/**
 * Full value history of one KPI. By default only the live published values are listed.
 * "Alle Werte" also shows drafts, superseded and soft-deleted rows. Every row can be
 * deleted permanently; the whole history can be removed in one step with a count confirmation.
 */
function KpiHistory({ kpi }: { kpi: KpiDefinition }) {
  const { language } = useLanguage();
  const isGerman = language === "de";
  const [rows, setRows] = useState<KpiValueHistoryRow[] | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    adminListAllKpiValues(kpi.id)
      .then(setRows)
      .catch((error: any) => {
        setRows([]);
        window.alert(error?.response?.data?.error || error?.message || (isGerman ? "Historie konnte nicht geladen werden" : "History could not be loaded"));
      });
  }, [kpi.id, reloadKey, isGerman]);

  const all = rows ?? [];
  const liveAscending = all.filter((r) => valueStateOf(r) === "live" && r.value != null).slice().reverse();
  const points = liveAscending.map((r) => ({ period: r.periodStart.slice(0, 7), value: r.value }));
  const visible = showAll ? all : all.filter((r) => valueStateOf(r) === "live");

  function reload() { setReloadKey((k) => k + 1); }

  async function softDelete(entry: KpiValueHistoryRow) {
    const period = entry.periodStart.slice(0, 7);
    const question = isGerman
      ? `Veröffentlichten Wert für „${kpi.name}“ (${period}) löschen? Er verschwindet aus Übersicht, TV und Verlauf. Die Löschung wird im Audit-Log festgehalten.`
      : `Delete the published value for "${kpi.name}" (${period})? It disappears from overview, TV and history. The deletion is recorded in the audit log.`;
    if (!window.confirm(question)) return;
    try {
      await adminDeleteKpiValue(entry.id);
      reload();
    } catch (error: any) {
      window.alert(error?.response?.data?.error || error?.message || (isGerman ? "Löschen fehlgeschlagen" : "Delete failed"));
    }
  }

  async function purgeValue(entry: KpiValueHistoryRow) {
    const period = entry.periodStart.slice(0, 7);
    const question = isGerman
      ? `Diesen Wert (${period}) endgültig löschen? Er wird physisch entfernt und kann nicht wiederhergestellt werden.`
      : `Permanently delete this value (${period})? It is removed physically and cannot be restored.`;
    if (!window.confirm(question)) return;
    setBusy(true);
    try {
      await adminPermanentlyDeleteKpiValue(entry.id);
      reload();
    } catch (error: any) {
      window.alert(error?.response?.data?.error || error?.message || (isGerman ? "Löschen fehlgeschlagen" : "Delete failed"));
    } finally {
      setBusy(false);
    }
  }

  async function purgeAll() {
    const count = all.length;
    if (count === 0) return;
    const question = isGerman
      ? `Die gesamte Historie von „${kpi.name}“ (${count} Werte, inklusive Entwürfe und ersetzte Werte) wird endgültig gelöscht. Das kann nicht rückgängig gemacht werden.`
      : `The entire history of "${kpi.name}" (${count} values, including drafts and superseded values) will be permanently deleted. This cannot be undone.`;
    if (!window.confirm(question)) return;
    const typed = window.prompt(isGerman ? `Zur Bestätigung die Anzahl der Werte eingeben: ${count}` : `Type the number of values to confirm: ${count}`);
    if (typed === null) return;
    if (Number(typed.trim()) !== count) {
      window.alert(isGerman ? "Die Anzahl stimmt nicht überein. Es wurde nichts gelöscht." : "The number does not match. Nothing was deleted.");
      return;
    }
    setBusy(true);
    try {
      const result = await adminPermanentlyDeleteAllKpiValues(kpi.id, count);
      if (!result.ok) {
        window.alert(result.error || (isGerman ? "Löschen fehlgeschlagen" : "Delete failed"));
      }
      reload();
    } catch (error: any) {
      window.alert(error?.response?.data?.error || error?.message || (isGerman ? "Löschen fehlgeschlagen" : "Delete failed"));
    } finally {
      setBusy(false);
    }
  }

  if (!rows) return <div className="px-4 pb-3 text-xs text-muted-foreground">{isGerman ? "Lade Historie…" : "Loading history…"}</div>;

  return (
    <div className="space-y-3 pb-3">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4">
        <div className="text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            {isGerman ? `${all.length} Werte gespeichert` : `${all.length} values stored`}
            <FieldHelp text={isGerman
              ? "Veröffentlicht: gilt und erscheint in Übersicht, TV und Verlauf. Entwurf: noch nicht veröffentlicht. Ersetzt: durch einen neueren Wert überschrieben, bleibt als Historie. Papierkorb: weich gelöscht, nur hier sichtbar. Der Mülleimer löscht weich, die Flamme endgültig."
              : "Published: valid and shown in overview, TV and history. Draft: not yet published. Superseded: replaced by a newer value, kept as history. Trash: soft-deleted, only visible here. The trash icon deletes softly, the flame deletes permanently."} />
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setShowAll((v) => !v)}
            className="rounded-md border border-border/40 px-2.5 py-1 text-xs font-semibold text-foreground hover:border-indigo-400/50">
            {showAll ? (isGerman ? "Nur veröffentlichte" : "Published only") : (isGerman ? "Alle Werte anzeigen" : "Show all values")}
          </button>
          <FieldHelp text={isGerman ? "Wechselt die Liste: nur veröffentlichte Werte oder alle Werte inklusive Entwürfe, ersetzte und gelöschte. Nur zur Ansicht, nichts wird verändert." : "Switches the list: only published values, or all values including drafts, superseded and deleted. For viewing only, nothing is changed."} />
          <button type="button" disabled={busy || all.length === 0} onClick={() => void purgeAll()}
            className="inline-flex items-center gap-1.5 rounded-md border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-40">
            <Flame className="h-3.5 w-3.5" /> {isGerman ? `Gesamte Historie endgültig löschen (${all.length})` : `Permanently delete entire history (${all.length})`}
          </button>
          <FieldHelp text={isGerman
            ? "Entfernt alle Werte dieser KPI physisch: veröffentlichte, Entwürfe, ersetzte und gelöschte. Die KPI selbst bleibt bestehen. Du musst die Anzahl der Werte zur Bestätigung eintippen. Nicht rückgängig zu machen, wird aber im Audit-Log festgehalten."
            : "Physically removes all values of this KPI: published, drafts, superseded and deleted. The KPI itself stays. You must type the number of values to confirm. Cannot be undone, but it is recorded in the audit log."} />
        </div>
      </div>

      {points.length > 0 ? (
        <div className="h-40 px-4">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points}>
              <XAxis dataKey="period" tick={{ fontSize: 10 }} stroke="var(--muted-foreground)" />
              <YAxis tick={{ fontSize: 10 }} stroke="var(--muted-foreground)" domain={["auto", "auto"]} />
              <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--surface-border)", fontSize: 12 }} />
              {kpi.targetValue != null && <Line type="monotone" dataKey={() => kpi.targetValue} stroke="var(--muted-foreground)" strokeDasharray="4 4" dot={false} isAnimationActive={false} />}
              <Line type="monotone" dataKey="value" stroke="#6366f1" strokeWidth={2} dot={{ r: 3 }} connectNulls={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="px-4 text-xs text-muted-foreground">{isGerman ? "Keine veröffentlichte Historie." : "No published history."}</div>
      )}

      <div className="px-4">
        <div className="divide-y divide-border/30 rounded-md border border-border/40">
          {visible.length === 0 && (
            <div className="px-3 py-2 text-xs text-muted-foreground">{isGerman ? "Keine Werte in dieser Ansicht." : "No values in this view."}</div>
          )}
          {visible.slice().map((entry) => {
            const state = valueStateOf(entry);
            const tag = VALUE_STATE_TAG[state];
            const strike = state === "superseded" || state === "deleted";
            return (
              <div key={entry.id} className="flex items-center justify-between gap-3 px-3 py-1.5 text-xs">
                <div className={`flex min-w-0 items-center gap-3 ${strike ? "text-muted-foreground" : "text-foreground"}`}>
                  <span className={`font-semibold ${strike ? "line-through" : ""}`}>{entry.periodStart.slice(0, 7)}</span>
                  <span className={strike ? "line-through" : ""}>{entry.value ?? "–"}</span>
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${tag.cls}`}>{isGerman ? tag.de : tag.en}</span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {state === "live" && (
                    <button type="button" onClick={() => void softDelete(entry)} disabled={busy} title={isGerman ? "Wert löschen (Papierkorb)" : "Delete value (trash)"}
                      className="rounded-md p-1 text-muted-foreground hover:text-rose-400 disabled:opacity-40">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {state === "live" && (
                    <FieldHelp text={isGerman ? "Löscht diesen veröffentlichten Wert weich. Er verschwindet aus Übersicht, TV und Verlauf, bleibt aber im Papierkorb sichtbar und wird im Audit-Log festgehalten." : "Deletes this published value softly. It disappears from overview, TV and history, stays visible in the trash and is recorded in the audit log."} />
                  )}
                  <button type="button" onClick={() => void purgeValue(entry)} disabled={busy} title={isGerman ? "Endgültig löschen" : "Delete permanently"}
                    className="rounded-md p-1 text-muted-foreground hover:text-rose-400 disabled:opacity-40">
                    <Flame className="h-3.5 w-3.5" />
                  </button>
                  <FieldHelp text={isGerman ? "Entfernt diesen einzelnen Wert endgültig aus der Datenbank. Das lässt sich nicht rückgängig machen." : "Removes this single value permanently from the database. This cannot be undone."} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
