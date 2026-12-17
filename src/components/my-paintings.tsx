"use client";

// "My paintings" on the start screen: projects saved on this device.

import { useEffect, useRef, useState } from "react";
import type { ProjectMeta } from "@/lib/projects";
import { fileBlob } from "./image-files";
import { Close } from "./ui";

export function MyPaintings({ projects, onOpen, onDelete, onDownload, onOpenFile, opening }: {
  projects: ProjectMeta[];
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  /** Saves the painting as a file, to keep outside the browser. */
  onDownload: (id: string) => void;
  /** Adds a painting from such a file. */
  onOpenFile: (file: File) => void;
  /** Id of the project being opened. */
  opening: string | null;
}) {
  const input = useRef<HTMLInputElement>(null);
  const openFile = (
    <>
      <button type="button" onClick={() => input.current?.click()}
        className="min-h-12 px-1 text-[15px] font-semibold text-accent">Open a painting file</button>
      {/* No accept filter: iPad can't pick a file whose type it doesn't know. */}
      <input ref={input} type="file" className="sr-only" tabIndex={-1} onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (f) onOpenFile(f);
      }} />
    </>
  );
  // Nothing saved yet: only the way to bring a painting back from a file.
  if (projects.length === 0) return <div className="-mt-3">{openFile}</div>;
  return (
    <section className="flex w-full flex-col gap-3" aria-label="My paintings">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-[22px]">My paintings</h2>
        {openFile}
      </div>
      <HomeScreenTip />
      <ul className="-mx-1 flex gap-4 overflow-x-auto px-1 pb-2 pt-1">
        {projects.map((p) => (
          <Card key={p.id} project={p} onOpen={() => onOpen(p.id)} onDelete={() => onDelete(p.id)}
            onDownload={() => onDownload(p.id)} opening={opening === p.id} disabled={opening !== null} />
        ))}
      </ul>
    </section>
  );
}

const TIP_KEY = "paint-guide:home-screen-tip";

/**
 * In Safari on iPad and iPhone, outside the home-screen app: Safari can
 * clear a website's saved paintings after 7 days without a visit, but never
 * the home-screen app's. Says so once, until closed.
 */
export function HomeScreenTip() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const standalone = (navigator as Navigator & { standalone?: boolean }).standalone;
    let closed = false;
    try {
      closed = localStorage.getItem(TIP_KEY) === "closed";
    } catch {
      // Private mode.
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser facts are known only after hydration
    setShow(standalone === false && !closed);
  }, []);
  if (!show) return null;
  const close = () => {
    setShow(false);
    try {
      localStorage.setItem(TIP_KEY, "closed");
    } catch {
      // Private mode.
    }
  };
  return (
    <div className="flex items-center gap-4 rounded-2xl bg-accent-soft py-2 pl-5 pr-2 text-[15px] phone:gap-3 phone:pl-4 phone:text-[14px]">
      <ShareIcon />
      <p className="flex-1">
        <span className="font-semibold">Keep your paintings safe:</span> tap Share, then <span className="font-semibold">Add to Home Screen</span>.
        Safari can clear them after a week away.
      </p>
      <button type="button" onClick={close} aria-label="Close tip"
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full hover:bg-surface/60"><Close /></button>
    </div>
  );
}

function ShareIcon() {
  return (
    <svg width="26" height="30" viewBox="0 0 26 30" fill="none" stroke="#C4553A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
      <path d="M13 3v16M8 8l5-5 5 5" />
      <path d="M8 13H5v14h16V13h-3" />
    </svg>
  );
}

function Card({ project, onOpen, onDelete, onDownload, opening, disabled }: {
  project: ProjectMeta; onOpen: () => void; onDelete: () => void; onDownload: () => void; opening: boolean; disabled: boolean;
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
    <li className="relative w-[176px] shrink-0 phone:w-[150px]">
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
      <button type="button" onClick={onDownload} aria-label={`Save ${project.name} as a file`} disabled={disabled}
        className="absolute left-1 top-1 flex h-12 w-12 items-center justify-center">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-surface/90 text-ink shadow"><DownloadIcon /></span>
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

function DownloadIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M8 2v8M4.5 6.5L8 10l3.5-3.5M3 13.5h10" /></svg>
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
