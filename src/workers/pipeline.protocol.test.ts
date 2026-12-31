import { describe, expect, it } from "vitest";
import { STUDIO_TONES, styleSettings } from "./pipeline.protocol";

describe("styleSettings", () => {
  it("gives each style its own smoothing", () => {
    expect(styleSettings("clusters", 8)).toMatchObject({ smoother: "kuwahara", radius: 1, blur: 0 });
    expect(styleSettings("poster", 8)).toMatchObject({ smoother: "kuwahara", radius: 3, blur: 1 });
    expect(styleSettings("regions", 8).smoother).toBe("slic");
  });

  it("paints every style in many tones and groups them into the chosen mixes", () => {
    for (const style of ["clusters", "poster", "regions"] as const) {
      expect(styleSettings(style, 6)).toMatchObject({ k: STUDIO_TONES, mixes: 6 });
    }
  });
});
