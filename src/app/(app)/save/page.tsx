"use client";

import { useRouter } from "next/navigation";
import { useProjectWithPhoto } from "@/components/project";
import { useSavePalette } from "@/components/save-palette";
import { ArrowDown, ArrowLeft, Fit, IconLink, Logo, PipelineError, Raster, Screen, Working } from "@/components/ui";

export default function SavePage() {
  const project = useProjectWithPhoto();
  const router = useRouter();
  const save = useSavePalette();
  if (!project) return null;
  const result = project.pipeline.result;
  const four = (result?.palette ?? []).slice().sort((a, b) => b.count - a.count).slice(0, 4);

  return (
    <Screen
      bar={<><IconLink href="/paint" label="Back to the steps"><ArrowLeft /></IconLink><Logo /></>}
      className="items-stretch gap-[50px] portrait:flex-col portrait:gap-8"
    >
      <section className="relative flex min-h-0 min-w-0 flex-1 rounded-[28px] bg-surface p-[30px] landscape:max-w-[600px]">
        {result ? (
          <Fit aspect={result.width / result.height}>
            <Raster width={result.width} height={result.height} buffer={result.blocks} className="rounded-2xl" />
          </Fit>
        ) : <Working show={!project.pipeline.error} />}
        <PipelineError busy={project.pipeline.busy} error={project.pipeline.error} />
      </section>

      <div className="flex min-w-0 flex-1 flex-col justify-center gap-5 portrait:flex-none">
        <div className="mb-3 flex flex-col gap-2">
          <h1 className="text-[52px] leading-tight">Nice work.</h1>
          <p className="text-lg text-muted">Keep what you made.</p>
        </div>

        <button type="button" onClick={save.save} disabled={!save.ready}
          className="flex min-h-[103px] items-center gap-[18px] rounded-3xl border-2 border-line bg-surface px-[21px] text-left transition-colors hover:border-accent disabled:opacity-60">
          <span className="grid h-16 w-16 shrink-0 grid-cols-2 place-items-center gap-1 rounded-2xl bg-accent-soft p-2.5" aria-hidden>
            {four.map((s) => <span key={s.id} className="h-[19px] w-[19px] rounded-full" style={{ background: s.hex }} />)}
          </span>
          <span className="flex flex-1 flex-col">
            <span className="text-[19px] font-semibold">Save palette</span>
            <span className="text-[15px] text-muted">No account needed</span>
          </span>
          <span className="text-accent"><ArrowDown /></span>
        </button>

        <div aria-disabled className="flex min-h-[103px] items-center gap-[18px] rounded-3xl border-2 border-line bg-surface px-[21px] opacity-60">
          <span className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl" aria-hidden>
            {result && <Raster width={result.width} height={result.height} buffer={result.blocks} className="object-cover" />}
          </span>
          <span className="flex flex-1 flex-col">
            <span className="text-[19px] font-semibold">Save the whole project</span>
            <span className="text-[15px] text-muted">Coming soon</span>
          </span>
        </div>

        <button type="button" onClick={() => { project.clear(); router.push("/"); }}
          className="min-h-12 self-start px-1 text-[17px] font-semibold text-accent">
          Paint another photo
        </button>
      </div>
    </Screen>
  );
}
