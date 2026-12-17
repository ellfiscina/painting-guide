# Painting Guide

Helps beginners paint from a reference photo: simplify it into flat colour blocks, build a palette with mixing recipes, and paint it step by step.

Next.js (App Router, static export), TypeScript, Tailwind, Vitest. See [CLAUDE.md](CLAUDE.md) for the rules and design notes.

```bash
npm install
npm run dev    # http://localhost:3000
npm test       # Vitest
npm run build  # static site in out/
npm run lint
```

## Lab

`/lab` (not linked from the app) runs the image pipeline on a photo and shows every stage side by side, with timings. Put your own test photos in `test-images/`: `npm run dev` copies them to `public/test-images/` for the lab gallery, and `npm run build` removes that copy so they are never part of the exported site.
