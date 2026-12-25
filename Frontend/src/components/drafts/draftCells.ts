/* Selection and shift choice of the draft editor (pure functions). */

export interface Cell { employee: string; day: number }
export const keyOf = (employee: string, day: number) => `${employee}|${day}`;
export function cellOf(key: string): Cell {
  const cut = key.lastIndexOf("|");
  return { employee: key.slice(0, cut), day: Number(key.slice(cut + 1)) };
}

/** Rectangle between two cells: several days of one person, or the same days of several people. */
export function rangeBetween(from: Cell, to: Cell, employees: string[]): string[] {
  const rows = [employees.indexOf(from.employee), employees.indexOf(to.employee)].sort((a, b) => a - b);
  if (rows[0] < 0) return [keyOf(to.employee, to.day)];
  const [first, last] = [from.day, to.day].sort((a, b) => a - b);
  const keys: string[] = [];
  for (let row = rows[0]; row <= rows[1]; row += 1) for (let day = first; day <= last; day += 1) keys.push(keyOf(employees[row], day));
  return keys;
}

export interface Definition { code?: string; name?: string; type?: string; startTime?: string | null; endTime?: string | null }
const WEEKEND_CODES: Record<string, string> = { E1: "E1WE", E2: "E2WE", L1: "L1WE", L2: "L1WE" };

/** On Saturday and Sunday the plan uses its own codes: "E1" on a weekend becomes "E1WE" when it exists. */
export function codeForDay(code: string, weekend: boolean, codes: Set<string>): string {
  const variant = weekend ? WEEKEND_CODES[code] : undefined;
  return variant && codes.has(variant) ? variant : code;
}

/** "3.–7.", "3., 5. und 9." */
export function describeDays(days: number[], isGerman: boolean): string {
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let index = 0; index < sorted.length; index += 1) {
    let end = index;
    while (sorted[end + 1] === sorted[end] + 1) end += 1;
    parts.push(end > index ? `${sorted[index]}.–${sorted[end]}.` : `${sorted[index]}.`);
    index = end;
  }
  if (parts.length < 2) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} ${isGerman ? "und" : "and"} ${parts[parts.length - 1]}`;
}

export interface DraftIssue { rule: string; severity: "critical" | "warning" | "info"; employee: string | null; day: number; type: string | null; count: number | null; limit: number | null }

/** One problem in plain words. */
export function issueText(issue: DraftIssue, isGerman: boolean): string {
  const shift = ({ early: ["Frühschicht", "Early shift"], late: ["Spätschicht", "Late shift"], night: ["Nachtschicht", "Night shift"] } as Record<string, [string, string]>)[issue.type || ""]?.[isGerman ? 0 : 1] || "";
  const at = isGerman ? `am ${issue.day}.` : `on day ${issue.day}`;
  switch (issue.rule) {
    case "rest": return isGerman
      ? `${issue.employee}: zu wenig Pause vor der Schicht ${at}${issue.count === null ? "" : ` (${Math.max(issue.count, 0).toLocaleString("de-DE")} statt mindestens ${issue.limit} Stunden)`}`
      : `${issue.employee}: not enough rest before the shift ${at}${issue.count === null ? "" : ` (${Math.max(issue.count, 0)} instead of at least ${issue.limit} hours)`}`;
    case "absence": return isGerman ? `${issue.employee}: ist ${at} abwesend und trotzdem eingeteilt` : `${issue.employee}: is absent ${at} but has a shift`;
    case "run_length": return isGerman ? `${issue.employee}: ${issue.count} Arbeitstage am Stück, erlaubt sind ${issue.limit} (ab dem ${issue.day}. zu viel)` : `${issue.employee}: ${issue.count} working days in a row, ${issue.limit} are allowed`;
    case "night_weeks": return isGerman ? `${issue.employee}: ${issue.count} Nachtwochen im Monat, erlaubt sind ${issue.limit}` : `${issue.employee}: ${issue.count} night weeks this month, ${issue.limit} are allowed`;
    case "understaffed": return isGerman ? `${shift} ${at}: nur ${issue.count} von mindestens ${issue.limit} Personen` : `${shift} ${at}: only ${issue.count} of at least ${issue.limit} people`;
    case "holiday_open": return isGerman ? `${shift} ${at} (Feiertag): ${issue.count} von ${issue.limit} Personen, den Rest planen die Vorgesetzten` : `${shift} ${at} (public holiday): ${issue.count} of ${issue.limit} people, the supervisors plan the rest`;
    case "overstaffed": return isGerman ? `${shift} ${at}: ${issue.count} Personen, vorgesehen sind höchstens ${issue.limit}` : `${shift} ${at}: ${issue.count} people, planned are at most ${issue.limit}`;
    default: return issue.rule;
  }
}
