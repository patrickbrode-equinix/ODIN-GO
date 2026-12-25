import { lazy, Suspense, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Gauge, PencilLine } from "lucide-react";
import { getKpiComparisonReport, readKpis, type KpiCategory, type KpiOverviewEntry } from "../../api/operations";
import { KPI_AREA, KPI_WORDS, changeOf, changePhrase, formatNumber, goalPhrase, monthWord, num, say, sortByUrgency, unitWord } from "./opsModel";
import { OpsButton, OpsEmpty, OpsIntro, OpsPill, OpsSkeleton, OpsSpark, OpsSwitch } from "./OpsKit";
import KpiComparisonPanel from "./KpiComparisonPanel";
import { LoadFailed } from "./TodayBoard";
import { useOpsData, useOpsNavigate } from "./useOpsData";

const KpiDetailDialog = lazy(() => import("./KpiDetailDialog"));

export function KpiCard({ entry, isGerman, onOpen }: { entry: KpiOverviewEntry; isGerman: boolean; onOpen: () => void }) {
  const { kpi, status, currentPeriod, history } = entry;
  const words = KPI_WORDS[status];
  const value = num(currentPeriod?.value);
  const goal = goalPhrase(kpi, isGerman);
  return (
    <button type="button" className={`ops-kpi tone-${words.tone}`} onClick={onOpen}>
      <span className="ops-kpi-top"><b>{kpi.name}</b><OpsPill tone={words.tone}>{say(isGerman, words)}</OpsPill></span>
      <span className="ops-kpi-value">{formatNumber(value, kpi.decimals ?? 1, isGerman)}{value !== null && unitWord(kpi, isGerman) ? <small>{unitWord(kpi, isGerman)}</small> : null}</span>
      <span className="ops-kpi-meta">
        {goal ? <>{isGerman ? "Ziel" : "Goal"}: {goal}<br /></> : null}
        {value === null ? (isGerman ? words.textDe : words.textEn) : <>{monthWord(currentPeriod?.periodStart, isGerman)} · {changePhrase(changeOf(kpi, history), kpi, isGerman)}</>}
      </span>
      <OpsSpark values={(history || []).map((point) => point.value)} tone={words.tone} label={isGerman ? "Verlauf" : "Trend"} />
    </button>
  );
}

type Area = "all" | KpiCategory;

export default function KpiBoard({ surface, isGerman, area: preset, canWrite }: { surface: "extension" | "web"; isGerman: boolean; area?: KpiCategory; canWrite: boolean }) {
  const { data, failed, reload } = useOpsData(() => readKpis(surface), surface);
  const comparisons = useOpsData(getKpiComparisonReport, "comparisons");
  const [area, setArea] = useState<Area>(preset ?? "all");
  const [params, setParams] = useSearchParams();
  const go = useOpsNavigate();
  const openId = Number(params.get("kennzahl"));
  const open = data?.find((entry) => entry.kpi.id === openId) || null;

  const show = (id: number | null) => {
    const next = new URLSearchParams(params);
    if (id === null) next.delete("kennzahl"); else next.set("kennzahl", String(id));
    setParams(next, { replace: true });
  };

  const all = data || [];
  const visible = sortByUrgency(all.filter((entry) => area === "all" || entry.kpi.category === area));
  const both = (["operational", "workforce"] as const).every((id) => all.some((entry) => entry.kpi.category === id)) || Boolean(preset);

  return (
    <>
      <OpsIntro
        title={isGerman ? "Kennzahlen" : "Key figures"}
        text={isGerman ? "Wie gut läuft es gerade? Die Farbe zeigt es auf einen Blick. Klicke auf eine Kachel, um mehr zu erfahren." : "How are things going? The colour tells you at a glance. Click a tile to learn more."}
        action={canWrite && all.length > 0 ? <OpsButton icon={PencilLine} onClick={() => go("operations-admin", { aufgabe: "werte" })}>{isGerman ? "Werte eintragen" : "Enter values"}</OpsButton> : undefined}
      />
      {failed ? <LoadFailed isGerman={isGerman} onRetry={reload} /> : null}
      {!data ? (failed ? null : <OpsSkeleton tall rows={6} />) : all.length === 0 ? (
        <OpsEmpty icon={Gauge} title={isGerman ? "Noch keine Kennzahlen" : "No key figures yet"}
          text={isGerman ? "Hier erscheinen Zahlen wie Reaktionszeit oder Qualität, sobald sie eingerichtet sind." : "Figures such as response time or quality appear here once they are set up."}
          action={canWrite ? <OpsButton onClick={() => go("operations-admin", { aufgabe: "kennzahlen" })}>{isGerman ? "Erste Kennzahl anlegen" : "Create the first one"}</OpsButton> : undefined} />
      ) : (
        <>
          <div className="ops-bar">
            {both ? <OpsSwitch<Area> label={isGerman ? "Bereich" : "Area"} value={area} onChange={setArea} options={[
              { id: "all", label: isGerman ? "Alle" : "All", count: all.length },
              ...(["operational", "workforce"] as const).map((id) => ({ id, label: say(isGerman, KPI_AREA[id]), count: all.filter((entry) => entry.kpi.category === id).length })),
            ]} /> : <span />}
            <ul className="ops-legend">
              {(["good", "warning", "critical"] as const).map((id) => <li key={id} className={`tone-${KPI_WORDS[id].tone}`}><i />{say(isGerman, KPI_WORDS[id])}</li>)}
            </ul>
          </div>
          {visible.length === 0
            ? <OpsEmpty icon={Gauge} title={isGerman ? "Keine Kennzahlen in diesem Bereich" : "No key figures in this area"} />
            : <div className="ops-kpis">{visible.map((entry) => <KpiCard key={entry.kpi.id} entry={entry} isGerman={isGerman} onOpen={() => show(entry.kpi.id)} />)}</div>}
        </>
      )}
      {comparisons.data?.length ? <KpiComparisonPanel comparisons={comparisons.data} isGerman={isGerman} /> : null}
      {open ? <Suspense fallback={null}><KpiDetailDialog entry={open} isGerman={isGerman} onClose={() => show(null)}
        onEnter={canWrite ? () => go("operations-admin", { aufgabe: "werte" }) : undefined}
        onEdit={canWrite ? () => go("operations-admin", { aufgabe: "kennzahlen", kennzahl: String(open.kpi.id) }) : undefined} /></Suspense> : null}
    </>
  );
}
