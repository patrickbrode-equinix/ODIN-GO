import { useEffect, useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { EnterpriseCard } from "../layout/EnterpriseLayout";
import { FieldHelp } from "./OpsUi";
import { useLanguage } from "../../context/LanguageContext";
import {
  adminListKpiComparisons, adminCreateKpiComparison, adminDeleteKpiComparison,
  type KpiComparisonDef, type KpiComparisonInput,
} from "../../api/operations";

type PeriodKind = "year" | "quarter";
interface PeriodChoice { kind: PeriodKind; year: number; quarter: number }

const inputCls = "rounded-md border border-border/40 bg-background/80 px-2 py-1.5 text-sm text-foreground disabled:opacity-50";
const pad = (n: number) => String(n).padStart(2, "0");

/** Same range rules as the backend: a year is Jan 1 to Dec 31, a quarter is three months. */
export function rangeOfPeriod(p: PeriodChoice): { label: string; start: string; end: string } {
  if (p.kind === "year") return { label: String(p.year), start: `${p.year}-01-01`, end: `${p.year}-12-31` };
  const startMonth = (p.quarter - 1) * 3 + 1;
  const lastDay = new Date(Date.UTC(p.year, startMonth + 2, 0)).getUTCDate();
  return {
    label: `Q${p.quarter} ${p.year}`,
    start: `${p.year}-${pad(startMonth)}-01`,
    end: `${p.year}-${pad(startMonth + 2)}-${pad(lastDay)}`,
  };
}

export default function KpiComparisonAdmin() {
  const { language } = useLanguage();
  const isGerman = language === "de";
  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 8 }, (_, i) => currentYear - 6 + i);

  const [comparisons, setComparisons] = useState<KpiComparisonDef[] | null>(null);
  const [name, setName] = useState("");
  const [periodA, setPeriodA] = useState<PeriodChoice>({ kind: "year", year: currentYear - 1, quarter: 1 });
  const [periodB, setPeriodB] = useState<PeriodChoice>({ kind: "year", year: currentYear, quarter: 1 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function reload() {
    setComparisons(await adminListKpiComparisons());
  }

  useEffect(() => {
    adminListKpiComparisons().then(setComparisons).catch((err: any) => {
      setComparisons([]);
      setError(err?.response?.data?.error || err?.message || null);
    });
  }, []);

  async function create() {
    setError(null);
    const a = rangeOfPeriod(periodA);
    const b = rangeOfPeriod(periodB);
    const input: KpiComparisonInput = {
      name: name.trim() || `${a.label} vs. ${b.label}`,
      labelA: a.label, startA: a.start, endA: a.end,
      labelB: b.label, startB: b.start, endB: b.end,
    };
    setBusy(true);
    try {
      await adminCreateKpiComparison(input);
      setName("");
      await reload();
    } catch (err: any) {
      setError(err?.response?.data?.error || err?.message || (isGerman ? "Speichern fehlgeschlagen" : "Save failed"));
    } finally {
      setBusy(false);
    }
  }

  async function remove(item: KpiComparisonDef) {
    const question = isGerman
      ? `Vergleich „${item.name}“ löschen? Die KPI-Werte bleiben unverändert.`
      : `Delete comparison "${item.name}"? The KPI values stay unchanged.`;
    if (!window.confirm(question)) return;
    try {
      await adminDeleteKpiComparison(item.id);
      await reload();
    } catch (err: any) {
      window.alert(err?.response?.data?.error || err?.message || (isGerman ? "Löschen fehlgeschlagen" : "Delete failed"));
    }
  }

  const previewA = rangeOfPeriod(periodA);
  const previewB = rangeOfPeriod(periodB);

  return (
    <EnterpriseCard>
      <div className="space-y-5">
        <div>
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
            {isGerman ? "KPI-Vergleiche" : "KPI comparisons"}
            <FieldHelp text={isGerman
              ? "Ein Vergleich stellt zwei Zeiträume gegenüber, z. B. Q1 2026 (A, Basis) und Q1 2027 (B, Vergleich). Pro KPI wird der Durchschnitt bzw. bei Quoten die Summe aus Zähler und Nenner berechnet. Nur veröffentlichte Werte zählen. Im Dashboard erscheint der Vergleich mit Veränderung in Prozent."
              : "A comparison sets two periods side by side, e.g. Q1 2026 (A, base) and Q1 2027 (B, comparison). Per KPI the average is used, or for ratios the sum of numerator and denominator. Only published values count. The dashboard shows the change in percent."} />
          </h3>
          <p className="text-xs text-muted-foreground">
            {isGerman
              ? "Zwei Zeiträume (Jahr oder Quartal) nebeneinanderstellen. Die Werte werden aus den veröffentlichten KPI-Werten berechnet und in der Übersicht angezeigt."
              : "Put two periods (year or quarter) side by side. Values are calculated from the published KPI values and shown in the overview."}
          </p>
        </div>

        {comparisons === null ? (
          <div className="flex justify-center py-4 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /></div>
        ) : comparisons.length === 0 ? (
          <p className="text-xs text-muted-foreground">{isGerman ? "Noch kein Vergleich angelegt." : "No comparison yet."}</p>
        ) : (
          <div className="divide-y divide-border/30 rounded-md border border-border/40">
            {comparisons.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <div className="truncate font-semibold text-foreground">{item.name}</div>
                  <div className="text-muted-foreground">{item.labelA} vs. {item.labelB}</div>
                </div>
                <button type="button" onClick={() => void remove(item)} title={isGerman ? "Vergleich löschen" : "Delete comparison"}
                  className="rounded-md p-1 text-muted-foreground hover:text-rose-400">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
                <FieldHelp text={isGerman ? "Löscht nur diesen Vergleich. Die KPI-Werte selbst bleiben unverändert und werden nicht gelöscht." : "Deletes only this comparison. The KPI values themselves stay unchanged and are not deleted."} />
              </div>
            ))}
          </div>
        )}

        <div className="grid gap-3 md:grid-cols-2">
          <PeriodPicker label={isGerman ? "Zeitraum A (Basis)" : "Period A (base)"} value={periodA} onChange={setPeriodA} years={years} isGerman={isGerman} preview={previewA.label} />
          <PeriodPicker label={isGerman ? "Zeitraum B (Vergleich)" : "Period B (comparison)"} value={periodB} onChange={setPeriodB} years={years} isGerman={isGerman} preview={previewB.label} />
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              {isGerman ? "Bezeichnung (optional)" : "Name (optional)"}
              <FieldHelp text={isGerman ? "Anzeigename des Vergleichs im Dashboard. Ohne Eingabe wird „A vs. B“ verwendet." : "Display name of the comparison on the dashboard. If empty, „A vs. B“ is used."} />
            </span>
            <input className={inputCls} value={name} placeholder={`${previewA.label} vs. ${previewB.label}`} onChange={(e) => setName(e.target.value)} />
          </label>
          <button type="button" onClick={() => void create()} disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50">
            <Plus className="h-3.5 w-3.5" /> {isGerman ? "Vergleich anlegen" : "Add comparison"}
          </button>
          <FieldHelp text={isGerman ? "Speichert den Vergleich mit den beiden gewählten Zeiträumen A und B. Er erscheint danach in der Liste oben und im Dashboard." : "Saves the comparison with the two chosen periods A and B. It then appears in the list above and on the dashboard."} />
        </div>
        {error && <p className="text-xs text-rose-400">{error}</p>}
      </div>
    </EnterpriseCard>
  );
}

