import * as assert from "assert";
import * as fs from "fs";
import * as vscode from "vscode";

interface HarnessChecks {
  geometry?: { ramaEvaluated: number; residues: number };
  confidence?: { mean?: number; normalized?: number; heatmapDim?: number; perResidue?: number };
  simulate?: { dims: number[] };
  mapModel?: { ccMask?: number; qScoreMean?: number; fscShells?: number; perResidueQ?: number };
  comparison?: { aligned: number; gdtTs?: number; lddtCa?: number };
  volumeStats?: { voxels: number; bins: number };
  fit?: { backend?: string; poses?: number; cc?: number; score?: number; maxCoordError?: number };
  webgl?: boolean;
  animation?: {
    format: string;
    size?: number;
    hasFtyp?: boolean;
    error?: string;
    skipped?: string;
  };
  animationZip?: { size: number; hasZipMagic: boolean };
}

/**
 * Drives a real MolStudio inside a VS Code webview through the test-only harness bundle
 * (`src/webview/harness.ts`, built as dist/webview/harness.js), wired with the same engine
 * assets, blob workers and lazy wasm bytes as the studio viewer. This is the compatibility
 * proof for the compute features in the actual host environment: worker spawning under the
 * webview CSP, wasm compilation, WebCodecs/WebGL availability, and result correctness on
 * synthetic fixtures whose expected values come from MolStudio's own upstream test suite.
 */
