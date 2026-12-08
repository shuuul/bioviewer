import * as assert from "assert";
import {
  isExtensionToWebviewMessage,
  isWebviewConfig,
  isWebviewToExtensionMessage,
} from "../../shared/webviewProtocol";

suite("BioViewer Load Protocol", () => {
  test("Requires request identifiers, valid targets and valid result payloads", () => {
    const target = { mode: "new", batchId: "batch-1", tabTitle: "file.cif" };
    assert.ok(
      isExtensionToWebviewMessage({
        command: "loadPdb",
        accession: "6giq",
        target,
        requestId: "1",
      }),
    );
    assert.ok(
      !isExtensionToWebviewMessage({ command: "loadPdb", accession: "6giq", requestId: "1" }),
    );
    assert.ok(!isExtensionToWebviewMessage({ command: "loadPdb", accession: "6giq", target }));
    assert.ok(
      !isExtensionToWebviewMessage({
        command: "loadPdb",
        accession: "6giq",
        target,
        requestId: " ",
      }),
    );
    assert.ok(
      isWebviewToExtensionMessage({ command: "loadResult", requestId: "1", success: true }),
    );
    assert.ok(
      isWebviewToExtensionMessage({
        command: "loadResult",
        requestId: "1",
        success: true,
        tabId: "tab-1",
      }),
    );
    assert.ok(
      isWebviewToExtensionMessage({
        command: "loadResult",
        requestId: "1",
        success: false,
        error: "Invalid file",
      }),
    );
    assert.ok(
      !isWebviewToExtensionMessage({ command: "loadResult", requestId: "1", success: false }),
    );
    assert.ok(
      !isWebviewToExtensionMessage({ command: "loadResult", requestId: "1", success: "true" }),
    );
    assert.ok(!isWebviewToExtensionMessage({ command: "loadResult", success: true }));
  });

  test("Validates each load target shape", () => {
    const base = { command: "loadPdb", accession: "6giq", requestId: "1" };
    assert.ok(
      isExtensionToWebviewMessage({
        ...base,
        target: { mode: "new", batchId: "b", tabTitle: "t" },
      }),
    );
    assert.ok(isExtensionToWebviewMessage({ ...base, target: { mode: "current" } }));
    assert.ok(
      isExtensionToWebviewMessage({
        ...base,
        target: { mode: "current", batchId: "b", tabTitle: "t" },
      }),
    );
    assert.ok(!isExtensionToWebviewMessage({ ...base, target: { mode: "current", tabTitle: 2 } }));
    assert.ok(isExtensionToWebviewMessage({ ...base, target: { mode: "tab", tabId: "tab-3" } }));
    assert.ok(!isExtensionToWebviewMessage({ ...base, target: { mode: "new", batchId: "b" } }));
    assert.ok(!isExtensionToWebviewMessage({ ...base, target: { mode: "new", tabTitle: "t" } }));
    assert.ok(!isExtensionToWebviewMessage({ ...base, target: { mode: "tab" } }));
    assert.ok(!isExtensionToWebviewMessage({ ...base, target: { mode: "unknown" } }));
    assert.ok(!isExtensionToWebviewMessage({ ...base, target: "new" }));
  });

  test("The saveFile message accepts an optional gzip flag", () => {
    assert.ok(
      isWebviewToExtensionMessage({
        command: "saveFile",
        requestId: "1",
        filename: "x.tif",
        data: new Uint8Array(4),
      }),
    );
    assert.ok(
      isWebviewToExtensionMessage({
        command: "saveFile",
        requestId: "1",
        filename: "x.tif",
        data: new Uint8Array(4),
        gzipped: true,
      }),
    );
    assert.ok(
      !isWebviewToExtensionMessage({
        command: "saveFile",
        requestId: "1",
        filename: "x.tif",
        data: new Uint8Array(4),
        gzipped: "yes",
      }),
    );
    assert.ok(
      !isWebviewToExtensionMessage({
        command: "saveFile",
        requestId: "1",
        filename: "x.tif",
        data: [1, 2],
      }),
    );
  });

  test("The openFiles message accepts an optional tab scope", () => {
    assert.ok(isWebviewToExtensionMessage({ command: "openFiles" }));
    assert.ok(isWebviewToExtensionMessage({ command: "openFiles", tabId: "tab-2" }));
    assert.ok(!isWebviewToExtensionMessage({ command: "openFiles", tabId: 2 }));
  });

  test("The webview config requires every engine's assets", () => {
    const engine = {
      wasmUrl: "https://test.invalid/wasm",
      workerUrl: "https://test.invalid/worker.js",
    };
    const config = {
      settings: { customColors: [], locale: null },
      displayLanguage: "en",
      engines: {
        surface: { ...engine },
        metrics: { ...engine },
        vesper: { ...engine, cpuWorkerUrl: "https://test.invalid/cpu-worker.js" },
        trajectory: { ...engine },
      },
    };
    assert.ok(isWebviewConfig(config));
    assert.ok(
      !isWebviewConfig({
        ...config,
        engines: { ...config.engines, metrics: { wasmUrl: engine.wasmUrl } },
      }),
    );
    assert.ok(
      !isWebviewConfig({
        ...config,
        engines: { ...config.engines, surface: { ...engine, workerUrl: "" } },
      }),
    );
    assert.ok(!isWebviewConfig({ ...config, engines: { surface: config.engines.surface } }));
    assert.ok(!isWebviewConfig({ ...config, settings: { customColors: [] } }));
  });
});
