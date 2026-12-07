import type { SaveFile } from "@molstudio/react";
import type {
  LoadMessage,
  SaveResultMessage,
  WebviewToExtensionMessage,
} from "../../shared/webviewProtocol";
import { isExtensionToWebviewMessage } from "../../shared/webviewProtocol";
import { getErrorMessage } from "../../shared/errors";
import { ViewerController, type ViewerBackend } from "./viewerController";
import { WorkspaceController } from "./workspaceController";

const vscode = acquireVsCodeApi();

/** Exported files at or above this size are gzipped before crossing back to the extension host. */
const SAVE_GZIP_MIN_BYTES = 256 * 1024;

async function gzip(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes.buffer as ArrayBuffer])
    .stream()
    .pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export function postToExtension(message: WebviewToExtensionMessage): void {
  vscode.postMessage(message);
}

/** What receives load requests: one controller for the classic viewer, the workspace router for the studio viewer. */
export interface LoadSink {
  enqueue(message: LoadMessage): void;
}

/**
 * Connects the webview to the extension for its whole lifetime: runs load requests once a viewer
 * is attached, forwards errors, and correlates image saves.
 */
export class ExtensionBridge {
  private sink: LoadSink | null = null;
  private readonly pendingSaves = new Map<
    string,
    { resolve: () => void; reject: (error: Error) => void }
  >();
  private nextSaveId = 0;

  constructor() {
    window.addEventListener("message", (event: MessageEvent<unknown>) => {
      if (!isExtensionToWebviewMessage(event.data)) {
        const command = (event.data as { command?: unknown } | null)?.command;
        if (typeof command === "string") {
          postToExtension({
            command: "error",
            error: `The viewer received a malformed ${command} message.`,
          });
        }
        return;
      }
      const message = event.data;
      if (message.command === "saveResult") {
        this.settleSave(message);
      } else if (this.sink) {
        this.sink.enqueue(message);
      } else {
        // The extension only sends loads after `ready`, which attaching posts.
        postToExtension({
          command: "loadResult",
          requestId: message.requestId,
          success: false,
          error: "The viewer has not started.",
        });
      }
    });
    window.addEventListener("error", (event) => {
      postToExtension({
        command: "error",
        error: `Webview error: ${event.error?.message ?? event.message}`,
      });
    });
    window.addEventListener("unhandledrejection", (event) => {
      postToExtension({
        command: "error",
        error: `Promise rejection: ${getErrorMessage(event.reason)}`,
      });
    });
  }

  /** Starts running load requests against the classic viewer. */
  attach(backend: ViewerBackend): void {
    this.sink = new ViewerController(backend, postToExtension);
    postToExtension({ command: "ready" });
  }

  /** Routes load requests to the workspace's per-tab viewers; `mount` on it posts `ready`. */
  attachWorkspace(workspace: WorkspaceController): void {
    this.sink = workspace;
  }

  /** Reports a viewer error; before the viewer is attached it fails the panel's startup. */
  reportError(error: Error): void {
    if (this.sink) {
      postToExtension({ command: "error", error: error.message });
    } else {
      postToExtension({ command: "startupFailed", error: error.message });
    }
  }

  saveFile: SaveFile = async (file, filename) => {
    const data = new Uint8Array(await file.arrayBuffer());
    // In remote sessions these bytes cross the network back to the extension host, so large
    // payloads are gzipped first; the host gunzips before writing. Small files cost more to
    // compress than they save.
    const gzipped = data.byteLength >= SAVE_GZIP_MIN_BYTES;
    const payload = gzipped ? await gzip(data) : data;
    const requestId = String(++this.nextSaveId);
    await new Promise<void>((resolve, reject) => {
      this.pendingSaves.set(requestId, { resolve, reject });
      postToExtension({
        command: "saveFile",
        requestId,
        filename,
        data: payload,
        ...(gzipped ? { gzipped } : {}),
      });
    });
  };

  private settleSave(message: SaveResultMessage): void {
    const pending = this.pendingSaves.get(message.requestId);
    if (!pending) {
      return;
    }
    this.pendingSaves.delete(message.requestId);
    if (message.success) {
      pending.resolve();
    } else {
      pending.reject(new Error(message.error));
    }
  }
}
