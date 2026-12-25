import { describe, expect, it } from "vitest";
import { searchForNextPage, visibleLogAreas } from "./logAreas";
import { actorName, filterLines, operationsLine, periodStart, settingLine, shiftLine } from "./logModel";

const nameOf = (id: number) => (id === 3 ? "Muster, Anna" : undefined);
const setting = (setting_key: string, old_value: string | null, new_value: string | null) => ({ id: 1, domain: "shiftplan", setting_key, old_value, new_value, changed_by: "admin@local", change_note: null, created_at: "2026-12-25T10:00:00Z" });
const ops = (domain: string, action: string, oldValue: unknown, newValue: unknown) => ({ id: 1, domain, entityId: 1, action, actor: "Beispiel, Bernd", oldValue, newValue, publicationStatus: null, createdAt: "2026-12-25T10:00:00Z" });

describe("log lines", () => {
  it("says whose shift was changed, with before and after", () => {
    const line = shiftLine({ id: 1, employee_name: "Muster, Anna", date: "2027-03-01", old_value: "E1", new_value: null, changed_by: "Beispiel, Bernd", created_at: "2026-12-25T10:00:00Z", source: "MANUAL_SHIFT_CHANGE" }, true);
    expect(line).toMatchObject({ who: "Bernd Beispiel", before: "Früh (E1)", after: "Frei" });
    expect(line.text).toContain("Schicht von Anna Muster am Mo");
  });
  it("shows simple settings with values and names packages only", () => {
    expect(settingLine(setting("shiftplan.dbs_enabled", "true", "false"), true, nameOf)).toMatchObject({ who: "Administration", before: "an", after: "aus" });
    expect(settingLine(setting("user:3.preferred_shifts", "[]", '["L1"]'), true, nameOf)).toMatchObject({ text: "hat geändert: Schichtwünsche von Anna Muster: gewünschte Schichten", before: "nichts ausgewählt", after: "Spät (L1)" });
    expect(settingLine(setting("shiftplan.optimization.weights", "{}", '{"history":3}'), true, nameOf)).toMatchObject({ before: null, after: null });
  });
  it("describes Operations with title and status", () => {
    expect(operationsLine(ops("escalation", "status_change", { title: "Aufzug", status: "open" }, { title: "Aufzug", status: "resolved" }), true)).toMatchObject({ text: "hat das Problem „Aufzug“ auf einen neuen Stand gesetzt", before: "Offen", after: "Gelöst" });
    expect(operationsLine(ops("kpi_value", "publish", null, { kpiId: 3, value: "99.1" }), true, () => "Lieferungen")).toMatchObject({ text: "hat einen Wert der Kennzahl „Lieferungen“ für alle sichtbar gemacht", before: null, after: "Wert: 99,1" });
  });
  it("filters by person and period", () => {
    const line = operationsLine(ops("idea", "create", null, { title: "Werkzeugwand" }), true);
    expect(filterLines([line], "bernd")).toHaveLength(1);
    expect(filterLines([line], "clara")).toHaveLength(0);
    expect(periodStart(0)).toBeUndefined();
    expect(periodStart(1, new Date(2026, 11, 25, 15))).toBe(new Date(2026, 11, 25).toISOString());
    expect(actorName(null, true)).toBe("Unbekannte Person");
  });
});

describe("rights and addresses", () => {
  const may = (...keys: string[]) => (key: string) => keys.includes(key);
  it("shows only permitted areas", () => {
    expect(visibleLogAreas(may())).toEqual([]);
    expect(visibleLogAreas(may("protokoll"))).toEqual(["settings", "shifts"]);
    expect(visibleLogAreas(may("operations_admin"))).toEqual(["operations"]);
    expect(visibleLogAreas(may("admin_settings", "operations_admin"))).toEqual(["settings", "shifts", "operations"]);
  });
  it("keeps the extension parameters when the page changes", () => {
    expect(searchForNextPage("?embed=1&aufgabe=tv&section=audit&employee=7")).toBe("?embed=1&employee=7");
  });
});
