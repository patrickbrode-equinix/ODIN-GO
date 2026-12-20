import { useEffect, useState, type ReactNode } from "react";
import { Plus, Archive, ChevronDown, ChevronUp, Flame, Loader2, Trash2 } from "lucide-react";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EnterpriseCard } from "../layout/EnterpriseLayout";
import { FieldHelp } from "./OpsUi";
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

const UNITS = ["percent", "minutes", "seconds", "hours", "count", "per_hour", "custom"] as const;
const DIRECTIONS = ["higher_better", "lower_better", "target_range", "exact_target", "none"] as const;
const INTERVALS = ["daily", "weekly", "monthly", "quarterly", "custom"] as const;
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
          <KpiForm value={editing} onChange={setEditing} isGerman={isGerman} />
          {saveError && <p className="mt-2 text-xs text-rose-400">{saveError}</p>}
          <div className="mt-4 flex gap-2 border-t border-border/30 pt-3">
            <button type="button" onClick={() => void save()} className="rounded-lg border border-emerald-500/40 bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500">
              {isGerman ? "Speichern" : "Save"}
            </button>
            <FieldHelp text={isGerman ? "Speichert die KPI. Name und Key sind Pflicht, sonst wird nicht gespeichert." : "Saves the KPI. Name and key are required, otherwise nothing is saved."} />
            <button type="button" onClick={() => setEditing(null)} className="rounded-lg border border-border/40 bg-background/80 px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground">
              {isGerman ? "Abbrechen" : "Cancel"}
            </button>
            <FieldHelp text={isGerman ? "Verwirft alle Änderungen in diesem Formular, ohne etwas zu speichern." : "Discards all changes in this form without saving anything."} />
          </div>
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

