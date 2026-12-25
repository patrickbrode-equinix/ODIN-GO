import { describe, expect, it } from "vitest";
import { buildCommands, findCommands, mayOpen, plain, type CommandPage } from "./commandIndex";

const page = (id: string, de: string): CommandPage => ({ id, label: { de, en: de }, path: `/${id}` });
const ALL = [page("shiftplan", "Dienstplan"), page("day", "Tagesplan"), page("preferences", "Schichtwünsche"), page("handover", "Übergabe"), page("generator", "Plan erstellen"), page("logs", "Logs")];
const user = (key: string) => !["admin_settings", "shiftplan_control", "user_management", "operations_admin"].includes(key);
const first = (query: string, pages = ALL) => findCommands(buildCommands(pages), query)[0]?.pageId;

describe("commandIndex", () => {
  it("finds the right page by everyday words", () => {
    expect(first("frei")).toBe("preferences");
    expect(first("Urlaub")).toBe("preferences");
    expect(first("Nachtschicht wünschen")).toBe("preferences");
    expect(first("Wer arbeitet heute")).toBe("day");
    expect(first("Plan erstellen")).toBe("generator");
  });
  it("ignores filler words and spelling of umlauts", () => {
    expect(first("ich möchte Urlaub haben")).toBe("preferences");
    expect(first("uebergabe")).toBe("handover");
    expect(plain("Übergabe, ß!")).toBe("uebergabe ss");
  });
  it("shows only what the person may open", () => {
    const allowed = ALL.filter((entry) => mayOpen(entry.id, user));
    expect(first("Plan erstellen", allowed)).not.toBe("generator");
    expect(buildCommands(allowed).some((entry) => entry.pageId === "generator")).toBe(false);
  });
  it("returns suggestions without a query and nothing for nonsense", () => {
    expect(findCommands(buildCommands(ALL), "").length).toBeGreaterThan(3);
    expect(findCommands(buildCommands(ALL), "xqzz")).toEqual([]);
  });
});
