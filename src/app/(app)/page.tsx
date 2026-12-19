"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { MyPaintings } from "@/components/my-paintings";
import { useProject } from "@/components/project";
import { useSavedProjects } from "@/components/saved-projects";
import { Button, Logo, Screen } from "@/components/ui";

const EXAMPLES = [
  { file: "lake-cabin.jpg", label: "Lake" },
  { file: "still-life-fruit.jpg", label: "Still life" },
  { file: "sea-cliffs.jpg", label: "Sea cliffs" },
];

export default function UploadPage() {
  const { openPhoto, openSaved, forgetSaved } = useProject();
  const saved = useSavedProjects();
  const [opening, setOpening] = useState<string | null>(null);
  const router = useRouter();
  const [over, setOver] = useState(false);
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const choose = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);

  const open = (file: File) => {
    if (file.type && !file.type.startsWith("image/")) {
      setError("That isn't a photo.");
      return;
    }
    openPhoto(file, file.name, `file:${file.name}:${file.size}:${file.lastModified}`);
    router.push("/studio");
  };

  const openExample = async (name: string) => {
    setLoading(name);
    setError(null);
    try {
      const res = await fetch(`/samples/${name}`);
      if (!res.ok) throw new Error();
      openPhoto(await res.blob(), name, `sample:${name}`);
      router.push("/studio");
    } catch {
      setError("Couldn't load that photo. Try again.");
      setLoading(null);
    }
  };

  const resume = async (id: string) => {
    setOpening(id);
    setError(null);
    if (await openSaved(id)) {
      router.push("/studio");
    } else {
      setError("Couldn't open that painting.");
      setOpening(null);
    }
  };

  const remove = (id: string) => {
    forgetSaved(id);
    void saved.remove(id);
  };

  const hasSaved = (saved.projects?.length ?? 0) > 0;

  const picked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) open(f);
  };

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setOver(false); }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files[0];
        if (f) open(f);
      }}
    >
      <Screen bar={<Logo />} className="flex-col items-center overflow-y-auto">
        <div className={`my-auto flex w-full max-w-[680px] flex-col items-center pb-6 phone:gap-5 short:gap-4 ${hasSaved ? "gap-6" : "gap-8"}`}>
          <div className="flex flex-col items-center gap-3 text-center">
            <h1 className={`leading-tight phone:text-[34px] short:text-[32px] ${hasSaved ? "text-[36px] lg:text-[40px]" : "text-[44px] lg:text-[56px]"}`}>Paint from any photo</h1>
            <p className="text-lg text-muted phone:text-base">Add a picture. Get the sketch, the colours and how to mix them.</p>
          </div>

          <div className={`flex ${hasSaved ? "h-[200px] gap-4" : "h-[300px] gap-5"} w-full shrink-0 flex-col items-center justify-center rounded-[28px] border-2 border-dashed transition-colors
            phone:h-auto phone:gap-4 phone:rounded-[22px] phone:px-4 phone:py-6 short:h-auto short:gap-3 short:py-5 ${
            over ? "border-accent bg-accent-soft" : "border-line bg-surface"}`}>
            <ImageIcon />
            {/* Phones have nothing to drag a photo from. */}
            <p className="text-xl font-semibold phone:hidden">Drop a photo here</p>
            <div className="flex gap-3 phone:w-full phone:flex-col-reverse">
              <Button onClick={() => camera.current?.click()}>Take photo</Button>
              <Button variant="primary" onClick={() => choose.current?.click()}>Choose photo</Button>
            </div>
            <input ref={choose} type="file" accept="image/*" className="sr-only" tabIndex={-1} onChange={picked} />
            <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} onChange={picked} />
          </div>

          <div className="flex items-center gap-3.5 phone:flex-wrap phone:justify-center phone:gap-2.5">
            <span className="pr-1 text-[15px] text-muted phone:basis-full phone:pr-0 phone:text-center">Or try one</span>
            {EXAMPLES.map((ex) => (
              <button key={ex.file} type="button" onClick={() => openExample(ex.file)} aria-label={ex.label}
                disabled={loading !== null}
                className={`relative h-[88px] w-[132px] overflow-hidden rounded-2xl transition hover:ring-2 hover:ring-accent phone:h-[72px] phone:w-[104px] short:h-[64px] short:w-[96px] ${
                  loading === ex.file ? "ring-2 ring-accent" : ""}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/samples/thumbs/${ex.file}`} alt="" className="h-full w-full object-cover" />
                {loading === ex.file && (
                  <span className="absolute inset-0 flex items-center justify-center bg-ink/30">
                    <span className="h-7 w-7 animate-spin rounded-full border-2 border-surface/50 border-t-surface" />
                  </span>
                )}
              </button>
            ))}
          </div>

          {error || saved.error
            ? <p className="text-sm text-accent">{error ?? saved.error}</p>
            : !hasSaved && <p className="text-sm text-muted">No account needed</p>}

          {saved.projects && (
            <MyPaintings projects={saved.projects} onOpen={resume} onDelete={remove} opening={opening}
              onDownload={(id) => void saved.download(id)} onOpenFile={(f) => void saved.open(f)} />
          )}
        </div>
      </Screen>
    </div>
  );
}

function ImageIcon() {
  return (
    <svg width="76" height="62" viewBox="0 0 76 62" aria-hidden>
      <rect width="76" height="62" rx="12" fill="#EEDFF0" />
      <circle cx="56" cy="20" r="6.5" fill="#7D4A86" />
      <path d="M4 61 L26 34 L38 47 L46 39 L72 61 Z" fill="#9DB396" stroke="#25302A" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}
