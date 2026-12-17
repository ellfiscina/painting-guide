// Makes the photos in test-images/ available to the /lab gallery in dev only.
//   node scripts/test-images.mjs sync   copy into public/test-images + index.json
//   node scripts/test-images.mjs clean  remove public/test-images
// `npm run build` cleans first, so your test photos never end up in the
// static export (and so never on the public site).
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const src = join(root, "test-images");
const dest = join(root, "public", "test-images");
const IMAGE = /\.(jpe?g|png|webp|avif|gif|heic|heif)$/i;

rmSync(dest, { recursive: true, force: true });
if (process.argv[2] === "sync") {
  const files = existsSync(src) ? readdirSync(src).filter((f) => IMAGE.test(f)).sort() : [];
  mkdirSync(dest, { recursive: true });
  for (const f of files) copyFileSync(join(src, f), join(dest, f));
  writeFileSync(join(dest, "index.json"), JSON.stringify(files));
  console.log(`test-images: ${files.length} photo(s) available in /lab`);
}
