// A saved painting as one file the user can keep (Files, a computer, a
// backup) and open again. Safari can clear a website's storage, so this is
// the way to keep a painting for good. JSON with the bytes in base64.

import { parsePaintSet } from "@/lib/paint/paints";
import { clampCrop, type Crop } from "@/lib/pipeline/size";
import { BLOCK_STYLES, type BlockStyle, type Oklab } from "@/lib/pipeline/types";
import { SKETCH_DETAILS, type SketchDetail } from "@/lib/pipeline/drawing";
import { MEDIA, type StepMark, type StepRename } from "@/lib/steps";
import type { ProjectMeta, SavedProject, StoredFile } from "./types";

export const FILE_EXTENSION = ".paintguide";
const APP = "paint-guide";
const FORMAT = 1;

export function projectToFile(project: SavedProject, exportedAt: number): string {
  const { meta, images } = project;
  return JSON.stringify({
    app: APP,
    format: FORMAT,
    exportedAt,
    meta: { ...meta, thumb: meta.thumb && fileToJson(meta.thumb) },
    images: {
      photo: fileToJson(images.photo),
      source: images.source && { ...images.source, data: toBase64(images.source.data) },
    },
  });
}

/** Reads a painting file; the project gets `id` (a new one, so it never replaces another). Null if the file isn't one. */
export function projectFromFile(text: string, id: string): SavedProject | null {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(v) || v.app !== APP || v.format !== FORMAT || !isObject(v.meta) || !isObject(v.images)) return null;
  const m = v.meta;
  const s = m.settings;
  const paintSet = parsePaintSet(m.paintSet);
  const photo = jsonToFile(v.images.photo);
  if (
    !paintSet || !photo || !isObject(s) || typeof s.k !== "number" || !(MEDIA as readonly unknown[]).includes(s.medium) ||
    !isCrop(s.crop) || typeof m.name !== "string" || !Number.isInteger(m.step) || !Number.isInteger(m.stepCount)
  ) {
    return null;
  }
  const src = v.images.source;
  let source = null;
  if (isObject(src)) {
    const data = typeof src.data === "string" ? fromBase64(src.data) : null;
    if (!data || !Number.isInteger(src.width) || !Number.isInteger(src.height) || !isCrop(src.crop) ||
      data.byteLength !== (src.width as number) * (src.height as number) * 4) return null;
    source = { width: src.width as number, height: src.height as number, crop: clampCrop(src.crop), data };
  }
  const now = typeof v.exportedAt === "number" ? v.exportedAt : 0;
  const meta: ProjectMeta = {
    id,
    name: m.name.slice(0, 60) || "Painting",
    createdAt: typeof m.createdAt === "number" ? m.createdAt : now,
    updatedAt: typeof m.updatedAt === "number" ? m.updatedAt : now,
    settings: {
      k: s.k, medium: s.medium as ProjectMeta["settings"]["medium"], crop: clampCrop(s.crop),
      ...((BLOCK_STYLES as readonly unknown[]).includes(s.style) ? { style: s.style as BlockStyle } : {}),
      ...((SKETCH_DETAILS as readonly unknown[]).includes(s.sketch) ? { sketch: s.sketch as SketchDetail } : {}),
    },
    paintSet,
    step: Math.max(0, m.step as number),
    stepCount: Math.max(1, m.stepCount as number),
    stepNames: parseNames(m.stepNames),
    thumb: jsonToFile(m.thumb),
    engine: typeof m.engine === "number" ? m.engine : 0,
    place: parsePlace(m.place),
  };
  return { meta, images: { id, photo, source } };
}

/** A file name for a painting: its name, made safe. */
export function projectFileName(name: string): string {
  const base = name.replace(/[^\p{L}\p{N} _-]+/gu, "").trim().replace(/\s+/g, " ") || "Painting";
  return base + FILE_EXTENSION;
}

function parsePlace(v: unknown): StepMark | null {
  if (!isObject(v) || !Number.isInteger(v.index) || !Number.isInteger(v.count)) return null;
  if (!["sketch", "paint", "reserve"].includes(v.kind as string)) return null;
  return {
    index: v.index as number,
    count: v.count as number,
    kind: v.kind as StepMark["kind"],
    colour: isOklab(v.colour) ? v.colour : null,
  };
}

function parseNames(v: unknown): Record<string, StepRename> {
  const out: Record<string, StepRename> = {};
  if (!isObject(v)) return out;
  for (const [id, r] of Object.entries(v)) {
    if (isObject(r) && typeof r.name === "string" && isOklab(r.colour)) out[id] = { name: r.name.slice(0, 40), colour: r.colour };
  }
  return out;
}

function fileToJson(f: StoredFile) {
  return { type: f.type, bytes: toBase64(f.bytes) };
}

function jsonToFile(v: unknown): StoredFile | null {
  if (!isObject(v) || typeof v.type !== "string" || !/^image\//.test(v.type) || typeof v.bytes !== "string") return null;
  const bytes = fromBase64(v.bytes);
  return bytes ? { type: v.type, bytes } : null;
}

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function fromBase64(s: string): ArrayBuffer | null {
  try {
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out.buffer;
  } catch {
    return null;
  }
}

function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function isCrop(v: unknown): v is Crop {
  return isObject(v) && ["x", "y", "w", "h"].every((k) => typeof v[k] === "number" && Number.isFinite(v[k]));
}

function isOklab(v: unknown): v is Oklab {
  return isObject(v) && ["l", "a", "b"].every((k) => typeof v[k] === "number" && Number.isFinite(v[k]));
}
