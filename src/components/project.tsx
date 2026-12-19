"use client";

// One project at a time: the photo, its settings and the pipeline result.
// It lives in the (app) layout, so moving between screens keeps it and does
// not re-run the pipeline.
//
// Once the studio opens, the project is saved on the device (IndexedDB) and
// every later change (name, settings, paints) is saved too. Nothing leaves
// the device.

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { FULL_CROP } from "@/lib/pipeline/size";
import {
  cleanName,
  projectName,
  storageMessage,
  type ProjectMeta,
  type ProjectSettings,
} from "@/lib/projects";
import type { Crop } from "@/lib/pipeline/size";
import {
  DEFAULT_PIPELINE_SETTINGS,
  ENGINE_VERSION,
  styleSettings,
  imageCacheKey,
  type PipelineSettings,
} from "@/workers/pipeline.protocol";
import { encodePhoto, encodeThumb, fileBlob } from "./image-files";
import { usePaintSets, type PaintSets } from "./paints";
import { Toast } from "./ui";
import { lastProject, projectStore, rememberLast } from "./saved-projects";
import { usePipeline, type Photo } from "./use-pipeline";

export type { ProjectSettings };

const DEFAULT_SETTINGS: ProjectSettings = { k: 10, medium: "acrylic", crop: FULL_CROP };
/** Changes in the studio wait this long before the pipeline runs. */
const DEBOUNCE_MS = 300;
/** Changes are written to the device this long after the last one. */
const AUTOSAVE_MS = 150;

/** Where the open project stands on the device. */
export type SaveState =
  | { kind: "unsaved" }
  | { kind: "saving" }
  | { kind: "saved"; id: string }
  | { kind: "failed"; message: string }
  /** The user closed the failure message: no more automatic tries this time. */
  | { kind: "dismissed" };

type Project = {
  photo: Photo | null;
  /** Object URL of the photo, for <img>. */
  photoUrl: string | null;
  openPhoto: (file: Blob, name: string, key: string) => void;
  /** Opens a saved project; false if it is gone or can't be read. */
  openSaved: (id: string) => Promise<boolean>;
  /** True while a saved project is being read (on a reload). */
  restoring: boolean;
  clear: () => void;
  settings: ProjectSettings;
  setSettings: (patch: Partial<ProjectSettings>) => void;
  sets: PaintSets;
  pipeline: ReturnType<typeof usePipeline>;
  /** Colour picked in the studio. */
  selected: string | null;
  select: (id: string | null) => void;
  /** The project's name in the "My paintings" list. */
  name: string;
  rename: (name: string) => void;
  saveState: SaveState;
  /** Saves the project on the device (once the pipeline has a result); later changes save themselves. */
  save: () => void;
  /** The saved project was deleted from the list: stop saving to it. */
  forgetSaved: (id: string) => void;
  dismissSaveError: () => void;
};

const ProjectContext = createContext<Project | null>(null);

