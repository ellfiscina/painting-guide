// After `next build`: writes out/sw.js with the list of every file in the
// static export, so the service worker can keep the whole app offline.
// The version is a hash of the files, so a new deploy replaces the old copy.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const root = join(import.meta.dirname, "..");
const out = join(root, "out");
// Not-found pages answer with status 404, which would fail the install.
const SKIP = [/^sw\.js$/, /\.map$/, /^test-images\//, /(^|\/)\.DS_Store$/, /^404\.html$/, /^_not-found(\.|\/)/];

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const files = walk(out)
  .map((path) => ({ path, rel: relative(out, path).split(sep).join("/") }))
  .filter(({ rel }) => !SKIP.some((re) => re.test(rel)))
  .sort((a, b) => (a.rel < b.rel ? -1 : 1));

const hash = createHash("sha256");
const urls = [];
for (const { path, rel } of files) {
  hash.update(rel).update(readFileSync(path));
  // Pages are served without ".html": out/setup.html is /setup, index.html is /.
  if (rel === "index.html") urls.push("/");
  else if (rel.endsWith(".html")) urls.push("/" + rel.slice(0, -".html".length).replace(/\/index$/, ""));
  else urls.push("/" + rel);
}
const template = readFileSync(join(root, "scripts", "sw-template.js"), "utf8");
hash.update(template);
const version = hash.digest("hex").slice(0, 12);
writeFileSync(
  join(out, "sw.js"),
  template.replace("__VERSION__", version).replace("__FILES__", JSON.stringify(urls, null, 0)),
);
console.log(`sw.js: ${urls.length} files, version ${version}`);
