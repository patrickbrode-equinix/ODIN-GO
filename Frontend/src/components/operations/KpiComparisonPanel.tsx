import { useEffect, useState } from "react";
import { getKpiComparisonReport, type KpiComparisonKpiRow, type KpiComparisonReport } from "../../api/operations";

/* ------------------------------------------------------------------ */
/* Vergleiche in Klartext: jede Zeile sagt in einem Satz, ob es        */
/* besser, schlechter oder gleich geblieben ist. Die Schrift passt     */
/* sich der Kartenbreite an.                                            */
/* ------------------------------------------------------------------ */

/** Renders the value with decimals and unit. Missing values show as an en dash, never as zero. */
function formatKpiValue(value: number | null, row: Pick<KpiComparisonKpiRow, "unit" | "unitLabel" | "decimals">, signed = false): string {
  if (value == null || !Number.isFinite(value)) return "–";
  const decimals = row.decimals ?? 1;
  const sign = signed && value > 0 ? "+" : "";
  const text = `${sign}${value.toFixed(decimals)}`;
  if (row.unit === "percent") return `${text} %`;
  if (row.unit === "minutes") return `${text} Min.`;
  return row.unitLabel ? `${text} ${row.unitLabel}` : text;
}

/** Green when the change is an improvement for this KPI, red when it is a deterioration, neutral otherwise. */
function changeTone(row: KpiComparisonKpiRow): "good" | "bad" | "neutral" {
  if (!row.trend || row.trend.direction === "flat") return "neutral";
  const improved = (row.trend.direction === "up" && row.evaluationDirection === "higher_better")
    || (row.trend.direction === "down" && row.evaluationDirection === "lower_better");
  const worsened = (row.trend.direction === "up" && row.evaluationDirection === "lower_better")
    || (row.trend.direction === "down" && row.evaluationDirection === "higher_better");
  if (improved) return "good";
  if (worsened) return "bad";
  return "neutral";
}

const TONE_CLASS = { good: "text-emerald-400", bad: "text-rose-400", neutral: "text-muted-foreground" } as const;

/** Read-only comparison blocks for the Operations dashboard. Renders nothing when no comparison exists. */
export default function KpiComparisonPanel({ isGerman }: { isGerman: boolean }) {
  const [comparisons, setComparisons] = useState<KpiComparisonReport[] | null>(null);

  useEffect(() => {
    getKpiComparisonReport().then(setComparisons).catch(() => setComparisons([]));
  }, []);

  if (!comparisons || comparisons.length === 0) return null;

  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-lg font-bold text-foreground">{isGerman ? "Vergleiche" : "Comparisons"}</h3>
        <p className="text-sm text-muted-foreground">
          {isGerman
            ? "Zeigt, wie sich die Kennzahlen zwischen zwei Zeiträumen verändert haben. Grün = besser, Rot = schlechter."
            : "Shows how the KPIs changed between two periods. Green = better, red = worse."}
        </p>
      </div>
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,380px),1fr))]">
        {comparisons.map((comparison) => (
          <ComparisonCard key={comparison.id} comparison={comparison} isGerman={isGerman} />
        ))}
      </div>
    </section>
  );
}

function sentenceFor(row: KpiComparisonKpiRow, labelA: string, labelB: string, isGerman: boolean): string {
  const tone = changeTone(row);
  const verdict = tone === "good"
    ? (isGerman ? "besser" : "better")
    : tone === "bad"
      ? (isGerman ? "schlechter" : "worse")
      : (isGerman ? "unverändert" : "unchanged");
  if (row.a.value == null || row.b.value == null) {
    return isGerman ? `Für einen der beiden Zeiträume fehlt ein Wert.` : `A value is missing for one of the two periods.`;
  }
  return isGerman
    ? `${labelB} ist ${verdict} als ${labelA}.`
    : `${labelB} is ${verdict} than ${labelA}.`;
}

function ComparisonCard({ comparison, isGerman }: { comparison: KpiComparisonReport; isGerman: boolean }) {
  const labelA = comparison.a.label;
  const labelB = comparison.b.label;
  return (
    <div className="rounded-2xl border border-border/40 bg-card/60 p-4 [container-type:inline-size]">
      <div className="mb-3">
        <div className="text-[clamp(1rem,5cqi,1.25rem)] font-bold text-foreground">{comparison.name}</div>
        <div className="text-[clamp(0.75rem,3.5cqi,0.9rem)] text-muted-foreground">
          {labelA} → {labelB}
        </div>
      </div>
      {comparison.kpis.length === 0 ? (
        <p className="text-sm text-muted-foreground">{isGerman ? "Keine sichtbaren Kennzahlen." : "No visible KPIs."}</p>
      ) : (
        <ul className="space-y-3">
          {comparison.kpis.map((row) => {
            const tone = changeTone(row);
            return (
              <li key={row.kpiId} className="rounded-xl border border-border/30 bg-background/40 p-3">
                <div className="text-[clamp(0.9rem,4.5cqi,1.05rem)] font-semibold text-foreground">{row.name}</div>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  <div>
                    <div className="text-[clamp(0.65rem,3cqi,0.8rem)] uppercase tracking-[0.08em] text-muted-foreground">{labelA}</div>
                    <div className="font-bold tabular-nums text-foreground text-[clamp(1rem,8cqi,1.5rem)]">{formatKpiValue(row.a.value, row)}</div>
                  </div>
                  <div>
                    <div className="text-[clamp(0.65rem,3cqi,0.8rem)] uppercase tracking-[0.08em] text-muted-foreground">{labelB}</div>
                    <div className="font-bold tabular-nums text-foreground text-[clamp(1rem,8cqi,1.5rem)]">{formatKpiValue(row.b.value, row)}</div>
                  </div>
                </div>
                <div className={`mt-2 text-[clamp(0.8rem,4cqi,0.95rem)] font-semibold ${TONE_CLASS[tone]}`}>
                  {sentenceFor(row, labelA, labelB, isGerman)}
                  {row.delta != null && (
                    <span className="ml-1.5 font-normal tabular-nums">
                      ({formatKpiValue(row.delta, row, true)}
                      {row.deltaPct != null && `, ${row.deltaPct >= 0 ? "+" : ""}${row.deltaPct.toFixed(1)} %`})
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
