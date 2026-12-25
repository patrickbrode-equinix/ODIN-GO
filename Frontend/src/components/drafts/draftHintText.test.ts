import { describe, expect, it } from "vitest";
import { excelIncludeParam } from "../../api/planningPeriods";
import { issueText } from "./draftCells";
import { hintGroups, type Hints } from "./draftHintText";

const hints: Hints = {
  enabled: true, months: 3, wished: 1,
  tooFew: [{ type: "early", days: 2, groups: [{ from: 8, to: 9, difference: 1 }] }, { type: "late", days: 1, groups: [{ from: 9, to: 9, difference: 2 }] }],
  tooMany: [],
  people: [{ employee: "A", type: "night", count: 21, average: 12.8 }],
  holidays: [{ day: 6, name: "Christi Himmelfahrt", open: [{ type: "early", missing: 1 }] }, { day: 17, name: "Pfingstmontag", open: [] }],
};

describe("hints of a draft", () => {
  it("says what is unusual in plain sentences and leaves out empty groups", () => {
    const groups = hintGroups(hints, "2027-05", true);
    expect(groups.map((group) => group.id)).toEqual(["few", "people", "holidays"]);
    expect(groups[0].short).toBe("An 2 Tagen zu wenige Personen"); // the 9th counts once
    expect(groups[0].lines.map((line) => line.text)).toEqual(["Frühschicht, 8. bis 9. Mai: 1 Person zu wenig", "Spätschicht, 9. Mai: 2 Personen zu wenig"]);
    expect(groups[1].lines[0]).toEqual({ employee: "A", text: "A: 21 Nachtschichten, im Durchschnitt sind es 12,8" });
    expect(groups[2].short).toBe("1 Feiertag noch zu planen");
  });
  it("works in English and with nothing to report", () => {
    expect(hintGroups(hints, "2027-05", false)[0].lines[0].text).toBe("Early shift, 8. to 9. May: 1 person missing");
    expect(hintGroups({ ...hints, tooFew: [], people: [], holidays: [] }, "2027-05", true)).toEqual([]);
  });
  it("names an open holiday place without calling it a mistake", () => {
    expect(issueText({ rule: "holiday_open", severity: "info", employee: null, day: 6, type: "early", count: 3, limit: 4 }, true)).toBe("Frühschicht am 6. (Feiertag): 3 von 4 Personen, den Rest planen die Vorgesetzten");
  });
  it("adds the explanation to the Excel only when it is chosen", () => {
    expect(excelIncludeParam({ hours: true, wishes: false, wishStatus: false, explanation: true })).toBe("hours,explanation");
    expect(excelIncludeParam({ hours: true, wishes: false, wishStatus: false })).toBe("hours");
  });
});
