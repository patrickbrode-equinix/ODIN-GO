import { describe, expect, it } from "vitest";
import { axisTicks } from "./axisTicks";

describe("round axis values", () => {
  it("encloses the numbers with even steps", () => {
    expect(axisTicks([49, 78, 40])).toEqual([40, 50, 60, 70, 80]);
    expect(axisTicks([97.1, 98.5, 99.1])).toEqual([97, 97.5, 98, 98.5, 99, 99.5]);
    expect(axisTicks([-3, 4])).toEqual([-4, -2, 0, 2, 4]);
  });
  it("copes with one value and none", () => {
    const ticks = axisTicks([5]);
    expect(ticks[0]).toBeLessThan(5);
    expect(ticks[ticks.length - 1]).toBeGreaterThan(5);
    expect(axisTicks([])).toEqual([0, 1]);
  });
});
