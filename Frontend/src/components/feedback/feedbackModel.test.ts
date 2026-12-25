import { describe, expect, it } from "vitest";
import { MAX_IMAGE_BYTES, imageProblem, splitDescription, stageOf } from "./feedbackModel";

describe("feedback", () => {
  it("only says 'seen' once somebody answered", () => {
    expect(stageOf({ status: "open", adminComment: null })).toBe("sent");
    expect(stageOf({ status: "open", adminComment: "Danke" })).toBe("seen");
    expect(stageOf({ status: "in_progress", adminComment: "x" })).toBe("working");
    expect(stageOf({ status: "done", adminComment: "x" })).toBe("done");
  });
  it("separates the technical details from the text", () => {
    expect(splitDescription("Knopf\n\nfehlt\n\nKontext:\n- Route: /odin-go/feedback\n- Zeitpunkt: heute")).toEqual({ text: "Knopf\n\nfehlt", page: "/odin-go/feedback" });
    expect(splitDescription("Nur Text")).toEqual({ text: "Nur Text", page: null });
    expect(splitDescription("A\n\nKontext:\n- Route: -\n- Zeitpunkt: x").page).toBeNull();
  });
  it("checks the picture before it is sent", () => {
    expect(imageProblem({ type: "image/png", size: 5 })).toBeNull();
    expect(imageProblem({ type: "application/pdf", size: 5 })?.de).toContain("PNG");
    expect(imageProblem({ type: "image/png", size: MAX_IMAGE_BYTES + 1 })?.de).toContain("10 MB");
  });
});