function KpiForm({ value, onChange, isGerman }: { value: Partial<KpiDefinition>; onChange: (v: Partial<KpiDefinition>) => void; isGerman: boolean }) {
  const set = (patch: Partial<KpiDefinition>) => onChange({ ...value, ...patch });
  const isNew = !value.id;
  return (
    <div className="space-y-5">
      <FormSection title={isGerman ? "1. Grundlagen" : "1. Basics"}>
        <div className="grid gap-3 md:grid-cols-3">
          <Field help={isGerman ? "Der Anzeigename der Kennzahl, so wie er im Dashboard und am TV erscheint." : "The display name of the KPI, as shown on the dashboard and the TV."} label="Name *">
            <input value={value.name || ""} onChange={(e) => set({ name: e.target.value })} className={inputCls} />
          </Field>
          <Field help={isGerman ? "Eindeutige technische Kennung, z. B. ticket_backlog. Sie ist Pflicht und muss einmalig sein. Nach dem Anlegen wird sie nicht mehr geändert, weil alte Werte daran hängen." : "Unique technical key, e.g. ticket_backlog. Required and must be unique. It cannot be changed after creation because old values refer to it."} label={isNew ? (isGerman ? "Key * (eindeutig, nicht änderbar)" : "Key * (unique, fixed later)") : "Key"}>
            <input value={value.key || ""} onChange={(e) => set({ key: e.target.value })} disabled={!isNew} className={inputCls} />
          </Field>
          <Field help={isGerman ? "Operative KPIs messen den Betrieb, z. B. Bearbeitungszeiten. Workforce-KPIs messen das Personal, z. B. Krankenstand." : "Operational KPIs measure operations, e.g. processing times. Workforce KPIs measure staffing, e.g. sickness rate."} label={isGerman ? "Kategorie" : "Category"}>
            <select value={value.category || "operational"} onChange={(e) => set({ category: e.target.value as any })} className={inputCls}>
              <option value="operational">{isGerman ? "Operativ" : "Operational"}</option>
              <option value="workforce">Workforce</option>
            </select>
          </Field>
          <Field help={isGerman ? "Optionale Erklärung: was genau gemessen wird und wie der Wert entsteht. Hilft neuen Mitarbeitenden beim Verstehen." : "Optional explanation: what exactly is measured and how the value is derived. Helps new team members."} label={isGerman ? "Beschreibung (optional)" : "Description (optional)"}>
            <textarea value={value.description || ""} onChange={(e) => set({ description: e.target.value })} className={inputCls} rows={2} />
          </Field>
        </div>
      </FormSection>

      <FormSection title={isGerman ? "2. Ziel und Bewertung" : "2. Target and evaluation"}>
        <div className="grid gap-3 md:grid-cols-3">
          <Field help={isGerman ? "Wie der Wert dargestellt wird: Prozent, Minuten, Stunden, Anzahl usw. Bei der Einheit „Eigene“ (custom) wird die Einheit-Bezeichnung verwendet." : "How the value is shown: percent, minutes, hours, count, etc. For the unit „Custom“ the unit label is used."} label={isGerman ? "Einheit" : "Unit"}>
            <select value={value.unit || "percent"} onChange={(e) => set({ unit: e.target.value as any })} className={inputCls}>
              {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </Field>
          {value.unit === "custom" && (
            <Field help={isGerman ? "Freier Text hinter dem Wert, z. B. „Tickets/Tag“. Wird nur bei eigener Einheit benötigt." : "Free text after the value, e.g. „tickets/day“. Only needed for a custom unit."} label={isGerman ? "Einheit-Bezeichnung" : "Unit label"}>
              <input value={value.unitLabel || ""} onChange={(e) => set({ unitLabel: e.target.value })} className={inputCls} />
            </Field>
          )}
          <Field help={isGerman ? "Legt fest, wann ein Wert gut ist. Höher ist besser: z. B. Quoten. Niedriger ist besser: z. B. Wartezeiten. Zielbereich oder exakter Zielwert: für Vorgaben. Keine Bewertung: nur zur Anzeige ohne Ampel." : "Defines when a value is good. Higher is better: e.g. rates. Lower is better: e.g. waiting times. Target range or exact target: for specifications. No evaluation: display only, no traffic light."} label={isGerman ? "Bewertungsrichtung" : "Evaluation direction"}>
            <select value={value.evaluationDirection || "none"} onChange={(e) => set({ evaluationDirection: e.target.value as any })} className={inputCls}>
              {DIRECTIONS.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </Field>
          {value.evaluationDirection === "target_range" ? (
            <>
              <Field help={isGerman ? "Untere Grenze des Bereichs, in dem der Wert als gut gilt." : "Lower bound of the range in which the value counts as good."} label={isGerman ? "Zielbereich min" : "Target range min"}>
                <input type="number" value={value.targetRangeMin ?? ""} onChange={(e) => set({ targetRangeMin: e.target.value === "" ? null : Number(e.target.value) })} className={inputCls} />
              </Field>
              <Field help={isGerman ? "Obere Grenze des Bereichs, in dem der Wert als gut gilt." : "Upper bound of the range in which the value counts as good."} label={isGerman ? "Zielbereich max" : "Target range max"}>
                <input type="number" value={value.targetRangeMax ?? ""} onChange={(e) => set({ targetRangeMax: e.target.value === "" ? null : Number(e.target.value) })} className={inputCls} />
              </Field>
            </>
          ) : (
            <Field help={isGerman ? "Der Wert, den man erreichen soll. Im Verlauf wird er als gestrichelte Linie gezeigt." : "The value you want to reach. Shown as a dashed line in the history."} label={isGerman ? "Zielwert" : "Target value"}>
              <input type="number" value={value.targetValue ?? ""} onChange={(e) => set({ targetValue: e.target.value === "" ? null : Number(e.target.value) })} className={inputCls} />
            </Field>
          )}
          <Field help={isGerman ? "Ab diesem Wert gilt die KPI als Warnung (gelb)." : "From this value on the KPI counts as a warning (yellow)."} label={isGerman ? "Warnschwelle" : "Warning threshold"}>
            <input type="number" value={value.warningThreshold ?? ""} onChange={(e) => set({ warningThreshold: e.target.value === "" ? null : Number(e.target.value) })} className={inputCls} />
          </Field>
          <Field help={isGerman ? "Ab diesem Wert gilt die KPI als kritisch (rot)." : "From this value on the KPI counts as critical (red)."} label={isGerman ? "Kritische Schwelle" : "Critical threshold"}>
            <input type="number" value={value.criticalThreshold ?? ""} onChange={(e) => set({ criticalThreshold: e.target.value === "" ? null : Number(e.target.value) })} className={inputCls} />
          </Field>
        </div>
      </FormSection>

      <FormSection title={isGerman ? "3. Anzeige und Rhythmus" : "3. Display and cadence"}>
        <div className="grid gap-3 md:grid-cols-3">
          <Field help={isGerman ? "Wie oft ein Wert erfasst wird: täglich, wöchentlich, monatlich oder quartalsweise. Daraus folgt auch, wann ein Wert als veraltet gilt." : "How often a value is recorded: daily, weekly, monthly or quarterly. It also decides when a value counts as outdated."} label={isGerman ? "Berichtsintervall" : "Reporting interval"}>
            <select value={value.reportingInterval || "monthly"} onChange={(e) => set({ reportingInterval: e.target.value as any })} className={inputCls}>
              {INTERVALS.map((i) => <option key={i} value={i}>{i}</option>)}
            </select>
          </Field>
          <div className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
            {isGerman ? "Sichtbar in" : "Visible in"}
            <div className="flex flex-wrap gap-4 pt-1.5">
              {(["visibilityExtension", "visibilityWeb", "visibilityTv"] as const).map((key) => (
                <label key={key} className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input type="checkbox" checked={Boolean((value as any)[key])} onChange={(e) => set({ [key]: e.target.checked } as any)} />
                  {key === "visibilityExtension" ? "Extension" : key === "visibilityWeb" ? "Web" : "TV"}
                  <FieldHelp text={key === "visibilityExtension"
                    ? (isGerman ? "Zeigt die KPI in der Extension an, also im Browser-Add-on des Teams. Ohne Haken ist sie dort nicht sichtbar." : "Shows the KPI in the browser extension used by the team. If unchecked, it is not visible there.")
                    : key === "visibilityWeb"
                      ? (isGerman ? "Zeigt die KPI im Web-Dashboard. Ohne Haken erscheint sie dort nicht." : "Shows the KPI on the web dashboard. If unchecked, it does not appear there.")
                      : (isGerman ? "Zeigt die KPI auf den TV-Bildschirmen im Büro. Ohne Haken erscheint sie dort nicht." : "Shows the KPI on the office TV screens. If unchecked, it does not appear there.")} />
                </label>
              ))}
            </div>
          </div>
        </div>
      </FormSection>

      <details className="rounded-lg border border-border/40 bg-background/40 p-3">
        <summary className="cursor-pointer text-xs font-semibold text-muted-foreground hover:text-foreground">
          {isGerman ? "Erweiterte Einstellungen" : "Advanced settings"}
        </summary>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <Field help={isGerman ? "Kurze Bezeichnung für enge Anzeigen wie den TV, z. B. „Tickets“." : "Short name for tight displays such as the TV, e.g. „Tickets“."} label={isGerman ? "Kurzlabel" : "Short label"}>
            <input value={value.shortLabel || ""} onChange={(e) => set({ shortLabel: e.target.value })} className={inputCls} />
          </Field>
          <Field help={isGerman ? "Optionale Zuordnung, z. B. Standort oder Team. Dient nur der Übersicht." : "Optional assignment, e.g. site or team. Only for overview purposes."} label={isGerman ? "Standort / Org-Einheit" : "Location / org unit"}>
            <input value={value.location || ""} onChange={(e) => set({ location: e.target.value })} className={inputCls} placeholder={isGerman ? "Freitext" : "Free text"} />
          </Field>
          <Field help={isGerman ? "Wie viele Nachkommastellen angezeigt werden." : "How many decimal places are shown."} label={isGerman ? "Dezimalstellen" : "Decimals"}>
            <input type="number" min={0} max={4} value={value.decimals ?? 1} onChange={(e) => set({ decimals: Number(e.target.value) })} className={inputCls} />
          </Field>
        </div>
      </details>
    </div>
  );
}

function FormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-indigo-300">{title}</h4>
      {children}
    </section>
  );
}

function Field({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
      <span className="flex items-center gap-1.5">
        {label}
        {help && <FieldHelp text={help} />}
      </span>
      {children}
    </label>
  );
}
