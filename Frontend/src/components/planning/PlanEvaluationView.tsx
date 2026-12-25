/* ================================================ */
/* Evaluation of a plan per employee                 */
/* GET /shiftplan-control/drafts/:id/evaluation      */
/* The numbers follow the current state of the draft; */
/* the report above them is the state after creation. */
/* ================================================ */

import { Fragment, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ChevronDown } from "lucide-react";
import { api } from "../../api/api";
import { PlanSummaryReport, type PlanSummary } from "./PlanSummaryReport";
import { errorText, StatusLine } from "./SettingControls";

interface QuotaResult { type: string; key: string; target: number; actual: number; complete: boolean; difference: number; fulfilment: number; label: string; reason: string | null }
interface ExceptionResult { monday: string; label: string; fulfilment: number | null; reason: string | null }
interface LimitResult { label: string; unit: string; period: string; value: number; min: number | null; max: number | null; binding: boolean }
export interface EvaluatedEmployee {
  employee: string; total: number; early: number; late: number; night: number; special: number; nightWeeks: number; lateWeeks: number;
  saturdays: number; sundays: number; holidays: number; weekends: number; fullWeekends: number; freeWeekends: number; consecutiveWeekends: number; longestWeekendRun: number;
  wishes: { general: number | null; quotas: QuotaResult[]; quota: number | null; exceptions: ExceptionResult[]; exception: number | null; weekendLate: number | null };
  limits: LimitResult[]; weekendLoad: number; expectedWeekendLoad: number | null; weekendDeviation: number | null; fairnessScore: number | null;
  conflicts: number; criticalConflicts: number; flags: string[]; comparable: boolean; fixedPlan: boolean;
}
interface Answer {
  evaluation: {
    months: string[]; limited: boolean; employees: EvaluatedEmployee[];
    team: { comparable: number; averageScore: number | null; largestDeviation: number; averageDeviation: number; consecutiveWeekends: number; wishFulfilment: number | null; quotaFulfilment: number | null; exceptionFulfilment: number | null };
  };
  summary: PlanSummary | null;
  contextWarnings?: string[] | null;
}

// Validated for the light and the dark card surface of ODIN GO.
const SERIES = {
  early: "bg-[rgb(37,125,224)] dark:bg-[#338ced]",
  late: "bg-[#f47230] dark:bg-[#e76624]",
  night: "bg-[rgb(0,184,148)] dark:bg-[rgb(0,168,136)]",
} as const;
const signed = (value: number, locale: string) => `${value > 0 ? "+" : value < 0 ? "−" : "±"}${Math.abs(value).toLocaleString(locale, { maximumFractionDigits: 1 })}`;
const percentText = (value: number | null) => (value === null ? "–" : `${value} %`);

export function sortEmployees(employees: EvaluatedEmployee[], key: string, descending: boolean): EvaluatedEmployee[] {
  const value = (person: any) => (key.startsWith("wishes.") ? person.wishes[key.slice(7)] : key === "flags" ? person.flags.length : person[key]);
  return [...employees].sort((left, right) => {
    const [a, b] = [value(left), value(right)];
    // People without a value always stand at the end.
    if (a === null || b === null) return a === b ? left.employee.localeCompare(right.employee, "de") : a === null ? 1 : -1;
    const order = typeof a === "string" ? a.localeCompare(b, "de") : a - b;
    return (descending ? -order : order) || left.employee.localeCompare(right.employee, "de");
  });
}

