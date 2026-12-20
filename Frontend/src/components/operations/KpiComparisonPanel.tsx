import { useEffect, useState } from "react";
import { getKpiComparisonReport, type KpiComparisonKpiRow, type KpiComparisonReport } from "../../api/operations";

/** Renders the value with decimals and unit. Missing values show as an en dash, never as zero. */
function formatKpiValue(value: number | null, row: Pick<KpiComparisonKpiRow, "unit" | "unitLabel" | "decimals">, signed = false): string {
  if (value == null || !Number.isFinite(value)) return "–";
  const decimals = row.decimals ?? 1;
  const sign = signed && value > 0 ? "+" : "";
  const text = `${sign}${value.toFixed(decimals)}`;
  if (row.unit === "percent") return `${text} %`;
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
      <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">
        {isGerman ? "Vergleiche" : "Comparisons"}
      </h3>
      <div className="grid gap-4 xl:grid-cols-2">
        {comparisons.map((comparison) => (
          <ComparisonCard key={comparison.id} comparison={comparison} isGerman={isGerman} />
        ))}
      </div>
    </section>
  );
}

function ComparisonCard({ comparison, isGerman }: { comparison: KpiComparisonReport; isGerman: boolean }) {
  return (
    <div className="rounded-2xl border border-border/40 bg-card/60 p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-sm font-semibold text-foreground">{comparison.name}</div>
        <div className="text-xs text-muted-foreground">{comparison.a.label} → {comparison.b.label}</div>
      </div>
      {comparison.kpis.length === 0 ? (
        <p className="text-xs text-muted-foreground">{isGerman ? "Keine sichtbaren KPIs." : "No visible KPIs."}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                <th className="py-2 pr-3 font-semibold">KPI</th>
                <th className="py-2 pr-3 text-right font-semibold">{comparison.a.label}</th>
                <th className="py-2 pr-3 text-right font-semibold">{comparison.b.label}</th>
                <th className="py-2 text-right font-semibold">{isGerman ? "Veränderung" : "Change"}</th>
              </tr>
            </thead>
            <tbody>
              {comparison.kpis.map((row) => {
                const tone = changeTone(row);
                return (
                  <tr key={row.kpiId} className="border-t border-border/30">
                    <td className="py-2 pr-3 text-foreground">{row.name}</td>
                    <td className="py-2 pr-3 text-right tabular-nums text-foreground">{formatKpiValue(row.a.value, row)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums text-foreground">{formatKpiValue(row.b.value, row)}</td>
                    <td className={`py-2 text-right font-semibold tabular-nums ${TONE_CLASS[tone]}`}>
                      {row.delta == null ? "–" : (
                        <>
                          {formatKpiValue(row.delta, row, true)}
                          {row.deltaPct != null && <span className="ml-1.5 text-xs font-normal">({row.deltaPct >= 0 ? "+" : ""}{row.deltaPct.toFixed(1)} %)</span>}
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
