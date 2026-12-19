import { describe, expect, it } from "vitest";
import { detailMinArea, styleSettings } from "./pipeline.protocol";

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

describe("styleSettings", () => {
  it("gives each style its own smoothing", () => {
    expect(styleSettings("clusters", 8)).toMatchObject({ smoother: "kuwahara", radius: 3, blur: 1 });
    expect(styleSettings("poster", 8)).toMatchObject({ smoother: "kuwahara", radius: 2, blur: 0 });
    expect(styleSettings("regions", 8).smoother).toBe("slic");
  });

  it("keeps smaller poster blocks and smaller regions as detail goes up", () => {
    expect(styleSettings("poster", 10).minAreaPercent).toBeLessThan(styleSettings("clusters", 10).minAreaPercent);
    expect(styleSettings("regions", 16).slicSize).toBeLessThan(styleSettings("regions", 4).slicSize);
    expect(styleSettings("regions", 4).slicSize).toBe(14);
    expect(styleSettings("regions", 16).slicSize).toBe(8);
  });
});
