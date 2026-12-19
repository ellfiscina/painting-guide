"use client";

import Link from "next/link";
import { useMemo } from "react";
import { recipeText, shortPaintNames, watercolourSet, type Paint, type Swatch } from "@/lib/paint";
import { highlightLayers, isOpaque, swatchNames, type Medium } from "@/lib/steps";
import { PaintLegend, RecipeEquation } from "@/components/paints";
import { useProjectWithPhoto } from "@/components/project";
import { useSavePalette } from "@/components/save-palette";
import { ArrowLeft, ArrowRight, Button, Fit, IconLink, PipelineError, Raster, SceneSvg, Screen, Title, Working } from "@/components/ui";

export default function PalettePage() {
  const project = useProjectWithPhoto();
  const result = project?.pipeline.result ?? null;
  const save = useSavePalette();

  const names = useMemo(() => (result ? swatchNames(result.palette) : new Map<string, string>()), [result]);
  // Recipes for watercolour use water in place of white.
  const set = project && (isOpaque(project.settings.medium) ? project.sets.current : watercolourSet(project.sets.current));
  const paints = useMemo(() => new Map((set?.paints ?? []).map((p) => [p.id, p])), [set]);
  const short = useMemo(() => shortPaintNames(set?.paints ?? []), [set]);

  const palette = result?.palette ?? [];
  // Nothing picked: every colour at full strength. Tap a colour to pick it out, tap again to clear.
  const selectedId = project?.selected && palette.some((s) => s.id === project.selected) ? project.selected : null;
  const swatch = palette.find((s) => s.id === selectedId);

  const scene = useMemo(
    () => (result ? highlightLayers(result.layers, selectedId, { width: result.width, height: result.height }) : null),
    [result, selectedId],
  );
  const regionSwatch = useMemo(() => new Map((result?.layers ?? []).map((r) => [String(r.id), r.swatchId])), [result]);

  if (!project) return null;
  const working = project.pipeline.busy || !project.pipeline.fresh;
  const many = palette.length > 8;
  const size = many ? 56 : 72;

  return (
    <>
    <div className="print:hidden">
    <Screen
      bar={<>
        <IconLink href="/setup" label="Back"><ArrowLeft /></IconLink>
        <Title>Your palette</Title>
        <div className="flex-1" />
        <Button size="md" onClick={save.save} disabled={!save.ready} className="phone:px-4">
          <span>Save<span className="phone:hidden"> palette</span></span>
        </Button>
      </>}
      className="gap-10 portrait:flex-col portrait:gap-6 short:gap-6"
      phoneScroll
    >
      <section className="relative flex min-h-0 min-w-0 flex-1 rounded-[28px] bg-surface p-[30px]
        phone:h-[48dvh] phone:flex-none phone:rounded-[22px] phone:p-3 short:rounded-[22px] short:p-3">
        {result && scene ? (
          <Fit aspect={result.width / result.height}>
            <SceneSvg scene={scene} className="cursor-pointer rounded-2xl"
              onPick={(key) => {
                const id = regionSwatch.get(key.split(":")[0]);
                if (id) project.select(id === selectedId ? null : id);
              }} />
            <Working show={working && !project.pipeline.error} />
          </Fit>
        ) : <Working show={!project.pipeline.error} />}
        <PipelineError busy={project.pipeline.busy} error={project.pipeline.error} />
      </section>

      <aside className="flex w-[434px] shrink-0 flex-col gap-7 portrait:w-full portrait:flex-none
        phone:gap-5 short:w-[360px] short:gap-4 short:overflow-y-auto"
        style={{ "--swatch": `${size}px` } as React.CSSProperties}>
        <ul className={`grid min-h-0 overflow-y-auto px-1 pt-1 sm:portrait:grid-cols-8 phone:grid-cols-4 phone:gap-x-2 phone:gap-y-4 phone:overflow-visible short:shrink-0 short:overflow-visible short:[--swatch:52px] ${
          many ? "grid-cols-5 gap-x-3 gap-y-3" : "grid-cols-4 gap-x-6 gap-y-5"}`} aria-label="Colours">
          {palette.map((s) => {
            const on = s.id === selectedId;
            return (
              <li key={s.id}>
                <button type="button" onClick={() => project.select(on ? null : s.id)} aria-pressed={on}
                  className="flex w-full flex-col items-center gap-2.5">
                  <span className={`relative size-(--swatch) rounded-full border border-ink/10 transition-shadow ${on ? "ring-4 ring-accent" : ""}`}
                    style={{ background: s.hex }}>
                    {s.recipe.quality === "cannot-match" && <Warn className="absolute -right-1 -top-1" />}
                  </span>
                  <span className={`line-clamp-2 text-center text-[13px] leading-tight ${on ? "font-semibold text-ink" : "text-muted"}`}>
                    {names.get(s.id)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        {!swatch && palette.length > 0 && (
          <div className="flex shrink-0 items-center gap-4 rounded-[28px] bg-surface p-7 text-[17px] text-muted phone:rounded-[22px] phone:p-5 short:rounded-[22px] short:p-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-line text-xl" aria-hidden>☝</span>
            Tap a colour to see its mix
          </div>
        )}

        {swatch && (
          <div className="flex shrink-0 flex-col gap-5 rounded-[28px] bg-surface p-7 phone:gap-4 phone:rounded-[22px] phone:p-5 short:gap-3 short:rounded-[22px] short:p-4">
            <h2 className="text-[30px] leading-tight phone:text-[24px] short:text-[24px]">{names.get(swatch.id)}</h2>
            <RecipeEquation recipe={swatch.recipe} paints={paints} names={short} />
            <p className="flex items-center gap-2 text-[15px] text-muted">
              {swatch.recipe.quality === "cannot-match" && <Warn />}
              {swatch.recipe.quality === "cannot-match"
                ? "Closest mix. Your paints can't quite reach this colour."
                : recipeText(swatch.recipe, short)}
              {swatch.recipe.quality === "close" && <span title="Close, not exact">≈</span>}
            </p>
          </div>
        )}

        <div className="flex-1" />
        <Link href="/paint"
          className="flex min-h-14 shrink-0 items-center justify-center gap-2 rounded-full bg-accent text-[17px] font-medium text-surface shadow-ink/20 hover:brightness-95
            phone:sticky phone:bottom-4 phone:shadow-lg short:sticky short:bottom-0 short:shadow-lg">
          Start painting <ArrowRight />
        </Link>
      </aside>
    </Screen>
    </div>
    {result && set && (
      <PrintPalette palette={palette} names={names} paints={paints} short={short} setName={set.name}
        allPaints={set.paints} medium={project.settings.medium}
        image={<Raster width={result.width} height={result.height} buffer={result.blocks} className="rounded-lg" />}
        aspect={result.width / result.height} />
    )}
    </>
  );
}

const MEDIUM_LABEL: Record<Medium, string> = { acrylic: "Acrylic", oil: "Oil", gouache: "Gouache", watercolour: "Watercolour" };

/** The palette on paper: every colour with its mix, the paints and the blocked image. */
function PrintPalette({ palette, names, paints, short, setName, allPaints, medium, image, aspect }: {
  palette: Swatch[]; names: Map<string, string>; paints: Map<string, Paint>; short: Map<string, string>;
  setName: string; allPaints: Paint[]; medium: Medium; image: React.ReactNode; aspect: number;
}) {
  return (
    <div className="hidden bg-white text-ink print:block">
      <div className="mb-6 flex items-start justify-between gap-8">
        <div>
          <h1 className="text-[32px] leading-tight">My palette</h1>
          <p className="text-[14px] text-muted">{MEDIUM_LABEL[medium]} · {setName} · {palette.length} colours</p>
          <div className="mt-4"><PaintLegend paints={allPaints} /></div>
        </div>
        <div className="shrink-0" style={{ width: aspect >= 1 ? 220 : 220 * aspect, height: aspect >= 1 ? 220 / aspect : 220 }}>{image}</div>
      </div>
      <ul className="grid grid-cols-2 gap-x-8">
        {palette.map((s) => (
          <li key={s.id} className="flex break-inside-avoid items-center gap-4 border-t border-line py-3">
            <span className="h-12 w-12 shrink-0 rounded-full border border-ink/15" style={{ background: s.hex }} />
            <span className="flex min-w-0 flex-col gap-1.5">
              <span className="text-[15px] font-semibold">{names.get(s.id)}</span>
              <RecipeEquation recipe={s.recipe} paints={paints} names={short} size="sm" />
              <span className="text-[12px] text-muted">
                {s.recipe.quality === "cannot-match" ? "Closest mix; your paints can't quite reach this colour." : recipeText(s.recipe, short)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Warn({ className = "" }: { className?: string }) {
  return (
    <span role="img" aria-label="No close mix" title="No close mix with your paints"
      className={`flex h-6 w-6 items-center justify-center rounded-full bg-accent text-[13px] font-bold text-surface ${className}`}>!</span>
  );
}
