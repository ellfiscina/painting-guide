"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useProject } from "@/components/project";
import { Button, Logo, Screen } from "@/components/ui";

const EXAMPLES = [
  { file: "lake-cabin.jpg", label: "Lake" },
  { file: "still-life-fruit.jpg", label: "Still life" },
  { file: "sea-cliffs.jpg", label: "Sea cliffs" },
];

export default function UploadPage() {
  const { openPhoto } = useProject();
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
    router.push("/setup");
  };

  const openExample = async (name: string) => {
    setLoading(name);
    setError(null);
    try {
      const res = await fetch(`/samples/${name}`);
      if (!res.ok) throw new Error();
      openPhoto(await res.blob(), name, `sample:${name}`);
      router.push("/setup");
    } catch {
      setError("Couldn't load that photo. Try again.");
      setLoading(null);
    }
  };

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
      <Screen bar={<Logo />} className="flex-col items-center justify-center overflow-y-auto">
        <div className="flex w-full max-w-[680px] flex-col items-center gap-8 pb-6">
          <div className="flex flex-col items-center gap-3 text-center">
            <h1 className="text-[44px] leading-tight lg:text-[56px]">Paint from any photo</h1>
            <p className="text-lg text-muted">Add a picture. Get your colours, mixes and steps.</p>
          </div>

          <div className={`flex h-[300px] w-full flex-col items-center justify-center gap-5 rounded-[28px] border-2 border-dashed transition-colors ${
            over ? "border-accent bg-accent-soft" : "border-line bg-surface"}`}>
            <ImageIcon />
            <p className="text-xl font-semibold">Drop a photo here</p>
            <div className="flex gap-3">
              <Button onClick={() => camera.current?.click()}>Take photo</Button>
              <Button variant="primary" onClick={() => choose.current?.click()}>Choose photo</Button>
            </div>
            <input ref={choose} type="file" accept="image/*" className="sr-only" tabIndex={-1} onChange={picked} />
            <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} onChange={picked} />
          </div>

          <div className="flex items-center gap-3.5">
            <span className="pr-1 text-[15px] text-muted">Or try one</span>
            {EXAMPLES.map((ex) => (
              <button key={ex.file} type="button" onClick={() => openExample(ex.file)} aria-label={ex.label}
                disabled={loading !== null}
                className={`relative h-[88px] w-[132px] overflow-hidden rounded-2xl transition hover:ring-2 hover:ring-accent ${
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

          {error ? <p className="text-sm text-accent">{error}</p> : <p className="text-sm text-muted">No account needed</p>}
        </div>
      </Screen>
    </div>
  );
}

function ImageIcon() {
  return (
    <svg width="76" height="62" viewBox="0 0 76 62" aria-hidden>
      <rect width="76" height="62" rx="12" fill="#F3DDD4" />
      <circle cx="56" cy="20" r="6.5" fill="#C4553A" />
      <path d="M4 61 L26 34 L38 47 L46 39 L72 61 Z" fill="#C4553A" stroke="#2A2420" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}
