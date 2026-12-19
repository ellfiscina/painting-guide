import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { STARTER_SET } from "@/lib/paint";
import { FULL_CROP } from "@/lib/pipeline/size";
import { openProjectStore, projectFileName, projectFromFile, projectToFile, projectName, storageMessage, cleanName, type ProjectStore, type SavedProject } from ".";

const bytes = (...v: number[]) => new Uint8Array(v).buffer;

function project(id: string, at: number): SavedProject {
  return {
    meta: {
      id, name: `Project ${id}`, createdAt: at, updatedAt: at,
      settings: { k: 8, medium: "acrylic", crop: FULL_CROP },
      paintSet: STARTER_SET, step: 0, stepCount: 7,
      stepNames: { "step-2": { name: "Sky", colour: { l: 0.8, a: -0.02, b: -0.05 } } },
      thumb: { type: "image/jpeg", bytes: bytes(1, 2) },
      engine: 1,
      place: { index: 0, kind: "sketch", colour: null, count: 7 },
    },
    images: {
      id,
      photo: { type: "image/jpeg", bytes: bytes(9, 9, 9) },
      source: { width: 1, height: 1, crop: FULL_CROP, data: bytes(10, 20, 30, 255) },
    },
  };
}

let store: ProjectStore;
let n = 0;
let clock = 1000;
const open = () => (store = openProjectStore(`test-${n++}`, () => clock));
afterEach(() => store?.close());

describe("project store", () => {
  it("saves a project and loads it back unchanged", async () => {
    open();
    await store.create(project("a", 1));
    const back = await store.load("a");
    expect(back?.meta.stepNames["step-2"].name).toBe("Sky");
    expect(back?.meta.paintSet).toEqual(STARTER_SET);
    expect([...new Uint8Array(back!.images.source!.data)]).toEqual([10, 20, 30, 255]);
    expect([...new Uint8Array(back!.images.photo.bytes)]).toEqual([9, 9, 9]);
  });

  it("lists newest first, without the images", async () => {
    open();
    await store.create(project("old", 1));
    await store.create(project("new", 2));
    const list = await store.list();
    expect(list.map((p) => p.id)).toEqual(["new", "old"]);
    expect(list[0]).not.toHaveProperty("photo");
  });

  it("updates the step and moves the project to the top", async () => {
    open();
    await store.create(project("a", 1));
    await store.create(project("b", 2));
    clock = 5000;
    await store.update("a", { step: 4 });
    const list = await store.list();
    expect(list[0].id).toBe("a");
    expect(list[0].step).toBe(4);
    expect(list[0].updatedAt).toBe(5000);
  });

  it("replaces the pipeline pixels after a new crop", async () => {
    open();
    await store.create(project("a", 1));
    const crop = { x: 0.1, y: 0.1, w: 0.5, h: 0.5 };
    await store.updateSource("a", { width: 2, height: 1, crop, data: bytes(1, 1, 1, 255, 2, 2, 2, 255) }, null,
      { k: 8, medium: "acrylic", crop });
    const back = await store.load("a");
    expect(back?.images.source?.crop).toEqual(crop);
    expect(back?.meta.settings.crop).toEqual(crop);
    expect(back?.meta.thumb).toBeNull();
  });

  it("does not bring back a deleted project", async () => {
    open();
    await store.create(project("a", 1));
    await store.remove("a");
    await store.update("a", { step: 3 });
    await store.updateSource("a", project("a", 1).images.source!, null);
    expect(await store.load("a")).toBeNull();
    expect(await store.list()).toEqual([]);
  });
});

describe("projectName", () => {
  const date = new Date(2026, 11, 17);
  it("makes a file name readable", () => {
    expect(projectName("lake-cabin.jpg", date)).toBe("Lake cabin");
    expect(projectName("Sunset_over_the_SEA.png", date)).toBe("Sunset over the sea");
  });
  it("uses the date for camera names", () => {
    expect(projectName("IMG_3299.HEIC", date)).toBe("Painting 17 Dec");
    expect(projectName("image.jpg", date)).toBe("Painting 17 Dec");
    expect(projectName("PXL_20261217_101010.jpg", date)).toBe("Painting 17 Dec");
    expect(projectName("", date)).toBe("Painting 17 Dec");
  });
  it("trims what the user types", () => {
    expect(cleanName("  My   lake  ")).toBe("My lake");
  });
});

describe("storageMessage", () => {
  it("names a full disk", () => {
    expect(storageMessage({ name: "AbortError", inner: { name: "QuotaExceededError" } })).toMatch(/out of room/);
  });
  it("names a browser that can't store", () => {
    expect(storageMessage({ name: "MissingAPIError" })).toMatch(/private browsing/);
    expect(storageMessage({ name: "OpenFailedError", inner: { name: "InvalidStateError" } })).toMatch(/private browsing/);
  });
  it("has a fallback", () => {
    expect(storageMessage(new Error("boom"))).toMatch(/Couldn't save/);
  });
});

describe("painting files", () => {
  it("round-trips a project under a new id", () => {
    const p = project("a", 1);
    const back = projectFromFile(projectToFile(p, 5), "b")!;
    expect(back.meta.id).toBe("b");
    expect(back.images.id).toBe("b");
    expect(back.meta.stepNames).toEqual(p.meta.stepNames);
    expect(back.meta.place).toEqual(p.meta.place);
    expect(back.meta.paintSet).toEqual(STARTER_SET);
    expect([...new Uint8Array(back.images.source!.data)]).toEqual([10, 20, 30, 255]);
    expect([...new Uint8Array(back.images.photo.bytes)]).toEqual([9, 9, 9]);
  });

  it("keeps the block style, and leaves an unknown one out", () => {
    const p = project("a", 1);
    p.meta.settings = { ...p.meta.settings, style: "poster", sketch: "shapes" };
    expect(projectFromFile(projectToFile(p, 5), "b")!.meta.settings).toMatchObject({ style: "poster", sketch: "shapes" });
    const odd = JSON.parse(projectToFile(p, 5));
    odd.meta.settings.style = "mosaic";
    expect(projectFromFile(JSON.stringify(odd), "b")!.meta.settings).not.toHaveProperty("style");
    // Files from before styles existed still open.
    expect(projectFromFile(projectToFile(project("a", 1), 5), "b")!.meta.settings).not.toHaveProperty("style");
  });

  it("keeps a large image intact", () => {
    const p = project("a", 1);
    const big = new Uint8Array(300 * 200 * 4).map((_, i) => i % 251);
    p.images.source = { width: 300, height: 200, crop: FULL_CROP, data: big.buffer };
    const back = projectFromFile(projectToFile(p, 5), "b")!;
    expect(new Uint8Array(back.images.source!.data)).toEqual(big);
  });

  it("refuses other files", () => {
    expect(projectFromFile("not json", "b")).toBeNull();
    expect(projectFromFile(JSON.stringify({ app: "other" }), "b")).toBeNull();
    const bad = JSON.parse(projectToFile(project("a", 1), 5));
    bad.images.source.width = 2; // pixel count no longer matches
    expect(projectFromFile(JSON.stringify(bad), "b")).toBeNull();
  });

  it("names the file after the painting", () => {
    expect(projectFileName("Lake / cabin?")).toBe("Lake cabin.paintguide");
    expect(projectFileName("???")).toBe("Painting.paintguide");
  });
});
