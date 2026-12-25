/* ------------------------------------------------------------------ */
/* Who works how much? One question at a time, always with the average  */
/* and a sentence that says what the picture means.                     */
/* ------------------------------------------------------------------ */
import { useEffect, useMemo, useState } from "react";
import { OpsNotice, OpsPill, OpsSkeleton, OpsSwitch } from "../operations/OpsKit";
import { buildDraftStats, evenness, sameName, summarize, SHIFT_KINDS, type DraftStats, type PersonStats, type StatKey, type StatsMonth } from "./draftStats";
import { errorOf, readStatistics } from "./draftsApi";

interface LiveDraft { id: number; month: string; shifts_json?: StatsMonth["shifts"] | null; fairness?: Record<string, { targetHours?: number; actualHours?: number }> | null }

const KEYS: StatKey[] = ["shifts", "weekends", "holidays", "night", "late", "early", "balance"];
const WORDS: Record<StatKey, { de: [string, string, string]; en: [string, string, string] }> = {
  // [title, unit, explanation]
  shifts: { de: ["Schichten", "Schichten", "So viele Tage arbeitet jede Person in diesem Zeitraum. Urlaub und freie Tage zählen nicht mit."], en: ["Shifts", "shifts", "The number of days each person works in this period. Vacation and free days do not count."] },
  weekends: { de: ["Wochenenden", "Wochenenden", "Gezählt wird jedes Wochenende, an dem jemand am Samstag oder Sonntag arbeitet. Wer an beiden Tagen arbeitet, hat trotzdem nur ein Wochenende."], en: ["Weekends", "weekends", "Every weekend with a shift on Saturday or Sunday counts once, even if someone works both days."] },
  holidays: { de: ["Feiertage", "Feiertage", "So viele gesetzliche Feiertage arbeitet jede Person. Welche es sind, steht neben dem Balken."], en: ["Public holidays", "holidays", "The number of public holidays each person works. Their names are next to the bar."] },
  night: { de: ["Nachtschichten", "Nächte", "Nachtschichten hängen stark von den Wünschen ab. Unterschiede sind hier oft gewollt."], en: ["Night shifts", "nights", "Night shifts depend strongly on personal wishes. Differences are often intended."] },
  late: { de: ["Spätschichten", "Spätschichten", "Spätschichten hängen auch von den Wünschen ab. Unterschiede können gewollt sein."], en: ["Late shifts", "late shifts", "Late shifts also depend on personal wishes. Differences can be intended."] },
  early: { de: ["Frühschichten", "Frühschichten", "So viele Frühschichten hat jede Person."], en: ["Early shifts", "early shifts", "The number of early shifts of each person."] },
  balance: { de: ["Stunden", "Std.", "Geplante Stunden im Vergleich zu den Sollstunden. Nach rechts: mehr Stunden als vereinbart. Nach links: weniger."], en: ["Hours", "h", "Planned hours compared with the target hours. To the right: more than agreed. To the left: less."] },
};
const KIND_WORDS: Record<string, [string, string]> = { early: ["Früh", "Early"], late: ["Spät", "Late"], night: ["Nacht", "Night"], special: ["DBS", "DBS"] };

