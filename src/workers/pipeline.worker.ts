/// <reference lib="webworker" />
// Runs the image pipeline off the main thread. Photos never leave the device.

export type PipelineRequest = { type: "ping" };
export type PipelineResponse = { type: "pong" };

self.onmessage = (event: MessageEvent<PipelineRequest>) => {
  if (event.data.type === "ping") {
    const response: PipelineResponse = { type: "pong" };
    self.postMessage(response);
  }
};
