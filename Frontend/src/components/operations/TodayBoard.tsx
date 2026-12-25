import { useMemo } from "react";
import { AlertTriangle, ArrowRightLeft, CheckCircle2, ChevronRight, Gauge, ListChecks, Moon, Sun, Sunset, UsersRound } from "lucide-react";
import {
  readEscalations, readHandovers, readKpis, readShiftBook, readShiftOverview, readWeeklyActions,
  type ShiftOverview, type ShiftOverviewEntry,
} from "../../api/operations";
import { BOOK_CATEGORY, BOOK_DIRECTION, KPI_WORDS, NOTE_CATEGORY, dayWord, formatKpi, goalPhrase, say, sortByUrgency, type Tone, type Words } from "./opsModel";
import { OpsButton, OpsEmpty, OpsIntro, OpsNotice, OpsSkeleton } from "./OpsKit";
import { KpiCard } from "./KpiBoard";
import { formatShiftWindow } from "./shiftCountdown";
import { useOpsData, useOpsNavigate } from "./useOpsData";

type Surface = "extension" | "web";
type Row = { id: string; tone: Tone; icon: typeof Gauge; title: string; text: string; path: string; rank: number };

const orNull = <T,>(promise: Promise<T>) => promise.catch(() => null);

async function loadToday(surface: Surface) {
  const [kpis, overview, notes, book, problems, tasks] = await Promise.all([
    orNull(readKpis(surface)), orNull(readShiftOverview()), orNull(readHandovers(surface)), orNull(readShiftBook()),
    orNull(readEscalations(surface)), orNull(readWeeklyActions(surface)),
  ]);
  return { kpis, overview, notes, book, problems, tasks };
}

/** Teams that belong together: same shift, same hours. */
export function groupTeam(entries: ShiftOverviewEntry[]) {
  const groups = new Map<string, { key: string; code: string; name: string; startsAt: string; endsAt: string; people: ShiftOverviewEntry[] }>();
  for (const entry of entries) {
    const key = `${entry.shiftCode}|${entry.startsAt}`;
    const group = groups.get(key) || { key, code: entry.shiftCode, name: entry.shiftName, startsAt: entry.startsAt, endsAt: entry.endsAt, people: [] };
    group.people.push(entry);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.code.localeCompare(b.code));
}

/** "Hadžić, Armin" is a list entry, "Armin Hadžić" is a person. */
export const personName = (name: string) => { const [last, first] = name.split(/,\s*/); return first ? `${first} ${last}` : name; };

const DAY_PARTS: Record<string, Words> = { E: { de: "Frühschicht", en: "Early shift" }, L: { de: "Spätschicht", en: "Late shift" }, N: { de: "Nachtschicht", en: "Night shift" } };

/** Early, late, night: enough for the first look. The whole-day page shows every single shift. */
export function groupDayParts(entries: ShiftOverviewEntry[], isGerman: boolean) {
  const groups = new Map<string, ReturnType<typeof groupTeam>[number]>();
  for (const part of groupTeam(entries)) {
    const words = DAY_PARTS[part.code.charAt(0).toUpperCase()];
    const key = words ? `${part.code.charAt(0)}|${part.startsAt.slice(0, 10)}` : part.key;
    const group = groups.get(key);
    if (!group) groups.set(key, { ...part, key, name: words ? say(isGerman, words) : part.name });
    else {
      group.people = [...group.people, ...part.people];
      if (part.endsAt > group.endsAt) group.endsAt = part.endsAt;
    }
  }
  return [...groups.values()];
}

function shiftIcon(code: string) {
  if (/^N/i.test(code)) return Moon;
  return /^L/i.test(code) ? Sunset : Sun;
}

export function TeamList({ overview, isGerman, all = false }: { overview: ShiftOverview; isGerman: boolean; all?: boolean }) {
  const parts = [
    { id: "active", title: isGerman ? "Jetzt im Dienst" : "On duty now", rows: overview.active },
    { id: "upcoming", title: isGerman ? "Kommt als Nächstes" : "Coming up next", rows: overview.upcoming },
    ...(all ? [{ id: "ended", title: isGerman ? "Heute schon fertig" : "Finished today", rows: overview.ended }] : []),
  ].filter((part) => part.rows.length > 0);
  if (parts.length === 0) {
    return <OpsEmpty icon={UsersRound} title={isGerman ? "Heute ist niemand eingeplant" : "Nobody is scheduled today"}
      text={isGerman ? "Für heute gibt es keinen aktiven Schichtplan." : "There is no active shift plan for today."} />;
  }
  return (
    <>
      {parts.map((part) => (
        <div key={part.id} className="ops-team">
          <h3>{part.title}</h3>
          {(all ? groupTeam(part.rows) : groupDayParts(part.rows, isGerman)).map((group) => {
            const Icon = shiftIcon(group.code);
            const time = formatShiftWindow(group.startsAt, group.endsAt);
            return (
              <div key={group.key} className="ops-shift">
                <header><b><Icon aria-hidden="true" />{group.name || group.code}<small>{group.people.length}</small></b>{time ? <span>{time.from} – {time.to}{isGerman ? " Uhr" : ""}</span> : null}</header>
                <ul className="ops-names">
                  {group.people.map((person) => <li key={person.employeeName}>{personName(person.employeeName)}{person.roles?.length ? <em> · {person.roles.join(", ")}</em> : null}</li>)}
                </ul>
              </div>
            );
          })}
        </div>
      ))}
    </>
  );
}

