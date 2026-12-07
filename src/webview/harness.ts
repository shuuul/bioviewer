import { MolStudio } from "@molstudio/core";
import type { WebviewConfig } from "../shared/webviewProtocol";
import { loadEngineAssets } from "./services/studioEngines";

/**
 * Test-only entry bundled to `dist/webview/harness.js` (not shipped in the production webview).
 * `window.bioviewerHarness` loads structures through a real `MolStudio` wired exactly like the
 * studio viewer — the same engine asset URLs, blob workers and lazy wasm bytes — and evaluates
 * the metrics, FlashVESPER fitting, and animation export features against synthetic inputs,
 * posting one result object back to the extension.
 */

interface HarnessAssetsConfig {
  surface: { wasmUrl: string; workerUrl: string };
  metrics: { wasmUrl: string; workerUrl: string };
  vesper: { wasmUrl: string; workerUrl: string; cpuWorkerUrl: string };
  trajectory: { wasmUrl: string; workerUrl: string };
}

declare global {
  interface Window {
    bioviewerHarness?: {
      run(config: HarnessAssetsConfig): Promise<Record<string, unknown>>;
    };
    acquireVsCodeApi?: undefined;
  }
}

const RES_NAMES = [
  "ALA",
  "LEU",
  "GLU",
  "SER",
  "VAL",
  "GLY",
  "LYS",
  "ASP",
  "PHE",
  "THR",
  "ASN",
  "TYR",
];

/** A compact helix backbone with plausible bond lengths; `bFactor` doubles as pLDDT (0-1 scale). */
function buildHelixPdb(nRes: number, shiftX: number, bFactor: number): string {
  const lines = ["HEADER    SYNTHETIC PEPTIDE"];
  let serial = 1;
  for (let i = 0; i < nRes; i++) {
    const x0 = i * 3.55 + shiftX;
    const alt = i % 2 === 0 ? 1 : -1;
    const positions: Array<[string, string, [number, number, number]]> = [
      ["N", "N", [x0, 0.25 * alt, 0]],
      ["CA", "C", [x0 + 1.45, 0.35 * alt, 0.25 * alt]],
      ["C", "C", [x0 + 2.35, -0.35 * alt, 0.45 * alt]],
      ["O", "O", [x0 + 2.2, -1.45 * alt, 0.9 * alt]],
    ];
    if (RES_NAMES[i % RES_NAMES.length] !== "GLY") {
      positions.push(["CB", "C", [x0 + 1.95, 1.75 * alt, -0.35 * alt]]);
    }
    for (const [name, element, [x, y, z]] of positions) {
      lines.push(
        `ATOM  ${String(serial++).padStart(5)}  ${name.padEnd(3)} ${RES_NAMES[i % RES_NAMES.length]} A${String(i + 1).padStart(4)}    ${x.toFixed(3).padStart(8)}${y.toFixed(3).padStart(8)}${z.toFixed(3).padStart(8)}  1.00${bFactor.toFixed(2).padStart(6)}           ${element.padStart(2)}`,
      );
    }
  }
  lines.push("END");
  return lines.join("\n") + "\n";
}

function lShapedBackboneCoords(): Array<[number, number, number]> {
  return [
    [-6, -3, -2],
    [-3, -3, -2],
    [0, -3, -2],
    [3, -3, -2],
    [6, -3, -2],
    [6, 0, -2],
    [6, 3, -1],
    [6, 6, 1],
    [3, 6, 3.5],
    [-2, 2, 4],
    [-4.5, 4, 2.5],
    [-1, -1.5, 1.5],
  ];
}

function buildBackbonePdb(coords: Array<[number, number, number]>): string {
  const lines = ["HEADER    VESPER TEST"];
  for (let i = 0; i < coords.length; i++) {
    const [x, y, z] = coords[i];
    const residue = RES_NAMES[i % RES_NAMES.length];
    const carbon = i % 3 !== 0;
    lines.push(
      `ATOM  ${String(i + 1).padStart(5)}  ${(carbon ? "CA" : "N").padEnd(3)} ${residue} A${String(i + 1).padStart(4)}    ${x.toFixed(3).padStart(8)}${y.toFixed(3).padStart(8)}${z.toFixed(3).padStart(8)}  1.00 20.00           ${(carbon ? "C" : "N").padStart(2)}`,
    );
  }
  lines.push("END");
  return lines.join("\n") + "\n";
}

function rotateDeg(
  point: [number, number, number],
  deg: number,
  translate: [number, number, number],
): [number, number, number] {
  // Rotation about the z axis is enough for a rigid fit fixture.
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const [x, y, z] = point;
  return [x * cos - y * sin + translate[0], x * sin + y * cos + translate[1], z + translate[2]];
}

function hasWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

async function blobBytes(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer());
}

