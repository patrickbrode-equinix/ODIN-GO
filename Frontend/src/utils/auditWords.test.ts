import { describe, expect, it } from "vitest";
import { describeAudit } from "./auditWords";

describe("change log in plain words", () => {
  const names = new Map([[12, "Alex Muster"]]);
  const text = (setting_key: string) => describeAudit({ domain: "shiftplan", setting_key }, true, (id) => names.get(id));
  it("names the person and the wish", () => {
    expect(text("user:12.shift_quotas")).toBe("Schichtwünsche von Alex Muster: Anzahl der Spät- und Nachtschichten");
    expect(text("employee_limits:99")).toBe("Eigene Grenzwerte von einer Person");
  });
  it("translates settings and keeps unknown keys readable", () => {
    expect(text("shiftplan.optimization.weights")).toBe("Gewichtungen der Planung");
    expect(text("shiftplan.pref_strength.max_nights")).toBe("Verbindlichkeit der Wünsche: Höchstzahl der Nächte");
    expect(text("some_new_setting")).toBe("Some new setting");
  });
});
