// Types for spectral.js 3 (it ships none). Only the parts this app uses.
declare module "spectral.js" {
  export class Color {
    constructor(value: string | number[]);
    /** sRGB bytes, 0-255 (may fall outside the range before gamut mapping). */
    sRGB: number[];
    lRGB: number[];
    /** Spectral reflectance, 38 samples. */
    R: number[];
    XYZ: number[];
    readonly OKLab: number[];
    readonly OKLCh: number[];
    readonly KS: number[];
    readonly luminance: number;
    tintingStrength: number;
    inGamut(options?: { epsilon?: number }): boolean;
    toGamut(options?: { method?: "clip" | "map" }): Color;
    toString(options?: { format?: "hex" | "rgb"; method?: "clip" | "map" }): string;
  }
  export function mix(...colors: [Color, number][]): Color;
  export function palette(a: Color, b: Color, size: number): Color[];
}
