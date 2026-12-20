import { useEffect, useMemo, useState } from "react";
import { Loader2, Save, Send, Copy, Trash2 } from "lucide-react";
import { ClipboardList as OpsEmptyIcon, Info } from "lucide-react";
import { OPS_INPUT, OPS_SELECT, OPS_BTN_SUCCESS, OPS_BTN_SECONDARY, OPS_BTN_ICON_DANGER, OPS_CARD, OPS_SEGMENT_GROUP, OpsChip, OpsEmptyState, FieldHelp, opsTabClass } from "./OpsUi";
import { useLanguage } from "../../context/LanguageContext";
import {
  adminListKpiDefinitions, adminBulkSaveKpiDrafts, adminBulkPublishKpiValues, adminCopyPreviousKpiPeriod,
  adminListKpiValuesForPeriod, adminDeleteKpiValue,
  type KpiDefinition, type KpiCategory, type KpiValue,
} from "../../api/operations";

function monthRange(monthInput: string): { periodStart: string; periodEnd: string } {
  const [year, month] = monthInput.split("-").map(Number);
  const periodStart = `${monthInput}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const periodEnd = `${monthInput}-${String(lastDay).padStart(2, "0")}`;
  return { periodStart, periodEnd };
}

function previousMonth(monthInput: string): string {
  const [year, month] = monthInput.split("-").map(Number);
  const date = new Date(year, month - 2, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function entryValueLabel(entry: KpiValue): string {
  if (entry.value != null) return String(entry.value);
  if (entry.numerator != null && entry.denominator != null) return `${entry.numerator} / ${entry.denominator}`;
  return "–";
}

type RowState = { value: string; numerator: string; denominator: string; comment: string; useRatio: boolean };
const EMPTY_ROW: RowState = { value: "", numerator: "", denominator: "", comment: "", useRatio: false };
const inputCls = OPS_INPUT;

export default function QuickUpdate() {
  const { language } = useLanguage();
  const isGerman = language === "de";
  const [definitions, setDefinitions] = useState<KpiDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<KpiCategory>("operational");
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [rows, setRows] = useState<Record<number, RowState>>({});
  const [periodValues, setPeriodValues] = useState<KpiValue[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    adminListKpiDefinitions().then((defs) => {
      setDefinitions(defs);
      setLoading(false);
    });
  }, []);

  async function loadPeriod(monthInput: string) {
    const { periodStart, periodEnd } = monthRange(monthInput);
    setPeriodValues(await adminListKpiValuesForPeriod("month", periodStart, periodEnd));
  }

  useEffect(() => { void loadPeriod(month); }, [month]);

  // Entry is meant for a few minutes of typing; an accidental reload must not lose it.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const visible = useMemo(() => definitions.filter((d) => d.category === category), [definitions, category]);

  const entriesByKpi = useMemo(() => {
    const map = new Map<number, KpiValue[]>();
    for (const value of periodValues) map.set(value.kpiId, [...(map.get(value.kpiId) ?? []), value]);
    return map;
  }, [periodValues]);

  function updateRow(kpiId: number, patch: Partial<RowState>) {
    setRows((prev) => ({ ...prev, [kpiId]: { ...EMPTY_ROW, ...prev[kpiId], ...patch } }));
    setDirty(true);
  }

  function changeMonth(next: string) {
    if (dirty && !window.confirm(isGerman ? "Ungespeicherte Eingaben verwerfen?" : "Discard unsaved input?")) return;
    setRows({});
    setDirty(false);
    setMessage(null);
    setMonth(next);
  }

  function buildEntries() {
    const { periodStart, periodEnd } = monthRange(month);
    return visible
      .map((kpi) => {
        const row = rows[kpi.id];
        if (!row) return null;
        const value = row.useRatio ? null : row.value === "" ? null : Number(row.value);
        const numerator = row.useRatio && row.numerator !== "" ? Number(row.numerator) : null;
        const denominator = row.useRatio && row.denominator !== "" ? Number(row.denominator) : null;
        if (value == null && numerator == null) return null;
        return { kpiId: kpi.id, periodType: "month" as const, periodStart, periodEnd, value, numerator, denominator, comment: row.comment || null };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  }

  // Stores typed values as drafts. Returns null when nothing was typed.
  async function storeDrafts(): Promise<{ saved: number; errors: number } | null> {
    const entries = buildEntries();
    if (entries.length === 0) return null;
    const result = await adminBulkSaveKpiDrafts(entries);
    const savedIds = new Set(result.saved.map((value) => value.kpiId));
    setRows((prev) => {
      const next = { ...prev };
      for (const id of savedIds) delete next[id];
      return next;
    });
    if (result.errors.length === 0) setDirty(false);
    return { saved: result.saved.length, errors: result.errors.length };
  }

  async function saveDraftsOnly() {
    setSaving(true);
    setMessage(null);
    try {
      const result = await storeDrafts();
      setMessage(result == null
        ? (isGerman ? "Keine Werte zum Speichern." : "No values to save.")
        : result.errors === 0
          ? (isGerman ? `${result.saved} Entwürfe gespeichert.` : `${result.saved} drafts saved.`)
          : (isGerman ? `${result.saved} gespeichert, ${result.errors} fehlgeschlagen.` : `${result.saved} saved, ${result.errors} failed.`));
    } finally {
      setSaving(false);
      await loadPeriod(month);
    }
  }

  async function saveAndPublish() {
    setSaving(true);
    setMessage(null);
    try {
      const typedIds = new Set(buildEntries().map((entry) => entry.kpiId));
      const stored = await storeDrafts();
      if (stored && stored.errors > 0) {
        setMessage(isGerman ? "Veröffentlichung abgebrochen: Nicht alle Werte konnten gespeichert werden." : "Publishing cancelled: not all values could be saved.");
        return;
      }
      const draftIds = new Set([...typedIds, ...periodValues.filter((v) => v.status === "draft").map((v) => v.kpiId)]);
      const { periodStart } = monthRange(month);
      const entries = visible
        .filter((kpi) => draftIds.has(kpi.id))
        .map((kpi) => ({ kpiId: kpi.id, periodType: "month" as const, periodStart }));
      if (entries.length === 0) {
        setMessage(isGerman ? "Keine Entwürfe zum Veröffentlichen vorhanden." : "No drafts to publish.");
        return;
      }
      const result = await adminBulkPublishKpiValues(entries);
      setMessage(
        result.errors.length === 0
          ? isGerman ? `${result.published.length} Werte veröffentlicht.` : `${result.published.length} values published.`
          : isGerman ? `${result.published.length} veröffentlicht, ${result.errors.length} fehlgeschlagen.` : `${result.published.length} published, ${result.errors.length} failed.`
      );
    } finally {
      setSaving(false);
      await loadPeriod(month);
    }
  }

  async function copyPrevious() {
    setSaving(true);
    setMessage(null);
    const { periodStart, periodEnd } = monthRange(month);
    const fromPeriodStart = `${previousMonth(month)}-01`;
    let copied = 0;
    try {
      for (const kpi of visible) {
        const result = await adminCopyPreviousKpiPeriod({ kpiId: kpi.id, periodType: "month", periodStart, periodEnd, fromPeriodStart }).catch(() => null);
        if (result) {
          copied += 1;
          updateRow(kpi.id, { value: result.value != null ? String(result.value) : "", comment: result.comment || "" });
        }
      }
      setMessage(isGerman
        ? `${copied} Werte der Vorperiode in die Eingabe übernommen (noch nicht veröffentlicht).`
        : `${copied} previous-period values copied into the form (not published yet).`);
    } finally {
      setSaving(false);
      await loadPeriod(month);
    }
  }

  async function removeEntry(kpi: KpiDefinition, entry: KpiValue) {
    const isDraft = entry.status === "draft";
    const question = isDraft
      ? (isGerman
        ? `Entwurf für „${kpi.name}“ (${month}) löschen? Der Entwurf ist noch nicht sichtbar und wird endgültig entfernt.`
        : `Delete the draft for "${kpi.name}" (${month})? It is not visible yet and will be removed permanently.`)
      : (isGerman
        ? `Veröffentlichten Wert für „${kpi.name}“ (${month}) löschen? Er verschwindet aus Übersicht, TV und Verlauf. Die Löschung wird im Audit-Log festgehalten.`
        : `Delete the published value for "${kpi.name}" (${month})? It disappears from overview, TV and history. The deletion is recorded in the audit log.`);
    if (!window.confirm(question)) return;
    setSaving(true);
    setMessage(null);
    try {
      await adminDeleteKpiValue(entry.id);
      setMessage(isGerman ? "Eintrag gelöscht." : "Entry deleted.");
    } catch (error: any) {
      setMessage(error?.response?.data?.error || error?.message || (isGerman ? "Löschen fehlgeschlagen." : "Delete failed."));
    } finally {
      setSaving(false);
      await loadPeriod(month);
    }
  }

  if (loading) {
    return <div className="flex items-center justify-center py-12 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /></div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className={OPS_SEGMENT_GROUP}>
          {(["operational", "workforce"] as KpiCategory[]).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={opsTabClass(category === cat)}
            >
              {cat === "operational" ? (isGerman ? "Operativ" : "Operational") : "Workforce"}
            </button>
          ))}
        </div>
        <FieldHelp text={isGerman
          ? "Wählt den Bereich: Operativ oder Workforce KPIs. Es werden nur die KPIs dieser Gruppe zum Eintragen angezeigt."
          : "Selects the group: Operational or Workforce KPIs. Only the KPIs of this group are shown for entry."} />
        <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          {isGerman ? "Monat" : "Month"}
          <FieldHelp text={isGerman
            ? "Der Monat, für den du Werte eintragst. Ändert sich der Monat, werden nicht gespeicherte Eingaben verworfen."
            : "The month for which you enter values. Changing the month discards unsaved input."} />
          <input type="month" value={month} onChange={(e) => changeMonth(e.target.value)} className={OPS_SELECT} />
        </label>
      </div>

      <div className="flex items-start gap-2.5 rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-3 text-xs text-muted-foreground"><Info className="mt-px h-3.5 w-3.5 shrink-0 text-indigo-300" />
        <p>{isGerman
          ? "So geht's: Wert eintragen, dann „Speichern & veröffentlichen“. Bereits gespeicherte Einträge stehen rechts und können dort gelöscht werden."
          : "How it works: enter a value, then “Save & publish”. Saved entries are shown on the right and can be deleted there."}
      </p></div>

      {visible.length === 0 ? (
        <OpsEmptyState icon={OpsEmptyIcon} message={isGerman ? "Keine KPIs in dieser Kategorie konfiguriert." : "No KPIs configured in this category."} />
      ) : (
        <div className={OPS_CARD}>
          <div className="divide-y divide-white/[0.06]">
            {visible.map((kpi) => {
              const row = rows[kpi.id] || EMPTY_ROW;
              const entries = entriesByKpi.get(kpi.id) ?? [];
              return (
                <div key={kpi.id} className="group grid gap-3 px-4 py-4 transition hover:bg-white/[0.03] md:grid-cols-[1.3fr_1.4fr_1.2fr]">
                  <div>
                    <div className="text-sm font-semibold text-foreground">{kpi.name}</div>
                    <div className="text-[11px] text-muted-foreground">{kpi.unit === "custom" ? kpi.unitLabel : kpi.unit}</div>
                  </div>

                  <div className="space-y-1.5">
                    {row.useRatio ? (
                      <div className="flex items-center gap-1.5">
                        <input type="number" placeholder={isGerman ? "Zähler" : "Numerator"} value={row.numerator}
                          onChange={(e) => updateRow(kpi.id, { numerator: e.target.value })} className={inputCls} />
                        <FieldHelp text={isGerman ? "Zähler: die Anzahl, die erfüllt oder erreicht wurde, z. B. 45 erledigte Tickets." : "Numerator: the count that was met or achieved, e.g. 45 tickets completed."} />
                        <span className="text-muted-foreground">/</span>
                        <input type="number" placeholder={isGerman ? "Nenner" : "Denominator"} value={row.denominator}
                          onChange={(e) => updateRow(kpi.id, { denominator: e.target.value })} className={inputCls} />
                        <FieldHelp text={isGerman ? "Nenner: die Gesamtzahl, auf die sich der Zähler bezieht, z. B. 50 Tickets insgesamt. Der Wert wird daraus berechnet." : "Denominator: the total the numerator refers to, e.g. 50 tickets in total. The value is calculated from it."} />
                      </div>
                    ) : (
                      <input type="number" step={kpi.step || 1} value={row.value}
                        onChange={(e) => updateRow(kpi.id, { value: e.target.value })}
                        placeholder={isGerman ? "Wert" : "Value"} className={inputCls} />
                    )}
                    {!row.useRatio && (
                      <FieldHelp text={isGerman ? "Der Messwert für diesen Monat, in der Einheit der KPI. Er wird für Übersicht und TV verwendet." : "The measured value for this month, in the unit of the KPI. It is used for overview and TV."} />
                    )}
                    <div className="flex items-center gap-3">
                      <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <input type="checkbox" checked={row.useRatio} onChange={(e) => updateRow(kpi.id, { useRatio: e.target.checked })} />
                        {isGerman ? "Als Zähler/Nenner erfassen" : "Enter as numerator/denominator"}
                        <FieldHelp text={isGerman ? "Aktivieren, wenn die KPI aus zwei Zahlen besteht, z. B. erledigte von allen Tickets. Dann werden Zähler und Nenner statt eines einzelnen Werts eingegeben." : "Enable if the KPI is made of two numbers, e.g. completed out of all tickets. Then numerator and denominator are entered instead of a single value."} />
                      </label>
                    </div>
                    <input type="text" value={row.comment} onChange={(e) => updateRow(kpi.id, { comment: e.target.value })}
                      placeholder={isGerman ? "Kommentar (optional)" : "Comment (optional)"} className={inputCls} />
                    <FieldHelp text={isGerman ? "Optionale Notiz zum Wert, z. B. warum er abweicht. Sie wird zusammen mit dem Eintrag gespeichert." : "Optional note on the value, e.g. why it deviates. It is saved together with the entry."} />
                  </div>

                  <div className="space-y-1.5">
                    {entries.length === 0 && (
                      <div className="text-[11px] text-muted-foreground">{isGerman ? "Noch kein Eintrag für diesen Monat" : "No entry for this month yet"}</div>
                    )}
                    {entries.map((entry) => (
                      <div key={entry.id} className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
                        <div className="text-xs">
                          <OpsChip tone={entry.status === "draft" ? "info" : "good"} className="mr-2">
                            {entry.status === "draft" ? (isGerman ? "Entwurf" : "Draft") : (isGerman ? "Veröffentlicht" : "Published")}
                          </OpsChip>
                          <span className="font-semibold text-foreground">{entryValueLabel(entry)}</span>
                          {entry.comment && <span className="ml-2 text-muted-foreground">{entry.comment}</span>}
                        </div>
                        <button type="button" disabled={saving} onClick={() => void removeEntry(kpi, entry)}
                          title={isGerman ? "Eintrag löschen" : "Delete entry"}
                          className={OPS_BTN_ICON_DANGER}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                        <FieldHelp text={isGerman ? "Löscht diesen einzelnen Eintrag. Entwürfe werden endgültig entfernt, veröffentlichte Werte verschwinden aus Übersicht und TV und die Löschung wird im Audit-Log festgehalten." : "Deletes this single entry. Drafts are removed permanently, published values disappear from overview and TV, and the deletion is recorded in the audit log."} />
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={saving} onClick={() => void saveAndPublish()}
          className={OPS_BTN_SUCCESS}>
          <Send className="h-3.5 w-3.5" /> {isGerman ? "Speichern & veröffentlichen" : "Save & publish"}
        </button>
        <FieldHelp text={isGerman
          ? "Speichert die Werte und macht sie sofort sichtbar in Übersicht und TV. Das ist der normale Weg, wenn die Zahlen stimmen."
          : "Saves the values and makes them visible at once in the overview and on the TV. This is the normal path once the numbers are correct."} />
        <button type="button" disabled={saving} onClick={() => void saveDraftsOnly()}
          className={OPS_BTN_SECONDARY}>
          <Save className="h-3.5 w-3.5" /> {isGerman ? "Nur als Entwurf speichern" : "Save as draft only"}
        </button>
        <FieldHelp text={isGerman
          ? "Speichert die Werte nur intern als Entwurf. Niemand außer dir sieht sie in der Übersicht oder am TV, bis du veröffentlichst."
          : "Stores the values as an internal draft. Nobody sees them in the overview or on the TV until you publish."} />
        <button type="button" disabled={saving} onClick={() => void copyPrevious()}
          className={OPS_BTN_SECONDARY}>
          <Copy className="h-3.5 w-3.5" /> {isGerman ? "Vorperiode übernehmen" : "Copy previous period"}
        </button>
        <FieldHelp text={isGerman
          ? "Übernimmt die Werte der letzten Periode als Startpunkt in dieses Formular. Du kannst sie danach anpassen. Nichts wird automatisch veröffentlicht."
          : "Copies the values of the previous period into this form as a starting point. You can adjust them afterwards. Nothing is published automatically."} />
        {message && <span className="text-xs text-muted-foreground">{message}</span>}
      </div>
    </div>
  );
}
