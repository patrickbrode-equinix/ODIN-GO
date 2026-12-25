import { describe, expect, it } from "vitest";
import { findPages, resolveSection, SETTINGS_PAGES, SETTINGS_SECTIONS } from "./settingsMenu";

describe("settings menu", () => {
  it("leads old links to the right place", () => {
    expect(resolveSection("shiftplan")).toEqual({ page: "start" });
    expect(resolveSection("security")).toEqual({ page: "password" });
    expect(resolveSection("wellbeing").route).toBe("team-load");
    expect(resolveSection("audit").route).toBe("logs");
    expect(resolveSection("staffing")).toEqual({ page: "staffing" });
    expect(resolveSection("constructor")).toEqual({ page: "start" });
    expect(resolveSection(null)).toEqual({ page: "start" });
  });
  it("reaches every area of the planning panel exactly once", () => {
    expect(SETTINGS_PAGES.flatMap((page) => page.group ?? []).sort()).toEqual(["exceptions", "optimization", "overview", "people", "rules", "shifts", "special", "wishes"]);
    expect(SETTINGS_PAGES.every((page) => SETTINGS_SECTIONS.some((section) => section.id === page.section))).toBe(true);
  });
  it("understands everyday words, accents and several words", () => {
    const ids = (query: string) => findPages(SETTINGS_PAGES, query).map((page) => page.id);
    expect(ids("Überstunden")).toEqual(["rules"]);
    expect(ids("kennwort")).toEqual(["password"]);
    expect(ids("feiertag samstag")).toEqual(["staffing"]);
    expect(ids("")).toHaveLength(SETTINGS_PAGES.length);
    expect(ids("xyz")).toEqual([]);
  });
});