function PeriodPicker({ label, value, onChange, years, isGerman, preview }: {
  label: string; value: PeriodChoice; onChange: (next: PeriodChoice) => void; years: number[]; isGerman: boolean; preview: string;
}) {
  return (
    <div className="space-y-2 rounded-md border border-border/40 p-3">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
        {label}
        <FieldHelp text={isGerman
          ? "Jahr: 1. Januar bis 31. Dezember. Quartal: drei Monate, z. B. Q1 = Januar bis März. Die Auswahl wird als Zeitraum gespeichert."
          : "Year: 1 January to 31 December. Quarter: three months, e.g. Q1 = January to March. The choice is stored as a date range."} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select className={inputCls} value={value.kind} onChange={(e) => onChange({ ...value, kind: e.target.value as PeriodKind })}>
          <option value="year">{isGerman ? "Jahr" : "Year"}</option>
          <option value="quarter">{isGerman ? "Quartal" : "Quarter"}</option>
        </select>
        <FieldHelp text={isGerman ? "Art des Zeitraums: Jahr vergleicht das ganze Kalenderjahr, Quartal nur ein Vierteljahr." : "Type of period: year compares the whole calendar year, quarter only one three-month block."} />
        <select className={inputCls} value={value.year} onChange={(e) => onChange({ ...value, year: Number(e.target.value) })}>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <FieldHelp text={isGerman ? "Das Jahr des Zeitraums, das du vergleichen willst." : "The year of the period you want to compare."} />
        <select className={inputCls} value={value.quarter} disabled={value.kind !== "quarter"} onChange={(e) => onChange({ ...value, quarter: Number(e.target.value) })}>
          {[1, 2, 3, 4].map((q) => <option key={q} value={q}>Q{q}</option>)}
        </select>
        <FieldHelp text={isGerman ? "Das Quartal im gewählten Jahr. Q1 ist Januar bis März, Q2 April bis Juni, Q3 Juli bis September, Q4 Oktober bis Dezember. Nur aktiv, wenn „Quartal“ gewählt ist." : "The quarter within the chosen year. Q1 is January to March, Q2 April to June, Q3 July to September, Q4 October to December. Only active when „Quarter“ is selected."} />
        <span className="text-xs text-muted-foreground">= {preview}</span>
      </div>
    </div>
  );
}
