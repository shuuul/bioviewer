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
  const added: Array<{ spec?: Omit<WorkspaceTabSpec, "id">; resolve: (studio: MolStudio) => void; reject: (error: Error) => void }> = [];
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
    const { handle } = makeWorkspace();
    const backend = makeBackend(undefined, []);
    const studio = backend as unknown as MolStudio;
    controller.mount(handle, { id: "tab-1", title: "Tab 1" }, studio);
    await vi.waitFor(() => expect(results(messages)).toHaveLength(1));
    expect(results(messages)[0]).toMatchObject({ success: true, tabId: "tab-1" });
    expect(backend.loadStructure).toHaveBeenCalledOnce();
  });

  it("reuses the untouched initial tab for the first batch and keeps batch loads together", async () => {
    const { controller, added, messages, studio } = mountController();
    const backend = (studio as unknown as ReturnType<typeof makeBackend>);
    controller.enqueue(load({ mode: "new", batchId: "b1", tabTitle: "a.cif" }, "a.cif"));
    controller.enqueue(load({ mode: "new", batchId: "b1", tabTitle: "a.cif" }, "b.cif"));
    await vi.waitFor(() => expect(results(messages)).toHaveLength(2));
    expect(added).toHaveLength(0);
    expect(results(messages).every((m) => m.command === "loadResult" && "tabId" in m && m.tabId === "tab-1")).toBe(true);
    expect(backend.loadStructure).toHaveBeenCalledTimes(2);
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

  it("loads into the active tab for the current target", async () => {
    const { controller, messages } = mountController([{}]);
    controller.enqueue(load({ mode: "current" }));
    await vi.waitFor(() => expect(results(messages)).toHaveLength(1));
    expect(results(messages)[0]).toMatchObject({ success: true, tabId: "tab-1" });
  });

  it("switches the current target when the workspace activates another tab", async () => {
    const { controller, messages, added } = mountController([{}]);
    // Simulate a second tab the workspace opened and registered.
    controller.handleTabReady({ id: "tab-new-1", title: "other" }, makeBackend() as unknown as MolStudio);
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
    const batch = (label: string) =>
      load({ mode: "tab", tabId: "tab-x" }, label);
    controller.enqueue(batch("a"));
    controller.enqueue(batch("b"));
    await vi.waitFor(() => expect(order).toContain("end-b"), { timeout: 1000 });
    // Within one tab, b must not start before a finishes.
    expect(order).toEqual(["start-a", "end-a", "start-b", "end-b"]);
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
    controller.mount(handle, { id: "tab-1", title: "Tab 1" }, makeBackend(undefined, [{}]) as unknown as MolStudio);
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
    controller.mount(handle, { id: "tab-1", title: "Tab 1" }, makeBackend(undefined, [{}]) as unknown as MolStudio);
    controller.enqueue(load({ mode: "new", batchId: "b1", tabTitle: "x.cif" }));
    await vi.waitFor(() => expect(added).toHaveLength(1));
    added[0].resolve(makeBackend() as unknown as MolStudio);
    controller.handleTabClosed({ id: "tab-new-1", title: "x.cif" });
    controller.enqueue(load({ mode: "new", batchId: "b2", tabTitle: "y.cif" }));
    await vi.waitFor(() => expect(added).toHaveLength(2));
    expect(added[1].spec?.title).toBe("y.cif");
  });
});
