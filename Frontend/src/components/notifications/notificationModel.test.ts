import { describe, expect, it } from "vitest";
import { EMPTY_DRAFT, audienceWord, firstProblem, inboxOf, isNew, momentWord, phaseOf, sendSentence, toRequest, userIdFromToken, type Draft, type Notice } from "./notificationModel";

const now = new Date("2026-12-25T10:00:00");
const people = [1, 2, 3, 4, 5].map((id) => ({ id, displayName: `Person ${id}` }));
const draft = (change: Partial<Draft>): Draft => ({ ...EMPTY_DRAFT, title: "Aufzug", ...change });
const notice = (change: Partial<Notice>): Notice => ({ id: 1, title: "A", body: "", recurrence: "once", active: true, created_at: "2026-12-25T08:00:00", created_by: "x", notification_kind: "notification", ...change });

describe("sentence before sending", () => {
  it("names time, people and rhythm", () => {
    expect(sendSentence(draft({}), people, true)).toBe("Geht sofort einmal an alle 5 Personen.");
    expect(sendSentence(draft({ audience: "some", recipientIds: [2] }), people, true)).toBe("Geht sofort einmal an Person 2.");
    expect(sendSentence(draft({ audience: "some", recipientIds: [1, 2, 3] }), people, true)).toBe("Geht sofort einmal an Person 1, Person 2 und Person 3.");
    expect(sendSentence(draft({ audience: "some", recipientIds: [1, 2, 3, 4] }), people, false)).toBe("Goes to 4 people once, right away.");
    expect(sendSentence(draft({ recurrence: "daily" }), people, true)).toBe("Geht ab sofort jeden Tag an alle 5 Personen.");
    expect(sendSentence(draft({ recurrence: "weekly", later: true, start: "2026-12-28T07:00" }), people, true))
      .toBe("Geht am Montag, 28. Dezember 2026, um 07:00 Uhr an alle 5 Personen und danach jeden Montag wieder.");
    expect(sendSentence(draft({ recurrence: "monthly", lastDay: "2027-03-31" }), people, true))
      .toBe("Geht sofort an alle 5 Personen und danach am Ersten jedes Monats wieder. Letzter Tag ist Mittwoch, 31. März 2027.");
  });
  it("says what is missing", () => {
    expect(sendSentence(draft({ audience: "some" }), people, true)).toBe("Es ist noch niemand ausgewählt.");
    expect(sendSentence(draft({ later: true }), people, true)).toContain("Der Zeitpunkt fehlt noch");
  });
});

describe("checks before sending", () => {
  it("never turns an empty choice into everybody", () => {
    expect(firstProblem(draft({ audience: "some" }), now)?.field).toBe("recipients");
  });
  it("finds missing heading and wrong times", () => {
    expect(firstProblem(draft({ title: "  " }), now)?.field).toBe("title");
    expect(firstProblem(draft({ later: true }), now)?.field).toBe("start");
    expect(firstProblem(draft({ later: true, start: "2026-12-24T07:00" }), now)?.field).toBe("start");
    expect(firstProblem(draft({ later: true, start: "2027-01-04T07:00", lastDay: "2027-01-03" }), now)?.field).toBe("lastDay");
    expect(firstProblem(draft({ lastDay: "2026-12-25" }), now)).toBeNull();
  });
  it("sends what the server expects", () => {
    expect(toRequest(draft({ recipientIds: [3], title: " Aufzug " }))).toMatchObject({ title: "Aufzug", recipientUserIds: [], startAt: null, endAt: null });
    expect(toRequest(draft({ audience: "some", recipientIds: [3], later: false, start: "2027-01-04T07:00" }))).toMatchObject({ recipientUserIds: [3], startAt: null });
  });
});

describe("reading", () => {
  it("shows only what is meant for the person and has started", () => {
    const items = [
      notice({ id: 1 }),
      notice({ id: 2, recipients: [people[0]] }),
      notice({ id: 3, recipients: [people[1]] }),
      notice({ id: 4, active: false }),
      notice({ id: 5, start_at: "2027-01-01T00:00:00" }),
      notice({ id: 6, end_at: "2026-12-24T00:00:00" }),
    ];
    expect(inboxOf(items, 1, now).map((item) => item.id)).toEqual([1, 2, 6]);
    expect(inboxOf(items, null, now).map((item) => item.id)).toEqual([1, 6]);
    expect(items.map((item) => phaseOf(item, now))).toEqual(["running", "running", "running", "off", "planned", "ended"]);
  });
  it("marks what is new", () => {
    expect(isNew(notice({ id: 7 }), new Set([7]), true, now)).toBe(true);
    expect(isNew(notice({ id: 7 }), new Set(), true, now)).toBe(false);
    expect(isNew(notice({ id: 7 }), new Set(), false, now)).toBe(true);
    expect(isNew(notice({ created_at: "2026-12-20T08:00:00" }), new Set(), false, now)).toBe(false);
  });
  it("uses everyday words", () => {
    expect(momentWord("2026-12-25T08:05:00", true, now)).toBe("heute, 08:05");
    expect(momentWord("2025-11-02T08:05:00", true, now)).toBe("02.11.2025, 08:05");
    expect(audienceWord(notice({}), true)).toBe("alle");
    expect(audienceWord(notice({ recipients: people }), true)).toBe("5 Personen");
  });
  it("reads the person from the token and survives nonsense", () => {
    expect(userIdFromToken(`x.${btoa(JSON.stringify({ userId: 3 }))}.y`)).toBe(3);
    expect(userIdFromToken("abc")).toBeNull();
    expect(userIdFromToken(null)).toBeNull();
  });
});