export function ProjectProvider({ children }: { children: ReactNode }) {
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [settings, setAll] = useState<ProjectSettings>(DEFAULT_SETTINGS);
  const [selected, select] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [saveState, setSaveState] = useState<SaveState>({ kind: "unsaved" });
  // A reload on a project screen brings back the project that was open.
  // Set from the first render, so screens wait instead of sending the user away.
  const [restoring, setRestoring] = useState(
    () => typeof window !== "undefined" && window.location.pathname !== "/" && lastProject() !== null,
  );
  const sets = usePaintSets();
  const paintSet = sets.current;

  const pipelineSettings: PipelineSettings = useMemo(
    () => ({
      ...DEFAULT_PIPELINE_SETTINGS, ...styleSettings(settings.style ?? "clusters", settings.k), ...settings,
      // The Studio has one sketch, the detailed one; a saved "shapes" choice is ignored.
      sketchDetail: "detailed", paintSet,
    }),
    [settings, paintSet],
  );
  const pipeline = usePipeline(photo, pipelineSettings, DEBOUNCE_MS);

  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo.file);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the URL must be revoked with the photo
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const savedId = saveState.kind === "saved" ? saveState.id : null;
  /** Crop key of the pixels stored with the saved project. */
  const storedSource = useRef<string | null>(null);
  /** The crop stored with those pixels: the only crop autosave writes. */
  const storedCrop = useRef<Crop | null>(null);
  /** Bumped by every open and clear, so a late save of an old project is dropped. */
  const generation = useRef(0);

  const reset = useCallback(() => {
    generation.current++;
    storedSource.current = null;
    storedCrop.current = null;
    select(null);
    setSaveState({ kind: "unsaved" });
    rememberLast(null);
  }, []);

  const openPhoto = useCallback((file: Blob, fileName: string, key: string) => {
    reset();
    setPhoto({ key, file, name: fileName });
    setName(projectName(fileName, new Date()));
    setAll((s) => ({ ...s, crop: FULL_CROP }));
    sets.forget();
  }, [reset, sets]);

  const clear = useCallback(() => {
    reset();
    setPhoto(null);
    setPhotoUrl(null);
    setName("");
  }, [reset]);

  const openSaved = useCallback(async (id: string) => {
    const gen = ++generation.current;
    try {
      const saved = await projectStore().load(id);
      if (!saved || gen !== generation.current) return false;
      const { meta, images } = saved;
      storedSource.current = images.source ? imageCacheKey(`saved:${id}`, images.source.crop) : null;
      storedCrop.current = meta.settings.crop;
      setPhoto({
        key: `saved:${id}`,
        file: fileBlob(images.photo),
        name: meta.name,
        ...(images.source ? { pixels: images.source } : {}),
      });
      setAll({ ...DEFAULT_SETTINGS, ...meta.settings });
      sets.restore(meta.paintSet);
      setName(meta.name);
      select(null);
      setSaveState({ kind: "saved", id });
      rememberLast({ id, step: 0 });
      // Opening counts as using it: it moves to the top of the list.
      void projectStore().update(id, {}).catch(() => {});
      return true;
    } catch {
      return false;
    }
  }, [sets]);

  const tried = useRef(false);
  useEffect(() => {
    if (!restoring || tried.current) return;
    tried.current = true;
    const id = lastProject()?.id;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the device's storage once, on load
    void (id ? openSaved(id) : Promise.resolve(false)).then((ok) => {
      if (!ok) rememberLast(null);
      setRestoring(false);
    });
  }, [restoring, openSaved]);

  const setSettings = useCallback((patch: Partial<ProjectSettings>) => setAll((s) => ({ ...s, ...patch })), []);
  const rename = useCallback((n: string) => {
    const clean = cleanName(n);
    if (clean) setName(clean);
  }, []);

  const fail = useCallback((err: unknown) => {
    setSaveState({ kind: "failed", message: storageMessage(err) });
  }, []);

  // The first save: photo, pixels, thumbnail and state.
  const fresh = pipeline.fresh ? pipeline.result : null;
  const save = useCallback(() => {
    if (!photo || !fresh || saveState.kind === "saving" || saveState.kind === "saved") return;
    if (typeof indexedDB === "undefined") {
      fail({ name: "MissingAPIError" });
      return;
    }
    const gen = generation.current;
    const id = crypto.randomUUID();
    const at = Date.now();
    const source = { width: fresh.width, height: fresh.height, crop: settings.crop, data: fresh.original.slice(0) };
    const meta: ProjectMeta = {
      id, name, createdAt: at, updatedAt: at, settings, paintSet,
      // Steps are gone from the app; these stay for older copies of it.
      step: 0, stepCount: 0, stepNames: {}, place: null,
      thumb: null, engine: ENGINE_VERSION,
    };
    setSaveState({ kind: "saving" });
    void (async () => {
      try {
        const [photoFile, thumb] = await Promise.all([
          encodePhoto(photo.file),
          encodeThumb(source.data, source.width, source.height),
        ]);
        if (gen !== generation.current) return;
        await projectStore().create({ meta: { ...meta, thumb }, images: { id, photo: photoFile, source } });
        if (gen !== generation.current) return;
        storedSource.current = imageCacheKey(photo.key, settings.crop);
        storedCrop.current = settings.crop;
        setSaveState({ kind: "saved", id });
        // Ask the browser not to clear saved paintings when space runs low
        // (Safari also keeps them for good once the app is on the home screen).
        void navigator.storage?.persist?.().catch(() => {});
      } catch (err) {
        if (gen === generation.current) fail(err);
      }
    })();
  }, [photo, fresh, saveState.kind, settings, paintSet, name, fail]);

  // Later changes: written shortly after they happen, and at once when the
  // page is hidden or closed, so the last change is never lost.
  const pendingWrite = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (savedId) rememberLast({ id: savedId, step: 0 });
  }, [savedId]);
  useEffect(() => {
    if (!savedId) return;
    const write = () => {
      pendingWrite.current = null;
      projectStore()
        .update(savedId, {
          name,
          // A new crop is written only with its pixels (below).
          settings: { ...settings, crop: storedCrop.current ?? settings.crop },
          paintSet,
        })
        .catch(fail);
    };
    pendingWrite.current = write;
    const t = setTimeout(write, AUTOSAVE_MS);
    return () => {
      clearTimeout(t);
      if (pendingWrite.current === write) pendingWrite.current = null;
    };
  }, [savedId, name, settings, paintSet, fail]);
  useEffect(() => {
    const flush = () => pendingWrite.current?.();
    const onHide = () => document.visibilityState === "hidden" && flush();
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, []);

  // A new crop changes the pixels everything comes from: keep those too.
  useEffect(() => {
    if (!savedId || !fresh || !photo) return;
    const key = imageCacheKey(photo.key, settings.crop);
    if (storedSource.current === key) return;
    storedSource.current = key;
    const source = { width: fresh.width, height: fresh.height, crop: settings.crop, data: fresh.original.slice(0) };
    void encodeThumb(source.data, source.width, source.height)
      .then((thumb) => projectStore().updateSource(savedId, source, thumb, settings))
      .then(() => {
        storedCrop.current = settings.crop;
      })
      .catch(fail);
  }, [savedId, fresh, photo, settings, fail]);

  const forgetSaved = useCallback((id: string) => {
    if (savedId !== id) return;
    storedSource.current = null;
    setSaveState({ kind: "unsaved" });
    rememberLast(null);
  }, [savedId]);

  const dismissSaveError = useCallback(
    () => setSaveState((s) => (s.kind === "failed" ? { kind: "dismissed" } : s)),
    [],
  );

  const value: Project = {
    photo, photoUrl, openPhoto, openSaved, restoring, clear, settings, setSettings, sets, pipeline,
    selected, select, name, rename,
    saveState, save, forgetSaved, dismissSaveError,
  };
  return (
    <ProjectContext.Provider value={value}>
      {children}
      {saveState.kind === "failed" && <Toast message={saveState.message} onClose={dismissSaveError} />}
    </ProjectContext.Provider>
  );
}

export function useProject(): Project {
  const project = useContext(ProjectContext);
  if (!project) throw new Error("useProject needs a ProjectProvider");
  return project;
}

/**
 * The project, for screens that need a photo. Without one, the user is sent
 * back to the start (after a reload, once the saved project has been tried).
 */
export function useProjectWithPhoto(): Project & { photo: Photo } | null {
  const project = useProject();
  const router = useRouter();
  const missing = !project.photo && !project.restoring;
  useEffect(() => {
    if (missing) router.replace("/");
  }, [missing, router]);
  return project.photo ? (project as Project & { photo: Photo }) : null;
}
