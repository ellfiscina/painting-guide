"use client";

// The device's saved projects, for the start screen's list.

import { useCallback, useEffect, useState } from "react";
import {
  openProjectStore,
  projectFileName,
  projectFromFile,
  projectToFile,
  storageMessage,
  type ProjectMeta,
  type ProjectStore,
} from "@/lib/projects";
import { shareOrDownload } from "./share-file";
import type { StepMark } from "@/lib/steps";

let store: ProjectStore | null = null;

/** The one project store of the page, opened on first use. */
export function projectStore(): ProjectStore {
  store ??= openProjectStore();
  return store;
}

/**
 * Remembers the project that is open and its step, so a reload can bring it
 * back. Written at once and synchronously, because IndexedDB writes made
 * while a tab closes can be lost; IndexedDB stays the full record.
 */
const LAST_KEY = "paint-guide:last-project";

export type LastProject = { id: string; step: number; place?: StepMark | null };

export function rememberLast(last: LastProject | null) {
  try {
    if (last) localStorage.setItem(LAST_KEY, JSON.stringify(last));
    else localStorage.removeItem(LAST_KEY);
  } catch {
    // Private mode: nothing to remember.
  }
}

export function lastProject(): LastProject | null {
  try {
    const v = JSON.parse(localStorage.getItem(LAST_KEY) ?? "null");
    return v && typeof v.id === "string" && Number.isInteger(v.step)
      ? { id: v.id, step: v.step, place: v.place && typeof v.place === "object" ? (v.place as StepMark) : null }
      : null;
  } catch {
    return null;
  }
}

/** Saved projects, newest first; null while loading. */
export function useSavedProjects() {
  const [projects, setProjects] = useState<ProjectMeta[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (typeof indexedDB === "undefined") {
      setProjects([]);
      return;
    }
    try {
      const last = lastProject();
      const list = await projectStore().list();
      setProjects(list.map((p) => (p.id === last?.id ? { ...p, step: last.step } : p)));
    } catch {
      // A browser that can't store shows no list; saving says why.
      setProjects([]);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads IndexedDB once on mount
    void refresh();
  }, [refresh]);

  const remove = useCallback(
    async (id: string) => {
      setProjects((list) => list?.filter((p) => p.id !== id) ?? null);
      try {
        await projectStore().remove(id);
        if (lastProject()?.id === id) rememberLast(null);
      } catch (err) {
        setError(storageMessage(err));
        void refresh();
      }
    },
    [refresh],
  );

  /** Gives the user the painting as a file, to keep outside the browser. */
  const download = useCallback(async (id: string) => {
    setError(null);
    try {
      const project = await projectStore().load(id);
      if (!project) throw new Error("gone");
      const last = lastProject();
      if (last?.id === id) project.meta = { ...project.meta, step: last.step };
      const file = new File([projectToFile(project, Date.now())], projectFileName(project.meta.name), {
        type: "application/octet-stream",
      });
      await shareOrDownload(file, project.meta.name);
    } catch {
      setError("Couldn't make a file of that painting.");
    }
  }, []);

  /** Adds a painting from a file made by `download`. */
  const open = useCallback(async (file: File) => {
    setError(null);
    const project = projectFromFile(await file.text(), crypto.randomUUID());
    if (!project) {
      setError("That isn't a Paint Guide painting file.");
      return;
    }
    try {
      await projectStore().create(project);
      await refresh();
    } catch (err) {
      setError(storageMessage(err));
    }
  }, [refresh]);

  return { projects, remove, download, open, error };
}
