# Paint Guide
A web app that helps beginners paint from a reference photo. The user adds a photo and lands in the Studio: one screen with four views of the picture (Photo with crop, Pick with an eyedropper, Sketch with an optional grid, Simplify as Clusters/Poster/Regions) beside its colours, each with a mixing recipe. Tapping the picture finds its colour in the list; in Pick, pressing and sliding reads the photo's exact colour and gives its recipe. Paint sets (Starter, Extended, HIMI gouache, custom) and a Watercolour switch (water instead of white) live in the header. src/lib/steps still exists for /lab only.

## Hard rules
- No LLMs, AI APIs or ML models for image analysis. Classic algorithms only.
- All image processing runs in the browser, in a Web Worker. Photos never leave the device.
- Pipeline, paint and steps code are pure TypeScript functions in src/lib with Vitest tests. No React there.
- Deterministic output: seed every random number generator.
- Process images at max 600 px on the long edge; scale results up for display.

## Design
- Primary device: tablet landscape (1194x834). Also tablet portrait, desktop and phones (upright 390x844 and sideways 844x390). Layout variants in globals.css: `phone:` (under 640 px wide: screens stack and scroll, paint screen stays fixed) and `short:` (under 540 px tall: side by side, tighter).
- Touch targets at least 48 px. Minimal text; prefer visual cues.
- Colours (Sage & plum): background #F2F4F0, surface #FCFDFB, ink #25302A, muted #5F6B63, line #DCE3D8, tray #E3EADF, accent plum #7D4A86, accent soft #EEDFF0, sage #9DB396.
- Fonts: Fraunces SemiBold for headings, DM Sans for UI (via next/font).
- Figma: https://www.figma.com/design/m99FuJWvoeqhuS2K0uh1ch

## Commands
- npm run dev, npm test, npm run build
