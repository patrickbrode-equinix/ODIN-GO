import { useEffect, useMemo, useState } from "react";
import { CalendarRange, Check, Loader2, Plus, Trash2 } from "lucide-react";
import { EnterpriseCard } from "../layout/EnterpriseLayout";
import { useLanguage } from "../../context/LanguageContext";
import {
  adminListKpiComparisons, adminCreateKpiComparison, adminDeleteKpiComparison,
  type KpiComparisonDef, type KpiComparisonInput,
} from "../../api/operations";

/* ------------------------------------------------------------------ */
/* KPI-Vergleich anlegen: Vorlage wählen, Zeiträume antippen, fertig.  */
/* Kein Fachjargon. Die Zeiträume werden wie bisher als Datumsbereich  */
/* gespeichert (Jahr = 1.1.–31.12., Quartal = drei Monate).            */
/* ------------------------------------------------------------------ */

type PeriodKind = "year" | "quarter";
export interface PeriodChoice { kind: PeriodKind; year: number; quarter: number }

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

/** „01.01.2025 – 31.12.2025“ aus einem ISO-Datum, ohne Zeitzonen-Verschiebung. */
function germanRange(start: string, end: string): string {
  const fmt = (iso: string) => {
    const [y, m, d] = iso.split("-");
    return `${d}.${m}.${y}`;
  };
  return `${fmt(start)} – ${fmt(end)}`;
}