function DeviationChart({ employees, isGerman, locale }: { employees: EvaluatedEmployee[]; isGerman: boolean; locale: string }) {
  const rows = employees.filter((person) => person.weekendDeviation !== null).sort((left, right) => (right.weekendDeviation as number) - (left.weekendDeviation as number));
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{isGerman ? "Keine vergleichbaren Personen." : "No comparable people."}</p>;
  const scale = Math.max(1, ...rows.map((person) => Math.abs(person.weekendDeviation as number)));
  return (
    <ul className="space-y-0.5">
      {rows.map((person) => {
        const value = person.weekendDeviation as number;
        const text = isGerman
          ? `${person.employee}: ${signed(value, locale)} gegenüber dem fairen Anteil (Belastung ${person.weekendLoad.toLocaleString(locale)}, erwartet ${person.expectedWeekendLoad?.toLocaleString(locale)})`
          : `${person.employee}: ${signed(value, locale)} against the fair share (load ${person.weekendLoad.toLocaleString(locale)}, expected ${person.expectedWeekendLoad?.toLocaleString(locale)})`;
        return (
          <li key={person.employee} title={text} className="grid grid-cols-[minmax(6rem,11rem)_minmax(0,1fr)_3rem] items-center gap-2 rounded px-1 py-0.5 text-[13px] hover:bg-secondary/60">
            <span className="truncate text-foreground">{person.employee}</span>
            <span aria-hidden="true" className="relative h-3">
              <span className="absolute inset-y-[-3px] left-1/2 w-px bg-[#c2c2c2] dark:bg-[#5d6b82]" />
              <span className={`absolute top-0 h-3 ${value >= 0 ? "left-1/2 rounded-r bg-[#ec4647] dark:bg-[#eb6263]" : "right-1/2 rounded-l bg-[rgb(37,125,224)] dark:bg-[#338ced]"}`} style={{ width: `${(Math.abs(value) / scale) * 50}%` }} />
            </span>
            <span className="text-right tabular-nums text-foreground">{signed(value, locale)}</span>
          </li>
        );
      })}
    </ul>
  );
}

