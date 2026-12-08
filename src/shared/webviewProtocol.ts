export type DatabaseCommand = "loadPdb" | "loadAlphaFoldDb" | "loadEmdb";
export type FileLoadCommand = "loadStructure" | "loadVolume" | "loadMarkers";

export interface FileLoad {
  command: FileLoadCommand;
  /** Raw file bytes; VS Code transfers typed arrays over postMessage without re-encoding. */
  data: Uint8Array;
  format: string;
  isCompressed: boolean;
  label: string;
}

/**
 * Where a load lands in the studio workspace:
 * - `new` opens a workspace tab (titled `tabTitle`); loads in one batch share a `batchId`.
 * - `current` loads into the active workspace tab, opening one when none exists; `tabTitle`
 *   names that tab when it has to be created.
 * - `tab` targets one tab by id, used for loads the viewer itself initiates.
 * The classic viewer has no tabs and ignores the target.
 */
export type LoadTarget =
  | { mode: "new"; batchId: string; tabTitle: string }
  | { mode: "current"; batchId?: string; tabTitle?: string }
  | { mode: "tab"; tabId: string; batchId?: string };

export type LoadPayload =
  | { command: DatabaseCommand; accession: string; target: LoadTarget }
  | (FileLoad & { target: LoadTarget });

export type LoadMessage = LoadPayload & { requestId: string };

export type SaveResultMessage =
  | { command: "saveResult"; requestId: string; success: true }
  | { command: "saveResult"; requestId: string; success: false; error: string };

export type ExtensionToWebviewMessage = LoadMessage | SaveResultMessage;

/** Viewer preferences the extension persists across panels and sessions. */
export interface ViewerSettings {
  customColors: string[];
  /** null follows the VS Code display language. */
  locale: string | null;
}

/** The assets of one wasm engine the studio viewer runs, served from the extension's dist/. */
export interface EngineAssetConfig {
  /** Webview URI of the wasm module. */
  wasmUrl: string;
  /** Webview URI of the module worker that runs the wasm engine off the main thread. */
  workerUrl: string;
  /** FlashVESPER only: its CPU sub-worker script. */
  cpuWorkerUrl?: string;
}

/** Injected into the webview HTML so the first render already uses the user's settings. */
export interface WebviewConfig {
  settings: ViewerSettings;
  displayLanguage: string;
  engines: {
    surface: EngineAssetConfig;
    metrics: EngineAssetConfig;
    vesper: EngineAssetConfig;
    trajectory: EngineAssetConfig;
  };
}

function isEngineAssetConfig(value: unknown): value is EngineAssetConfig {
  return (
    isRecord(value) &&
    typeof value.wasmUrl === "string" &&
    value.wasmUrl.length > 0 &&
    typeof value.workerUrl === "string" &&
    value.workerUrl.length > 0 &&
    (value.cpuWorkerUrl === undefined || typeof value.cpuWorkerUrl === "string")
  );
}

/** The config is injected as an attribute, so it is parsed at the webview boundary. */
export function isWebviewConfig(value: unknown): value is WebviewConfig {
  return (
    isRecord(value) &&
    isViewerSettings(value.settings) &&
    typeof value.displayLanguage === "string" &&
    isRecord(value.engines) &&
    isEngineAssetConfig(value.engines.surface) &&
    isEngineAssetConfig(value.engines.metrics) &&
    isEngineAssetConfig(value.engines.vesper) &&
    isEngineAssetConfig(value.engines.trajectory)
  );
}

export type WebviewToExtensionMessage =
  | { command: "ready" }
  | { command: "startupFailed"; error: string }
  | { command: "error"; error: string }
  | { command: "info"; info: string }
  | { command: "debug"; message: string }
  | { command: "loadResult"; requestId: string; success: true; tabId?: string }
  | { command: "loadResult"; requestId: string; success: false; error: string; tabId?: string }
  | {
      command: "saveFile";
      requestId: string;
      filename: string;
      data: Uint8Array;
      gzipped?: boolean;
    }
  | { command: "updateSettings"; settings: ViewerSettings }
  /** The viewer's own file picker action; `tabId` scopes it to the workspace tab it was invoked in. */
  | { command: "openFiles"; tabId?: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function hasString(value: Record<string, unknown>, key: string): boolean {
  return typeof value[key] === "string";
}

export function isViewerSettings(value: unknown): value is ViewerSettings {
  return (
    isRecord(value) &&
    Array.isArray(value.customColors) &&
    value.customColors.every((color) => typeof color === "string") &&
    (value.locale === null || typeof value.locale === "string")
  );
}

function hasRequestId(value: Record<string, unknown>): boolean {
  return typeof value.requestId === "string" && value.requestId.trim().length > 0;
}

export function isWebviewToExtensionMessage(value: unknown): value is WebviewToExtensionMessage {
  if (!isRecord(value) || typeof value.command !== "string") {
    return false;
  }

  switch (value.command) {
    case "ready":
      return true;
    case "error":
    case "startupFailed":
      return hasString(value, "error");
    case "info":
      return hasString(value, "info");
    case "debug":
      return hasString(value, "message");
    case "loadResult":
      return (
        hasRequestId(value) &&
        (value.success === true || (value.success === false && hasString(value, "error"))) &&
        (value.tabId === undefined || typeof value.tabId === "string")
      );
    case "saveFile":
      return (
        hasRequestId(value) &&
        hasString(value, "filename") &&
        value.data instanceof Uint8Array &&
        (value.gzipped === undefined || typeof value.gzipped === "boolean")
      );
    case "updateSettings":
      return isViewerSettings(value.settings);
    case "openFiles":
      return value.tabId === undefined || typeof value.tabId === "string";
    default:
      return false;
  }
}

function isLoadTarget(value: unknown): value is LoadTarget {
  if (!isRecord(value) || typeof value.mode !== "string") {
    return false;
  }
  const optionalBatchId = value.batchId === undefined || typeof value.batchId === "string";
  switch (value.mode) {
    case "new":
      return hasString(value, "batchId") && hasString(value, "tabTitle");
    case "current":
      return (
        optionalBatchId && (value.tabTitle === undefined || typeof value.tabTitle === "string")
      );
    case "tab":
      return hasString(value, "tabId") && optionalBatchId;
    default:
      return false;
  }
}

export function isExtensionToWebviewMessage(value: unknown): value is ExtensionToWebviewMessage {
  if (!isRecord(value) || !hasRequestId(value)) {
    return false;
  }

  switch (value.command) {
    case "loadPdb":
    case "loadAlphaFoldDb":
    case "loadEmdb":
      return hasString(value, "accession") && isLoadTarget(value.target);
    case "loadStructure":
    case "loadVolume":
    case "loadMarkers":
      return (
        value.data instanceof Uint8Array &&
        hasString(value, "format") &&
        (value.command !== "loadMarkers" || value.format === "cmm") &&
        typeof value.isCompressed === "boolean" &&
        hasString(value, "label") &&
        isLoadTarget(value.target)
      );
    case "saveResult":
      return value.success === true || (value.success === false && hasString(value, "error"));
    default:
      return false;
  }
}
