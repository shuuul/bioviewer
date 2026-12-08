import { describe, expect, it, vi } from "vitest";
import type { MolStudio } from "@molstudio/core";
import type { StudioWorkspaceHandle, WorkspaceTabAdd, WorkspaceTabSpec } from "@molstudio/react";
import type { LoadMessage, WebviewToExtensionMessage } from "../../shared/webviewProtocol";
import { WorkspaceController } from "./workspaceController";

/** A minimal MolStudio stand-in: the routing logic only reads object counts. */
function stubStudio(objects: unknown[] = []): MolStudio {
  return {
    getSnapshot: () => ({ objects }),
  } as unknown as MolStudio;
}

function makeWorkspace() {
  const added: Array<{
    spec?: Omit<WorkspaceTabSpec, "id">;
    resolve: (studio: MolStudio) => void;
    reject: (error: Error) => void;
  }> = [];
  let seq = 1;
  const handle: StudioWorkspaceHandle = {
    addTab(spec) {
      const id = `tab-new-${seq++}`;
      let resolve!: (studio: MolStudio) => void;
      let reject!: (error: Error) => void;
      const ready = new Promise<MolStudio>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      added.push({ spec, resolve, reject });
      const add: WorkspaceTabAdd = { tab: { id, title: spec?.title ?? "Untitled" }, ready };
      return add;
    },
    closeTab: vi.fn(),
  };
  return { handle, added };
}

function load(target: LoadMessage["target"], label = "file.cif"): LoadMessage {
  return {
    command: "loadStructure",
    data: new Uint8Array(),
    format: "mmcif",
    isCompressed: false,
    label,
    target,
    requestId: `r-${Math.random()}`,
  };
}

function makeBackend(loadImpl?: () => Promise<void>, objects: unknown[] = [{}]) {
  return {
    plugin: {},
    loadPdb: vi.fn(async () => {}),
    loadAlphaFoldDb: vi.fn(async () => {}),
    loadEmdb: vi.fn(async () => {}),
    loadStructure: vi.fn(loadImpl ?? (async () => {})),
    loadVolume: vi.fn(async () => {}),
    loadMarkers: vi.fn(async () => {}),
    getSnapshot: () => ({ objects }),
  };
}

function mountController(objects: unknown[] = []) {
  const messages: WebviewToExtensionMessage[] = [];
  const controller = new WorkspaceController((message) => messages.push(message));
  const { handle, added } = makeWorkspace();
  const tab: WorkspaceTabSpec = { id: "tab-1", title: "Tab 1" };
  const studio = makeBackend(undefined, objects) as unknown as MolStudio;
  controller.mount(handle, tab, studio);
  return { controller, handle, added, messages, tab, studio };
}

const results = (messages: WebviewToExtensionMessage[]) =>
  messages.filter((m) => m.command === "loadResult");

