"use client";

// Encodes the images a saved project keeps. Runs on the page, never sent anywhere.

import { loadImage } from "@/lib/pipeline/load";
import { fitToMaxEdge } from "@/lib/pipeline/size";
import type { StoredFile } from "@/lib/projects";

/** Long edge of the photo kept with a saved project. */
export const PHOTO_MAX_EDGE = 1600;
/** Long edge of the thumbnail in the list. */
export const THUMB_MAX_EDGE = 320;

/** The photo, upright and at most 1600 px, as a JPEG. */
export async function encodePhoto(file: Blob): Promise<StoredFile> {
  const image = await loadImage(file, PHOTO_MAX_EDGE);
  return toJpeg(image.data, image.width, image.height, image.width, image.height, 0.9);
}

/** A small JPEG of RGBA pixels (the 600 px pipeline input). */
export function encodeThumb(rgba: ArrayBuffer, width: number, height: number): Promise<StoredFile> {
  const t = fitToMaxEdge(width, height, THUMB_MAX_EDGE);
  return toJpeg(new Uint8ClampedArray(rgba), width, height, t.width, t.height, 0.85);
}

async function toJpeg(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  outWidth: number,
  outHeight: number,
  quality: number,
): Promise<StoredFile> {
  const src = document.createElement("canvas");
  src.width = width;
  src.height = height;
  src.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
  let canvas = src;
  if (outWidth !== width || outHeight !== height) {
    canvas = document.createElement("canvas");
    canvas.width = outWidth;
    canvas.height = outHeight;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(src, 0, 0, outWidth, outHeight);
  }
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode the image"))), "image/jpeg", quality),
  );
  // Free the canvases' memory now (Safari counts canvas memory per tab).
  src.width = src.height = canvas.width = canvas.height = 0;
  return { type: blob.type || "image/jpeg", bytes: await blob.arrayBuffer() };
}

/** A blob for an <img> or the worker. */
export function fileBlob(file: StoredFile): Blob {
  return new Blob([file.bytes], { type: file.type });
}
