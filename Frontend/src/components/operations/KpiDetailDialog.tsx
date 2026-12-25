import { axisTicks } from "../../utils/axisTicks";
import { CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PencilLine, Settings2 } from "lucide-react";
import type { KpiOverviewEntry } from "../../api/operations";
import { KPI_WORDS, changeOf, changePhrase, formatKpi, goalPhrase, monthWord, num, rateKpi, ruleLines, say } from "./opsModel";
import { OpsButton, OpsDialog, OpsMore, OpsPill } from "./OpsKit";

export default function KpiDetailDialog({ entry, isGerman, onClose, onEnter, onEdit }: {
  entry: KpiOverviewEntry; isGerman: boolean; onClose: () => void; onEnter?: () => void; onEdit?: () => void;
}) {
  const { kpi, status, currentPeriod } = entry;
  const words = KPI_WORDS[status];
  const history = entry.history || [];
  const goal = goalPhrase(kpi, isGerman);
  const rules = ruleLines(kpi, isGerman);
  const target = kpi.evaluationDirection === "target_range" || kpi.evaluationDirection === "none" ? null : num(kpi.targetValue);
  const range = kpi.evaluationDirection === "target_range" ? [num(kpi.targetRangeMin), num(kpi.targetRangeMax)] : null;
  const points = history.map((point) => ({ month: monthWord(point.periodStart, isGerman, true), full: monthWord(point.periodStart, isGerman), value: num(point.value) }));
  const show = (value: unknown) => formatKpi(value, kpi, isGerman);

  const ticks = axisTicks([...points.flatMap((point) => (point.value === null ? [] : [point.value])), ...(target === null ? [] : [target]), ...(range || []).filter((limit): limit is number => limit !== null)]);
  return (
    <OpsDialog wide title={kpi.name} text={kpi.description || undefined} onClose={onClose} closeLabel={isGerman ? "Schließen" : "Close"}
      footer={onEnter || onEdit ? <>
        {onEdit ? <OpsButton kind="quiet" icon={Settings2} className="is-first" onClick={onEdit}>{isGerman ? "Kennzahl ändern" : "Change this figure"}</OpsButton> : null}
        {onEnter ? <OpsButton icon={PencilLine} onClick={onEnter}>{isGerman ? "Wert eintragen" : "Enter value"}</OpsButton> : null}
      </> : undefined}>
      <div className="ops-stack">
        <div><OpsPill tone={words.tone}>{say(isGerman, words)}</OpsPill> <span className="ops-muted">{isGerman ? words.textDe : words.textEn}</span></div>
        <dl className="ops-facts">
          <div><dt>{currentPeriod ? monthWord(currentPeriod.periodStart, isGerman) : isGerman ? "Aktueller Wert" : "Current value"}</dt><dd>{show(currentPeriod?.value)}</dd></div>
          {goal ? <div><dt>{isGerman ? "Unser Ziel" : "Our goal"}</dt><dd>{goal}</dd></div> : null}
          <div><dt>{isGerman ? "Zum vorherigen Wert" : "Against the previous value"}</dt><dd>{changePhrase(changeOf(kpi, history), kpi, isGerman)}</dd></div>
        </dl>
        {currentPeriod?.comment ? <p className="ops-quote">{currentPeriod.comment}</p> : null}
        {points.length > 1 ? (
          <section>
            <h3 className="ops-h2">{isGerman ? "So hat es sich entwickelt" : "How it developed"}</h3>
            <div className="ops-chart">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={points} margin={{ top: 16, right: 18, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} stroke="var(--ds-border)" />
                  <XAxis dataKey="month" tickLine={false} axisLine={{ stroke: "var(--ds-border-strong)" }} tick={{ fontSize: 13, fill: "var(--ds-text-2)" }} />
                  <YAxis width={58} tickLine={false} axisLine={false} domain={[ticks[0], ticks[ticks.length - 1]]} ticks={ticks} interval={0} tick={{ fontSize: 13, fill: "var(--ds-text-2)" }} tickFormatter={(value) => Number(value).toLocaleString(isGerman ? "de-DE" : "en-GB")} />
                  <Tooltip cursor={{ stroke: "var(--ds-border-strong)" }} content={({ active, payload }) => active && payload?.length ? (
                    <div className="ops-tip"><b>{show(payload[0].value)}</b><span>{payload[0].payload.full} · {say(isGerman, KPI_WORDS[rateKpi(kpi, payload[0].value)])}</span></div>
                  ) : null} />
                  {target !== null ? <ReferenceLine y={target} ifOverflow="extendDomain" stroke="var(--fill-good)" strokeDasharray="5 5" label={{ value: isGerman ? "Ziel" : "Goal", position: "insideBottomLeft", fontSize: 13, fill: "var(--ds-text-2)" }} /> : null}
                  {range && range[0] !== null && range[1] !== null ? <ReferenceArea y1={range[0]} y2={range[1]} ifOverflow="extendDomain" fill="var(--fill-good)" fillOpacity={0.12} /> : null}
                  <Line type="linear" dataKey="value" stroke="var(--ds-accent)" strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: "var(--ds-surface)", fill: "var(--ds-accent)" }} activeDot={{ r: 6 }} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <OpsMore label={isGerman ? "Alle Werte als Tabelle" : "All values as a table"}>
              <div className="ops-scroll"><table className="ops-table">
                <thead><tr><th>{isGerman ? "Monat" : "Month"}</th><th className="is-num">{isGerman ? "Wert" : "Value"}</th><th>{isGerman ? "Bewertung" : "Rating"}</th></tr></thead>
                <tbody>{[...history].reverse().map((point) => { const rating = KPI_WORDS[rateKpi(kpi, point.value)]; return (
                  <tr key={point.periodStart}><td>{monthWord(point.periodStart, isGerman)}</td><td className="is-num">{show(point.value)}</td><td><OpsPill tone={rating.tone}>{say(isGerman, rating)}</OpsPill></td></tr>
                ); })}</tbody>
              </table></div>
            </OpsMore>
          </section>
        ) : null}
        {rules.length ? (
          <section>
            <h3 className="ops-h2">{isGerman ? "Was bedeuten die Farben?" : "What do the colours mean?"}</h3>
            <ul className="ops-legend is-list">{rules.map((rule) => <li key={rule.tone} className={`tone-${rule.tone}`}><i />{rule.text}</li>)}</ul>
          </section>
        ) : null}
      </div>
    </OpsDialog>
  );
}