describe("WorkspaceController", () => {
  it("posts ready on mount", () => {
    const { messages } = mountController();
    expect(messages.some((m) => m.command === "ready")).toBe(true);
  });

  it("buffers messages before mount and loads them after", async () => {
    const messages: WebviewToExtensionMessage[] = [];
    const controller = new WorkspaceController((message) => messages.push(message));
    controller.enqueue(load({ mode: "new", batchId: "b1", tabTitle: "x.cif" }));
    expect(results(messages)).toHaveLength(0);
    const { handle, added } = makeWorkspace();
    const backend = makeBackend(undefined, []);
    const studio = backend as unknown as MolStudio;
    controller.mount(handle, { id: "tab-1", title: "Tab 1" }, studio);
    await vi.waitFor(() => expect(added).toHaveLength(1));
    added[0].resolve(makeBackend() as unknown as MolStudio);
    await vi.waitFor(() => expect(results(messages)).toHaveLength(1));
    expect(results(messages)[0]).toMatchObject({ success: true, tabId: "tab-new-1" });
    expect(backend.loadStructure).not.toHaveBeenCalled();
  });

  it("the first batch replaces the untouched initial tab with a tab titled after its files", async () => {
    const { controller, added, messages, handle } = mountController();
    controller.enqueue(load({ mode: "new", batchId: "b1", tabTitle: "a.cif" }, "a.cif"));
    controller.enqueue(load({ mode: "new", batchId: "b1", tabTitle: "a.cif" }, "b.cif"));
    await vi.waitFor(() => expect(added).toHaveLength(1));
    expect(added[0].spec?.title).toBe("a.cif");
    expect(handle.closeTab).toHaveBeenCalledWith("tab-1");
    added[0].resolve(makeBackend() as unknown as MolStudio);
    await vi.waitFor(() => expect(results(messages)).toHaveLength(2));
    expect(
      results(messages).every(
        (m) => m.command === "loadResult" && "tabId" in m && m.tabId === "tab-new-1",
      ),
    ).toBe(true);
  });

  it("an add into the initial tab preserves it, so the first open batch leaves it alone", async () => {
    const { controller, added, messages, handle } = mountController();
    controller.enqueue(load({ mode: "current" }));
    await vi.waitFor(() => expect(results(messages)).toHaveLength(1));
    expect(results(messages)[0]).toMatchObject({ success: true, tabId: "tab-1" });
    controller.enqueue(load({ mode: "new", batchId: "b1", tabTitle: "a.cif" }, "a.cif"));
    await vi.waitFor(() => expect(added).toHaveLength(1));
    expect(handle.closeTab).not.toHaveBeenCalled();
    expect(added[0].spec?.title).toBe("a.cif");
  });

  it("opens a new workspace tab for a second batch, titled by the batch", async () => {
    const { controller, added, messages } = mountController([{}]);
    controller.enqueue(load({ mode: "new", batchId: "b2", tabTitle: "protein.cif" }));
    await vi.waitFor(() => expect(added).toHaveLength(1));
    expect(added[0].spec?.title).toBe("protein.cif");
    // The load waits until the tab's viewer mounts, then completes in that tab.
    expect(results(messages)).toHaveLength(0);
    added[0].resolve(makeBackend() as unknown as MolStudio);
    await vi.waitFor(() => expect(results(messages)).toHaveLength(1));
    expect(results(messages)[0]).toMatchObject({ success: true, tabId: "tab-new-1" });
  });

  it("a titled current load replaces the untouched initial tab", async () => {
    const { controller, added, messages, handle } = mountController();
    controller.enqueue(load({ mode: "current", batchId: "b1", tabTitle: "a.cif" }, "a.cif"));
    controller.enqueue(load({ mode: "current", batchId: "b1", tabTitle: "a.cif" }, "b.cif"));
    await vi.waitFor(() => expect(added).toHaveLength(1));
    expect(added[0].spec?.title).toBe("a.cif");
    expect(handle.closeTab).toHaveBeenCalledWith("tab-1");
    added[0].resolve(makeBackend() as unknown as MolStudio);
    await vi.waitFor(() => expect(results(messages)).toHaveLength(2));
    expect(results(messages).every((m) => "tabId" in m && m.tabId === "tab-new-1")).toBe(true);
  });

  it("a titled current load keeps a tab that already loaded", async () => {
    const { controller, added, messages } = mountController();
    controller.enqueue(load({ mode: "current" }));
    await vi.waitFor(() => expect(results(messages)).toHaveLength(1));
    controller.enqueue(load({ mode: "current", batchId: "b1", tabTitle: "a.cif" }, "a.cif"));
    await vi.waitFor(() => expect(results(messages)).toHaveLength(2));
    expect(added).toHaveLength(0);
    expect(results(messages).every((m) => "tabId" in m && m.tabId === "tab-1")).toBe(true);
  });

  it("loads into the active tab for the current target", async () => {
    const { controller, messages } = mountController([{}]);
    controller.enqueue(load({ mode: "current" }));
    await vi.waitFor(() => expect(results(messages)).toHaveLength(1));
    expect(results(messages)[0]).toMatchObject({ success: true, tabId: "tab-1" });
  });

  it("switches the current target when the workspace activates another tab", async () => {
    const { controller, messages, added } = mountController([{}]);
    // Simulate a second tab the workspace opened and registered.
    controller.handleTabReady(
      { id: "tab-new-1", title: "other" },
      makeBackend() as unknown as MolStudio,
    );
    controller.handleActiveTab({ id: "tab-1", title: "Tab 1" });
    controller.enqueue(load({ mode: "current" }));
    await vi.waitFor(() => expect(results(messages)).toHaveLength(1));
    expect(results(messages)[0]).toMatchObject({ tabId: "tab-1" });
    expect(added).toHaveLength(0);
  });

  it("routes tab-targeted loads to the exact tab", async () => {
    const { controller, messages } = mountController([{}]);
    const otherBackend = makeBackend();
    controller.handleTabReady({ id: "tab-x", title: "X" }, otherBackend as unknown as MolStudio);
    controller.enqueue(load({ mode: "tab", tabId: "tab-x" }));
    await vi.waitFor(() => expect(results(messages)).toHaveLength(1));
    expect(results(messages)[0]).toMatchObject({ success: true, tabId: "tab-x" });
    expect(otherBackend.loadStructure).toHaveBeenCalledOnce();
  });

  it("fails tab-targeted loads when the tab does not exist", async () => {
    const { controller, messages } = mountController([{}]);
    controller.enqueue(load({ mode: "tab", tabId: "tab-gone" }));
    await vi.waitFor(() => expect(results(messages)).toHaveLength(1));
    expect(results(messages)[0]).toMatchObject({ success: false });
    expect((results(messages)[0] as { error: string }).error).toContain("closed");
  });

  it("fails queued loads when their new tab is closed before mounting", async () => {
    const { controller, added, messages } = mountController([{}]);
    controller.enqueue(load({ mode: "new", batchId: "b3", tabTitle: "doomed.cif" }));
    await vi.waitFor(() => expect(added).toHaveLength(1));
    added[0].reject(new Error("The tab was closed before its viewer was ready."));
    await vi.waitFor(() => expect(results(messages)).toHaveLength(1));
    expect(results(messages)[0]).toMatchObject({ success: false });
    expect((results(messages)[0] as { error: string }).error).toContain("closed");
  });

  it("runs loads in different tabs concurrently while serializing within one tab", async () => {
    const { controller } = mountController([{}]);
    const order: string[] = [];
    const slow = {
      plugin: {},
      loadPdb: vi.fn(async () => {}),
      loadAlphaFoldDb: vi.fn(async () => {}),
      loadEmdb: vi.fn(async () => {}),
      loadStructure: vi.fn(async ({ label }: { label: string }) => {
        order.push(`start-${label}`);
        await new Promise((resolve) => setTimeout(resolve, label === "a" ? 30 : 5));
        order.push(`end-${label}`);
      }),
      loadVolume: vi.fn(async () => {}),
      loadMarkers: vi.fn(async () => {}),
      getSnapshot: () => ({ objects: [{}] }),
    };
    controller.handleTabReady({ id: "tab-x", title: "X" }, slow as unknown as MolStudio);
    controller.handleTabReady({ id: "tab-y", title: "Y" }, slow as unknown as MolStudio);
    controller.enqueue(load({ mode: "tab", tabId: "tab-x" }, "a"));
    controller.enqueue(load({ mode: "tab", tabId: "tab-x" }, "b"));
    controller.enqueue(load({ mode: "tab", tabId: "tab-y" }, "b"));
    await vi.waitFor(() => expect(order).toContain("end-b"), { timeout: 1000 });
    // Within tab-x, b must not start before a finishes; tab-y's own b runs concurrently
    // with tab-x's slow a, so both "start-b" entries appear before the slow load ends.
    expect(order[0]).toBe("start-a");
    expect(order.slice(1, 3)).toEqual(expect.arrayContaining(["start-b", "end-b"]));
    expect(order.indexOf("end-a")).toBeGreaterThan(order.indexOf("end-b"));
    expect(order[order.length - 2]).toBe("start-b");
    expect(order[order.length - 1]).toBe("end-b");
  });

  it("reports load failures per file without losing the rest of the batch", async () => {
    const messages: WebviewToExtensionMessage[] = [];
    const controller = new WorkspaceController((message) => messages.push(message));
    const { handle } = makeWorkspace();
    let call = 0;
    const backend = makeBackend(async () => {
      call++;
      if (call === 1) {
        throw new Error("broken structure");
      }
    });
    controller.mount(handle, { id: "tab-1", title: "Tab 1" }, backend as unknown as MolStudio);
    // The initial tab has objects in this backend's snapshot, but routing is by mount-time emptiness:
    // mount captured the studio already, so force a tab target instead.
    controller.enqueue(load({ mode: "tab", tabId: "tab-1" }, "bad.cif"));
    controller.enqueue(load({ mode: "tab", tabId: "tab-1" }, "good.cif"));
    await vi.waitFor(() => expect(results(messages)).toHaveLength(2));
    const [first, second] = results(messages);
    expect(first).toMatchObject({ success: false });
    expect((first as { error: string }).error).toContain("broken structure");
    expect(second).toMatchObject({ success: true });
  });

  it("identifies the tab of a viewer instance", () => {
    const { controller, studio } = mountController([{}]);
    expect(controller.tabIdOf(studio)).toBe("tab-1");
    expect(controller.tabIdOf(stubStudio())).toBeUndefined();
    expect(controller.tabIdOf(null)).toBeUndefined();
  });
});

