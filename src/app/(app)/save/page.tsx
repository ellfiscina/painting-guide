"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { HomeScreenTip } from "@/components/my-paintings";
import { useProjectWithPhoto, type useProject } from "@/components/project";
import { useSavePalette } from "@/components/save-palette";
import { ArrowDown, ArrowLeft, Check, Fit, IconLink, Logo, PipelineError, Raster, Screen, Working } from "@/components/ui";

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
      className="items-stretch gap-[50px] portrait:flex-col portrait:gap-8 phone:gap-6 short:gap-6"
      phoneScroll
    >
      <section className="relative flex min-h-0 min-w-0 flex-1 rounded-[28px] bg-surface p-[30px] landscape:max-w-[600px]
        phone:h-[40dvh] phone:flex-none phone:rounded-[22px] phone:p-3 short:rounded-[22px] short:p-3">
        {result ? (
          <Fit aspect={result.width / result.height}>
            <Raster width={result.width} height={result.height} buffer={result.blocks} className="rounded-2xl" />
          </Fit>
        ) : <Working show={!project.pipeline.error} />}
        <PipelineError busy={project.pipeline.busy} error={project.pipeline.error} />
      </section>

      <div className="flex min-w-0 flex-1 flex-col justify-center gap-5 portrait:flex-none phone:gap-4 short:justify-start short:gap-3 short:overflow-y-auto">
        <div className="mb-3 flex flex-col gap-2 phone:mb-1 short:mb-0 short:gap-0">
          <h1 className="text-[52px] leading-tight phone:text-[38px] short:text-[34px]">Nice work.</h1>
          <p className="text-lg text-muted">Keep what you made.</p>
        </div>

        <button type="button" onClick={save.save} disabled={!save.ready}
          className="flex min-h-[103px] shrink-0 items-center gap-[18px] rounded-3xl border-2 border-line bg-surface px-[21px] text-left transition-colors hover:border-accent disabled:opacity-60 phone:min-h-[88px] phone:gap-4 phone:px-4 short:min-h-[84px]">
          <span className="grid h-16 w-16 shrink-0 grid-cols-2 place-items-center gap-1 rounded-2xl bg-accent-soft p-2.5" aria-hidden>
            {four.map((s) => <span key={s.id} className="h-[19px] w-[19px] rounded-full" style={{ background: s.hex }} />)}
          </span>
          <span className="flex flex-1 flex-col">
            <span className="text-[19px] font-semibold">Save palette</span>
            <span className="text-[15px] text-muted">No account needed</span>
          </span>
          <span className="text-accent"><ArrowDown /></span>
        </button>

        <SaveProject project={project} thumb={result && (
          <Raster width={result.width} height={result.height} buffer={result.blocks} className="object-cover" />
        )} />
        {project.saveState.kind === "saved" && <HomeScreenTip />}

        <button type="button" onClick={() => { project.clear(); router.push("/"); }}
          className="min-h-12 self-start px-1 text-[17px] font-semibold text-accent">
          Paint another photo
        </button>
      </div>
    </Screen>
  );
}

/**
 * "Save the whole project": saves it on this device, then shows that it is
 * saved, with its name to change. Projects are also saved on their own once
 * painting starts, so this is usually already done.
 */
function SaveProject({ project, thumb }: { project: ReturnType<typeof useProject>; thumb: ReactNode }) {
  const state = project.saveState;
  const [draft, setDraft] = useState<string | null>(null);
  const box = "flex min-h-[103px] shrink-0 items-center gap-[18px] rounded-3xl border-2 bg-surface px-[21px] phone:min-h-[88px] phone:gap-4 phone:px-4 short:min-h-[84px]";
  const icon = <span className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl" aria-hidden>{thumb}</span>;

  if (state.kind === "saved") {
    return (
      <div className={`${box} border-accent`}>
        {icon}
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <input value={draft ?? project.name} aria-label="Painting name" maxLength={60}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => { if (draft !== null) project.rename(draft); setDraft(null); }}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            className="-ml-2 min-h-12 min-w-0 rounded-xl border border-transparent bg-transparent px-2 text-[19px] font-semibold hover:border-line focus:border-accent focus:outline-none" />
          <span className="text-[15px] text-muted">Saved on this device</span>
        </span>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-surface"><Check /></span>
      </div>
    );
  }
  const saving = state.kind === "saving";
  const ready = project.pipeline.fresh;
  return (
    <button type="button" onClick={project.save} disabled={saving || !ready}
      className={`${box} border-line text-left transition-colors hover:border-accent disabled:opacity-60`}>
      {icon}
      <span className="flex flex-1 flex-col">
        <span className="text-[19px] font-semibold">Save the whole project</span>
        <span className="text-[15px] text-muted">{saving ? "Saving…" : "On this device. No account needed"}</span>
      </span>
      <span className="text-accent"><ArrowDown /></span>
    </button>
  );
}
