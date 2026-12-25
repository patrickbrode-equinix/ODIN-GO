import { describe, expect, it } from "vitest";
import { ENTRY_KINDS, sortEntries, type Entry } from "./entryKinds";

const entry = (id: number, more: Partial<Entry>): Entry => ({ id, title: `e${id}`, status: "open", ...more });

describe("lists", () => {
  it("sorts entries without a creation date (people without admin rights do not get it)", () => {
    const list = [entry(1, { status: "completed" }), entry(2, { status: "completed" }), entry(3, { dueDate: "2027-01-05" }), entry(4, { dueDate: "2026-12-20", overdue: true })];
    expect(sortEntries(ENTRY_KINDS.tasks, list).map((e) => e.id)).toEqual([4, 3, 2, 1]);
  });
});
