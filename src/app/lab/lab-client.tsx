"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { PipelineResult, PipelineSettings } from "@/workers/pipeline.protocol";
import { usePipeline, type Photo } from "@/components/use-pipeline";
import { DEFAULT_PIPELINE_SETTINGS, STAGES } from "@/workers/pipeline.protocol";
import { PalettePanel, usePaintSets } from "./palette-panel";
import { StepPlayer } from "./step-player";

const DEFAULTS: Omit<PipelineSettings, "paintSet"> = { ...DEFAULT_PIPELINE_SETTINGS, k: 8, medium: "acrylic" };
type BaseSettings = Omit<PipelineSettings, "paintSet">;
const DEBOUNCE_MS = 120;

export function LabClient() {
  const [base, setBase] = useState<BaseSettings>(DEFAULTS);
  const sets = usePaintSets();
  const paintSet = sets.current;
  const settings: PipelineSettings = useMemo(() => ({ ...base, paintSet }), [base, paintSet]);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const pipeline = usePipeline(photo, settings, DEBOUNCE_MS);
  const result = pipeline.result;
  const busy = pipeline.busy;
  const [loadError, setError] = useState<string | null>(null);
  const error = loadError ?? pipeline.error;
  const [gallery, setGallery] = useState<string[] | null>(null);

  useEffect(() => {
    // Built-in samples ship with the site; test-images/ exist only in dev.
    const list = (dir: string) =>
      fetch(`/${dir}/index.json`)
        .then((r) => (r.ok ? r.json() : []))
        .then((names: string[]) => names.map((n) => `${dir}/${n}`))
        .catch(() => [] as string[]);
    Promise.all([list("samples"), list("test-images")]).then(([a, b]) => setGallery([...a, ...b]));
  }, []);

  // The latest photo asked for; a slower, older download must not replace it.
  const wanted = useRef<string | null>(null);

  const openFile = (file: File) => {
    wanted.current = null;
    setError(null);
    setPhoto({ key: `file:${file.name}:${file.size}:${file.lastModified}`, file, name: file.name });
  };

  const openTest = async (name: string) => {
    wanted.current = name;
    setError(null);
    try {
      const res = await fetch(`/${name.split("/").map(encodeURIComponent).join("/")}`);
      if (!res.ok) throw new Error(`Could not load ${name}`);
      const file = await res.blob();
      if (wanted.current !== name) return;
      setPhoto({ key: `test:${name}`, file, name: name.split("/").pop()! });
    } catch (err) {
      if (wanted.current === name) setError(err instanceof Error ? err.message : String(err));
    }
  };

  const set = (patch: Partial<BaseSettings>) => setBase((s) => ({ ...s, ...patch }));

  return (
    <main className="flex flex-1 gap-6 p-6">
      <aside className="flex w-72 shrink-0 flex-col gap-5">
        <h1 className="text-3xl">Lab</h1>
        <DropZone onFile={openFile} current={photo?.name} />
        <Gallery names={gallery} current={photo?.key} onPick={openTest} />
        <section className="flex flex-col gap-2">
          <Toggle value={settings.smoother} onChange={(smoother) => set({ smoother })}
            options={[["kuwahara", "Kuwahara"], ["slic", "SLIC"]]} />
          <Toggle value={settings.palette} onChange={(palette) => set({ palette })}
            options={[["kmeans", "k-means"], ["meanshift", "Mean-shift"]]} />
        </section>
        <section className="flex flex-col gap-1">
          {settings.palette === "meanshift" && (
            <Slider label="Bandwidth" value={settings.bandwidth} min={0.02} max={0.12} step={0.005}
              format={(v) => v.toFixed(3)} onChange={(bandwidth) => set({ bandwidth })} />
          )}
          <Slider label="Max colours" value={settings.k} min={4} max={16} step={1}
            onChange={(k) => set({ k })} />
          {settings.smoother === "slic" ? (
            <Slider label="Cell size" value={settings.slicSize} min={6} max={30} step={1}
              format={(v) => `${v} px`} onChange={(slicSize) => set({ slicSize })} />
          ) : (
            <Slider label="Smoothing radius" value={settings.radius} min={2} max={8} step={1}
              onChange={(radius) => set({ radius })} />
          )}
          <Slider label="Min region size" value={settings.minAreaPercent} min={0} max={2} step={0.05}
            format={(v) => `${v.toFixed(2)} %`} onChange={(minAreaPercent) => set({ minAreaPercent })} />
          <Slider label="Outline tolerance" value={settings.tolerance} min={0.25} max={5} step={0.25}
            format={(v) => `${v.toFixed(2)} px`} onChange={(tolerance) => set({ tolerance })} />
          <Slider label="Sketch shape size" value={settings.sketchAreaPercent} min={0.25} max={4} step={0.25}
            format={(v) => `${v.toFixed(2)} %`} onChange={(sketchAreaPercent) => set({ sketchAreaPercent })} />
        </section>
        <Stats result={result} busy={busy} />
        {error && <p className="rounded-lg bg-accent-soft p-3 text-sm text-accent">{error}</p>}
      </aside>

      <section className="grid flex-1 auto-rows-min grid-cols-3 content-start gap-4">
        {result ? (
          <>
            <Panel title="Original"><Raster r={result} buffer={result.original} /></Panel>
            <Panel title={settings.smoother === "slic" ? "SLIC cells" : "Smoothed"}><Raster r={result} buffer={result.smoothed} /></Panel>
            <Panel title="Colour blocks"><Raster r={result} buffer={result.blocks} /></Panel>
            <Panel title="Drawing"><Raster r={result} buffer={result.drawing} /></Panel>
            <Panel title="Values"><Raster r={result} buffer={result.values} /></Panel>
            <Panel title="Colours"><Swatches r={result} /></Panel>
            <Panel title="Sketch shapes"><Sketch r={result} /></Panel>
            <div className="col-span-full">
              <PalettePanel palette={result.palette} sets={sets} busy={busy} />
            </div>
            <div className="col-span-full">
              <StepPlayer key={`${result.imageKey}|${settings.medium}`} result={result} medium={settings.medium} onMedium={(medium) => set({ medium })}
                paints={paintSet.paints} busy={busy} />
            </div>
          </>
        ) : (
          <div className="col-span-full flex h-96 items-center justify-center rounded-2xl border-2 border-dashed border-line text-muted">
            {busy ? "Working…" : "Drop a photo or pick one from the gallery"}
          </div>
        )}
      </section>
      {busy && result && (
        <div className="pointer-events-none fixed right-6 top-6 rounded-full bg-ink px-4 py-2 text-sm text-surface">
          Working…
        </div>
      )}
    </main>
  );
}

