import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowRight, ScrollText, Search } from "lucide-react";
import { LOG_LIMIT, readOperationsLog, readSettingsLog, readShiftLog } from "../../api/logs";
import { adminListKpiDefinitions } from "../../api/operations";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { visibleLogAreas, type LogArea } from "../logs/logAreas";
import { filterLines, operationsLine, periodStart, settingLine, shiftLine, type LogLine } from "../logs/logModel";
import { OpsButton, OpsEmpty, OpsIntro, OpsNotice, OpsSkeleton, OpsSwitch } from "../operations/OpsKit";
import { LoadFailed } from "../operations/TodayBoard";
import { useOpsData } from "../operations/useOpsData";
import { loadEmployees } from "../shared/EmployeePicker";
import "../../styles/logs.css";

const STEP = 100;

/** Names only make a line nicer: without them the log still opens. */
async function loadLines(area: LogArea, days: number, de: boolean): Promise<LogLine[]> {
  const start = periodStart(days);
  if (area === "shifts") return (await readShiftLog(start)).map((entry) => shiftLine(entry, de));
  if (area === "settings") {
    const [rows, people] = await Promise.all([readSettingsLog(start), loadEmployees().catch(() => [])]);
    const names = new Map(people.map((person) => [person.id, person.name]));
    return rows.map((entry) => settingLine(entry, de, (id) => names.get(id)));
  }
  const [rows, kpis] = await Promise.all([readOperationsLog(start), adminListKpiDefinitions().catch(() => [])]);
  const names = new Map(kpis.map((kpi) => [kpi.id, kpi.name]));
  return rows.map((entry) => operationsLine(entry, de, (id) => names.get(id)));
}

/** Who changed what, and when. Reading only. */
export default function LogsPage() {
  const de = useLanguage().language === "de";
  const { canAccess } = useAuth();
  const areas = visibleLogAreas(canAccess);
  const [params, setParams] = useSearchParams();
  const area = areas.find((id) => id === params.get("log")) ?? areas[0];
  const chooseArea = (next: LogArea) => {
    const query = new URLSearchParams(params);
    query.set("log", next);
    setParams(query, { replace: true });
  };
  const [days, setDays] = useState(30);
  const [search, setSearch] = useState("");
  const words: Record<LogArea, string> = { settings: de ? "Einstellungen" : "Settings", shifts: de ? "Schichten" : "Shifts", operations: "Operations" };
  const hints: Record<LogArea, string> = {
    settings: de ? "Änderungen an Planungsregeln, persönlichen Grenzwerten und Schichtwünschen." : "Changes to planning rules, personal limits and shift wishes.",
    shifts: de ? "Schichten, die jemand von Hand im Dienstplan geändert hat. Änderungen an Entwürfen stehen beim Entwurf." : "Shifts somebody changed by hand in the shift plan. Changes to drafts are listed with the draft.",
    operations: de ? "Änderungen an Kennzahlen, Problemen, Aufgaben, Ideen, Hinweisen, Meetings und am TV." : "Changes to key figures, problems, tasks, ideas, notes, meetings and the TV.",
  };
  return (
    <div className="ops-page">
      <OpsIntro icon={ScrollText} area="admin" title="Logs" text={de ? "Wer hat wann was geändert? Hier kannst du alles nachlesen, die Seite ändert nichts." : "Who changed what and when? Look everything up here, this page changes nothing."} />
      <div className="ops-bar is-start">
        <OpsSwitch label={de ? "Bereich" : "Area"} value={area} options={areas.map((id) => ({ id, label: words[id] }))} onChange={chooseArea} />
        <select className="ops-input is-small" aria-label={de ? "Zeitraum" : "Period"} value={days} onChange={(event) => setDays(Number(event.target.value))}>
          <option value={1}>{de ? "Heute" : "Today"}</option>
          {[7, 30, 90].map((value) => <option key={value} value={value}>{de ? `Letzte ${value} Tage` : `Last ${value} days`}</option>)}
          <option value={0}>{de ? "Gesamter Zeitraum" : "Whole period"}</option>
        </select>
        <label className="plan-search"><Search aria-hidden="true" /><input type="search" placeholder={de ? "Person oder Begriff suchen …" : "Search person or word …"} aria-label={de ? "Person oder Begriff suchen" : "Search person or word"} value={search} onChange={(event) => setSearch(event.target.value)} /></label>
      </div>
      <p className="ops-field-hint" style={{ margin: 0 }}>{hints[area]}</p>
      <LogList key={`${area}-${days}-${de}`} area={area} days={days} de={de} search={search} onReset={() => { setDays(0); setSearch(""); }} />
    </div>
  );
}

