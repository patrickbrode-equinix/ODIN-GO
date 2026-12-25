import { describe, expect, it } from "vitest";
import { endFor, isEnded, remainingWords, resultRows, turnoutWords, verdict, type PollDetail } from "./pollModel";

const poll = (votes: [number, number][], myVote: number | null = null) =>
  ({ options: ["Ja", "Nein", "Egal"], votes: votes.map(([option_index, count]) => ({ option_index, count })), myVote }) as unknown as PollDetail;
const now = new Date(2026, 11, 25, 10, 0);

describe("polls", () => {
  it("counts every answer, also those without a vote, and keeps their order", () => {
    const { rows, total } = resultRows(poll([[1, 3], [0, 1]], 0));
    expect(total).toBe(4);
    expect(rows.map((r) => [r.text, r.count, r.percent, r.mine, r.leads])).toEqual([["Ja", 1, 25, true, false], ["Nein", 3, 75, false, true], ["Egal", 0, 0, false, false]]);
  });
  it("says the result in one sentence", () => {
    expect(verdict(resultRows(poll([[1, 3]])).rows, true, true)).toBe("Die meisten Stimmen hat „Nein“.");
    expect(verdict(resultRows(poll([[1, 3], [0, 3]])).rows, false, true)).toContain("Gleichstand: 2");
    expect(verdict(resultRows(poll([])).rows, true, true)).toBe("Niemand hat abgestimmt.");
  });
  it("puts the turnout into words", () => {
    expect(turnoutWords(12, 40, true)).toBe("12 von 40 haben geantwortet");
    expect(turnoutWords(1, 40, true)).toBe("1 von 40 hat geantwortet");
  });
  it("ends at the end of the chosen day", () => {
    expect(endFor("week", "", now)).toEqual(new Date(2027, 0, 1, 23, 59));
    expect(endFor("never", "2027-01-01T10:00", now)).toBeNull();
    expect(endFor("own", "2027-01-02T10:00", now)).toEqual(new Date(2027, 0, 2, 10, 0));
  });
  it("knows when voting is over", () => {
    expect(isEnded({ closed: false, ends_at: new Date(2026, 11, 25, 9).toISOString() }, now)).toBe(true);
    expect(isEnded({ closed: false, ends_at: null }, now)).toBe(false);
    expect(isEnded({ closed: true, ends_at: null }, now)).toBe(true);
    expect(remainingWords(new Date(2026, 11, 26, 11).toISOString(), true, now)).toBe("Noch 1 Tag");
    expect(remainingWords(new Date(2026, 11, 25, 10, 30).toISOString(), true, now)).toContain("weniger als");
  });
});