suite("Studio engines in the webview", () => {
  test("metrics, FlashVESPER fitting and animation export compute correct results", async function (this: Mocha.Context) {
    this.timeout(120000);
    const extensionUri = vscode.extensions.getExtension("shuuul.bioviewer")!.extensionUri;
    const harnessUri = vscode.Uri.joinPath(extensionUri, "dist", "webview", "harness.js");
    assert.ok(fs.existsSync(harnessUri.fsPath), `the build is missing ${harnessUri.fsPath}`);

    const panel = vscode.window.createWebviewPanel(
      "studioEngines",
      "studio engines",
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        localResourceRoots: [vscode.Uri.joinPath(extensionUri, "dist")],
      },
    );
    const webview = panel.webview;
    const nonce = "studioEnginesNonce";
    const asset = (...segments: string[]): string =>
      webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, "dist", ...segments)).toString();
    const engines = {
      surface: {
        wasmUrl: asset("molstudio", "molstudio-wasm-engine.wasm"),
        workerUrl: asset("webview", "molstudio-worker.js"),
      },
      metrics: {
        wasmUrl: asset("molstudio", "molstudio-metrics.wasm"),
        workerUrl: asset("webview", "molstudio-metrics-worker.js"),
      },
      vesper: {
        wasmUrl: asset("molstudio", "molstudio-vesper.wasm"),
        workerUrl: asset("webview", "molstudio-vesper-worker.js"),
        cpuWorkerUrl: asset("webview", "molstudio-vesper-cpu-worker.js"),
      },
      trajectory: {
        wasmUrl: asset("molstudio", "molstudio-trajectory.wasm"),
        workerUrl: asset("webview", "molstudio-trajectory-worker.js"),
      },
    };
    // Keep the CSP in sync with src/webview/bioviewer.html, plus blob/media for video frames.
    webview.html = `<!DOCTYPE html><html><head>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource} https: data: blob:; media-src blob:; style-src ${webview.cspSource} 'unsafe-inline'; script-src ${webview.cspSource} 'nonce-${nonce}' 'wasm-unsafe-eval'; connect-src ${webview.cspSource} https: data: blob:; font-src ${webview.cspSource}; worker-src ${webview.cspSource} blob:;">
</head><body>
<script nonce="${nonce}" src="${webview.asWebviewUri(harnessUri)}"></script>
<script nonce="${nonce}">
const api = acquireVsCodeApi();
const timer = setTimeout(() => api.postMessage({ done: true, ok: false, error: "timed out" }), 100000);
window.bioviewerHarness.run(${JSON.stringify(engines)}).then((result) => {
  clearTimeout(timer);
  api.postMessage({ done: true, ...result });
}).catch((error) => {
  clearTimeout(timer);
  api.postMessage({ done: true, ok: false, error: error.message });
});
</script></body></html>`;

    try {
      const result = await new Promise<{ ok: boolean; error?: string; checks?: HarnessChecks }>(
        (resolve, reject) => {
          const timeout = setTimeout(
            () => reject(new Error("timed out waiting for the webview")),
            110000,
          );
          const subscription = webview.onDidReceiveMessage(
            (message: { done?: boolean; ok?: boolean; error?: string; checks?: HarnessChecks }) => {
              if (message.done !== true) {
                return;
              }
              clearTimeout(timeout);
              subscription.dispose();
              resolve({ ok: message.ok === true, error: message.error, checks: message.checks });
            },
          );
        },
      );

      assert.strictEqual(result.ok, true, result.error ?? "the harness failed");
      const checks = result.checks ?? {};

      // Metrics: the geometry kernel evaluates the 12-residue synthetic helix.
      assert.ok(
        (checks.geometry?.ramaEvaluated ?? 0) >= 8,
        `geometry: expected >= 8 evaluated residues, got ${JSON.stringify(checks.geometry)}`,
      );
      assert.strictEqual(checks.geometry?.residues, 12);
      // Prediction confidence: 0-1 pLDDT in B-factors normalizes to a ~91 mean on the 0-100 scale.
      assert.ok(
        Math.abs((checks.confidence?.mean ?? 0) - 91) < 1,
        `confidence: expected mean pLDDT ~91, got ${JSON.stringify(checks.confidence)}`,
      );
      assert.strictEqual(checks.confidence?.normalized, 100);
      assert.strictEqual(checks.confidence?.heatmapDim, 12);
      // Cryo-EM: the model must fit its own simulated map (upstream thresholds).
      assert.ok(
        (checks.mapModel?.ccMask ?? 0) > 0.6,
        `map-model: expected ccMask > 0.6, got ${JSON.stringify(checks.mapModel)}`,
      );
      assert.ok(
        (checks.mapModel?.qScoreMean ?? 0) > 0.1,
        `map-model: expected qScoreMean > 0.1, got ${JSON.stringify(checks.mapModel)}`,
      );
      assert.ok((checks.mapModel?.fscShells ?? 0) > 2);
      // Comparison: the same helix shifted by 0.4 A superposes nearly perfectly.
      assert.strictEqual(checks.comparison?.aligned, 12);
      assert.ok(
        (checks.comparison?.gdtTs ?? 0) > 0.99,
        `comparison: expected GDT-TS > 0.99, got ${JSON.stringify(checks.comparison)}`,
      );
      assert.ok(
        (checks.comparison?.lddtCa ?? 0) > 0.99,
        `comparison: expected lDDT > 0.99, got ${JSON.stringify(checks.comparison)}`,
      );
      assert.ok(
        (checks.volumeStats?.voxels ?? 0) > 100,
        `volume stats: expected voxels, got ${JSON.stringify(checks.volumeStats)}`,
      );
      assert.strictEqual(checks.volumeStats?.bins, 64);

      // FlashVESPER: the rigidly moved backbone fits back onto the reference map (upstream thresholds).
      assert.ok(
        (checks.fit?.poses ?? 0) > 0,
        `fit: expected ranked poses, got ${JSON.stringify(checks.fit)}`,
      );
      assert.ok(
        (checks.fit?.cc ?? 0) > 0.9,
        `fit: expected CC > 0.9, got ${JSON.stringify(checks.fit)}`,
      );
      assert.ok(
        (checks.fit?.maxCoordError ?? 99) < 1.0,
        `fit: expected max coordinate error < 1.0 A, got ${JSON.stringify(checks.fit)}`,
      );

      // Animation export: exactly one format must succeed. On this host MP4 encoding is
      // expected; a host without WebCodecs must then prove the PNG-ZIP fallback instead,
      // and a failure in both is never acceptable.
      const animation: NonNullable<HarnessChecks["animation"]> = checks.animation ?? {
        format: "mp4",
      };
      if (animation.error === undefined && animation.skipped === undefined) {
        // MP4 export ran: it must be a valid non-trivial ISOBMFF file, and the fallback must not also run.
        assert.strictEqual(
          animation.hasFtyp,
          true,
          `animation: expected a valid MP4, got ${JSON.stringify(animation)}`,
        );
        assert.ok(
          (animation.size ?? 0) > 500,
          `animation: the MP4 is suspiciously small (${animation.size} bytes)`,
        );
        assert.strictEqual(
          checks.animationZip,
          undefined,
          "animation: the fallback must not run when MP4 export succeeded",
        );
      } else {
        // WebCodecs unavailable or MP4 failed: the PNG-ZIP fallback must then prove itself,
        // so a broken exporter can never pass by falling back silently.
        assert.ok(
          checks.animationZip,
          `animation: MP4 failed (${animation.error ?? animation.skipped}) but no fallback result was reported`,
        );
        assert.strictEqual(
          checks.animationZip!.hasZipMagic,
          true,
          "animation: the PNG-ZIP export has no zip magic",
        );
        assert.ok(
          checks.animationZip!.size > 200,
          `animation: the PNG-ZIP export is suspiciously small (${checks.animationZip!.size} bytes)`,
        );
      }
    } finally {
      panel.dispose();
    }
  });
});
