"use client";

import { useEffect, useMemo, useState } from "react";
import { recipeText, shortPaintNames, watercolourSet, type Paint, type PaintSet, type Swatch } from "@/lib/paint";
import { isOpaque, swatchNames, type Medium } from "@/lib/steps";
import type { PipelineResult } from "@/workers/pipeline.protocol";
import { useProject } from "./project";

const INK = "#2A2420";
const MUTED = "#7A6F66";
const LINE = "#E3DACD";
const BG = "#F5F0E8";
const SURFACE = "#FFFDF9";

const MEDIUM_LABEL: Record<Medium, string> = { acrylic: "Acrylic", oil: "Oil", gouache: "Gouache", watercolour: "Watercolour" };

function fontFamily(variable: string, fallback: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(variable).trim();
  return v || fallback;
}

/**
 * The palette as a PNG card: a thumbnail of the colour blocks, then one row
 * per colour with its name, its recipe as dots and in words, and the paints
 * used at the bottom.
 */
export async function drawPaletteCard(result: PipelineResult, set: PaintSet, medium: Medium): Promise<Blob> {
  await document.fonts.ready;
  const heading = fontFamily("--font-fraunces", "Georgia, serif");
  const ui = fontFamily("--font-dm-sans", "system-ui, sans-serif");
  const names = swatchNames(result.palette);
  const short = shortPaintNames(set.paints);
  const paints = new Map(set.paints.map((p) => [p.id, p]));

  const W = 1200;
  const pad = 64;
  const thumbMax = 280;
  const scale = Math.min(thumbMax / result.width, thumbMax / result.height);
  const tw = Math.round(result.width * scale);
  const th = Math.round(result.height * scale);
  const rowH = 116;
  const top = pad + Math.max(th, 150) + 36;
  const H = top + result.palette.length * rowH + 120;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = SURFACE;
  roundRect(ctx, 24, 24, W - 48, H - 48, 36);
  ctx.fill();

  // Header and thumbnail.
  ctx.fillStyle = INK;
  ctx.font = `600 56px ${heading}`;
  ctx.fillText("My palette", pad, pad + 56);
  ctx.fillStyle = MUTED;
  ctx.font = `400 26px ${ui}`;
  ctx.fillText(`${MEDIUM_LABEL[medium]} · ${set.name} · ${result.palette.length} colours`, pad, pad + 104);
  const thumb = document.createElement("canvas");
  thumb.width = result.width;
  thumb.height = result.height;
  thumb.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(result.blocks), result.width, result.height), 0, 0);
  ctx.save();
  roundRect(ctx, W - pad - tw, pad, tw, th, 20);
  ctx.clip();
  ctx.drawImage(thumb, W - pad - tw, pad, tw, th);
  ctx.restore();

  // One row per colour.
  result.palette.forEach((s, i) => {
    const y = top + i * rowH;
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(W - pad, y);
    ctx.stroke();
    dot(ctx, pad + 42, y + rowH / 2, 42, s.hex);
    ctx.fillStyle = INK;
    ctx.font = `600 30px ${ui}`;
    const name = names.get(s.id) ?? "";
    ctx.fillText(name, pad + 112, y + 46);
    const nameEnd = pad + 112 + ctx.measureText(name).width;
    // The words go on the name's line, right-aligned, so a long row of dots
    // below never runs into them; squeezed if they would reach the name.
    ctx.fillStyle = MUTED;
    ctx.font = `400 22px ${ui}`;
    ctx.textAlign = "right";
    const words = s.recipe.quality === "cannot-match" ? "closest mix" : recipeText(s.recipe, short);
    ctx.fillText(words, W - pad, y + 44, Math.max(120, W - pad - nameEnd - 32));
    ctx.textAlign = "left";
    drawRecipe(ctx, s, paints, pad + 112, y + 84);
  });

  // The paints used.
  const fy = H - 72;
  let x = pad;
  ctx.font = `400 22px ${ui}`;
  for (const p of set.paints) {
    const label = short.get(p.id) ?? p.name;
    const w = 24 + 10 + ctx.measureText(label).width + 28;
    if (x + w > W - pad - 160) break;
    dot(ctx, x + 12, fy - 8, 12, p.hex);
    ctx.fillStyle = MUTED;
    ctx.fillText(label, x + 34, fy);
    x += w;
  }
  ctx.fillStyle = MUTED;
  ctx.font = `600 22px ${heading}`;
  ctx.textAlign = "right";
  ctx.fillText("Paint Guide", W - pad, fy);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not draw the palette"))), "image/png"),
  );
}

function drawRecipe(ctx: CanvasRenderingContext2D, s: Swatch, paints: Map<string, Paint>, x0: number, cy: number) {
  let x = x0;
  const r = 13;
  ctx.font = `400 26px sans-serif`;
  s.recipe.parts.forEach((part, i) => {
    const hex = paints.get(part.paintId)?.hex ?? "#FFFFFF";
    if (i > 0) {
      ctx.fillStyle = MUTED;
      ctx.fillText("+", x + 4, cy + 9);
      x += 30;
    }
    if (part.amount < 1) {
      dot(ctx, x + 6, cy, 6, hex);
      x += 18;
    } else {
      for (let k = 0; k < part.amount; k++) {
        dot(ctx, x + r, cy, r, hex);
        x += 2 * r + 4;
      }
    }
  });
  ctx.fillStyle = MUTED;
  ctx.fillText("=", x + 6, cy + 9);
  dot(ctx, x + 50, cy, 18, s.recipe.resultHex || "#FFFFFF");
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, hex: string) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = hex;
  ctx.fill();
  ctx.strokeStyle = "rgba(42,36,32,0.15)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Saves the current palette as a PNG. The card is drawn ahead of time, so a
 * tap can open the share sheet straight away (iPad: "Save Image" puts it in
 * Photos); where sharing files isn't supported it downloads instead.
 */
export function useSavePalette() {
  const { pipeline, sets, settings } = useProject();
  const result = pipeline.fresh ? pipeline.result : null;
  const paintSet = sets.current;
  const set = useMemo(
    () => (isOpaque(settings.medium) ? paintSet : watercolourSet(paintSet)),
    [settings.medium, paintSet],
  );
  const [file, setFile] = useState<{ for: PipelineResult; file: File } | null>(null);

  useEffect(() => {
    if (!result) return;
    let live = true;
    drawPaletteCard(result, set, settings.medium)
      .then((blob) => live && setFile({ for: result, file: new File([blob], "palette.png", { type: "image/png" }) }))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [result, set, settings.medium]);

  const ready = file !== null && file.for === result;
  const save = async () => {
    if (!ready) return;
    const f = file.file;
    if (navigator.canShare?.({ files: [f] })) {
      try {
        await navigator.share({ files: [f], title: "My palette" });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    const url = URL.createObjectURL(f);
    const a = document.createElement("a");
    a.href = url;
    a.download = f.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  return { ready, save };
}
