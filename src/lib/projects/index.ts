// Projects saved on the device. Pure helpers plus a Dexie store; no React.
export * from "./types";
export { openProjectStore, type ProjectStore } from "./store";
export { projectName, cleanName, storageMessage } from "./names";
export { projectToFile, projectFromFile, projectFileName, FILE_EXTENSION } from "./file";
