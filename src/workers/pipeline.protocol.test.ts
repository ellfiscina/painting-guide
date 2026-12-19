import { describe, expect, it } from "vitest";
import { detailMinArea } from "./pipeline.protocol";

describe("detailMinArea", () => {
  it("keeps smaller shapes as detail goes up", () => {
    expect(detailMinArea(4)).toBe(0.25);
    expect(detailMinArea(16)).toBe(0.03);
    for (let k = 5; k <= 16; k++) expect(detailMinArea(k)).toBeLessThan(detailMinArea(k - 1));
  });

  it("clamps outside the slider range", () => {
    expect(detailMinArea(2)).toBe(0.25);
    expect(detailMinArea(30)).toBe(0.03);
  });
});
