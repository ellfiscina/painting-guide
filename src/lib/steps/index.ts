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
export { colourName } from "./colourName";
export {
  renderLayers,
  DEFAULT_LAYER_STYLE,
  type LayerPath,
  type LayerRegion,
  type LayerScene,
  type LayerState,
  type LayerStyle,
} from "./renderLayers";
