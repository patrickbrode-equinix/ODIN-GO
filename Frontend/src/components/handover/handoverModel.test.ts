import { describe, expect, it } from "vitest";
import { directionAt, inPeriod, joinNotes, matches, readingShift, splitForShift, splitNotes, toLocalInput, type Handover } from "./handoverModel";

const at = (hours: number, minutes = 0) => new Date(2026, 11, 25, hours, minutes);
const entry = (id: number, extra: Partial<Handover> = {}): Handover => ({
  id, handoverAt: at(13).toISOString(), direction: "early_to_late", category: "general_information", ticketNumber: "", customerName: "",
  notes: "Text", status: "open", createdByName: "Test", createdAt: at(13).toISOString(), ...extra,
});

describe("handover rules", () => {
  it("suggests the shift that is about to go home", () => {
    expect([at(6, 40), at(7), at(15, 59), at(16), at(22, 29), at(22, 30), at(2)].map(directionAt))
      .toEqual(["night_to_early", "early_to_late", "early_to_late", "late_to_night", "late_to_night", "night_to_early", "night_to_early"]);
  });
  it("knows who reads now", () => {
    expect([at(5, 59), at(6), at(12, 30), at(20, 45)].map(readingShift)).toEqual(["night", "early", "late", "night"]);
  });
  it("joins and splits the text without loss and leaves older entries untouched", () => {
    for (const german of [true, false]) expect(splitNotes(joinNotes("Alarm\nHalle 2", "Anrufen", german))).toEqual({ about: "Alarm\nHalle 2", todo: "Anrufen" });
    expect(splitNotes("Es ist viel\nZu tun: lesen").todo).toBe("");
  });
  it("puts fresh entries for the shift on duty first and incidents on top", () => {
    const { mine, rest } = splitForShift([entry(1), entry(2, { category: "incidents" }), entry(3, { direction: "night_to_early" }), entry(4, { handoverAt: new Date(2026, 11, 23).toISOString() })], at(14));
    expect(mine.map((item) => item.id)).toEqual([2, 1]);
    expect(rest.map((item) => item.id)).toEqual([3, 4]);
  });
  it("filters by local days and words", () => {
    const day = (number: number) => new Date(2026, 11, number, 0, 30).toISOString();
    expect([19, 18].map((n) => inPeriod(day(n), "week", "", at(14)))).toEqual([true, false]);
    expect(inPeriod(day(3), "day", "2026-12-03", at(14))).toBe(true);
    expect(matches("kühlung HALLE", ["Alarm Kühlung", null, "Halle 2"])).toBe(true);
    expect(matches("dach", ["Halle"])).toBe(false);
    expect(toLocalInput(at(6, 5))).toBe("2026-12-25T06:05");
  });
});
