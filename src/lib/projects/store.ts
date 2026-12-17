// Saved projects in IndexedDB, through Dexie. No React here.

import Dexie, { type Table } from "dexie";
import type { ProjectImages, ProjectMeta, SavedProject, SourcePixels, StoredFile } from "./types";

class ProjectDb extends Dexie {
  projects!: Table<ProjectMeta, string>;
  images!: Table<ProjectImages, string>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({ projects: "id, updatedAt", images: "id" });
  }
}

export type ProjectStore = {
  /** Newest first. */
  list(): Promise<ProjectMeta[]>;
  load(id: string): Promise<SavedProject | null>;
  create(project: SavedProject): Promise<void>;
  /** Changes some fields; updatedAt is set to now. Does nothing if the project is gone. */
  update(id: string, patch: Partial<Omit<ProjectMeta, "id" | "createdAt">>): Promise<void>;
  /**
   * Replaces the pipeline pixels (after a new crop) and the thumbnail, with
   * the settings that go with them, in one write: a crop is never saved
   * without its pixels.
   */
  updateSource(id: string, source: SourcePixels, thumb: StoredFile | null, settings?: ProjectMeta["settings"]): Promise<void>;
  remove(id: string): Promise<void>;
  close(): void;
};

export function openProjectStore(name = "paint-guide", now: () => number = Date.now): ProjectStore {
  const db = new ProjectDb(name);
  return {
    list: () => db.projects.orderBy("updatedAt").reverse().toArray(),
    async load(id) {
      return db.transaction("r", db.projects, db.images, async () => {
        const [meta, images] = await Promise.all([db.projects.get(id), db.images.get(id)]);
        return meta && images ? { meta, images } : null;
      });
    },
    async create({ meta, images }) {
      if (meta.id !== images.id) throw new Error("Project and images need the same id");
      await db.transaction("rw", db.projects, db.images, async () => {
        await db.images.put(images);
        await db.projects.put(meta);
      });
    },
    async update(id, patch) {
      await db.projects.update(id, { ...patch, updatedAt: now() });
    },
    async updateSource(id, source, thumb, settings) {
      await db.transaction("rw", db.projects, db.images, async () => {
        if (!(await db.projects.get(id))) return;
        await db.images.update(id, { source });
        await db.projects.update(id, { thumb, updatedAt: now(), ...(settings ? { settings } : {}) });
      });
    },
    async remove(id) {
      await db.transaction("rw", db.projects, db.images, async () => {
        await db.projects.delete(id);
        await db.images.delete(id);
      });
    },
    close: () => db.close(),
  };
}