export function TeamPage({ isGerman }: { isGerman: boolean }) {
  const { data, failed, reload } = useOpsData(readShiftOverview, "team");
  return (
    <>
      <OpsIntro title={isGerman ? "Wer arbeitet heute?" : "Who is working today?"}
        text={isGerman ? "Alle Schichten von heute mit Uhrzeit und Namen, direkt aus dem Schichtplan." : "All shifts of today with times and names, straight from the shift plan."} />
      {failed ? <LoadFailed isGerman={isGerman} onRetry={reload} /> : null}
      {data ? <section className="ops-card"><TeamList overview={data} isGerman={isGerman} all /></section> : failed ? null : <OpsSkeleton />}
    </>
  );
}

export function LoadFailed({ isGerman, onRetry }: { isGerman: boolean; onRetry: () => void }) {
  return <OpsNotice tone="critical" onRetry={onRetry} retryLabel={isGerman ? "Noch einmal versuchen" : "Try again"}>
    {isGerman ? "Die Daten konnten nicht geladen werden." : "The data could not be loaded."}
  </OpsNotice>;
}

export default function TodayBoard({ surface, isGerman }: { surface: Surface; isGerman: boolean }) {
  const { data, failed, reload } = useOpsData(() => loadToday(surface), surface);
  const go = useOpsNavigate();
  const missing = failed || (data !== null && Object.values(data).some((part) => part === null));

  const rows = useMemo<Row[]>(() => {
    if (!data) return [];
    const list: Row[] = [];
    for (const item of data.problems || []) {
      if (item.status === "resolved" || item.status === "closed") continue;
      const urgent = item.priority === "critical";
      list.push({ id: `p${item.id}`, tone: urgent ? "critical" : "warning", icon: AlertTriangle, title: item.title, path: "operations/escalations", rank: urgent ? 0 : 3,
        text: item.supportNeeded ? `${isGerman ? "Hilfe nötig" : "Help needed"}: ${item.supportNeeded}` : isGerman ? "Problem ist noch offen" : "Problem is still open" });
    }
    for (const entry of data.kpis || []) {
      if (entry.status !== "critical" && entry.status !== "warning") continue;
      const goal = goalPhrase(entry.kpi, isGerman);
      list.push({ id: `k${entry.kpi.id}`, tone: KPI_WORDS[entry.status].tone, icon: Gauge, path: "operations/kennzahlen", rank: entry.status === "critical" ? 1 : 5,
        title: `${entry.kpi.name}: ${formatKpi(entry.currentPeriod?.value, entry.kpi, isGerman)}`, text: goal ? `${isGerman ? "Ziel" : "Goal"}: ${goal}` : "" });
    }
    for (const item of data.tasks || []) {
      if (item.status === "completed" || item.status === "cancelled") continue;
      const today = ["heute", "today"].includes(dayWord(item.dueDate, isGerman));
      if (!item.overdue && !today && item.status !== "blocked") continue;
      list.push({ id: `t${item.id}`, tone: item.overdue ? "critical" : "warning", icon: ListChecks, title: item.title, path: "operations/weekly-actions", rank: item.overdue ? 2 : 4,
        text: item.overdue ? `${isGerman ? "Überfällig seit" : "Overdue since"} ${dayWord(item.dueDate, isGerman)}` : today ? (isGerman ? "Heute fällig" : "Due today") : (isGerman ? "Geht nicht weiter" : "Blocked") });
    }
    for (const item of data.notes || []) {
      if (item.status !== "open" && item.status !== "in_progress") continue;
      list.push({ id: `n${item.id}`, tone: item.priority === "critical" ? "critical" : "info", icon: ArrowRightLeft, title: item.title, path: "operations/notizen", rank: item.priority === "critical" ? 1 : 6,
        text: item.nextAction ? `${isGerman ? "Nächster Schritt" : "Next step"}: ${item.nextAction}` : say(isGerman, NOTE_CATEGORY[item.category] || NOTE_CATEGORY.general) });
    }
    for (const item of data.book || []) {
      const kind = BOOK_CATEGORY[item.category];
      const direction = BOOK_DIRECTION[item.direction];
      list.push({ id: `b${item.id}`, tone: "info", icon: ArrowRightLeft, path: "handover", rank: 7,
        title: [kind ? say(isGerman, kind) : isGerman ? "Übergabe" : "Handover", item.ticketNumber].filter(Boolean).join(" · "),
        text: [direction ? say(isGerman, direction) : null, item.notes].filter(Boolean).join(": ").slice(0, 160) });
    }
    return list.sort((a, b) => a.rank - b.rank);
  }, [data, isGerman]);

  if (!data) return failed ? <LoadFailed isGerman={isGerman} onRetry={reload} /> : <><OpsSkeleton rows={1} /><OpsSkeleton rows={4} /></>;

  const urgent = rows.filter((row) => row.tone === "critical").length;
  const watch = rows.filter((row) => row.tone === "warning").length;
  const tone: Tone = urgent ? "critical" : watch ? "warning" : missing ? "neutral" : "good";
  const verdict = urgent
    ? isGerman ? `${urgent} ${urgent === 1 ? "Punkt ist" : "Punkte sind"} dringend` : `${urgent} ${urgent === 1 ? "item is" : "items are"} urgent`
    : watch
      ? isGerman ? `${watch} ${watch === 1 ? "Punkt sollte" : "Punkte sollten"} beobachtet werden` : `${watch} ${watch === 1 ? "item needs" : "items need"} watching`
      : missing ? (isGerman ? "Nicht alle Bereiche konnten geladen werden" : "Some areas could not be loaded")
        : isGerman ? "Alles läuft wie geplant" : "Everything is running as planned";
  const team = data.overview?.counts.active ?? null;
  const date = new Date().toLocaleDateString(isGerman ? "de-DE" : "en-US", { weekday: "long", day: "numeric", month: "long" });
  const kpis = data.kpis ? sortByUrgency(data.kpis).filter((entry) => entry.currentPeriod) : [];

  return (
    <>
      <OpsIntro title={isGerman ? "Heute" : "Today"} text={date} />
      <section className={`ops-verdict tone-${tone}`}>
        <span>{tone === "good" ? <CheckCircle2 aria-hidden="true" /> : <AlertTriangle aria-hidden="true" />}</span>
        <div>
          <h2>{verdict}</h2>
          <p>{[
            team === null ? null : isGerman ? `${team} ${team === 1 ? "Person ist" : "Personen sind"} gerade im Dienst.` : `${team} ${team === 1 ? "person is" : "people are"} on duty right now.`,
            urgent || watch ? (isGerman ? "Unten steht, worum es geht. Ein Klick öffnet die Details." : "See below what it is about. A click opens the details.") : null,
          ].filter(Boolean).join(" ")}</p>
        </div>
      </section>
      {missing && rows.length > 0 ? <LoadFailed isGerman={isGerman} onRetry={reload} /> : null}

      <div className="ops-today">
        <section className="ops-card">
          <div className="ops-card-head"><h2>{isGerman ? "Das braucht Aufmerksamkeit" : "This needs attention"}</h2>{rows.length > 8 ? <span className="ops-muted">{isGerman ? `die 8 wichtigsten von ${rows.length}` : `top 8 of ${rows.length}`}</span> : null}</div>
          {rows.length === 0
            ? <div className="ops-empty is-plain"><span><CheckCircle2 aria-hidden="true" /></span><b>{isGerman ? "Nichts offen" : "Nothing open"}</b></div>
            : <ul className="ops-rows">{rows.slice(0, 8).map(({ icon: Icon, ...row }) => (
              <li key={row.id}>
                <button type="button" className={`ops-row tone-${row.tone}`} onClick={() => go(row.path)}>
                  <span className="ops-row-icon"><Icon aria-hidden="true" /></span>
                  <span><b>{row.title}</b>{row.text ? <small>{row.text}</small> : null}</span>
                  <span className="ops-row-end"><ChevronRight aria-hidden="true" /></span>
                </button>
              </li>
            ))}</ul>}
        </section>
        <section className="ops-card">
          <div className="ops-card-head">
            <h2>{isGerman ? "Unser Team" : "Our team"}</h2>
            <OpsButton kind="quiet" onClick={() => go("operations/shift-overview")}>{isGerman ? "Ganzer Tag" : "Whole day"}</OpsButton>
          </div>
          {data.overview ? <TeamList overview={data.overview} isGerman={isGerman} /> : null}
        </section>
      </div>

      {kpis.length > 0 ? (
        <section className="ops-stack">
          <div className="ops-bar">
            <h2 className="ops-h2">{isGerman ? "Wichtige Kennzahlen" : "Key figures"}</h2>
            <OpsButton kind="quiet" onClick={() => go("operations/kennzahlen")}>{isGerman ? "Alle ansehen" : "See all"}</OpsButton>
          </div>
          <div className="ops-kpis">{kpis.slice(0, 4).map((entry) => <KpiCard key={entry.kpi.id} entry={entry} isGerman={isGerman} onOpen={() => go("operations/kennzahlen", { kennzahl: String(entry.kpi.id) })} />)}</div>
        </section>
      ) : null}
    </>
  );
}
