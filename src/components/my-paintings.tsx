"use client";

// "My paintings" on the start screen: projects saved on this device.

import { useEffect, useState } from "react";
import type { ProjectMeta } from "@/lib/projects";
import { fileBlob } from "./image-files";
import { Close } from "./ui";

export function MyPaintings({ projects, onOpen, onDelete, opening }: {
  projects: ProjectMeta[];
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  /** Id of the project being opened. */
  opening: string | null;
}) {
  return (
    <section className="flex w-full flex-col gap-3" aria-label="My paintings">
      <h2 className="text-[22px]">My paintings</h2>
      <ul className="-mx-1 flex gap-4 overflow-x-auto px-1 pb-2 pt-1">
        {projects.map((p) => (
          <Card key={p.id} project={p} onOpen={() => onOpen(p.id)} onDelete={() => onDelete(p.id)}
            opening={opening === p.id} disabled={opening !== null} />
        ))}
      </ul>
    </section>
  );
}

function Card({ project, onOpen, onDelete, opening, disabled }: {
  project: ProjectMeta; onOpen: () => void; onDelete: () => void; opening: boolean; disabled: boolean;
}) {
  const thumb = useObjectUrl(project.thumb ? fileBlob(project.thumb) : null, project.thumb?.bytes);
  const [confirm, setConfirm] = useState(false);
  // A second tap deletes; the question goes away on its own.
  useEffect(() => {
    if (!confirm) return;
    const t = setTimeout(() => setConfirm(false), 4000);
    return () => clearTimeout(t);
  }, [confirm]);
  const of = Math.max(project.stepCount, 1);
  const at = Math.min(project.step + 1, of);

  return (
    <li className="relative w-[176px] shrink-0">
      <button type="button" onClick={onOpen} disabled={disabled}
        aria-label={`${project.name}, step ${at} of ${of}`}
        className={`flex w-full flex-col gap-2 rounded-2xl border-2 bg-surface p-2 text-left transition-colors hover:border-accent ${
          opening ? "border-accent" : "border-line"}`}>
        <span className="relative block h-[96px] w-full overflow-hidden rounded-xl bg-accent-soft">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {thumb && <img src={thumb} alt="" className="h-full w-full object-cover" />}
          {opening && (
            <span className="absolute inset-0 flex items-center justify-center bg-ink/30">
              <span className="h-7 w-7 animate-spin rounded-full border-2 border-surface/50 border-t-surface" />
            </span>
          )}
        </span>
        <span className="flex flex-col px-1 pb-1">
          <span className="truncate text-[15px] font-semibold">{project.name}</span>
          <span className="flex items-center gap-2 text-[13px] text-muted">
            <span className="h-1 w-12 overflow-hidden rounded-full bg-line" aria-hidden>
              <span className="block h-full rounded-full bg-accent" style={{ width: `${(at / of) * 100}%` }} />
            </span>
            Step {at} of {of}
          </span>
        </span>
      </button>
      {confirm ? (
        <button type="button" onClick={onDelete}
          className="absolute right-1 top-1 flex h-12 items-center rounded-full bg-accent px-4 text-[14px] font-semibold text-surface shadow">
          Delete
        </button>
      ) : (
        <button type="button" onClick={() => setConfirm(true)} aria-label={`Delete ${project.name}`} disabled={disabled}
          className="absolute right-1 top-1 flex h-12 w-12 items-center justify-center">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-surface/90 text-ink shadow"><Close /></span>
        </button>
      )}
    </li>
  );
}

/** An object URL for a blob, revoked when it changes or the component goes. */
function useObjectUrl(blob: Blob | null, identity: unknown): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) return;
    const u = URL.createObjectURL(blob);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the URL must be revoked with the blob
    setUrl(u);
    return () => URL.revokeObjectURL(u);
    // The blob is rebuilt every render; its bytes say whether it changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identity]);
  return url;
}
