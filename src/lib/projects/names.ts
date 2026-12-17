// Plain-language helpers for saved projects.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * A first name for a project: the photo's file name made readable
 * ("lake-cabin.jpg" -> "Lake cabin"), or "Painting 17 Dec" when the name is a
 * camera's ("IMG_3299.HEIC", "photo.jpg", "image") and says nothing.
 */
export function projectName(fileName: string, date: Date): string {
  const base = fileName.replace(/\.[a-z0-9]{2,5}$/i, "");
  const words = base.replace(/[_\-.]+/g, " ").replace(/\s+/g, " ").trim();
  const camera = /^(img|dsc|dscn|dscf|pxl|photo|image|pic|picture|screenshot|whatsapp image|mvimg|p)?\s*[\d\s:]*$/i;
  if (!words || camera.test(words) || /^[0-9a-f]{8}( [0-9a-f]{4}){3} [0-9a-f]{12}$/i.test(words)) {
    return `Painting ${date.getDate()} ${MONTHS[date.getMonth()]}`;
  }
  const named = words.length > 40 ? words.slice(0, 40).trim() : words;
  return named.charAt(0).toUpperCase() + named.slice(1).toLowerCase();
}

/** Cleans a name the user typed; empty means keep the old one. */
export function cleanName(name: string): string {
  return name.replace(/\s+/g, " ").trim().slice(0, 60);
}

/**
 * A friendly message for a failed save. Covers a full disk, private
 * browsing and browsers that block or lack IndexedDB.
 */
export function storageMessage(err: unknown): string {
  const names = errorNames(err);
  if (names.some((n) => n === "QuotaExceededError")) {
    return "Your device is out of room for saved paintings. Delete an old one to keep this one.";
  }
  if (names.some((n) => ["MissingAPIError", "InvalidStateError", "SecurityError", "OpenFailedError", "DatabaseClosedError", "UnknownError", "VersionError"].includes(n))) {
    return "This browser can't keep paintings (private browsing can do this). You can still paint, but it won't be saved.";
  }
  return "Couldn't save your painting. You can keep painting; try again later.";
}

function errorNames(err: unknown): string[] {
  const out: string[] = [];
  let e: unknown = err;
  for (let i = 0; i < 4 && e && typeof e === "object"; i++) {
    const name = (e as { name?: unknown }).name;
    if (typeof name === "string") out.push(name);
    // Dexie wraps the browser's error in `inner`.
    e = (e as { inner?: unknown }).inner;
  }
  return out;
}
