# Paint Guide
A web app that helps beginners paint from a reference photo. The user uploads a photo and picks a medium. The app simplifies the photo into flat colour blocks, builds a palette with mixing recipes, and guides them step by step: sketch first, then one colour layer per step.

## Hard rules
- No LLMs, AI APIs or ML models for image analysis. Classic algorithms only.
- All image processing runs in the browser, in a Web Worker. Photos never leave the device.
- Pipeline, paint and steps code are pure TypeScript functions in src/lib with Vitest tests. No React there.
- Deterministic output: seed every random number generator.
- Process images at max 600 px on the long edge; scale results up for display.

## Design
- Primary device: tablet landscape (1194x834). Also tablet portrait, desktop and phones (upright 390x844 and sideways 844x390). Layout variants in globals.css: `phone:` (under 640 px wide: screens stack and scroll, paint screen stays fixed) and `short:` (under 540 px tall: side by side, tighter).
- Touch targets at least 48 px. Minimal text; prefer visual cues.
- Colours: background #F5F0E8, surface #FFFDF9, ink #2A2420, muted #7A6F66, line #E3DACD, accent #C4553A, accent soft #F3DDD4.
- Fonts: Fraunces SemiBold for headings, DM Sans for UI (via next/font).
- Figma: https://www.figma.com/design/m99FuJWvoeqhuS2K0uh1ch

## Commands
- npm run dev, npm test, npm run build
