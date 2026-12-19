// Projects saved on the device (IndexedDB). Plain data: no Blobs, because
// Safari has lost Blobs stored in IndexedDB before; bytes are kept as
// ArrayBuffers with their type.

import type { PaintSet } from "@/lib/paint";
import type { Crop } from "@/lib/pipeline/size";
import type { BlockStyle } from "@/lib/pipeline/types";
import type { SketchDetail } from "@/lib/pipeline/drawing";
import type { Medium, StepMark, StepRename } from "@/lib/steps";

/**
 * What the user chooses on /setup (and the sketch detail on /paint).
 * `style` and `sketch` are missing in projects saved before they existed:
 * those are clusters and the detailed sketch.
 */
export type ProjectSettings = { k: number; medium: Medium; crop: Crop; style?: BlockStyle; sketch?: SketchDetail };

/** An encoded image, such as a JPEG. */
export type StoredFile = { type: string; bytes: ArrayBuffer };

/**
 * The pixels the pipeline ran on: the photo cropped and scaled to 600 px.
 * Kept so a reopened project gives exactly the same blocks and steps.
 * Decoding and scaling a photo differ between browsers and between the
 * original file and the saved JPEG; the rest of the pipeline is pure and
 * seeded, so the same pixels always give the same result.
 */
export type SourcePixels = { width: number; height: number; crop: Crop; data: ArrayBuffer };

/** A saved project, without its big images: enough for the list. */
export type ProjectMeta = {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  settings: ProjectSettings;
  /** A copy of the paints the project uses, so editing the custom set later doesn't change it. */
  paintSet: PaintSet;
  /** Current step index (0 is the sketch). */
  step: number;
  /** Number of steps when last saved, for "step x of y" in the list. */
  stepCount: number;
  stepNames: Record<string, StepRename>;
  /** Small JPEG of the photo for the list. */
  thumb: StoredFile | null;
  /**
   * Version of the code that built the steps (ENGINE_VERSION when saved).
   * When it differs, the steps may have been rebuilt differently.
   */
  engine: number;
  /** The current step's kind and colour, to find the same step after a rebuild. */
  place: StepMark | null;
};

/** The project's images, kept apart so the list doesn't read them. */
export type ProjectImages = {
  id: string;
  /** The photo, upright, long edge at most 1600 px. Used again if the crop changes. */
  photo: StoredFile;
  source: SourcePixels | null;
};

export type SavedProject = { meta: ProjectMeta; images: ProjectImages };
