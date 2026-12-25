import { describe, expect, it } from "vitest";
import { readablePlanText } from "./planText";

describe("sentences of the planning engine", () => {
  it("writes dates and hours the German way", () => {
    expect(readablePlanText("2027-03-09: Spätschicht ist mit 3/4 Personen besetzt.", true)).toBe("Di., 09.03.2027: Spätschicht ist mit 3/4 Personen besetzt.");
    expect(readablePlanText("Sollstunden um 17.0h unterschritten (157.5 von 174h).", true)).toBe("Sollstunden um 17 Stunden unterschritten (157,5 von 174 Stunden).");
  });
  it("leaves written dates and times alone", () => {
    expect(readablePlanText("Vom 01.03.2027 bis 07.03., 06:30 Uhr", true)).toBe("Vom 01.03.2027 bis 07.03., 06:30 Uhr");
    expect(readablePlanText("1.07 weekends", false)).toBe("1.07 weekends");
  });
});
