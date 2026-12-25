import { describe, expect, it } from "vitest";
import { calendarWeek, dateKey, firstNameOf, greeting, instantOf, neededMonths, nextDays, nextShift, untilText, type Definition, type OwnMonth } from "./startModel";

const defs: Definition[] = [
  { code: "E1", start_time: "06:30:00", end_time: "15:30:00" },
  { code: "N", start_time: "21:15:00", end_time: "06:45:00", end_day_offset: 1 },
];
const month = (year: number, m: number, shifts: Array<[string, string, boolean?]>, planned = true): OwnMonth =>
  ({ year, month: m, matched: true, planned, shifts: shifts.map(([date, code, worked = true]) => ({ date, code, worked })) });
const at = (day: string, time: string) => instantOf(day, time);

describe("startModel", () => {
  it("greets by the time of day and finds the first name", () => {
    expect(greeting(at("2026-12-25", "08:00"), true)).toBe("Guten Morgen");
    expect(greeting(at("2026-12-25", "18:00"), true)).toBe("Guten Abend");
    expect(greeting(at("2026-12-25", "03:00"), true)).toBe("Hallo");
    expect([firstNameOf("Muster, Anna"), firstNameOf("Anna Muster"), firstNameOf("Mitarbeiter")]).toEqual(["Anna", "Anna", ""]);
  });
  it("keeps a night shift running after midnight and over the year change", () => {
    const months = [month(2026, 12, [["2026-12-31", "N"]]), month(2027, 1, [["2027-01-02", "E1"]])];
    const night = nextShift(months, defs, at("2027-01-01", "03:00"), true);
    expect(night).toMatchObject({ running: true, shift: { date: "2026-12-31", name: "Nachtschicht" } });
    expect(dateKey(night!.shift.end!)).toBe("2027-01-01");
    expect(nextShift(months, defs, at("2027-01-01", "07:00"), true)).toMatchObject({ running: false, shift: { date: "2027-01-02" } });
    expect(neededMonths("2027-01-01")).toEqual([{ year: 2026, month: 12 }, { year: 2027, month: 1 }]);
  });
  it("tells free, absent and not yet planned days apart", () => {
    const days = nextDays([month(2026, 12, [["2026-12-30", "ABW", false]]), month(2027, 1, [], false)], defs, "2026-12-29", true);
    expect(days.map((day) => day.word)).toEqual(["frei", "abwesend", "frei", "noch offen", "noch offen", "noch offen", "noch offen"]);
    expect(nextShift([month(2026, 12, [])], defs, at("2026-12-29", "12:00"), true)).toBeNull();
  });
  it("names spans, weeks and the clock change correctly", () => {
    const now = at("2026-12-25", "16:30");
    expect(untilText(at("2026-12-26", "06:30"), now, true)).toBe("in 14 Stunden");
    expect(untilText(at("2026-12-28", "06:30"), now, true)).toBe("in 3 Tagen");
    expect([calendarWeek("2026-12-31"), calendarWeek("2027-01-01"), calendarWeek("2027-01-04")]).toEqual([53, 53, 1]);
    expect(at("2027-03-28", "06:30") - at("2027-03-27", "21:15")).toBe(8.25 * 3_600_000);
  });
});
