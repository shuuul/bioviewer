import type {
  MetricsEngineAssets,
  SurfaceEngineAssets,
  TrajectoryEngineAssets,
  VesperEngineAssets,
} from "@molstudio/core";
import type { EngineAssetConfig, WebviewConfig } from "../../shared/webviewProtocol";

async function fetchAsset(url: string, asset: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch the MolStudio ${asset} (HTTP ${response.status}).`);
  }
  return response;
}

async function fetchText(url: string, asset: string): Promise<string> {
  return (await fetchAsset(url, asset)).text();
}

/**
 * The Mol* compute engines need workers and wasm modules, but extension resources are
 * served from a different origin than the webview document (`vscode-webview://`), so a
 * worker and the wasm module cannot load them directly. Worker scripts are small and
 * fetched once at startup into blob: URLs, which share the webview's origin. Wasm
 * modules are large, so their bytes load lazily the first time a feature uses the
 * engine; engines accept a `wasmBytes` promise precisely for hosts like this.
 */
export interface StudioEngineAssets {
  surfaceEngine: SurfaceEngineAssets;
  metricsEngine: MetricsEngineAssets;
  vesperEngine: VesperEngineAssets;
  trajectoryEngine: TrajectoryEngineAssets;
}

interface BlobWorker {
  url: string;
  factory: () => Worker;
}

/** Fetches one worker script into a same-origin blob URL the engines can spawn workers from. */
async function blobWorker(url: string, asset: string): Promise<BlobWorker> {
  const blobUrl = URL.createObjectURL(
    new Blob([await fetchText(url, asset)], { type: "text/javascript" }),
  );
  return { url: blobUrl, factory: () => new Worker(blobUrl, { type: "module" }) };
}

/** Lazily fetches wasm bytes once; workers clone them without a second download. */
function lazyWasmBytes(url: string, asset: string): () => Promise<ArrayBuffer> {
  let pending: Promise<ArrayBuffer> | null = null;
  return () => {
    pending ??= fetchAsset(url, asset).then((response) => response.arrayBuffer());
    return pending;
  };
}

export async function loadEngineAssets(
  engines: WebviewConfig["engines"],
): Promise<StudioEngineAssets> {
  const [surfaceWorker, metricsWorker, vesperWorker, vesperCpuWorker, trajectoryWorker] =
    await Promise.all([
      blobWorker(engines.surface.workerUrl, "surface worker"),
      blobWorker(engines.metrics.workerUrl, "metrics worker"),
      blobWorker(engines.vesper.workerUrl, "FlashVESPER worker"),
      engines.vesper.cpuWorkerUrl
        ? blobWorker(engines.vesper.cpuWorkerUrl, "FlashVESPER CPU worker")
        : Promise.resolve(undefined),
      blobWorker(engines.trajectory.workerUrl, "trajectory worker"),
    ]);
  return {
    surfaceEngine: withLazyBytes(engines.surface, { makeWorker: surfaceWorker.factory }),
    metricsEngine: withLazyBytes(engines.metrics, { makeWorker: metricsWorker.factory }),
    vesperEngine: withLazyBytes(engines.vesper, {
      makeWorker: vesperWorker.factory,
      ...(vesperCpuWorker
        ? {
            // Main-thread orchestration spawns CPU workers through the factory;
            // inside the orchestrating worker they spawn by URL, which must be same-origin.
            makeCpuWorker: vesperCpuWorker.factory,
            cpuWorkerUrl: vesperCpuWorker.url,
          }
        : {}),
    }),
    trajectoryEngine: withLazyBytes(engines.trajectory, { makeWorker: trajectoryWorker.factory }),
  };
}

type WithBytes<T> = T & { wasmBytes: Promise<ArrayBuffer> };

/**
 * `wasmBytes` is a getter so the first access — when the engine actually starts — kicks
 * off the download; constructing the options object itself stays cheap.
 */
function withLazyBytes<T extends object>(config: EngineAssetConfig, assets: T): WithBytes<T> {
  const load = lazyWasmBytes(config.wasmUrl, "wasm engine");
  return Object.defineProperty(assets, "wasmBytes", {
    enumerable: true,
    get: () => load(),
  }) as WithBytes<T>;
}
