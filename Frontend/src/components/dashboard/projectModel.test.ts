import { describe, expect, it } from "vitest";
import { dayKey, daysLeft, dueWords, healthOf, nextDue, sortProjects, type Project } from "./projectModel";

const now = new Date("2026-12-25T12:00:00Z");
const make = (id: number, over: Partial<Project> = {}): Project => ({
  id, name: `P${id}`, creator: "x", responsible: "Anna Muster", expected_done: null, progress: 20, description: null, status: "active",
  created_at: "2026-12-20T10:00:00Z", updated_at: "2026-12-20T10:00:00Z", participants: [], ...over,
});
const state = (over: Partial<Project>) => healthOf(make(1, over), true, now).id;

describe("projects", () => {
  it("reads days the same from a date and from a timestamp of either server time zone", () => {
    expect(["2027-01-05", "2027-01-05T00:00:00.000Z", "2027-01-04T23:00:00.000Z"].map(dayKey)).toEqual(["2027-01-05", "2027-01-05", "2027-01-05"]);
    expect(daysLeft({ expected_done: "2026-12-25" }, now)).toBe(0);
  });
  it("says in words how much time is left", () => {
    expect([-1, -3, 0, 1, 4].map((n) => dueWords(n, true))).toEqual(["seit 1 Tag", "seit 3 Tagen", "heute", "morgen", "noch 4 Tage"]);
  });
  it("finds out where a project is stuck", () => {
    expect(state({ status: "completed", expected_done: "2026-01-01" })).toBe("done");
    expect(state({ expected_done: "2026-12-24" })).toBe("overdue");
    expect(state({ progress: 100, expected_done: "2026-12-24" })).toBe("finish");
    expect(state({ created_at: "2026-12-01T10:00:00Z", expected_done: "2026-12-31", progress: 30 })).toBe("behind");
    expect(state({ created_at: "2026-12-01T10:00:00Z", expected_done: "2026-12-31", progress: 70 })).toBe("soon");
    expect(state({ responsible: "  " })).toBe("unowned");
    expect(state({ updated_at: "2026-11-01T10:00:00Z" })).toBe("stale");
    expect(state({ expected_done: "2027-06-01" })).toBe("ontrack");
    expect(state({})).toBe("running");
    expect(state({ created_at: "2026-12-25T10:00:00Z", expected_done: "2026-12-25", progress: 0 })).toBe("soon");
  });
  it("puts trouble first, then the nearest date", () => {
    const list = [make(1), make(2, { expected_done: "2027-03-01" }), make(3, { responsible: "" }), make(4, { expected_done: "2026-12-20" }), make(5, { expected_done: "2027-02-01" })];
    expect(sortProjects(list, now).map((p) => p.id)).toEqual([4, 3, 5, 2, 1]);
    expect(nextDue(list, now)?.id).toBe(5);
    expect(nextDue([make(1)], now)).toBeNull();
  });
});
