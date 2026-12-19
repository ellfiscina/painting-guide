"use client";

// One project at a time: the photo, its settings, the pipeline result and
// where the user is in the steps. It lives in the (app) layout, so moving
// between screens keeps it and does not re-run the pipeline.
//
// Once the user starts painting, the project is saved on the device
// (IndexedDB) and every later change (step, names, settings) is saved too.
// Nothing leaves the device.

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
import type { Oklab } from "@/lib/pipeline/types";
import {
  cleanName,
  projectName,
  storageMessage,
  type ProjectMeta,
  type ProjectSettings,
} from "@/lib/projects";
import { relocateStep, stepMark, type StepMark, type StepRename } from "@/lib/steps";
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

const DEFAULT_SETTINGS: ProjectSettings = { k: 8, medium: "acrylic", crop: FULL_CROP };
/** Changes on /setup wait this long before the pipeline runs. */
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
  step: number;
  setStep: (index: number) => void;
  /** Names the user gave to steps, by step id, with the step's colour (see applyRenames). */
  stepNames: Record<string, StepRename>;
  renameStep: (id: string, name: string, colour: Oklab) => void;
  /** Swatch picked on /palette. */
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
  const [step, setStep] = useState(0);
  const [stepNames, setStepNames] = useState<Record<string, StepRename>>({});
  const [selected, select] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [saveState, setSaveState] = useState<SaveState>({ kind: "unsaved" });
  /** A short note for the user, such as "steps were rebuilt". */
  const [notice, setNotice] = useState<string | null>(null);
  /** False while a reopened project's place in the steps is being found again. */
  const [placeReady, setPlaceReady] = useState(true);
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
      sketchDetail: settings.sketch ?? DEFAULT_PIPELINE_SETTINGS.sketchDetail, paintSet,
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
  /** Where a reopened project was in its steps, until its steps are ready. */
  const pendingPlace = useRef<{ mark: StepMark; engine: number } | null>(null);
  /** Bumped by every open and clear, so a late save of an old project is dropped. */
  const generation = useRef(0);

  const reset = useCallback(() => {
    generation.current++;
    storedSource.current = null;
    storedCrop.current = null;
    pendingPlace.current = null;
    setNotice(null);
    setPlaceReady(true);
    setStep(0);
    setStepNames({});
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
      const last = lastProject();
      const at = last?.id === id ? last.step : meta.step;
      const place = last?.id === id && last.place !== undefined ? last.place : meta.place;
      pendingPlace.current = place && place.index === at ? { mark: place, engine: meta.engine ?? 0 } : null;
      setPlaceReady(pendingPlace.current === null);
      setStep(at);
      setStepNames(meta.stepNames ?? {});
      setName(meta.name);
      select(null);
      setSaveState({ kind: "saved", id });
      rememberLast({ id, step: at, place });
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
  const renameStep = useCallback(
    (id: string, newName: string, colour: Oklab) =>
      setStepNames((names) => {
        const next = { ...names };
        if (newName.trim()) next[id] = { name: newName.trim(), colour };
        else delete next[id];
        return next;
      }),
    [],
  );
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
      id, name, createdAt: at, updatedAt: at, settings, paintSet, step,
      stepCount: fresh.steps.length, stepNames, thumb: null,
      engine: ENGINE_VERSION, place: stepMark(fresh.steps, fresh.palette, step),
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
  }, [photo, fresh, saveState.kind, settings, paintSet, step, stepNames, name, fail]);

  // Later changes: written shortly after they happen, and at once when the
  // page is hidden or closed, so the last tap on "next" is never lost.
  const stepCount = fresh?.steps.length;
  // The current step's kind and colour, once the steps are ready and any
  // reopened place has been found again.
  const place = useMemo(
    () => (fresh && placeReady ? stepMark(fresh.steps, fresh.palette, step) : undefined),
    [fresh, placeReady, step],
  );
  const pendingWrite = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (savedId) rememberLast({ id: savedId, step, ...(place !== undefined ? { place } : {}) });
  }, [savedId, step, place]);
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
          step,
          stepNames,
          ...(stepCount ? { stepCount } : {}),
          ...(place !== undefined ? { place, engine: ENGINE_VERSION } : {}),
        })
        .catch(fail);
    };
    pendingWrite.current = write;
    const t = setTimeout(write, AUTOSAVE_MS);
    return () => {
      clearTimeout(t);
      if (pendingWrite.current === write) pendingWrite.current = null;
    };
  }, [savedId, name, settings, paintSet, step, stepNames, stepCount, place, fail]);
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

  // A new crop changes the pixels the steps come from: keep those too.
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

  // A reopened project whose steps came out differently (a newer version of
  // the app): go to the step with the colour the user was painting.
  useEffect(() => {
    const pending = pendingPlace.current;
    if (!pending || !fresh) return;
    pendingPlace.current = null;
    const at = relocateStep(fresh.steps, fresh.palette, pending.mark);
    if (at !== pending.mark.index) setStep(at);
    if (at !== pending.mark.index || fresh.steps.length !== pending.mark.count) {
      setNotice(pending.engine !== ENGINE_VERSION
        ? "Paint Guide was updated, so your steps changed a little. You're back on the colour you were painting."
        : "Your steps changed a little. You're back on the colour you were painting.");
    }
    setPlaceReady(true);
  }, [fresh]);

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
    step, setStep, stepNames, renameStep, selected, select, name, rename,
    saveState, save, forgetSaved, dismissSaveError,
  };
  return (
    <ProjectContext.Provider value={value}>
      {children}
      {saveState.kind === "failed"
        ? <Toast message={saveState.message} onClose={dismissSaveError} />
        : notice && <Toast message={notice} onClose={() => setNotice(null)} />}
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
