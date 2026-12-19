"use client";

import { BUILT_IN_SETS, shortPaintNames, type PaintSet } from "@/lib/paint";
import { PaintEditor, PaintStack, type PaintSets } from "./paints";
import { Sheet } from "./ui";

/** The studio's paints button: the set's colours and name. */
export function PaintsChip({ set, watercolour, onClick }: { set: PaintSet; watercolour: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={`Paints: ${set.name}${watercolour ? ", watercolour" : ""}. Change`}
      className="flex min-h-12 min-w-0 shrink items-center gap-2.5 rounded-full border border-line bg-surface pl-3 pr-4 text-[15px] font-medium transition-colors hover:border-accent">
      <PaintStack paints={set.paints.slice(0, 5)} size={18} />
      <span className="truncate phone:hidden">{set.name}{watercolour ? " · Watercolour" : ""}</span>
      {watercolour && <DropIcon className="hidden phone:block" />}
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="shrink-0 text-muted" aria-hidden>
        <path d="M6 9l6 6 6-6" />
      </svg>
    </button>
  );
}

/** Pick the paints the recipes use, and whether they are watercolours (water instead of white). */
export function PaintsSheet({ sets, watercolour, onWatercolour, onClose }: {
  sets: PaintSets; watercolour: boolean; onWatercolour: (on: boolean) => void; onClose: () => void;
}) {
  return (
    <Sheet title="Your paints" onClose={onClose}>
      <div className="flex flex-col gap-3" role="radiogroup" aria-label="Paint set">
        {[...BUILT_IN_SETS, sets.custom, ...(sets.saved ? [sets.saved] : [])].map((s) => {
          const on = sets.currentId === s.id;
          return (
            <button key={s.id} type="button" role="radio" aria-checked={on} onClick={() => sets.choose(s.id)}
              className={`flex min-h-[71px] items-center gap-3.5 rounded-2xl border-2 px-5 text-left ${
                on ? "border-accent bg-accent-soft" : "border-line"}`}>
              <PaintStack paints={s.paints.slice(0, 8)} />
              <SetText set={s} />
            </button>
          );
        })}
      </div>
      {sets.currentId === sets.custom.id && <PaintEditor set={sets.custom} edit={sets.editCustom} />}
      <button type="button" role="switch" aria-checked={watercolour} onClick={() => onWatercolour(!watercolour)}
        className="flex min-h-[71px] items-center gap-3.5 rounded-2xl border-2 border-line px-5 text-left">
        <DropIcon className="shrink-0 text-accent" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-[17px] font-semibold">Watercolour</span>
          <span className="text-[13px] text-muted">Lighten with water, not white</span>
        </span>
        <span className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${watercolour ? "bg-accent" : "bg-line"}`} aria-hidden>
          <span className={`absolute top-1 h-6 w-6 rounded-full bg-surface shadow transition-[left] ${watercolour ? "left-7" : "left-1"}`} />
        </span>
      </button>
    </Sheet>
  );
}

function SetText({ set }: { set: PaintSet }) {
  const short = shortPaintNames(set.paints);
  const names = set.paints.map((p) => short.get(p.id) ?? p.name);
  const list = names.slice(0, 6).join(", ") + (names.length > 6 ? ` +${names.length - 6}` : "");
  return (
    <span className="flex min-w-0 flex-col">
      <span className="truncate text-[17px] font-semibold">{set.name}</span>
      <span className="truncate text-[13px] text-muted">{list ? list[0].toUpperCase() + list.slice(1) : "No paints yet"}</span>
    </span>
  );
}

function DropIcon({ className = "" }: { className?: string }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" />
    </svg>
  );
}