describe("WorkspaceController tab closing", () => {
  it("fails later loads for a closed tab instead of reviving it", async () => {
    const messages: WebviewToExtensionMessage[] = [];
    const controller = new WorkspaceController((message) => messages.push(message));
    const { handle, added } = makeWorkspace();
    controller.mount(
      handle,
      { id: "tab-1", title: "Tab 1" },
      makeBackend(undefined, [{}]) as unknown as MolStudio,
    );
    controller.enqueue(load({ mode: "new", batchId: "b1", tabTitle: "x.cif" }));
    await vi.waitFor(() => expect(added).toHaveLength(1));
    added[0].resolve(makeBackend() as unknown as MolStudio);
    await vi.waitFor(() => expect(results(messages)).toHaveLength(1));
    expect(results(messages)[0]).toMatchObject({ success: true, tabId: "tab-new-1" });

    // The user closes that tab: the rest of the batch must fail, not reopen a replacement.
    controller.handleTabClosed({ id: "tab-new-1", title: "x.cif" });
    controller.enqueue(load({ mode: "new", batchId: "b1", tabTitle: "x.cif" }, "late.cif"));
    await vi.waitFor(() => expect(results(messages)).toHaveLength(2));
    expect(results(messages)[1]).toMatchObject({ success: false, tabId: "tab-new-1" });
    expect((results(messages)[1] as { error: string }).error).toContain("closed");
    expect(added).toHaveLength(1);
  });

  it("fails tab-targeted loads after the tab closes and forgets the viewer", async () => {
    const messages: WebviewToExtensionMessage[] = [];
    const controller = new WorkspaceController((message) => messages.push(message));
    const { handle } = makeWorkspace();
    const studio = makeBackend() as unknown as MolStudio;
    controller.mount(handle, { id: "tab-1", title: "Tab 1" }, studio);
    controller.handleTabReady({ id: "tab-x", title: "X" }, makeBackend() as unknown as MolStudio);
    controller.handleTabClosed({ id: "tab-x", title: "X" });
    controller.enqueue(load({ mode: "tab", tabId: "tab-x" }));
    await vi.waitFor(() => expect(results(messages)).toHaveLength(1));
    expect(results(messages)[0]).toMatchObject({ success: false });
  });

  it("a new batch after closing opens a fresh tab", async () => {
    const messages: WebviewToExtensionMessage[] = [];
    const controller = new WorkspaceController((message) => messages.push(message));
    const { handle, added } = makeWorkspace();
    controller.mount(
      handle,
      { id: "tab-1", title: "Tab 1" },
      makeBackend(undefined, [{}]) as unknown as MolStudio,
    );
    controller.enqueue(load({ mode: "new", batchId: "b1", tabTitle: "x.cif" }));
    await vi.waitFor(() => expect(added).toHaveLength(1));
    added[0].resolve(makeBackend() as unknown as MolStudio);
    controller.handleTabClosed({ id: "tab-new-1", title: "x.cif" });
    controller.enqueue(load({ mode: "new", batchId: "b2", tabTitle: "y.cif" }));
    await vi.waitFor(() => expect(added).toHaveLength(2));
    expect(added[1].spec?.title).toBe("y.cif");
  });
});

