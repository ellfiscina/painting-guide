"use client";

// One project at a time: the photo, its settings, the pipeline result and
// where the user is in the steps. It lives in the (app) layout, so moving
// between screens keeps it and does not re-run the pipeline.

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { FULL_CROP, type Crop } from "@/lib/pipeline/size";
import type { Oklab } from "@/lib/pipeline/types";
import type { Medium, StepRename } from "@/lib/steps";
import { DEFAULT_PIPELINE_SETTINGS, type PipelineSettings } from "@/workers/pipeline.protocol";
import { usePaintSets, type PaintSets } from "./paints";
import { usePipeline, type Photo } from "./use-pipeline";

/** What the user chooses on /setup. */
export type ProjectSettings = { k: number; medium: Medium; crop: Crop };

const DEFAULT_SETTINGS: ProjectSettings = { k: 8, medium: "acrylic", crop: FULL_CROP };
/** Changes on /setup wait this long before the pipeline runs. */
const DEBOUNCE_MS = 300;

type Project = {
  photo: Photo | null;
  /** Object URL of the photo, for <img>. */
  photoUrl: string | null;
  openPhoto: (file: Blob, name: string, key: string) => void;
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
};

const ProjectContext = createContext<Project | null>(null);

export function ProjectProvider({ children }: { children: ReactNode }) {
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [settings, setAll] = useState<ProjectSettings>(DEFAULT_SETTINGS);
  const [step, setStep] = useState(0);
  const [stepNames, setStepNames] = useState<Record<string, StepRename>>({});
  const [selected, select] = useState<string | null>(null);
  const sets = usePaintSets();
  const paintSet = sets.current;

  const pipelineSettings: PipelineSettings = useMemo(
    () => ({ ...DEFAULT_PIPELINE_SETTINGS, ...settings, paintSet }),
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

  const openPhoto = useCallback((file: Blob, name: string, key: string) => {
    setPhoto({ key, file, name });
    setAll((s) => ({ ...s, crop: FULL_CROP }));
    setStep(0);
    setStepNames({});
    select(null);
  }, []);

  const clear = useCallback(() => {
    setPhoto(null);
    setPhotoUrl(null);
    setStep(0);
    setStepNames({});
    select(null);
  }, []);

  const setSettings = useCallback((patch: Partial<ProjectSettings>) => setAll((s) => ({ ...s, ...patch })), []);
  const renameStep = useCallback(
    (id: string, name: string, colour: Oklab) =>
      setStepNames((names) => {
        const next = { ...names };
        if (name.trim()) next[id] = { name: name.trim(), colour };
        else delete next[id];
        return next;
      }),
    [],
  );

  const value: Project = {
    photo, photoUrl, openPhoto, clear, settings, setSettings, sets, pipeline,
    step, setStep, stepNames, renameStep, selected, select,
  };
  return <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>;
}

export function useProject(): Project {
  const project = useContext(ProjectContext);
  if (!project) throw new Error("useProject needs a ProjectProvider");
  return project;
}

/**
 * The project, for screens that need a photo. Without one (a reload loses
 * it until projects are saved) the user is sent back to the start.
 */
export function useProjectWithPhoto(): Project & { photo: Photo } | null {
  const project = useProject();
  const router = useRouter();
  const missing = !project.photo;
  useEffect(() => {
    if (missing) router.replace("/");
  }, [missing, router]);
  return project.photo ? (project as Project & { photo: Photo }) : null;
}