function DropZone({ onFile, current }: { onFile: (f: File) => void; current?: string }) {
  const [over, setOver] = useState(false);
  return (
    <label
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files[0];
        if (f) onFile(f);
      }}
      className={`flex min-h-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed p-4 text-center transition-colors ${
        over ? "border-accent bg-accent-soft" : "border-line bg-surface hover:border-accent"
      }`}
    >
      <span className="text-2xl" aria-hidden>＋</span>
      <span className="text-sm">Drop a photo or tap to choose</span>
      {current && <span className="max-w-full truncate text-xs text-muted">{current}</span>}
      <input
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = "";
        }}
      />
    </label>
  );
}

function Gallery({ names, current, onPick }: {
  names: string[] | null; current?: string; onPick: (name: string) => void;
}) {
  if (names === null) return null;
  if (names.length === 0) {
    return (
      <p className="text-xs text-muted">
        Add photos to <code>test-images/</code> and restart <code>npm run dev</code> to see them here.
      </p>
    );
  }
  return (
    <div className="grid grid-cols-4 gap-2">
      {names.map((n) => (
        <button
          key={n}
          title={n}
          onClick={() => onPick(n)}
          className={`aspect-square min-h-12 overflow-hidden rounded-lg border-2 ${
            current === `test:${n}` ? "border-accent" : "border-transparent"
          }`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/${n.split("/").map(encodeURIComponent).join("/")}`} alt={n} loading="lazy"
            className="h-full w-full object-cover" />
        </button>
      ))}
    </div>
  );
}

function Toggle<T extends string>({ value, options, onChange }: {
  value: T; options: [T, string][]; onChange: (v: T) => void;
}) {
  return (
    <div className="flex rounded-xl border border-line bg-surface p-1" role="radiogroup">
      {options.map(([v, label]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={`min-h-12 flex-1 rounded-lg text-sm transition-colors ${
            value === v ? "bg-accent text-surface" : "text-ink"}`}>
          {label}
        </button>
      ))}
    </div>
  );
}

function Slider({ label, value, min, max, step, onChange, format = String }: {
  label: string; value: number; min: number; max: number; step: number;
  onChange: (v: number) => void; format?: (v: number) => string;
}) {
  return (
    <label className="flex flex-col">
      <span className="flex justify-between text-sm">
        <span>{label}</span>
        <span className="tabular-nums text-muted">{format(value)}</span>
      </span>
      <input type="range" className="lab-slider" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

function Stats({ result, busy }: { result: PipelineResult | null; busy: boolean }) {
  if (!result) return null;
  return (
    <section className={`rounded-xl bg-surface p-3 text-sm transition-opacity ${busy ? "opacity-60" : ""}`}>
      <div className="mb-2 flex justify-between font-semibold">
        <span>{result.regionCount} regions · {result.sketchShapes} sketch shapes</span>
        <span className="tabular-nums">{result.totalMs} ms</span>
      </div>
      <table className="w-full tabular-nums">
        <tbody>
          {STAGES.map((s) => (
            <tr key={s}>
              <td className="text-muted">{s}</td>
              <td className="text-right">
                {result.timings[s] === null ? <span className="text-muted">cached</span> : `${result.timings[s]} ms`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 text-xs text-muted">
        {result.width} × {result.height} px
      </div>
    </section>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <figure className="flex flex-col gap-2 rounded-2xl bg-surface p-3 shadow-sm">
      <figcaption className="text-sm text-muted">{title}</figcaption>
      {children}
    </figure>
  );
}

function Raster({ r, buffer }: { r: PipelineResult; buffer: ArrayBuffer }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    canvas.width = r.width;
    canvas.height = r.height;
    canvas.getContext("2d")?.putImageData(
      new ImageData(new Uint8ClampedArray(buffer), r.width, r.height),
      0,
      0,
    );
  }, [r, buffer]);
  return <canvas ref={ref} className="h-auto w-full rounded-lg" style={{ aspectRatio: `${r.width} / ${r.height}` }} />;
}

function Sketch({ r }: { r: PipelineResult }) {
  return (
    <svg viewBox={`0 0 ${r.width} ${r.height}`} className="h-auto w-full rounded-lg bg-white">
      <path d={r.sketch} fill="none" stroke="#2A2420" strokeWidth={1}
        vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

function Swatches({ r }: { r: PipelineResult }) {
  return (
    <ul className="grid grid-cols-4 gap-2">
      {r.clusters.map((c) => (
        <li key={c.index} className="flex flex-col items-center gap-1 text-xs" title={c.hex}>
          <span
            className="relative h-12 w-full rounded-lg border border-line"
            style={{ background: c.hex }}
          >
            {c.highlight && <span className="absolute right-1 top-0.5 text-sm" aria-label="highlight">✦</span>}
          </span>
          <span className="text-muted">
            {c.band} · {(c.coverage * 100).toFixed(c.coverage < 0.01 ? 1 : 0)}%
          </span>
        </li>
      ))}
    </ul>
  );
}