export function DraftStatistics({ draft, isGerman, userName }: { draft: LiveDraft; isGerman: boolean; userName?: string }) {
  const de = isGerman;
  const word = (key: StatKey) => WORDS[key][de ? "de" : "en"];
  const number = (value: number, digits = 1) => value.toLocaleString(de ? "de-DE" : "en-GB", { maximumFractionDigits: digits });
  const signed = (value: number) => `${value > 0 ? "+" : ""}${number(value)}`;
  const [months, setMonths] = useState<StatsMonth[] | null>(null);
  const [failed, setFailed] = useState("");
  const [scope, setScope] = useState<"month" | "all">("month");
  const [key, setKey] = useState<StatKey>("shifts");
  const [view, setView] = useState<"chart" | "table">("chart");
  const [sort, setSort] = useState<{ key: keyof PersonStats; down: boolean }>({ key: "name", down: false });

  useEffect(() => {
    let live = true;
    setMonths(null); setFailed("");
    readStatistics(draft.id).then((found) => { if (live) setMonths(found); }).catch((error) => { if (live) setFailed(errorOf(error, de ? "Die Statistik konnte nicht geladen werden." : "The statistics could not be loaded.")); });
    return () => { live = false; };
  }, [de, draft.id]);

  // The opened month always counts with its current cells, so a change is visible here at once.
  const stats = useMemo<DraftStats | null>(() => {
    if (!months) return null;
    const current = months.map((plan) => (plan.month !== draft.month ? plan : {
      ...plan,
      shifts: draft.shifts_json || plan.shifts,
      hours: draft.fairness ? Object.fromEntries(Object.entries(draft.fairness).map(([name, entry]) => [name, { target: Number(entry?.targetHours) || 0, actual: Number(entry?.actualHours) || 0 }])) : plan.hours,
    }));
    return buildDraftStats(scope === "all" ? current : current.filter((plan) => plan.month === draft.month));
  }, [draft.fairness, draft.month, draft.shifts_json, months, scope]);

  if (failed) return <OpsNotice tone="critical">{failed}</OpsNotice>;
  if (!stats || !months) return <OpsSkeleton rows={5} />;

  const monthName = (month: string, long = true) => new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, 1).toLocaleDateString(de ? "de-DE" : "en-GB", long ? { month: "long", year: "numeric" } : { month: "short" });
  const period = scope === "all" ? `${monthName(months[0].month)} ${de ? "bis" : "to"} ${monthName(months[months.length - 1].month)}` : monthName(draft.month);
  const summary = summarize(stats.people, key);
  const state = evenness(summary, key);
  const own = userName ? stats.people.find((person) => sameName(person.name, userName)) : undefined;
  const names = (list: string[]) => (list.length <= 2 ? list.join(de ? " und " : " and ") : de ? `${list.length} Personen` : `${list.length} people`);
  const people = [...stats.people].sort((left, right) => Number(right === own) - Number(left === own) || Number(right.comparable) - Number(left.comparable) || right[key] - left[key] || left.name.localeCompare(right.name, "de"));
  const top = Math.max(1, ...stats.people.map((person) => Math.abs(person[key])));
  const verdicts = {
    even: { tone: "good" as const, text: de ? "Gerecht verteilt" : "Evenly shared" },
    uneven: { tone: "warning" as const, text: de ? "Leichte Unterschiede" : "Small differences" },
    very_uneven: { tone: "critical" as const, text: de ? "Ungleich verteilt" : "Unevenly shared" },
  };
  const detail = (person: PersonStats): string => {
    if (key === "weekends") return [person.saturdays ? `${person.saturdays} ${de ? "Sa" : "Sat"}` : "", person.sundays ? `${person.sundays} ${de ? "So" : "Sun"}` : "", person.weekendRun > 1 ? (de ? `${person.weekendRun} hintereinander` : `${person.weekendRun} in a row`) : ""].filter(Boolean).join(" · ");
    if (key === "holidays") return person.holidayNames.join(", ");
    if (key === "balance") return `${number(person.actual)} ${de ? "von" : "of"} ${number(person.target)} ${de ? "Std." : "h"}`;
    if (key === "shifts") return SHIFT_KINDS.filter((kind) => person[kind] > 0).map((kind) => `${person[kind]} ${KIND_WORDS[kind][de ? 0 : 1]}`).join(" · ");
    return "";
  };
  const kindOfKey = key === "night" || key === "late" || key === "early" ? key : null;

  const COLUMNS: Array<[keyof PersonStats, string]> = de
    ? [["name", "Name"], ["shifts", "Schichten"], ["early", "Früh"], ["late", "Spät"], ["night", "Nacht"], ["special", "DBS"], ["weekends", "Wochenenden"], ["saturdays", "Samstage"], ["sundays", "Sonntage"], ["holidays", "Feiertage"], ["absentDays", "Abwesend (Tage)"], ["actual", "Stunden"], ["target", "Soll"], ["balance", "Differenz"]]
    : [["name", "Name"], ["shifts", "Shifts"], ["early", "Early"], ["late", "Late"], ["night", "Night"], ["special", "DBS"], ["weekends", "Weekends"], ["saturdays", "Saturdays"], ["sundays", "Sundays"], ["holidays", "Holidays"], ["absentDays", "Absent (days)"], ["actual", "Hours"], ["target", "Target"], ["balance", "Difference"]];
  const table = [...stats.people].sort((left, right) => { const [a, b] = [left[sort.key], right[sort.key]]; return (typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "de")) * (sort.down ? -1 : 1); });

  return (
    <div className="ops-stack">
      <div className="ops-bar">
        <div>
          <h2 className="ops-h2">{de ? "Wie ist die Arbeit verteilt?" : "How is the work shared?"}</h2>
          <p className="ops-muted">{de ? `${period} · ${stats.people.length} Personen. Wähle ein Thema, darunter siehst du jede Person.` : `${period} · ${stats.people.length} people. Choose a topic to see every person below.`}</p>
        </div>
        {months.length > 1 ? <OpsSwitch label={de ? "Zeitraum" : "Period"} value={scope} onChange={setScope} options={[{ id: "month", label: monthName(draft.month) }, { id: "all", label: de ? `Alle ${months.length} Monate` : `All ${months.length} months` }]} /> : null}
      </div>

      <div className="stat-tiles" role="group" aria-label={de ? "Thema" : "Topic"}>
        {KEYS.map((id) => {
          const own_ = summarize(stats.people, id);
          const level = evenness(own_, id);
          return (
            <button key={id} type="button" aria-pressed={key === id} onClick={() => setKey(id)}>
              <span>{word(id)[0]}</span>
              <b>{own_ ? (id === "balance" ? signed(own_.average) : number(own_.average)) : "–"}<small>{de ? "im Schnitt" : "on average"}</small></b>
              <em>{own_ ? (id === "balance" ? `${signed(own_.min)} ${de ? "bis" : "to"} ${signed(own_.max)} ${word(id)[1]}` : own_.min === own_.max ? (de ? "bei allen gleich" : "the same for all") : `${number(own_.min)} ${de ? "bis" : "to"} ${number(own_.max)} ${de ? "pro Person" : "per person"}`) : ""}</em>
              {level ? <OpsPill tone={verdicts[level].tone}>{verdicts[level].text}</OpsPill> : null}
            </button>
          );
        })}
      </div>

      <section className="ops-card">
        <div className="ops-card-head">
          <h2>{word(key)[0]} {de ? "pro Person" : "per person"}</h2>
          <OpsSwitch label={de ? "Ansicht" : "View"} value={view} onChange={setView} options={[{ id: "chart", label: de ? "Balken" : "Bars" }, { id: "table", label: de ? "Alle Zahlen" : "All numbers" }]} />
        </div>
        <div className="stat-explain">
          {view === "table" ? <p>{de ? "Alle Werte auf einen Blick. Klicke auf eine Überschrift, um danach zu sortieren." : "All values at a glance. Click a heading to sort by it."}</p> : <>
            <p>{word(key)[2]}</p>
            {summary && summary.count > 1 && summary.max !== summary.min ? <p><b>{key === "balance"
              ? (de ? `Am meisten Plus: ${names(summary.most)} (${signed(summary.max)} Std.). Am weitesten darunter: ${names(summary.least)} (${signed(summary.min)} Std.).` : `Highest: ${names(summary.most)} (${signed(summary.max)} h). Lowest: ${names(summary.least)} (${signed(summary.min)} h).`)
              : (de ? `Am meisten: ${names(summary.most)} (${number(summary.max)}). Am wenigsten: ${names(summary.least)} (${number(summary.min)}).` : `Most: ${names(summary.most)} (${number(summary.max)}). Fewest: ${names(summary.least)} (${number(summary.min)}).`)}</b> {state ? verdicts[state].text + "." : ""}</p> : null}
            <ul className="ops-legend">
              {key === "shifts" ? SHIFT_KINDS.filter((kind) => stats.people.some((person) => person[kind] > 0)).map((kind) => <li key={kind}><i className={`sh-${kind}`} />{KIND_WORDS[kind][de ? 0 : 1]}</li>) : null}
              {key !== "balance" ? <li><i className="stat-average-key" />{de ? "Durchschnitt" : "Average"} ({summary ? number(summary.average) : "–"})</li> : null}
            </ul>
          </>}
        </div>

        {view === "chart" ? (
          <ol className={`stat-bars ${key === "balance" ? "is-balance" : ""}`}>
            {people.map((person) => (
              <li key={person.name} className={`${person === own ? "is-own" : ""} ${person.comparable ? "" : "is-out"}`} title={`${person.name}: ${key === "balance" ? signed(person.balance) : number(person[key])} ${word(key)[1]}${detail(person) ? `\n${detail(person)}` : ""}`}>
                <span className="stat-name">{person.name}{person === own ? <em>{de ? "Du" : "You"}</em> : null}</span>
                <span className="stat-track">
                  {key === "balance"
                    ? <i className={person.balance < 0 ? "is-minus" : "is-plus"} style={{ width: `${(Math.abs(person.balance) / top) * 50}%`, [person.balance < 0 ? "right" : "left"]: "50%" }} />
                    : key === "shifts" ? SHIFT_KINDS.filter((kind) => person[kind] > 0).map((kind) => <i key={kind} className={`sh-${kind}`} style={{ width: `${(person[kind] / top) * 100}%` }} />)
                      : person[key] > 0 ? <i className={kindOfKey ? `sh-${kindOfKey}` : ""} style={{ width: `${(person[key] / top) * 100}%` }} /> : null}
                  {key !== "balance" && summary ? <u style={{ left: `${(summary.average / top) * 100}%` }} /> : null}
                </span>
                <b>{key === "balance" ? signed(person.balance) : number(person[key])}</b>
                <small>{[detail(person), person.absentDays > 0 ? (de ? `${person.absentDays} ${person.absentDays === 1 ? "Tag" : "Tage"} abwesend` : `${person.absentDays} days absent`) : "", person.comparable ? "" : (de ? "zählt nicht zum Durchschnitt" : "not part of the average")].filter(Boolean).join(" · ")}</small>
              </li>
            ))}
          </ol>
        ) : (
          <div className="ops-scroll stat-table">
            <table className="ops-table">
              <thead><tr>{COLUMNS.map(([id, label]) => <th key={id} className={id === "name" ? "" : "is-num"} aria-sort={sort.key === id ? (sort.down ? "descending" : "ascending") : "none"}><button type="button" onClick={() => setSort((current) => ({ key: id, down: current.key === id ? !current.down : id !== "name" }))}>{label}{sort.key === id ? (sort.down ? " ↓" : " ↑") : ""}</button></th>)}</tr></thead>
              <tbody>{table.map((person) => <tr key={person.name} className={person === own ? "is-own" : ""}>{COLUMNS.map(([id]) => <td key={id} className={id === "name" ? "" : "is-num"}>{id === "name" ? person.name : id === "balance" ? signed(person.balance) : number(person[id] as number)}</td>)}</tr>)}</tbody>
            </table>
          </div>
        )}
      </section>

      <section className="ops-card">
        <div className="ops-card-head"><h2>{de ? "Wer arbeitet an den Feiertagen?" : "Who works on the public holidays?"}</h2></div>
        {stats.holidays.length === 0 ? <p className="stat-none">{de ? `In diesem Zeitraum (${period}) gibt es keinen gesetzlichen Feiertag.` : `There is no public holiday in this period (${period}).`}</p> : (
          <ul className="stat-holidays">{stats.holidays.map((holiday) => (
            <li key={holiday.date}>
              <div><b>{holiday.name}</b><small>{new Date(`${holiday.date}T12:00:00`).toLocaleDateString(de ? "de-DE" : "en-GB", { weekday: "long", day: "numeric", month: "long" })} · {holiday.people.length} {de ? "Personen" : "people"}</small></div>
              <ul className="ops-names">{holiday.people.map((person) => <li key={person.name}>{person.name} <em>{person.code}</em></li>)}</ul>
            </li>
          ))}</ul>
        )}
      </section>
    </div>
  );
}