function LogList({ area, days, de, search, onReset }: { area: LogArea; days: number; de: boolean; search: string; onReset: () => void }) {
  const { data, failed, reload } = useOpsData(() => loadLines(area, days, de), area);
  const [shown, setShown] = useState(STEP);
  const lines = useMemo(() => filterLines(data || [], search), [data, search]);
  const groups = useMemo(() => {
    const result: Array<{ day: string; lines: LogLine[] }> = [];
    for (const line of lines.slice(0, shown)) {
      const day = new Date(line.at).toLocaleDateString(de ? "de-DE" : "en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
      if (result[result.length - 1]?.day === day) result[result.length - 1].lines.push(line);
      else result.push({ day, lines: [line] });
    }
    return result;
  }, [lines, shown, de]);

  if (failed) return <LoadFailed isGerman={de} onRetry={reload} />;
  if (!data) return <OpsSkeleton rows={5} />;
  if (lines.length === 0) {
    const filtered = days !== 0 || search.trim() !== "";
    return <section className="ops-card"><OpsEmpty icon={ScrollText} title={de ? "Keine Änderungen gefunden" : "No changes found"}
      text={filtered ? (de ? "Im gewählten Zeitraum oder zu deiner Suche gibt es keinen Eintrag." : "There is no entry for this period or search.") : (de ? "Sobald jemand etwas ändert, steht es hier." : "As soon as somebody changes something it appears here.")}
      action={filtered ? <OpsButton kind="plain" onClick={onReset}>{de ? "Alles anzeigen" : "Show everything"}</OpsButton> : undefined} /></section>;
  }
  return (
    <>
      {data.length >= LOG_LIMIT ? <OpsNotice tone="info">{de ? `Es werden die neuesten ${LOG_LIMIT} Änderungen durchsucht. Wähle einen kürzeren Zeitraum für ein vollständiges Bild.` : `The latest ${LOG_LIMIT} changes are searched. Choose a shorter period for the full picture.`}</OpsNotice> : null}
      <section className="ops-card" aria-label={de ? `${lines.length} Änderungen` : `${lines.length} changes`}>
        {groups.map((group) => (
          <div key={group.day}>
            <h2 className="log-day">{group.day}</h2>
            <ul className="log-list">{group.lines.map((line) => (
              <li key={line.id}>
                <time dateTime={line.at}>{new Date(line.at).toLocaleTimeString(de ? "de-DE" : "en-GB", { hour: "2-digit", minute: "2-digit" })}</time>
                <div>
                  <p><b>{line.who}</b> {line.text}</p>
                  {line.after ? <div className="log-change">{line.before ? <><span>{line.before}</span><ArrowRight aria-label={de ? "danach" : "then"} /></> : null}<b>{line.after}</b></div> : null}
                </div>
              </li>
            ))}</ul>
          </div>
        ))}
        {lines.length > shown ? <div className="log-more"><OpsButton kind="plain" onClick={() => setShown(shown + STEP)}>{de ? `Weitere anzeigen (${lines.length - shown})` : `Show more (${lines.length - shown})`}</OpsButton></div> : null}
      </section>
    </>
  );
}
