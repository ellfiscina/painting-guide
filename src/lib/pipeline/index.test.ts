import { describe, expect, it } from "vitest";
import { fitToMaxEdge } from "./index";

describe("fitToMaxEdge", () => {
  it("scales the long edge down to 600 px", () => {
    expect(fitToMaxEdge(1200, 800)).toEqual({ width: 600, height: 400 });
    expect(fitToMaxEdge(800, 1600)).toEqual({ width: 300, height: 600 });
  });

  it("leaves small images unchanged", () => {
    expect(fitToMaxEdge(400, 300)).toEqual({ width: 400, height: 300 });
  });
});
