import { ArrowDownRight, ArrowRight, ArrowUpRight } from "lucide-react";
import type { KpiComparisonKpiRow, KpiComparisonReport } from "../../api/operations";
import { amountWord, formatKpi, num, type Tone } from "./opsModel";

/** Better, worse or unchanged, judged by what is good for this KPI. The backend's "up" always means "improving". */
export function comparisonVerdict(row: KpiComparisonKpiRow, isGerman: boolean): { tone: Tone; text: string } {
  const a = num(row.a.value);
  const b = num(row.b.value);
  if (a === null || b === null) return { tone: "neutral", text: isGerman ? "Es fehlt ein Wert" : "A value is missing" };
  if (a === b) return { tone: "neutral", text: isGerman ? "Unverändert" : "Unchanged" };
  if (row.evaluationDirection === "higher_better" || row.evaluationDirection === "lower_better") {
    const better = row.evaluationDirection === "higher_better" ? b > a : b < a;
    return better ? { tone: "good", text: isGerman ? "Besser" : "Better" } : { tone: "critical", text: isGerman ? "Schlechter" : "Worse" };
  }
  return { tone: "neutral", text: b > a ? (isGerman ? "Höher" : "Higher") : isGerman ? "Niedriger" : "Lower" };
}

export default function KpiComparisonPanel({ comparisons, isGerman }: { comparisons: KpiComparisonReport[]; isGerman: boolean }) {
  return (
    <section className="ops-stack">
      <h2 className="ops-h2">{isGerman ? "Früher und heute im Vergleich" : "Then and now"}</h2>
      {comparisons.map((comparison) => (
        <div key={comparison.id} className="ops-card">
          <div className="ops-card-head"><h2>{comparison.name}</h2></div>
          {comparison.kpis.length === 0 ? <p className="ops-card-pad ops-muted">{isGerman ? "Für diese Zeiträume gibt es keine Kennzahlen." : "There are no key figures for these periods."}</p> : (
            <div className="ops-scroll ops-table-pad"><table className="ops-table">
              <thead><tr><th>{isGerman ? "Kennzahl" : "Key figure"}</th><th className="is-num">{comparison.a.label}</th><th className="is-num">{comparison.b.label}</th><th>{isGerman ? "Ergebnis" : "Result"}</th></tr></thead>
              <tbody>{comparison.kpis.map((row) => {
                const verdict = comparisonVerdict(row, isGerman);
                const delta = num(row.delta);
                const Icon = delta === null || delta === 0 ? ArrowRight : delta > 0 ? ArrowUpRight : ArrowDownRight;
                return (
                  <tr key={row.kpiId}>
                    <td><b>{row.name}</b></td>
                    <td className="is-num">{formatKpi(row.a.value, row, isGerman)}</td>
                    <td className="is-num"><b>{formatKpi(row.b.value, row, isGerman)}</b></td>
                    <td><span className={`ops-fact tone-${verdict.tone}`}><Icon aria-hidden="true" />{verdict.text}{delta ? <span className="ops-muted"> ({amountWord(Math.abs(delta), row, isGerman)} {delta > 0 ? (isGerman ? "mehr" : "more") : isGerman ? "weniger" : "less"})</span> : null}</span></td>
                  </tr>
                );
              })}</tbody>
            </table></div>
          )}
        </div>
      ))}
    </section>
  );
}
