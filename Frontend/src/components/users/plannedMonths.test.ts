import { describe, expect, it } from "vitest";
import { compareWithPlannedMonths, plannedMonthsOf } from "./plannedMonths";

const person = (hours: Record<number, number>) => {
  const months = Array.from({ length: 12 }, (_, index) => ({ month: index + 1, actual_hours: hours[index + 1] ?? 0, target_hours: 174 }));
  const actual = months.reduce((sum, entry) => sum + entry.actual_hours, 0);
  return { months, actual_hours: actual, target_hours: 2088, diff_hours: actual - 2088 };
};

describe("hours compared with the planned months", () => {
  it("compares one planned month with the target of this month", () => {
    const team = [person({ 12: 186 }), person({ 12: 80 })];
    expect(plannedMonthsOf(team)).toEqual([12]);
    expect(compareWithPlannedMonths(team, [12]).map((entry) => [entry.target_hours, entry.diff_hours])).toEqual([[174, 12], [174, -94]]);
  });
  it("counts a planned month for a person without shifts in it", () => {
    const team = [person({ 1: 170, 2: 170 }), person({ 1: 170 })];
    expect(compareWithPlannedMonths(team, plannedMonthsOf(team))[1].diff_hours).toBe(-178);
  });
  it("leaves a full or an empty year unchanged", () => {
    const full = [person(Object.fromEntries(Array.from({ length: 12 }, (_, index) => [index + 1, 180])))];
    expect(compareWithPlannedMonths(full, plannedMonthsOf(full))).toBe(full);
    const empty = [person({})];
    expect(compareWithPlannedMonths(empty, plannedMonthsOf(empty))).toBe(empty);
  });
});
