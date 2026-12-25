import { describe, expect, it } from "vitest";
import type { MeetingTopic } from "../../api/operations";
import { findTopics, groupByMeeting, initialsOf, spokenName, visibleEntries } from "./meetingModel";
import { collectZones, layoutFromSlideConfig, withMeetingSlide, type TvLayoutNode } from "./tvLayout";

const topic = (id: number, meetingDate: string, title: string, body = "", speakerName = "Muster, Anna") =>
  ({ id, meetingDate, title, status: "open", visibilityTv: false, entries: [{ id, kind: "statement", speakerName, body }] }) as unknown as MeetingTopic;

describe("meeting notes", () => {
  it("shows names the way people say them", () => {
    expect(spokenName("Muster, Anna")).toBe("Anna Muster");
    expect(spokenName("Gast (Aufzugsfirma)")).toBe("Gast (Aufzugsfirma)");
    expect(initialsOf("Muster, Anna")).toBe("AM");
    expect(initialsOf("Gast (Aufzugsfirma)")).toBe("G");
    expect(initialsOf("123")).toBe("?");
  });

  it("finds words in title, person and text", () => {
    const list = [topic(1, "2027-03-01", "Aufzug", "Firma kommt Montag"), topic(2, "2027-03-01", "Parkplatz", "", "Beispiel, Bernd")];
    expect(findTopics(list, "aufzug anna").map((t) => t.id)).toEqual([1]);
    expect(findTopics(list, "bernd").map((t) => t.id)).toEqual([2]);
    expect(findTopics(list, " ")).toHaveLength(2);
  });

  it("groups by meeting, latest first, and keeps the start of a long topic visible", () => {
    expect(groupByMeeting([topic(1, "2027-02-22", "a"), topic(2, "2027-03-01", "b"), topic(3, "2027-02-22", "c")]).map((g) => [g.date, g.topics.length])).toEqual([["2027-03-01", 1], ["2027-02-22", 2]]);
    expect(visibleEntries([1, 2, 3, 4, 5], false)).toEqual({ shown: [1, 2, 3, 4, 5], hidden: 0 });
    expect(visibleEntries([1, 2, 3, 4, 5, 6], false)).toEqual({ shown: [1, 4, 5, 6], hidden: 2 });
    expect(visibleEntries([1, 2, 3, 4, 5, 6], true).hidden).toBe(0);
  });
});

describe("meeting on the TV", () => {
  const zone = (id: string, category: string, pinned = false): TvLayoutNode => ({ kind: "zone", id, items: [{ category, durationSeconds: 20, pinned }] }) as TvLayoutNode;
  const split: TvLayoutNode = { kind: "split", id: "s", direction: "row", ratio: 0.7, first: zone("big", "shift_overview"), second: zone("small", "escalations") };
  const where = (node: TvLayoutNode) => collectZones(node).filter((z) => z.items.some((item) => item.category === "meeting")).map((z) => z.id);

  it("adds the slide to the largest area on its own", () => {
    expect(where(withMeetingSlide(split))).toEqual(["big"]);
    expect(where(withMeetingSlide(layoutFromSlideConfig([{ category: "escalations", enabled: true, order: 0, durationSeconds: 20 }])))).toEqual(["full"]);
  });
  it("respects an area that is pinned and a slide somebody has placed", () => {
    expect(where(withMeetingSlide({ ...split, first: zone("big", "shift_overview", true) } as TvLayoutNode))).toEqual(["small"]);
    const placed = { ...split, second: zone("small", "meeting") } as TvLayoutNode;
    expect(withMeetingSlide(placed)).toBe(placed);
    const allPinned = zone("full", "shift_overview", true);
    expect(withMeetingSlide(allPinned)).toBe(allPinned);
  });
});