describe("WorkspaceController batch pinning and close disposal", () => {
  it("pins a current-target batch to its first tab even when focus changes mid-batch", async () => {
    const messages: WebviewToExtensionMessage[] = [];
    const controller = new WorkspaceController((message) => messages.push(message));
    const { handle } = makeWorkspace();
    controller.mount(
      handle,
      { id: "tab-1", title: "Tab 1" },
      makeBackend(undefined, [{}]) as unknown as MolStudio,
    );
    controller.handleTabReady(
      { id: "tab-2", title: "Tab 2" },
      makeBackend(undefined, [{}]) as unknown as MolStudio,
    );

    // Slow first load in tab-1; the user focuses tab-2 while it runs. Only the first call
    // hangs — later files in the batch load normally once the first one finishes.
    let releaseFirst!: () => void;
    let firstCall = true;
    const firstBackend = makeBackend(
      () =>
        firstCall
          ? new Promise<void>((res) => {
              firstCall = false;
              releaseFirst = res;
            })
          : Promise.resolve(),
      [{}],
    );
    (controller as unknown as { studios: Map<string, unknown> }).studios.set("tab-1", firstBackend);

    controller.enqueue(load({ mode: "current", batchId: "add-1" }, "one.cif"));
    await vi.waitFor(() => expect(firstBackend.loadStructure).toHaveBeenCalledOnce());
    controller.handleActiveTab({ id: "tab-2", title: "Tab 2" });
    controller.enqueue(load({ mode: "current", batchId: "add-1" }, "two.cif"));

    releaseFirst();
    await vi.waitFor(() => expect(results(messages)).toHaveLength(2));
    expect(results(messages).every((m) => "tabId" in m && m.tabId === "tab-1")).toBe(true);
    expect(firstBackend.loadStructure).toHaveBeenCalledTimes(2);
  });

  it("routes current loads to a mounting tab instead of opening a replacement", async () => {
    const messages: WebviewToExtensionMessage[] = [];
    const controller = new WorkspaceController((message) => messages.push(message));
    const { handle, added } = makeWorkspace();
    controller.mount(
      handle,
      { id: "tab-1", title: "Tab 1" },
      makeBackend(undefined, [{}]) as unknown as MolStudio,
    );
    controller.enqueue(load({ mode: "new", batchId: "b1", tabTitle: "x.cif" }));
    await vi.waitFor(() => expect(added).toHaveLength(1));
    // The user focuses the new tab before its viewer has mounted, then adds a file.
    controller.handleActiveTab({ id: "tab-new-1", title: "x.cif" });
    controller.enqueue(load({ mode: "current" }, "add.cif"));
    added[0].resolve(makeBackend() as unknown as MolStudio);
    await vi.waitFor(() => expect(results(messages)).toHaveLength(2));
    // Both loads land in the same new tab; no stray Untitled tab was opened.
    expect(added).toHaveLength(1);
    expect(results(messages).every((m) => "tabId" in m && m.tabId === "tab-new-1")).toBe(true);
  });

  it("a background tab mounting does not steal the user's active tab", async () => {
    const messages: WebviewToExtensionMessage[] = [];
    const controller = new WorkspaceController((message) => messages.push(message));
    const { handle } = makeWorkspace();
    controller.mount(
      handle,
      { id: "tab-1", title: "Tab 1" },
      makeBackend(undefined, [{}]) as unknown as MolStudio,
    );
    // Both tabs exist; the user is looking at tab-2 when tab-bg's viewer reports ready.
    controller.handleTabReady(
      { id: "tab-2", title: "Tab 2" },
      makeBackend(undefined, [{}]) as unknown as MolStudio,
    );
    controller.handleActiveTab({ id: "tab-2", title: "Tab 2" });
    controller.handleTabReady(
      { id: "tab-bg", title: "Bg" },
      makeBackend(undefined, [{}]) as unknown as MolStudio,
    );
    controller.enqueue(load({ mode: "current" }));
    await vi.waitFor(() => expect(results(messages)).toHaveLength(1));
    expect(results(messages)[0]).toMatchObject({ success: true, tabId: "tab-2" });
  });

  it("closing a tab fails its queued and in-flight loads immediately", async () => {
    const messages: WebviewToExtensionMessage[] = [];
    const controller = new WorkspaceController((message) => messages.push(message));
    const { handle, added } = makeWorkspace();
    controller.mount(
      handle,
      { id: "tab-1", title: "Tab 1" },
      makeBackend(undefined, [{}]) as unknown as MolStudio,
    );
    controller.enqueue(load({ mode: "new", batchId: "b1", tabTitle: "x.cif" }));
    await vi.waitFor(() => expect(added).toHaveLength(1));
    // A backend whose load never settles, like a stalled network fetch.
    const stalled = makeBackend(() => new Promise<void>(() => {})) as unknown as MolStudio;
    added[0].resolve(stalled);
    await vi.waitFor(() =>
      expect(
        (stalled as unknown as ReturnType<typeof makeBackend>).loadStructure,
      ).toHaveBeenCalledOnce(),
    );
    controller.enqueue(load({ mode: "new", batchId: "b1", tabTitle: "x.cif" }, "late.cif"));
    // Close the tab mid-load: both the running and the queued request fail at once.
    controller.handleTabClosed({ id: "tab-new-1", title: "x.cif" });
    await vi.waitFor(() => expect(results(messages)).toHaveLength(2));
    expect(results(messages).every((m) => m.command === "loadResult" && m.success === false)).toBe(
      true,
    );
    expect((results(messages)[0] as { error: string }).error).toContain("closed");
  });
});
