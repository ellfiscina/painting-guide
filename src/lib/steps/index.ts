// Step ordering and layer building: pure functions, no React.
export {
  buildSteps,
  isOpaque,
  MEDIA,
  DEFAULT_STEP_OPTIONS,
  type Medium,
  type Step,
  type StepKind,
  type StepOptions,
} from "./buildSteps";
export { colourName, swatchNames } from "./colourName";
export {
  renderLayers,
  highlightLayers,
  DEFAULT_LAYER_STYLE,
  DEFAULT_HIGHLIGHT_STYLE,
  type HighlightStyle,
  type LayerPath,
  type LayerRegion,
  type LayerScene,
  type LayerState,
  type LayerStyle,
} from "./renderLayers";
export { applyRenames, stepColour, stepMark, relocateStep, CARRY_DISTANCE, type StepRename, type StepMark } from "./names";
