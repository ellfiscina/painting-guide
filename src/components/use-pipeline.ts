"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  PipelineRequest,
  PipelineResponse,
  PipelineResult,
  PipelineSettings,
} from "@/workers/pipeline.protocol";
import type { SourcePixels } from "@/lib/projects/types";

/**
 * A photo picked by the user; `key` identifies it to the worker. A saved
 * project also brings the pixels it was processed from, so it comes back
 * exactly as it was.
 */
export type Photo = { key: string; file: Blob; name: string; pixels?: SourcePixels };

/** A run longer than this is treated as a dead worker. */
const WORKER_TIMEOUT_MS = 20_000;

/**
 * Runs the pipeline worker for a photo and its settings. A new photo or
 * new settings start a run after `debounceMs`; only one run is in flight and,
 * while it runs, only the latest pending request is kept. The worker caches
 * each stage, so a run after a small change is fast.
 *
 * Pass a stable `settings` object (useMemo): a new object starts a new run.
 */
export function usePipeline(photo: Photo | null, settings: PipelineSettings, debounceMs: number) {
  const workerRef = useRef<Worker | null>(null);
  const [result, setResult] = useState<PipelineResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Settings of the latest run that finished, for "is the result fresh?". */
  const [doneFor, setDoneFor] = useState<PipelineSettings | null>(null);

  const inFlight = useRef<PipelineRequest | null>(null);
  const pending = useRef<PipelineRequest | null>(null);
  const workerHas = useRef<string | null>(null); // imageKey the worker holds
  const nextId = useRef(1);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restart = useRef<() => void>(() => {});
  const startRef = useRef<() => void>(() => {});

  const send = useCallback((req: PipelineRequest) => {
    if (!workerRef.current) startRef.current();
    const worker = workerRef.current;
    if (!worker) return;
    if (inFlight.current) {
      pending.current = req;
      return;
    }
    inFlight.current = req;
    setBusy(true);
    // Send the file only when the worker does not hold this photo yet.
    worker.postMessage(workerHas.current === req.imageKey ? { ...req, file: undefined, pixels: undefined } : req);
    workerHas.current = req.imageKey;
    // Safari may kill a worker that runs out of memory without any error
    // event; without this the page would say "Working…" forever.
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => restart.current(), WORKER_TIMEOUT_MS);
  }, []);

  useEffect(() => {
    const settle = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      const next = pending.current;
      pending.current = null;
      if (next) send(next);
      else setBusy(false);
    };
    // The worker starts with the first run, so a page without a photo costs nothing.
    const start = () => {
      const worker = new Worker(new URL("../workers/pipeline.worker.ts", import.meta.url), {
        type: "module",
      });
      workerRef.current = worker;
      workerHas.current = null;
      worker.onmessage = (e: MessageEvent<PipelineResponse>) => {
        const res = e.data;
        const sent = inFlight.current;
        inFlight.current = null;
        if (res.type === "result") {
          setResult(res);
          setDoneFor(sent?.settings ?? null);
          setError(null);
        } else if (res.needsFile) {
          workerHas.current = null; // retry with the file
          if (!pending.current) pending.current = sent;
        } else {
          setError(res.message);
        }
        settle();
      };
      worker.onerror = (e) => {
        inFlight.current = null;
        workerHas.current = null;
        setError(e.message || "Worker failed");
        settle();
      };
    };
    startRef.current = start;
    restart.current = () => {
      workerRef.current?.terminate();
      inFlight.current = null;
      start();
      setError("This took too long and was stopped. Try fewer colours or a smaller photo.");
      settle();
    };
    return () => {
      if (timer.current) clearTimeout(timer.current);
      workerRef.current?.terminate();
      workerRef.current = null;
      inFlight.current = null;
      pending.current = null;
      workerHas.current = null;
    };
  }, [send]);

  useEffect(() => {
    if (!photo) return;
    const t = setTimeout(() => {
      send({ type: "run", requestId: nextId.current++, imageKey: photo.key, file: photo.file, pixels: photo.pixels, settings });
    }, debounceMs);
    return () => clearTimeout(t);
  }, [photo, settings, send, debounceMs]);

  /** The result belongs to the current photo (it may lag behind the settings). */
  const current = photo && result?.imageKey === photo.key ? result : null;
  return { result: current, busy, error, fresh: current !== null && doneFor === settings };
}
