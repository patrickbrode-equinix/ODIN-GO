/* Hours are compared with the target of the months that really have a plan.   */
/* Otherwise a year with one planned month would look like 1,900 missing hours. */

interface MonthHours { month: number; actual_hours: number; target_hours: number }
interface PersonHours { months: MonthHours[]; actual_hours: number; target_hours: number; diff_hours: number }

export function plannedMonthsOf(people: PersonHours[]): number[] {
  return Array.from({ length: 12 }, (_, index) => index + 1).filter((month) => people.some((person) => (person.months.find((entry) => entry.month === month)?.actual_hours ?? 0) > 0));
}

/** A fully planned year stays exactly as delivered. */
export function compareWithPlannedMonths<T extends PersonHours>(people: T[], planned: number[]): T[] {
  if (planned.length === 0 || planned.length === 12) return people;
  return people.map((person) => {
    const target = person.months.filter((entry) => planned.includes(entry.month)).reduce((sum, entry) => sum + entry.target_hours, 0);
    return { ...person, target_hours: Math.round(target * 10) / 10, diff_hours: Math.round((person.actual_hours - target) * 100) / 100 };
  });
}
