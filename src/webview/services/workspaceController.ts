import type { MolStudio } from "@molstudio/core";
import type { StudioWorkspaceHandle, WorkspaceTabSpec } from "@molstudio/react";
import type {
  LoadMessage,
  LoadTarget,
  WebviewToExtensionMessage,
} from "../../shared/webviewProtocol";
import { ViewerController } from "./viewerController";

type Reporter = (message: WebviewToExtensionMessage) => void;

/**
 * Routes load requests to the workspace tab they target. Every tab gets its own serial
 * `ViewerController`, so loading in one tab never blocks another.
 *
 * Tab lifetime rules:
 * - The initial tab carries no title promise, so the first open batch closes it and takes
 *   over a fresh tab titled after its files; adds into it beforehand mark it as used.
 * - A batch is pinned to its tab by the first enqueued load, so the rest of the batch
 *   cannot scatter across tabs when the user switches focus mid-batch.
 * - Closing a tab disposes its controller: queued loads fail at once and the load in
 *   flight fails as soon as the viewer's promise settles, instead of hanging until timeout.
 */
export class WorkspaceController {
  private workspace: StudioWorkspaceHandle | null = null;
  private readonly controllers = new Map<string, ViewerController>();
  private readonly studios = new Map<string, MolStudio>();
  private readonly batchBindings = new Map<string, string>();
  private activeTabId: string | null = null;
  private initialTabId: string | null = null;
  private readonly pending: LoadMessage[] = [];
  private mounted = false;

  constructor(private readonly report: Reporter) {}

  /**
   * Binds the workspace handle and the initial tab's viewer, then flushes buffered messages.
   * The extension only sends loads after the `ready` message `mount` posts, so the buffer
   * is a safety net for same-tick messages.
   */
  mount(workspace: StudioWorkspaceHandle, tab: WorkspaceTabSpec, studio: MolStudio): void {
    if (this.mounted) {
      return;
    }
    this.mounted = true;
    this.workspace = workspace;
    this.studios.set(tab.id, studio);
    this.activeTabId = tab.id;
    this.initialTabId = tab.id;
    const buffered = this.pending.splice(0);
    for (const message of buffered) {
      this.enqueue(message);
    }
    this.report({ command: "ready" });
  }

  /** Registers each tab's viewer. The active tab only changes when focus actually moves. */
  handleTabReady(tab: WorkspaceTabSpec, studio: MolStudio): void {
    this.studios.set(tab.id, studio);
  }

  /** The workspace switches tabs internally; only the id matters here. */
  handleActiveTab(tab: WorkspaceTabSpec | null): void {
    if (tab) {
      this.activeTabId = tab.id;
    }
  }

  /**
   * Drops everything tied to a closed tab and fails its loads loudly: the controller is
   * disposed, so queued requests settle immediately and the one in flight settles as soon
   * as the viewer's promise returns. Batch bindings intentionally survive, so the rest of
   * a batch whose tab the user closed fails instead of silently reopening a replacement.
   */
  handleTabClosed(tab: WorkspaceTabSpec): void {
    this.studios.delete(tab.id);
    this.controllers.get(tab.id)?.dispose();
    this.controllers.delete(tab.id);
    if (this.initialTabId === tab.id) {
      this.initialTabId = null;
    }
  }

  /** The id of the tab a viewer instance belongs to, for actions the viewer itself initiates. */
  tabIdOf(studio: MolStudio | null): string | undefined {
    if (!studio) {
      return undefined;
    }
    for (const [tabId, candidate] of this.studios) {
      if (candidate === studio) {
        return tabId;
      }
    }
    return undefined;
  }

  enqueue(message: LoadMessage): void {
    if (!this.mounted) {
      this.pending.push(message);
      return;
    }
    const controller = this.controllerFor(message.target);
    if (controller) {
      controller.enqueue(message);
    } else {
      this.reportFailure(message, "the tab is already closed");
    }
  }

  private reportFailure(message: LoadMessage, reason: string): void {
    const tabId = this.tabIdOfTarget(message.target);
    this.report({
      command: "loadResult",
      requestId: message.requestId,
      success: false,
      error: `Failed to load ${"label" in message ? message.label : message.accession}: ${reason}`,
      ...(tabId ? { tabId } : {}),
    });
  }

  private tabIdOfTarget(target: LoadTarget): string | undefined {
    switch (target.mode) {
      case "tab":
        return target.tabId;
      case "current":
      case "new":
        return target.batchId ? this.batchBindings.get(target.batchId) : undefined;
    }
  }