function ShiftMixChart({ employees, isGerman }: { employees: EvaluatedEmployee[]; isGerman: boolean }) {
  const names = isGerman ? { early: "Früh", late: "Spät", night: "Nacht" } : { early: "Early", late: "Late", night: "Night" };
  const rows = [...employees].sort((left, right) => right.total - left.total);
  const scale = Math.max(1, ...rows.map((person) => person.total));
  return (
    <>
      <div className="mb-2 flex flex-wrap gap-4 text-[13px] text-foreground">
        {(Object.keys(names) as Array<keyof typeof names>).map((key) => <span key={key} className="inline-flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-sm ${SERIES[key]}`} />{names[key]}</span>)}
      </div>
      <ul className="space-y-0.5">
        {rows.map((person) => (
          <li key={person.employee} title={`${person.employee}: ${(Object.keys(names) as Array<keyof typeof names>).map((key) => `${names[key]} ${person[key]}`).join(", ")}${person.special ? `, ${isGerman ? "Sonderdienst" : "special"} ${person.special}` : ""}`} className="grid grid-cols-[minmax(6rem,11rem)_minmax(0,1fr)_3rem] items-center gap-2 rounded px-1 py-0.5 text-[13px] hover:bg-secondary/60">
            <span className="truncate text-foreground">{person.employee}</span>
            <span aria-hidden="true" className="flex h-3 gap-0.5">
              {(Object.keys(names) as Array<keyof typeof names>).map((key) => (person[key] > 0 ? <span key={key} className={`h-3 last:rounded-r ${SERIES[key]}`} style={{ width: `${(person[key] / scale) * 100}%` }} /> : null))}
            </span>
            <span className="text-right tabular-nums text-foreground">{person.total}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

export function PlanEvaluationView({ draftId, revision, isGerman }: { draftId: number | null; revision?: unknown; isGerman: boolean }) {
  const t = (de: string, en: string) => (isGerman ? de : en);
  const locale = isGerman ? "de-DE" : "en-US";
  const [data, setData] = useState<Answer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [sort, setSort] = useState<{ key: string; descending: boolean }>({ key: "flags", descending: true });
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    if (!draftId) return;
    let current = true;
    setError(null);
    api.get(`/shiftplan-control/drafts/${draftId}/evaluation`)
      .then((response) => { if (current) setData(response.data); })
      .catch((failure) => { if (current) { setData(null); setError(errorText(failure, isGerman ? "Die Auswertung konnte nicht geladen werden." : "The evaluation could not be loaded.")); } });
    return () => { current = false; };
  }, [draftId, revision, isGerman]);

  const employees = data?.evaluation.employees || [];
  const visible = useMemo(() => {
    const words = query.trim().toLocaleLowerCase("de").split(/\s+/).filter(Boolean);
    return sortEmployees(employees.filter((person) => (!flaggedOnly || person.flags.length > 0) && words.every((word) => person.employee.toLocaleLowerCase("de").includes(word))), sort.key, sort.descending);
  }, [employees, query, flaggedOnly, sort]);

  if (!draftId) return <p className="py-8 text-center text-sm text-muted-foreground">{t("Bitte zuerst einen Entwurf auswählen oder erstellen.", "Please select or create a draft first.")}</p>;
  if (error) return <StatusLine message={{ ok: false, text: error }} />;
  if (!data) return <p role="status" className="py-8 text-center text-sm text-muted-foreground">{t("Auswertung wird berechnet…", "Calculating the evaluation…")}</p>;

  const { team, months, limited } = data.evaluation;
  const flagged = employees.filter((person) => person.flags.length > 0).length;
  const tiles: Array<[string, string, string]> = [
    [t("Mit Auffälligkeiten", "With anomalies"), `${flagged} ${t("von", "of")} ${employees.length}`, t("Personen", "people")],
    [t("Fairnesswert im Mittel", "Average fairness score"), team.averageScore === null ? "–" : String(team.averageScore), t(`0 bis 100, ${team.comparable} vergleichbare Personen`, `0 to 100, ${team.comparable} comparable people`)],
    [t("Größte Abweichung", "Largest deviation"), team.largestDeviation.toLocaleString(locale), t(`Wochenenden, im Mittel ${team.averageDeviation.toLocaleString(locale)}`, `weekends, ${team.averageDeviation.toLocaleString(locale)} on average`)],
    [t("Wochenenden in Folge", "Weekends in a row"), String(team.consecutiveWeekends), t("Fälle im Zeitraum", "cases in the period")],
    [t("Allgemeine Wünsche", "General wishes"), percentText(team.wishFulfilment), t("erfüllt", "fulfilled")],
    [t("Monats- und Quartalswünsche", "Monthly and quarterly wishes"), percentText(team.quotaFulfilment), t("erfüllt", "fulfilled")],
    [t("Wochenausnahmen", "Week exceptions"), percentText(team.exceptionFulfilment), t("erfüllt", "fulfilled")],
  ];
  const columns: Array<[string, string, string, (person: EvaluatedEmployee) => string | number]> = [
    ["total", t("Dienste", "Duties"), t("Arbeitstage gesamt", "All working days"), (person) => person.total],
    ["early", t("Früh", "Early"), t("Frühschichten", "Early shifts"), (person) => person.early],
    ["late", t("Spät", "Late"), t("Spätschichten", "Late shifts"), (person) => person.late],
    ["night", t("Nacht", "Night"), t("Nachtschichten", "Night shifts"), (person) => person.night],
    ["nightWeeks", t("Nacht-wochen", "Night weeks"), t("Nachtschichtwochen", "Night weeks"), (person) => person.nightWeeks],
    ["saturdays", t("Sa", "Sat"), t("Samstage", "Saturdays"), (person) => person.saturdays],
    ["sundays", t("So", "Sun"), t("Sonntage", "Sundays"), (person) => person.sundays],
    ["weekends", t("WE", "WE"), t("Arbeitswochenenden", "Working weekends"), (person) => person.weekends],
    ["freeWeekends", t("WE frei", "WE free"), t("Vollständig freie Wochenenden", "Completely free weekends"), (person) => person.freeWeekends],
    ["consecutiveWeekends", t("WE in Folge", "WE in a row"), t("Wochenenden direkt nach einem Arbeitswochenende", "Weekends directly after a working weekend"), (person) => person.consecutiveWeekends],
    ["holidays", t("Feier-tage", "Holi-days"), t("Feiertagsdienste", "Holiday duties"), (person) => person.holidays],
    ["wishes.general", t("Allg. Wunsch", "General wish"), t("Erfüllung der allgemeinen Wünsche", "General wishes fulfilled"), (person) => percentText(person.wishes.general)],
    ["wishes.quota", t("Menge", "Amount"), t("Erfüllung der Monats- und Quartalswünsche", "Monthly and quarterly wishes fulfilled"), (person) => percentText(person.wishes.quota)],
    ["wishes.exception", t("Aus-nahmen", "Excep-tions"), t("Erfüllung der Wochenausnahmen", "Week exceptions fulfilled"), (person) => percentText(person.wishes.exception)],
    ["weekendDeviation", t("WE-Abw.", "WE dev."), t("Abweichung vom fairen Anteil an Wochenenden", "Deviation from the fair share of weekends"), (person) => (person.weekendDeviation === null ? "–" : signed(person.weekendDeviation, locale))],
    ["fairnessScore", t("Fair-ness", "Fair-ness"), t("Fairnesswert 0 bis 100", "Fairness score 0 to 100"), (person) => person.fairnessScore ?? "–"],
    ["conflicts", t("Kon-flikte", "Con-flicts"), t("Konflikte der Person im Plan", "Conflicts of the person in the plan"), (person) => person.conflicts],
  ];
  const header = (key: string, label: string, title: string, left = false) => (
    <th key={key} scope="col" aria-sort={sort.key === key ? (sort.descending ? "descending" : "ascending") : "none"} className={`px-1.5 py-2 align-bottom font-medium ${left ? "sticky left-0 z-10 bg-secondary text-left" : "text-right"}`}>
      <button type="button" title={title} aria-label={title} onClick={() => setSort({ key, descending: sort.key === key ? !sort.descending : key !== "employee" })} className={`leading-4 hover:underline ${sort.key === key ? "font-semibold text-foreground" : ""}`}>{label.replace(/-(?=[a-zß-ü])/g, "\u00ad")}{sort.key === key ? (sort.descending ? " ↓" : " ↑") : ""}</button>
    </th>
  );

  return (
    <div className="min-w-0 space-y-6">
      {data.summary ? <PlanSummaryReport summary={data.summary} isGerman={isGerman} note={t("Stand nach der Erstellung. Spätere Änderungen von Hand sind hier nicht neu bewertet.", "State after creation. Later manual changes are not re-evaluated here.")} /> : null}
      {limited ? <p className="rounded-lg border border-border bg-secondary/60 p-3 text-sm text-foreground">{t("Dieser Entwurf stammt aus der Zeit vor der erweiterten Planung. Wünsche und frühere Monate sind deshalb nicht enthalten.", "This draft was created before the extended planning. Wishes and earlier months are therefore not included.")}</p> : null}
      {data.contextWarnings?.length ? <p className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-sm text-foreground">{data.contextWarnings.join(" ")}</p> : null}

      <section aria-label={t("Kennzahlen", "Key figures")}>
        <h3 className="mb-2 text-base font-semibold text-foreground">{t("Auswertung", "Evaluation")} {months.length > 1 ? `${months[0]} – ${months[months.length - 1]}` : months[0]}</h3>
        <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-3">
          {tiles.map(([label, value, hint]) => <div key={label} className="rounded-lg border border-border bg-background/60 p-3"><dt className="text-[13px] text-muted-foreground">{label}</dt><dd className="mt-1 text-2xl font-semibold text-foreground">{value}</dd><dd className="text-xs text-muted-foreground">{hint}</dd></div>)}
        </dl>
      </section>

      <div className="grid min-w-0 gap-4 xl:grid-cols-2">
        <section className="min-w-0 rounded-lg border border-border p-4">
          <h3 className="text-sm font-semibold text-foreground">{t("Wochenendlast gegenüber dem fairen Anteil", "Weekend load against the fair share")}</h3>
          <p className="mb-3 text-[13px] text-muted-foreground">{t("Rechts der Mitte: mehr als der faire Anteil. Frühere Monate zählen nach der Einstellung mit.", "Right of the centre: more than the fair share. Earlier months count according to the settings.")}</p>
          <DeviationChart employees={employees} isGerman={isGerman} locale={locale} />
        </section>
        <section className="min-w-0 rounded-lg border border-border p-4">
          <h3 className="text-sm font-semibold text-foreground">{t("Dienste nach Schichtart", "Duties by shift type")}</h3>
          <p className="mb-3 text-[13px] text-muted-foreground">{t("Anzahl der Tage je Person im ausgewerteten Zeitraum.", "Number of days per person in the evaluated period.")}</p>
          <ShiftMixChart employees={employees} isGerman={isGerman} />
        </section>
      </div>

      <section className="min-w-0">
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <h3 className="flex-1 basis-48 text-sm font-semibold text-foreground">{t("Alle Werte je Person", "All values per person")}</h3>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("Person suchen…", "Search person…")} aria-label={t("Person suchen", "Search person")} className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground" />
          <label className="flex items-center gap-2 text-sm text-foreground"><input type="checkbox" checked={flaggedOnly} onChange={(event) => setFlaggedOnly(event.target.checked)} className="h-4 w-4" />{t("Nur Auffälligkeiten", "Anomalies only")}</label>
        </div>
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-[13px]">
            <thead className="bg-secondary text-muted-foreground"><tr>{header("employee", t("Person", "Person"), t("Nach Name sortieren", "Sort by name"), true)}{header("flags", t("Hinweise", "Hints"), t("Auffälligkeiten", "Anomalies"))}{columns.map(([key, label, title]) => header(key, label, title))}</tr></thead>
            <tbody>
              {visible.map((person) => (
                <Fragment key={person.employee}>
                  <tr className={`border-t border-border ${person.criticalConflicts > 0 ? "bg-red-500/10" : person.flags.length > 0 ? "bg-amber-500/10" : ""}`}>
                    <th scope="row" className="sticky left-0 z-10 bg-card p-0 text-left font-medium">
                      <button type="button" aria-expanded={open === person.employee} onClick={() => setOpen(open === person.employee ? null : person.employee)} className="flex w-full min-w-40 items-center gap-1.5 px-2 py-1.5 text-left text-foreground hover:underline"><ChevronDown className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform ${open === person.employee ? "" : "-rotate-90"}`} />{person.employee}</button>
                    </th>
                    <td className="px-1.5 py-1.5 text-right">{person.flags.length > 0 ? <span title={person.flags.join("; ")} className="inline-flex items-center gap-1 font-medium text-foreground"><AlertTriangle aria-label={person.flags.join("; ")} className={`h-3.5 w-3.5 ${person.criticalConflicts > 0 ? "text-red-600 dark:text-red-400" : "text-amber-600 dark:text-amber-400"}`} />{person.flags.length}</span> : <span className="text-muted-foreground">–</span>}</td>
                    {columns.map(([key, , , render]) => <td key={key} className="px-1.5 py-1.5 text-right tabular-nums text-foreground">{render(person)}</td>)}
                  </tr>
                  {open === person.employee ? (
                    <tr className="border-t border-border"><td colSpan={columns.length + 2} className="p-3"><EmployeeDetails person={person} isGerman={isGerman} /></td></tr>
                  ) : null}
                </Fragment>
              ))}
              {visible.length === 0 ? <tr><td colSpan={columns.length + 2} className="p-6 text-center text-sm text-muted-foreground">{t("Keine Personen gefunden.", "No people found.")}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function EmployeeDetails({ person, isGerman }: { person: EvaluatedEmployee; isGerman: boolean }) {
  const t = (de: string, en: string) => (isGerman ? de : en);
  const groups: Array<[string, string[]]> = [
    [t("Auffälligkeiten", "Anomalies"), person.flags],
    [t("Monats- und Quartalswünsche", "Monthly and quarterly wishes"), person.wishes.quotas.map((quota) => `${quota.label} (${quota.key}): ${t("geplant", "planned")} ${quota.actual}${quota.complete ? "" : t(", Zeitraum nicht vollständig geplant", ", period not fully planned")}${quota.reason ? ` – ${quota.reason}` : ""}`)],
    [t("Wochenausnahmen", "Week exceptions"), person.wishes.exceptions.map((entry) => `${entry.label}: ${percentText(entry.fulfilment)}${entry.reason ? ` – ${entry.reason}` : ""}`)],
    [t("Vorgaben des Administrators nicht eingehalten", "Administrator targets not met"), person.limits.map((limit) => `${limit.label} ${limit.period}: ${limit.value} ${limit.unit} (${t("Vorgabe", "target")} ${limit.min ?? "–"} ${t("bis", "to")} ${limit.max ?? "–"}, ${limit.binding ? t("verbindlich", "binding") : t("bevorzugt", "preferred")})`)],
    [t("Weitere Werte", "Further values"), [
      `${t("Spätschichtwochen", "Late weeks")}: ${person.lateWeeks}`,
      `${t("Ganze Arbeitswochenenden", "Full working weekends")}: ${person.fullWeekends}`,
      ...(person.wishes.weekendLate !== null ? [`${t("Spätschicht am Wochenende erfüllt", "Late shift on weekends fulfilled")}: ${person.wishes.weekendLate} %`] : []),
      ...(person.fixedPlan ? [t("Fester Plan durch eine verbindliche Sonderregel", "Fixed plan by a binding special rule")] : []),
      ...(!person.comparable ? [t("Nicht im Wochenendvergleich, da nicht vergleichbar am Wochenende einsetzbar", "Not part of the weekend comparison, not comparably available on weekends")] : []),
    ]],
  ];
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))] gap-4 whitespace-normal">
      {groups.filter(([, items]) => items.length > 0).map(([title, items]) => <div key={title} className="min-w-0"><h4 className="text-[13px] font-semibold text-foreground">{title}</h4><ul className="mt-1 list-disc space-y-0.5 pl-4 text-[13px] leading-5 text-foreground">{items.map((item) => <li key={item} className="break-words">{item}</li>)}</ul></div>)}
    </div>
  );
}

export default PlanEvaluationView;