export default function KpiComparisonAdmin() {
  const { language } = useLanguage();
  const isGerman = language === "de";
  const currentYear = new Date().getFullYear();
  const currentQuarter = Math.floor(new Date().getMonth() / 3) + 1;
  const years = Array.from({ length: 8 }, (_, i) => currentYear - 6 + i);

  const [comparisons, setComparisons] = useState<KpiComparisonDef[] | null>(null);
  const [presetId, setPresetId] = useState<string>("year");
  const [periodA, setPeriodA] = useState<PeriodChoice>({ kind: "year", year: currentYear - 1, quarter: 1 });
  const [periodB, setPeriodB] = useState<PeriodChoice>({ kind: "year", year: currentYear, quarter: 1 });
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const a = rangeOfPeriod(periodA);
  const b = rangeOfPeriod(periodB);
  const sameRange = a.start === b.start && a.end === b.end;

  async function reload() {
    setComparisons(await adminListKpiComparisons());
  }

  useEffect(() => {
    adminListKpiComparisons().then(setComparisons).catch((err: any) => {
      setComparisons([]);
      setError(err?.response?.data?.error || err?.message || null);
    });
  }, []);

  /** Vorlagen setzen beide Zeiträume auf einmal. */
  function applyPreset(id: string) {
    setPresetId(id);
    if (id === "year") {
      setPeriodA({ kind: "year", year: currentYear - 1, quarter: 1 });
      setPeriodB({ kind: "year", year: currentYear, quarter: 1 });
    } else if (id === "quarter") {
      setPeriodA({ kind: "quarter", year: currentYear - 1, quarter: currentQuarter });
      setPeriodB({ kind: "quarter", year: currentYear, quarter: currentQuarter });
    }
  }

  const summary = useMemo(() => (isGerman
    ? `${b.label} wird mit ${a.label} verglichen.`
    : `${b.label} is compared with ${a.label}.`), [a.label, b.label, isGerman]);

  async function create() {
    setError(null);
    const input: KpiComparisonInput = {
      name: name.trim() || `${b.label} vs. ${a.label}`,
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
      ? `Vergleich „${item.name}“ löschen? Die KPI-Werte bleiben erhalten.`
      : `Delete comparison "${item.name}"? The KPI values are kept.`;
    if (!window.confirm(question)) return;
    try {
      await adminDeleteKpiComparison(item.id);
      await reload();
    } catch (err: any) {
      window.alert(err?.response?.data?.error || err?.message || (isGerman ? "Löschen fehlgeschlagen" : "Delete failed"));
    }
  }

  const presets = [
    { id: "year", de: "Jahr gegen Vorjahr", en: "Year against previous year", textDe: `${currentYear} gegen ${currentYear - 1}`, textEn: `${currentYear} vs ${currentYear - 1}` },
    { id: "quarter", de: "Quartal gegen Vorjahresquartal", en: "Quarter against same quarter last year", textDe: `Q${currentQuarter} ${currentYear} gegen Q${currentQuarter} ${currentYear - 1}`, textEn: `Q${currentQuarter} ${currentYear} vs Q${currentQuarter} ${currentYear - 1}` },
    { id: "custom", de: "Eigene Zeiträume", en: "Custom periods", textDe: "Du wählst beide Zeiträume selbst.", textEn: "You choose both periods yourself." },
  ];

  return (
    <EnterpriseCard>
      <div className="space-y-6">
        <div>
          <h3 className="flex items-center gap-2 text-xl font-bold text-foreground">
            <CalendarRange className="h-5 w-5 text-indigo-400" />
            {isGerman ? "Zeiträume vergleichen" : "Compare periods"}
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {isGerman
              ? "Stelle zwei Zeiträume nebeneinander. Das Dashboard zeigt dann für jede Kennzahl, ob es besser oder schlechter geworden ist."
              : "Put two periods side by side. The dashboard then shows for each KPI whether it got better or worse."}
          </p>
        </div>

        {/* Schritt 1: Vorlage */}
        <section className="space-y-3">
          <StepTitle n={1} text={isGerman ? "Was möchtest du vergleichen?" : "What do you want to compare?"} />
          <div className="grid gap-3 md:grid-cols-3">
            {presets.map((preset) => {
              const selected = presetId === preset.id;
              return (
                <button key={preset.id} type="button" onClick={() => applyPreset(preset.id)} aria-pressed={selected}
                  className={`rounded-2xl border-2 p-4 text-left transition ${selected ? "border-indigo-400 bg-indigo-500/15" : "border-border/50 bg-background/60 hover:border-indigo-400/40"}`}>
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-base font-bold text-foreground">{isGerman ? preset.de : preset.en}</span>
                    {selected && <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-indigo-500 text-white"><Check className="h-4 w-4" /></span>}
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">{isGerman ? preset.textDe : preset.textEn}</p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Schritt 2: Zeiträume */}
        <section className="space-y-3">
          <StepTitle n={2} text={isGerman ? "Welche Zeiträume?" : "Which periods?"} />
          <div className="grid gap-4 md:grid-cols-2">
            <PeriodCard title={isGerman ? "Zeitraum A (Basis)" : "Period A (base)"} hint={isGerman ? "Der Ausgangspunkt, gegen den verglichen wird." : "The starting point you compare against."}
              value={periodA} onChange={(v) => { setPresetId("custom"); setPeriodA(v); }} years={years} isGerman={isGerman} label={a.label} range={germanRange(a.start, a.end)} />
            <PeriodCard title={isGerman ? "Zeitraum B (Vergleich)" : "Period B (comparison)"} hint={isGerman ? "Der Zeitraum, der bewertet wird." : "The period that is assessed."}
              value={periodB} onChange={(v) => { setPresetId("custom"); setPeriodB(v); }} years={years} isGerman={isGerman} label={b.label} range={germanRange(b.start, b.end)} />
          </div>
          {sameRange && (
            <p className="text-sm font-semibold text-amber-400">
              {isGerman ? "Beide Zeiträume sind gleich. Wähle einen anderen Zeitraum, sonst gibt es nichts zu vergleichen." : "Both periods are the same. Choose a different period, otherwise there is nothing to compare."}
            </p>
          )}
        </section>

        {/* Schritt 3: Bestätigen */}
        <section className="space-y-3">
          <StepTitle n={3} text={isGerman ? "Bestätigen" : "Confirm"} />
          <div className="rounded-2xl border border-indigo-400/30 bg-indigo-500/10 p-4">
            <div className="text-lg font-bold text-foreground">{summary}</div>
            <label className="mt-3 flex flex-col gap-1 text-sm text-muted-foreground">
              {isGerman ? "Name im Dashboard (optional)" : "Name on the dashboard (optional)"}
              <input value={name} placeholder={`${b.label} vs. ${a.label}`} onChange={(e) => setName(e.target.value)}
                className="rounded-xl border border-border/50 bg-background px-4 py-3 text-base text-foreground focus:border-indigo-400 focus:outline-none" />
            </label>
            <div className="mt-4 flex justify-end">
              <button type="button" onClick={() => void create()} disabled={busy || sameRange}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-base font-semibold text-white hover:bg-indigo-500 disabled:opacity-40">
                {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Plus className="h-5 w-5" />}
                {isGerman ? "Vergleich anlegen" : "Create comparison"}
              </button>
            </div>
          </div>
          {error && <p className="text-sm text-rose-400">{error}</p>}
        </section>

        {/* Bestehende Vergleiche */}
        <section className="space-y-3">
          <div className="text-sm font-bold uppercase tracking-[0.12em] text-muted-foreground">
            {isGerman ? "Bestehende Vergleiche" : "Existing comparisons"}
          </div>
          {comparisons === null ? (
            <div className="flex justify-center py-4 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /></div>
          ) : comparisons.length === 0 ? (
            <p className="text-sm text-muted-foreground">{isGerman ? "Noch kein Vergleich angelegt." : "No comparison yet."}</p>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2">
              {comparisons.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 rounded-xl border border-border/40 bg-background/50 p-3">
                  <div className="min-w-0">
                    <div className="truncate text-base font-semibold text-foreground">{item.name}</div>
                    <div className="text-sm text-muted-foreground">{item.labelB} {isGerman ? "gegenüber" : "vs"} {item.labelA}</div>
                  </div>
                  <button type="button" onClick={() => void remove(item)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border/50 px-3 py-2 text-sm text-muted-foreground hover:border-rose-400/50 hover:text-rose-400">
                    <Trash2 className="h-4 w-4" /> {isGerman ? "Löschen" : "Delete"}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">
            {isGerman ? "Löschen entfernt nur den Vergleich. Die KPI-Werte bleiben erhalten." : "Deleting removes only the comparison. The KPI values are kept."}
          </p>
        </section>
      </div>
    </EnterpriseCard>
  );
}

function StepTitle({ n, text }: { n: number; text: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid h-7 w-7 place-items-center rounded-full bg-indigo-500 text-sm font-bold text-white">{n}</span>
      <span className="text-base font-semibold text-foreground">{text}</span>
    </div>
  );
}

const CHIP = "rounded-xl border px-4 py-2.5 text-base font-semibold transition";
const CHIP_ON = "border-indigo-400 bg-indigo-500/20 text-foreground";
const CHIP_OFF = "border-border/50 text-muted-foreground hover:text-foreground";

function PeriodCard({ title, hint, value, onChange, years, isGerman, label, range }: {
  title: string; hint: string; value: PeriodChoice; onChange: (next: PeriodChoice) => void; years: number[]; isGerman: boolean; label: string; range: string;
}) {
  return (
    <div className="space-y-3 rounded-2xl border border-border/50 bg-background/60 p-4">
      <div>
        <div className="text-base font-bold text-foreground">{title}</div>
        <p className="text-sm text-muted-foreground">{hint}</p>
      </div>

      <div className="flex gap-2">
        {(["year", "quarter"] as const).map((kind) => (
          <button key={kind} type="button" onClick={() => onChange({ ...value, kind })} aria-pressed={value.kind === kind}
            className={`${CHIP} ${value.kind === kind ? CHIP_ON : CHIP_OFF}`}>
            {kind === "year" ? (isGerman ? "Ganzes Jahr" : "Whole year") : (isGerman ? "Ein Quartal" : "One quarter")}
          </button>
        ))}
      </div>

      <div>
        <div className="mb-1.5 text-sm font-semibold text-muted-foreground">{isGerman ? "Jahr" : "Year"}</div>
        <div className="flex flex-wrap gap-2">
          {years.map((y) => (
            <button key={y} type="button" onClick={() => onChange({ ...value, year: y })} aria-pressed={value.year === y}
              className={`${CHIP} ${value.year === y ? CHIP_ON : CHIP_OFF}`}>{y}</button>
          ))}
        </div>
      </div>

      {value.kind === "quarter" && (
        <div>
          <div className="mb-1.5 text-sm font-semibold text-muted-foreground">{isGerman ? "Quartal" : "Quarter"}</div>
          <div className="grid grid-cols-4 gap-2">
            {[1, 2, 3, 4].map((q) => (
              <button key={q} type="button" onClick={() => onChange({ ...value, quarter: q })} aria-pressed={value.quarter === q}
                className={`${CHIP} ${value.quarter === q ? CHIP_ON : CHIP_OFF}`}>Q{q}</button>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {isGerman ? "Q1 = Januar bis März · Q2 = April bis Juni · Q3 = Juli bis September · Q4 = Oktober bis Dezember" : "Q1 = January to March · Q2 = April to June · Q3 = July to September · Q4 = October to December"}
          </p>
        </div>
      )}

      <div className="rounded-xl bg-background/80 px-4 py-3">
        <div className="text-lg font-bold text-foreground">{label}</div>
        <div className="text-sm tabular-nums text-muted-foreground">{range}</div>
      </div>
    </div>
  );
}