  /** Resolves the controller for a target, or null when the target tab is already gone. */
  private controllerFor(target: LoadTarget): ViewerController | null {
    switch (target.mode) {
      case "new":
        return this.controllerForNewTab(target.batchId, target.tabTitle);
      case "current":
        return this.controllerForCurrentTab(target.batchId, target.tabTitle);
      case "tab": {
        const controller = this.controllerForTab(target.tabId, target.batchId);
        return controller;
      }
    }
  }

  /**
   * Loads in one batch share a tab. The first load of the first batch closes the unused
   * initial tab and takes over a fresh tab titled after the batch; later batches always
   * open one directly.
   */
  private controllerForNewTab(batchId: string, tabTitle: string): ViewerController | null {
    const existing = this.batchBindings.get(batchId);
    if (existing) {
      return this.controllerForTab(existing);
    }
    const tabId = this.openTab(tabTitle, { closeUnusedInitialTab: this.batchBindings.size === 0 });
    this.batchBindings.set(batchId, tabId);
    return this.controllerForTab(tabId);
  }

  /**
   * The initial tab is closed by the first open batch only while nothing uses it: an add
   * into it beforehand makes it a real working tab that must not disappear under the user.
   */
  private isUnusedInitialTab(tabId: string): boolean {
    return tabId === this.initialTabId;
  }

  /**
   * Loads into the active tab. The empty initial tab is a placeholder rather than a working
   * tab, so a titled load replaces it and takes its place in the strip; once anything loaded
   * into it, it stays. With no usable active tab, a fresh titled tab opens.
   */
  private controllerForCurrentTab(batchId?: string, tabTitle?: string): ViewerController | null {
    if (batchId) {
      const existing = this.batchBindings.get(batchId);
      if (existing) {
        return this.controllerForTab(existing);
      }
    }
    // The active tab counts as current even while its viewer is still mounting — the
    // controller queues the load until the backend resolves.
    const tabId = this.activeTabId;
    if (tabId && tabTitle !== undefined && this.isUnusedInitialTab(tabId)) {
      const freshId = this.openTab(tabTitle, { closeUnusedInitialTab: true });
      if (batchId) {
        this.batchBindings.set(batchId, freshId);
      }
      return this.controllerForTab(freshId);
    }
    const controller = tabId ? this.controllerForTab(tabId) : null;
    if (controller) {
      if (batchId) {
        this.batchBindings.set(batchId, tabId!);
      }
      return controller;
    }
    // No usable tab (e.g. the active one is already closed): open a fresh one.
    const freshId = this.openTab(tabTitle ?? "Untitled");
    if (batchId) {
      this.batchBindings.set(batchId, freshId);
    }
    return this.controllerForTab(freshId);
  }

  private openTab(title: string, options?: { closeUnusedInitialTab?: boolean }): string {
    const workspace = this.workspace;
    if (!workspace) {
      throw new Error("The workspace is not mounted.");
    }
    // Close before adding, so the replacement takes the initial tab's place in the strip.
    // The local record is cleared here instead of in the close callback: if the close is
    // vetoed or deferred, the tab is no longer unused either way once a batch replaces it.
    if (options?.closeUnusedInitialTab && this.initialTabId) {
      const closing = this.initialTabId;
      this.initialTabId = null;
      workspace.closeTab(closing);
    }
    const { tab, ready } = workspace.addTab({ title });
    this.controllers.set(
      tab.id,
      new ViewerController(
        ready.then((studio) => {
          this.studios.set(tab.id, studio);
          return studio;
        }),
        this.report,
        tab.id,
      ),
    );
    return tab.id;
  }

  /**
   * Returns the controller for a known tab, or null when the tab is already gone — a dead
   * end must never be cached, or it would poison the controller registry with zombies.
   * Routing the first load into a tab consumes the initial tab's "unused" status.
   */
  private controllerForTab(tabId: string, batchId?: string): ViewerController | null {
    if (!this.studios.has(tabId) && !this.controllers.has(tabId)) {
      return null;
    }
    let controller = this.controllers.get(tabId);
    if (!controller) {
      controller = new ViewerController(this.studios.get(tabId)!, this.report, tabId);
      this.controllers.set(tabId, controller);
    }
    if (this.isUnusedInitialTab(tabId)) {
      this.initialTabId = null;
    }
    if (batchId && !this.batchBindings.has(batchId)) {
      this.batchBindings.set(batchId, tabId);
    }
    return controller;
  }
}
