import { describe, expect, it } from "vitest";
import { smoothOpen, traceBorders } from "./borders";
import { connectedComponents } from "./regions";
import { labelsFrom } from "./testUtils";

const regionsOf = (rows: string[]) => {
  const map = labelsFrom(rows);
  return { ...map, ids: connectedComponents(map).ids };
};

describe("traceBorders", () => {
  it("draws a straight border between two halves once, not on the frame", () => {
    const m = regionsOf(Array.from({ length: 6 }, () => "000111"));
    const { lines } = traceBorders(m.ids, m.width, m.height, { tolerance: 0, smoothing: 0 });
    expect(lines).toHaveLength(1);
    expect(lines[0][0]).toEqual({ x: 3, y: 0 });
    expect(lines[0][lines[0].length - 1]).toEqual({ x: 3, y: 6 });
  });

  it("traces an island as one closed loop", () => {
    const m = regionsOf(["0000", "0110", "0110", "0000"]);
    const { lines } = traceBorders(m.ids, m.width, m.height, { tolerance: 0, smoothing: 0 });
    expect(lines).toHaveLength(1);
    const l = lines[0];
    expect(l[0]).toEqual(l[l.length - 1]);
    expect(l).toHaveLength(5); // the 4 corners of the 2x2 square, closed
  });

  it("splits borders at a junction of three regions", () => {
    const m = regionsOf(["001", "001", "221"]);
    const { lines } = traceBorders(m.ids, m.width, m.height, { tolerance: 0, smoothing: 0 });
    expect(lines).toHaveLength(3);
    for (const l of lines) expect(l).toContainEqual({ x: 2, y: 2 });
  });

  it("returns no lines for a single region", () => {
    const m = regionsOf(["00", "00"]);
    expect(traceBorders(m.ids, 2, 2).lines).toHaveLength(0);
  });
});

describe("smoothOpen", () => {
  it("keeps the end points of an open line", () => {
    const out = smoothOpen([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }], 2);
    expect(out[0]).toEqual({ x: 0, y: 0 });
    expect(out[out.length - 1]).toEqual({ x: 4, y: 4 });
  });
});
