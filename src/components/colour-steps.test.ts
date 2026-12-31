import { describe, expect, it } from "vitest";
import { afterStep, type ColourStep } from "./colour-steps";

const RANGE = { min: 4, max: 16, step: 2 };
const plus = (fromK: number, fromCount: number): ColourStep => ({ dir: 1, fromK, fromCount, reverting: false });
const minus = (fromK: number, fromCount: number): ColourStep => ({ dir: -1, fromK, fromCount, reverting: false });

describe("colour steps", () => {
  it("stops as soon as the count moves the way of the press", () => {
    expect(afterStep(plus(10, 10), 12, 11, RANGE)).toEqual({ kind: "done" });
    expect(afterStep(minus(12, 11), 10, 10, RANGE)).toEqual({ kind: "done" });
  });

  it("keeps stepping past a k that gives the same or the wrong count", () => {
    // 12 colours at k 12, 11 at k 14: + goes on to k 16 (15 colours).
    expect(afterStep(plus(12, 12), 14, 11, RANGE)).toEqual({ kind: "next", k: 16 });
    expect(afterStep(plus(12, 12), 16, 15, RANGE)).toEqual({ kind: "done" });
    expect(afterStep(minus(16, 15), 14, 15, RANGE)).toEqual({ kind: "next", k: 12 });
  });

  it("goes back to where it started when no k gets there", () => {
    expect(afterStep(plus(14, 13), 16, 12, RANGE)).toEqual({ kind: "revert", k: 14 });
    expect(afterStep(minus(6, 4), 4, 4, RANGE)).toEqual({ kind: "revert", k: 6 });
    expect(afterStep({ ...plus(14, 13), reverting: true }, 14, 13, RANGE)).toEqual({ kind: "done" });
  });
});
