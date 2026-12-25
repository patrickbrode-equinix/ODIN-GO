/* Hints of a draft in plain words (pure functions). */

type HintType = "early" | "late" | "night" | "weekend" | "colo";
interface StaffingHint { type: HintType; days: number; groups: Array<{ from: number; to: number; difference: number }> }
export interface Hints {
  enabled: boolean; months: number; wished: number;
  tooFew: StaffingHint[]; tooMany: StaffingHint[];
  people: Array<{ employee: string; type: HintType; count: number; average: number }>;
  holidays: Array<{ day: number; name: string; open: Array<{ type: HintType; missing: number }> }>;
}
export interface HintLine { text: string; employee?: string; day?: number; to?: number }
export interface HintGroup { id: string; tone: "critical" | "warning" | "info"; title: string; text: string; short: string; lines: HintLine[] }

const SHIFT: Record<HintType, [string, string]> = { early: ["Frühschicht", "Early shift"], late: ["Spätschicht", "Late shift"], night: ["Nachtschicht", "Night shift"], weekend: ["Wochenende", "Weekend"], colo: ["Colo", "Colo"] };
const WORK: Record<HintType, [string, string, string]> = {
  early: ["Frühschichten", "Frühschicht", "early shifts"], late: ["Spätschichten", "Spätschicht", "late shifts"], night: ["Nachtschichten", "Nachtschicht", "night shifts"], weekend: ["Wochenenden im Dienst", "Wochenende im Dienst", "weekends on duty"], colo: ["Colo-Tage", "Colo-Tag", "Colo days"],
};

export function hintGroups(hints: Hints, month: string, isGerman: boolean): HintGroup[] {
  const de = isGerman;
  const index = de ? 0 : 1;
  const [year, number] = month.split("-").map(Number);
  const monthName = new Date(year, number - 1, 1).toLocaleDateString(de ? "de-DE" : "en-GB", { month: "long" });
  const span = (from: number, to: number) => (from === to ? `${from}. ${monthName}` : `${from}. ${de ? "bis" : "to"} ${to}. ${monthName}`);
  const persons = (count: number) => (de ? (count === 1 ? "1 Person" : `${count} Personen`) : count === 1 ? "1 person" : `${count} people`);
  const staffing = (list: StaffingHint[], word: string): HintLine[] => list.flatMap((entry) => entry.groups.map((group) => ({ day: group.from, to: group.to, text: `${SHIFT[entry.type][index]}, ${span(group.from, group.to)}: ${persons(group.difference)} ${word}` })));
  // Days are counted once, also when two shifts are affected on the same day.
  const dayCount = (list: StaffingHint[]) => new Set(list.flatMap((entry) => entry.groups.flatMap((group) => Array.from({ length: group.to - group.from + 1 }, (_, offset) => group.from + offset)))).size;
  const days = (count: number) => (de ? (count === 1 ? "1 Tag" : `${count} Tagen`) : count === 1 ? "1 day" : `${count} days`);
  const groups: HintGroup[] = [];
  if (hints.tooFew.length > 0) groups.push({
    id: "few", tone: "critical", title: de ? "Zu wenige Personen" : "Too few people", text: de ? "Hier wird die Mindestbesetzung nicht erreicht." : "The minimum staffing is not reached here.",
    short: de ? `an ${dayCount(hints.tooFew) === 1 ? "1 Tag" : days(dayCount(hints.tooFew))} zu wenige Personen` : `too few people on ${days(dayCount(hints.tooFew))}`, lines: staffing(hints.tooFew, de ? "zu wenig" : "missing"),
  });
  if (hints.tooMany.length > 0) groups.push({
    id: "many", tone: "warning", title: de ? "Zu viele Personen" : "Too many people", text: de ? "Hier sind mehr Personen eingeteilt als vorgesehen." : "More people than intended are planned here.",
    short: de ? `an ${days(dayCount(hints.tooMany))} zu viele Personen` : `too many people on ${days(dayCount(hints.tooMany))}`, lines: staffing(hints.tooMany, de ? "zu viel" : "too many"),
  });
  if (hints.people.length > 0) {
    const names = new Set(hints.people.map((entry) => entry.employee)).size;
    groups.push({
      id: "people", tone: "warning", title: de ? "Auffällig oft dieselbe Schicht" : "Unusually often the same shift",
      text: (de ? (hints.months > 1 ? `Verglichen mit dem Team, dieser Monat und ${hints.months === 2 ? "der Monat" : `die ${hints.months - 1} Monate`} davor (Colo: nur dieser Monat).` : "Verglichen mit dem Team in diesem Monat.")
        : (hints.months > 1 ? `Compared with the team, this month and the ${hints.months - 1} before (Colo: this month only).` : "Compared with the team in this month."))
        + (hints.wished > 0 ? (de ? " Wer sich die Schicht gewünscht hat, steht hier nicht." : " People who asked for the shift are not listed.") : ""),
      short: de ? `${persons(names)} auffällig oft in derselben Schicht` : `${persons(names)} unusually often in the same shift`,
      lines: hints.people.map((entry) => ({ employee: entry.employee, text: de
        ? `${entry.employee}: ${entry.count} ${WORK[entry.type][entry.count === 1 ? 1 : 0]}, im Durchschnitt sind es ${entry.average.toLocaleString("de-DE")}`
        : `${entry.employee}: ${entry.count} ${WORK[entry.type][2]}, the average is ${entry.average.toLocaleString("en-GB")}` })),
    });
  }
  const open = hints.holidays.filter((entry) => entry.open.length > 0);
  if (hints.holidays.length > 0) groups.push({
    id: "holidays", tone: "info", title: de ? "Feiertage" : "Public holidays", text: de ? "Eingetragen ist nur, wer die ganze Woche mit Wochenende arbeitet. Alle anderen planen die Vorgesetzten." : "Only people who work the whole week including the weekend are entered. The supervisors plan everybody else.",
    short: open.length > 0 ? (de ? `${open.length === 1 ? "1 Feiertag" : `${open.length} Feiertage`} noch zu planen` : `${open.length === 1 ? "1 holiday" : `${open.length} holidays`} still to be planned`) : (de ? "Feiertage besetzt" : "holidays staffed"),
    lines: hints.holidays.map((entry) => ({ day: entry.day, text: `${entry.name}, ${entry.day}. ${monthName}: ${entry.open.length === 0 ? (de ? "Mindestbesetzung erreicht" : "minimum staffing reached") : `${de ? "noch offen" : "still open"} ${entry.open.map((item) => `${SHIFT[item.type][index]} ${item.missing}`).join(", ")}`}` })),
  });
  return groups.map((group) => ({ ...group, short: group.short.charAt(0).toUpperCase() + group.short.slice(1) }));
}
