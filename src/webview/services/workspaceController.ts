import type { MolStudio } from "@molstudio/core";
import type { StudioWorkspaceHandle, WorkspaceTabSpec } from "@molstudio/react";
import type { LoadMessage, LoadTarget, WebviewToExtensionMessage } from "../../shared/webviewProtocol";
import { ViewerController } from "./viewerController";

type Reporter = (message: WebviewToExtensionMessage) => void;

/**
 * Routes load requests to the workspace tab they target. Every tab gets its own serial
 * `ViewerController`, so loading in one tab never blocks another. The workspace mounts
 * asynchronously: messages that arrive before then wait behind `whenReady`, which `mount`
 * resolves once the React ref and the initial tab's viewer are both up.
 */
export class WorkspaceController {
  private workspace: StudioWorkspaceHandle | null = null;
  private readonly controllers = new Map<string, ViewerController>();
  private readonly studios = new Map<string, MolStudio>();
  private readonly batchBindings = new Map<string, string>();
  private activeTabId: string | null = null;
  private resolveReady!: () => void;
  private readonly whenReady = new Promise<void>((resolve) => {
    this.resolveReady = resolve;
  });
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
    this.resolveReady();
    const buffered = this.pending.splice(0);
    for (const message of buffered) {
      this.enqueue(message);
    }
    this.report({ command: "ready" });
  }

  /** Tracks the workspace tab the "current" target follows, and registers each tab's viewer. */
  handleTabReady(tab: WorkspaceTabSpec, studio: MolStudio): void {
    this.studios.set(tab.id, studio);
    this.activeTabId = tab.id;
  }

  /** The workspace switches tabs internally; only the id matters here. */
  handleActiveTab(tab: WorkspaceTabSpec | null): void {
    if (tab) {
      this.activeTabId = tab.id;
    }
  }

  /**
   * Drops everything tied to a closed tab. In-flight loads then fail loudly when the disposed
   * viewer rejects them (MolStudio throws once disposed) instead of completing invisibly, and
   * later messages for the tab fail as unknown instead of reviving a dead queue.
   */
  handleTabClosed(tab: WorkspaceTabSpec): void {
    this.studios.delete(tab.id);
    this.controllers.delete(tab.id);
    // Batch bindings intentionally survive: the rest of a batch whose tab the user closed
    // must fail instead of silently reopening a replacement tab.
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
    controller.enqueue(message);
  }

  private controllerFor(target: LoadTarget): ViewerController {
    switch (target.mode) {
      case "new":
        return this.controllerForNewTab(target.batchId, target.tabTitle);
      case "current":
        return this.controllerForCurrentTab();
      case "tab":
        return this.controllerForTab(target.tabId);
    }
  }

  /**
   * Loads in one batch share a tab. The first load of the first batch reuses the untouched
   * initial tab; later batches always open a fresh one.
   */
  private controllerForNewTab(batchId: string, tabTitle: string): ViewerController {
    const existing = this.batchBindings.get(batchId);
    if (existing) {
      return this.controllerForTab(existing);
    }
    const tabId = this.reusableInitialTabId() ?? this.openTab(tabTitle);
    this.batchBindings.set(batchId, tabId);
    return this.controllerForTab(tabId);
  }

  /** The initial tab is reusable while nothing has loaded into it: opening files must not leave an empty first tab behind. */
  private reusableInitialTabId(): string | null {
    if (!this.mounted || this.batchBindings.size > 0) {
      return null;
    }
    const initialId = this.activeTabId;
    if (!initialId) {
      return null;
    }
    const studio = this.studios.get(initialId);
    if (!studio || studio.getSnapshot().objects.length > 0) {
      return null;
    }
    return initialId;
  }

  private controllerForCurrentTab(): ViewerController {
    const tabId = this.activeTabId;
    if (tabId && this.studios.has(tabId)) {
      return this.controllerForTab(tabId);
    }
    // No usable tab (e.g. its id never registered): open a fresh one.
    return this.controllerForTab(this.openTab("Untitled"));
  }

  private openTab(title: string): string {
    const workspace = this.workspace;
    if (!workspace) {
      throw new Error("The workspace is not mounted.");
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

  /** Returns the controller for a known tab; unknown ids mean the tab is already gone. */
  private controllerForTab(tabId: string): ViewerController {
    let controller = this.controllers.get(tabId);
    if (!controller) {
      const studio = this.studios.get(tabId);
      controller = studio
        ? new ViewerController(studio, this.report, tabId)
        : new ViewerController(Promise.reject(new Error("the tab does not exist")), this.report, tabId);
      this.controllers.set(tabId, controller);
    }
    return controller;
  }
}