export async function runHarness(config: HarnessAssetsConfig): Promise<Record<string, unknown>> {
  const engines = await loadEngineAssets(config as unknown as WebviewConfig["engines"]);
  const host = document.createElement("div");
  host.style.width = "320px";
  host.style.height = "240px";
  document.body.appendChild(host);
  const studio = await MolStudio.create(host, engines);
  const result: Record<string, unknown> = { ok: true, checks: {} as Record<string, unknown> };
  const checks = result.checks as Record<string, unknown>;
  try {
    // Metrics: geometry, prediction confidence, cryo-EM map-model fit, and comparison.
    await studio.loadStructure({
      data: buildHelixPdb(12, 0, 0.91),
      label: "modelA",
      format: "pdb",
    });
    await studio.loadStructure({
      data: buildHelixPdb(12, 0.4, 0.89),
      label: "modelB",
      format: "pdb",
    });
    const structures = studio.getSnapshot().objects.filter((object) => object.kind === "structure");
    const [modelA, modelB] = structures;

    const geometry = await studio.evaluateGeometryMetrics(modelA.id);
    checks.geometry = { ramaEvaluated: geometry.ramaEvaluated, residues: geometry.residues.length };

    const nRes = 12;
    const pae = Array.from({ length: nRes }, (_, i) =>
      Array.from({ length: nRes }, (_, j) => (Math.abs(i - j) <= 2 ? 0.2 : 0.4)),
    );
    const confidence = await studio.evaluatePredictionMetrics(modelA.id, {
      confidenceJson: { pae },
    });
    checks.confidence = {
      mean: confidence.plddt?.mean,
      normalized: confidence.plddt?.scaleNormalized,
      heatmapDim: confidence.paeHeatmapDim,
      perResidue: confidence.perResiduePlddt?.length,
    };

    const sim = await studio.simulateMap(modelA.id, {
      resolution: 3.5,
      voxelSpacing: 1.5,
      label: "sim-map",
    });
    checks.simulate = { dims: sim.dims };
    const mapMetrics = await studio.evaluateMapModelMetrics(modelA.id, sim.objectId, {
      resolution: 3.5,
      includeFsc: true,
    });
    checks.mapModel = {
      ccMask: mapMetrics.ccMask,
      qScoreMean: mapMetrics.qScoreMean,
      fscShells: mapMetrics.fsc?.shells.length,
      perResidueQ: mapMetrics.perResidueQ.length,
    };

    const comparison = await studio.evaluateComparisonMetrics(modelA.id, modelB.id, {
      method: "residue-number",
    });
    checks.comparison = {
      aligned: comparison.alignedResidues,
      gdtTs: comparison.gdtTs,
      lddtCa: comparison.lddtCa,
    };

    const volumeStats = await studio.computeVolumeStats(sim.objectId, 64);
    checks.volumeStats = { voxels: volumeStats.voxelCount, bins: volumeStats.bins.length };

    // FlashVESPER fitting: a rigidly moved backbone must fit back onto the reference map.
    const base = lShapedBackboneCoords();
    const moved = base.map((point) => rotateDeg(point, 30, [4, -3, 2]));
    await studio.loadStructure({ data: buildBackbonePdb(base), label: "ref.pdb", format: "pdb" });
    await studio.loadStructure({ data: buildBackbonePdb(moved), label: "mob.pdb", format: "pdb" });
    const all = studio.getSnapshot().objects.filter((object) => object.kind === "structure");
    const refStruct = all.find((object) => object.label === "ref.pdb")!;
    const mobStruct = all.find((object) => object.label === "mob.pdb")!;
    const refMap = await studio.simulateMap(refStruct.id, {
      resolution: 5.0,
      voxelSpacing: 1.5,
      label: "ref.mrc",
    });
    const fit = await studio.fitToMap(refMap.objectId, mobStruct.id, {
      refThreshold: 0.4,
      tgtThreshold: 0.4,
      voxelSpacing: 2.5,
      angleSpacing: 30,
      bandwidth: 10,
      bandLow: 2.5,
      bandHigh: 7.0,
      simResolution: 5.0,
      topN: 5,
      candidates: 64,
      ascentSteps: 80,
      refine: true,
      backend: "cpu",
    });
    const top = fit.poses[0];
    // The pose matrix is column-major and maps mobile coordinates onto the reference frame.
    let maxError = 0;
    if (top) {
      for (let i = 0; i < base.length; i++) {
        const [ax, ay, az] = moved[i];
        const m = top.matrix;
        const px = m[0] * ax + m[4] * ay + m[8] * az + m[12];
        const py = m[1] * ax + m[5] * ay + m[9] * az + m[13];
        const pz = m[2] * ax + m[6] * ay + m[10] * az + m[14];
        maxError = Math.max(
          maxError,
          Math.hypot(px - base[i][0], py - base[i][1], pz - base[i][2]),
        );
      }
    }
    checks.fit = {
      backend: fit.backend,
      poses: fit.poses.length,
      cc: top?.cc,
      score: top?.score,
      maxCoordError: maxError,
    };

    // Animation export: the video path needs WebGL frames; fall back to probing WebCodecs support.
    checks.webgl = hasWebGL();
    if (checks.webgl) {
      try {
        const mp4 = await studio.exportMotionAnimation({
          mode: "spin",
          axis: "y",
          control: "angle",
          angleDegrees: 60,
          durationSec: 1,
          fps: 10,
          format: "mp4",
          width: 128,
          height: 128,
          background: "viewer",
          axes: false,
        });
        const bytes = await blobBytes(mp4);
        checks.animation = {
          format: "mp4",
          size: bytes.length,
          hasFtyp:
            bytes.length > 8 &&
            String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]) === "ftyp",
        };
      } catch (error) {
        checks.animation = { format: "mp4", error: (error as Error).message };
        const zip = await studio.exportMotionAnimation({
          mode: "spin",
          axis: "y",
          control: "angle",
          angleDegrees: 45,
          durationSec: 1,
          fps: 5,
          format: "png-zip",
          width: 96,
          height: 96,
          background: "viewer",
          axes: false,
        });
        const bytes = await blobBytes(zip);
        checks.animationZip = {
          size: bytes.length,
          hasZipMagic: bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4b,
        };
      }
    } else {
      checks.animation = { format: "mp4", skipped: "no WebGL context in this test host" };
    }
  } catch (error) {
    result.ok = false;
    result.error = (error as Error).message;
  } finally {
    studio.dispose();
    host.remove();
  }
  return result;
}

window.bioviewerHarness = { run: runHarness };
