import { useEffect, useMemo, useState } from "react";
import { Loader2, Save, Send, Copy } from "lucide-react";
import { EnterpriseCard } from "../layout/EnterpriseLayout";
import { useLanguage } from "../../context/LanguageContext";
import {
  adminListKpiDefinitions, adminBulkSaveKpiDrafts, adminBulkPublishKpiValues, adminCopyPreviousKpiPeriod,
  type KpiDefinition, type KpiCategory,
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

type RowState = { value: string; numerator: string; denominator: string; comment: string; useRatio: boolean };

export default function QuickUpdate() {
  const { language } = useLanguage();
  const isGerman = language === "de";
  const [definitions, setDefinitions] = useState<KpiDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<KpiCategory>("operational");
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [rows, setRows] = useState<Record<number, RowState>>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    adminListKpiDefinitions().then((defs) => {
      setDefinitions(defs);
      setLoading(false);
    });
  }, []);

  // Quick Update is meant for a few minutes of bulk entry — losing that to an accidental
  // tab close/reload before it is saved would mean redoing all of it.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const visible = useMemo(() => definitions.filter((d) => d.category === category), [definitions, category]);

  function updateRow(kpiId: number, patch: Partial<RowState>) {
    setRows((prev) => ({ ...prev, [kpiId]: { value: "", numerator: "", denominator: "", comment: "", useRatio: false, ...prev[kpiId], ...patch } }));
    setDirty(true);
  }

  async function saveDrafts() {
    setSaving(true);
    setMessage(null);
    const { periodStart, periodEnd } = monthRange(month);
    const entries = visible
      .map((kpi) => {
        const row = rows[kpi.id];
        if (!row) return null;
        const value = row.useRatio ? null : row.value === "" ? null : Number(row.value);
        const numerator = row.useRatio && row.numerator !== "" ? Number(row.numerator) : null;
        const denominator = row.useRatio && row.denominator !== "" ? Number(row.denominator) : null;
        if (value == null && numerator == null) return null;
        return { kpiId: kpi.id, periodType: "month" as const, periodStart, periodEnd, value, numerator, denominator, comment: row.comment || null };
      })
      .filter(Boolean) as any[];
    if (entries.length === 0) {
      setSaving(false);
      setMessage(isGerman ? "Keine Werte zum Speichern." : "No values to save.");
      return;
    }
    const result = await adminBulkSaveKpiDrafts(entries);
    setSaving(false);
    if (result.errors.length === 0) setDirty(false);
    setMessage(
      result.errors.length === 0
        ? isGerman ? `${result.saved.length} Entwürfe gespeichert.` : `${result.saved.length} drafts saved.`
        : isGerman ? `${result.saved.length} gespeichert, ${result.errors.length} fehlgeschlagen.` : `${result.saved.length} saved, ${result.errors.length} failed.`
    );
  }

  async function publishAll() {
    setSaving(true);
    setMessage(null);
    const { periodStart } = monthRange(month);
    await saveDrafts();
    const entries = visible
      .filter((kpi) => rows[kpi.id])
      .map((kpi) => ({ kpiId: kpi.id, periodType: "month" as const, periodStart }));
    const result = await adminBulkPublishKpiValues(entries);
    setSaving(false);
    setMessage(
      result.errors.length === 0
        ? isGerman ? `${result.published.length} Werte veröffentlicht.` : `${result.published.length} values published.`
        : isGerman ? `${result.published.length} veröffentlicht, ${result.errors.length} fehlgeschlagen.` : `${result.published.length} published, ${result.errors.length} failed.`
    );
  }

  async function copyPrevious() {
    setSaving(true);
    setMessage(null);
    const { periodStart, periodEnd } = monthRange(month);
    const fromPeriodStart = `${previousMonth(month)}-01`;
    let copied = 0;
    for (const kpi of visible) {
      const result = await adminCopyPreviousKpiPeriod({ kpiId: kpi.id, periodType: "month", periodStart, periodEnd, fromPeriodStart }).catch(() => null);
      if (result) {
        copied += 1;
        updateRow(kpi.id, { value: result.value != null ? String(result.value) : "", comment: result.comment || "" });
      }
    }
    setSaving(false);
    setMessage(isGerman
      ? `${copied} Werte der Vorperiode als Entwurf übernommen.`
      : `${copied} previous-period values copied as drafts.`);
  }

  if (loading) {
    return <div className="flex items-center justify-center py-12 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /></div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1.5">
          {(["operational", "workforce"] as KpiCategory[]).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${category === cat ? "border-indigo-500/60 bg-indigo-600 text-white" : "border-border/40 bg-background/80 text-muted-foreground hover:text-foreground"}`}
            >
              {cat === "operational" ? (isGerman ? "Operativ" : "Operational") : (isGerman ? "Workforce" : "Workforce")}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          {isGerman ? "Monat" : "Month"}
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="rounded-md border border-border/40 bg-background/80 px-2 py-1 text-sm text-foreground" />
        </label>
      </div>

      {visible.length === 0 ? (
        <EnterpriseCard><p className="text-sm text-muted-foreground">{isGerman ? "Keine KPIs in dieser Kategorie konfiguriert." : "No KPIs configured in this category."}</p></EnterpriseCard>
      ) : (
        <EnterpriseCard noPadding>
          <div className="divide-y divide-border/30">
            {visible.map((kpi) => {
              const row = rows[kpi.id] || { value: "", numerator: "", denominator: "", comment: "", useRatio: false };
              return (
                <div key={kpi.id} className="grid gap-3 p-4 md:grid-cols-[1.4fr_1fr_1fr_1.2fr]">
                  <div>
                    <div className="text-sm font-semibold text-foreground">{kpi.name}</div>
                    <div className="text-[11px] text-muted-foreground">{kpi.shortLabel} · {kpi.unit === "custom" ? kpi.unitLabel : kpi.unit}</div>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    <input type="checkbox" checked={row.useRatio} onChange={(e) => updateRow(kpi.id, { useRatio: e.target.checked })} />
                    {isGerman ? "Zähler/Nenner" : "Numerator/denominator"}
                  </label>
                  {row.useRatio ? (
                    <div className="flex items-center gap-1.5">
                      <input type="number" placeholder={isGerman ? "Zähler" : "Numerator"} value={row.numerator}
                        onChange={(e) => updateRow(kpi.id, { numerator: e.target.value })}
                        className="w-full rounded-md border border-border/40 bg-background/80 px-2 py-1.5 text-sm text-foreground" />
                      <span className="text-muted-foreground">/</span>
                      <input type="number" placeholder={isGerman ? "Nenner" : "Denominator"} value={row.denominator}
                        onChange={(e) => updateRow(kpi.id, { denominator: e.target.value })}
                        className="w-full rounded-md border border-border/40 bg-background/80 px-2 py-1.5 text-sm text-foreground" />
                    </div>
                  ) : (
                    <input type="number" step={kpi.step || 1} value={row.value}
                      onChange={(e) => updateRow(kpi.id, { value: e.target.value })}
                      placeholder={isGerman ? "Wert" : "Value"}
                      className="w-full rounded-md border border-border/40 bg-background/80 px-2 py-1.5 text-sm text-foreground" />
                  )}
                  <input type="text" value={row.comment} onChange={(e) => updateRow(kpi.id, { comment: e.target.value })}
                    placeholder={isGerman ? "Kommentar (optional)" : "Comment (optional)"}
                    className="w-full rounded-md border border-border/40 bg-background/80 px-2 py-1.5 text-sm text-foreground" />
                </div>
              );
            })}
          </div>
        </EnterpriseCard>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={saving} onClick={() => void copyPrevious()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border/40 bg-background/80 px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground disabled:opacity-50">
          <Copy className="h-3.5 w-3.5" /> {isGerman ? "Vorperiode übernehmen" : "Copy previous period"}
        </button>
        <button type="button" disabled={saving} onClick={() => void saveDrafts()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/40 bg-blue-500/10 px-3 py-1.5 text-xs font-semibold text-blue-300 hover:bg-blue-500/20 disabled:opacity-50">
          <Save className="h-3.5 w-3.5" /> {isGerman ? "Entwurf speichern" : "Save draft"}
        </button>
        <button type="button" disabled={saving} onClick={() => void publishAll()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50">
          <Send className="h-3.5 w-3.5" /> {isGerman ? "Speichern & veröffentlichen" : "Save & publish"}
        </button>
        {message && <span className="text-xs text-muted-foreground">{message}</span>}
      </div>
    </div>
  );
}
