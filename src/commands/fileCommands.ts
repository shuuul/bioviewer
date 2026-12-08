import * as path from "path";
import { promisify } from "util";
import * as vscode from "vscode";
import { gzip } from "zlib";
import { BioViewerPanel } from "../panels/BioViewerPanel";
import { getErrorMessage } from "../shared/errors";
import {
  buildFileFilters,
  getFileConfig,
  getTrajectoryFileInfo,
  isSupportedFileName,
  type TrajectoryFileInfo,
} from "./fileTypes";
import type {
  FileLoad,
  LoadTarget,
  TrajectoryLoad,
  TrajectoryPartLoad,
} from "../shared/webviewProtocol";
import type { FileCommandArg } from "./types";

function resolveCommandFiles(fileArg?: FileCommandArg, selectedFiles?: vscode.Uri[]): vscode.Uri[] {
  if (Array.isArray(fileArg)) {
    return fileArg;
  }

  if (selectedFiles && selectedFiles.length > 0) {
    return selectedFiles;
  }

  if (fileArg) {
    return [fileArg];
  }

  return [];
}

/** Directory names never scanned when loading a folder recursively */
const SKIPPED_FOLDER_NAMES = new Set(["node_modules"]);

export async function findSupportedFolderFiles(folderUri: vscode.Uri): Promise<vscode.Uri[]> {
  const files: vscode.Uri[] = [];
  await collectSupportedFiles(folderUri, files);
  return files.sort((a, b) => a.fsPath.localeCompare(b.fsPath));
}

/** Finds the folder's supported files, telling the user when there are none. */
async function findFolderFilesOrNotify(
  folderUri: vscode.Uri,
  outputChannel: vscode.OutputChannel,
): Promise<vscode.Uri[]> {
  const files = await findSupportedFolderFiles(folderUri);
  if (files.length === 0) {
    void vscode.window.showInformationMessage(
      `No supported biological structure files found in folder: ${path.basename(folderUri.fsPath)}`,
    );
    outputChannel.appendLine(`no supported files found in folder: ${folderUri.fsPath}`);
  }
  return files;
}

async function collectSupportedFiles(folderUri: vscode.Uri, files: vscode.Uri[]): Promise<void> {
  const entries = await vscode.workspace.fs.readDirectory(folderUri);

  for (const [name, fileType] of entries) {
    // Only plain directories and files are followed; symlinks report
    // FileType.SymbolicLink, which keeps directory cycles out of the walk.
    if (fileType === vscode.FileType.Directory) {
      if (name.startsWith(".") || SKIPPED_FOLDER_NAMES.has(name)) {
        continue;
      }
      await collectSupportedFiles(vscode.Uri.joinPath(folderUri, name), files);
    } else if (fileType === vscode.FileType.File && isSupportedFileName(name)) {
      files.push(vscode.Uri.joinPath(folderUri, name));
    }
  }
}

async function selectFiles(outputChannel: vscode.OutputChannel): Promise<vscode.Uri[]> {
  outputChannel.appendLine("Prompting user to select files");

  const options: vscode.OpenDialogOptions = {
    canSelectMany: true,
    openLabel: "Open in BioViewer",
    title: "Select Biological Structure Files",
    filters: buildFileFilters(),
  };

  const result = await vscode.window.showOpenDialog(options);
  const fileCount = result?.length || 0;

  outputChannel.appendLine(`user selected ${fileCount} file(s)`);
  if (result && result.length > 0) {
    outputChannel.appendLine(
      `files selected: ${result.map((uri) => path.basename(uri.fsPath)).join(", ")}`,
    );
  }

  return result || [];
}

let nextBatchId = 0;

/** Every load in one command invocation shares a batch so the viewer keeps them in one tab. */
function newBatchId(): string {
  return `batch-${++nextBatchId}`;
}

/** Remote sessions gzip uncompressed files above this size before sending them to the local viewer. */
const REMOTE_GZIP_MIN_BYTES = 1024 * 1024;
const gzipAsync = promisify(gzip);

/**
 * The webview runs on the local machine, so in a remote session every byte crosses the network:
 * large uncompressed payloads are gzipped on the remote host and unpacked in the browser.
 * Already-compressed inputs and small files go as-is, since recompression costs more than it saves.
 */
export function shouldCompressForRemote(
  remoteName: string | undefined,
  isCompressed: boolean,
  byteLength: number,
): boolean {
  return (
    remoteName !== undefined &&
    remoteName !== "" &&
    !isCompressed &&
    byteLength >= REMOTE_GZIP_MIN_BYTES
  );
}

/** Reads a file into the load request the viewer expects. */
async function readFileLoad(
  fileUri: vscode.Uri,
  outputChannel: vscode.OutputChannel,
): Promise<FileLoad> {
  const fileName = path.basename(fileUri.fsPath);
  const fileConfig = getFileConfig(fileName);
  if (!fileConfig) {
    throw new Error(`Unsupported file format: ${fileName}`);
  }

  const bytes = await vscode.workspace.fs.readFile(fileUri);
  const sizeMB = (bytes.byteLength / (1024 * 1024)).toFixed(2);
  if (shouldCompressForRemote(vscode.env.remoteName, fileConfig.isCompressed, bytes.byteLength)) {
    const compressed = await gzipAsync(bytes, { level: 1 });
    outputChannel.appendLine(
      `read file: ${fileName} (${sizeMB} MB, sending ${(compressed.byteLength / (1024 * 1024)).toFixed(2)} MB gzip)`,
    );
    return { ...fileConfig, isCompressed: true, data: plainBytes(compressed) };
  }
  outputChannel.appendLine(`read file: ${fileName} (${sizeMB} MB, ${fileConfig.format})`);
  return { ...fileConfig, data: plainBytes(bytes) };
}

/** A Node Buffer's toJSON would make postMessage send a plain object instead of transferring bytes. */
function plainBytes(bytes: Uint8Array): Uint8Array {
  return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

/** Reads one topology or coordinate part of an MD trajectory, gzipping >1 MB in remote sessions. */
async function readTrajectoryPart(
  fileUri: vscode.Uri,
  info: TrajectoryFileInfo,
  outputChannel: vscode.OutputChannel,
): Promise<TrajectoryPartLoad> {
  const fileName = path.basename(fileUri.fsPath);
  const bytes = await vscode.workspace.fs.readFile(fileUri);
  const sizeMB = (bytes.byteLength / (1024 * 1024)).toFixed(2);
  if (shouldCompressForRemote(vscode.env.remoteName, info.isCompressed, bytes.byteLength)) {
    const compressed = await gzipAsync(bytes, { level: 1 });
    outputChannel.appendLine(
      `read trajectory part: ${fileName} (${sizeMB} MB, sending ${(compressed.byteLength / (1024 * 1024)).toFixed(2)} MB gzip)`,
    );
    return {
      data: plainBytes(compressed),
      format: info.format,
      isCompressed: true,
      isBinary: info.isBinary,
      label: fileName,
    };
  }
  outputChannel.appendLine(`read trajectory part: ${fileName} (${sizeMB} MB, ${info.format})`);
  return {
    data: plainBytes(bytes),
    format: info.format,
    isCompressed: info.isCompressed,
    isBinary: info.isBinary,
    label: fileName,
  };
}

interface PairedTrajectoryUri {
  modelUri: vscode.Uri;
  modelInfo: TrajectoryFileInfo;
  coordUri: vscode.Uri;
  coordInfo: TrajectoryFileInfo;
}

function modelPriority(info: TrajectoryFileInfo): number {
  if (info.pureTopology) {
    return 3;
  }
  return info.format === "gro" ? 2 : 1;
}

/** Pairs MD coordinate URIs with topology/structure URIs in the same batch or same parent folder. */
async function pairTrajectoryUris(
  files: vscode.Uri[],
): Promise<{ pairs: PairedTrajectoryUri[]; remaining: vscode.Uri[]; errors: string[] }> {
  const models: Array<{ uri: vscode.Uri; info: TrajectoryFileInfo; used: boolean }> = [];
  const coords: Array<{ uri: vscode.Uri; info: TrajectoryFileInfo }> = [];
  const nonTraj: vscode.Uri[] = [];

  for (const uri of files) {
    const info = getTrajectoryFileInfo(path.basename(uri.fsPath));
    if (!info) {
      nonTraj.push(uri);
    } else if (info.role === "coordinates") {
      coords.push({ uri, info });
    } else {
      models.push({ uri, info, used: false });
    }
  }

  const pairs: PairedTrajectoryUri[] = [];
  const errors: string[] = [];

  for (const coord of coords) {
    const coordDir = path.dirname(coord.uri.fsPath);
    const sameDirModels = models.filter((m) => !m.used && path.dirname(m.uri.fsPath) === coordDir);
    const exact = sameDirModels
      .filter((m) => m.info.stem.toLowerCase() === coord.info.stem.toLowerCase())
      .sort((a, b) => modelPriority(b.info) - modelPriority(a.info));
    let match = exact[0];
    if (!match && sameDirModels.length > 0) {
      match = [...sameDirModels].sort((a, b) => modelPriority(b.info) - modelPriority(a.info))[0];
    }
    if (match) {
      match.used = true;
      pairs.push({
        modelUri: match.uri,
        modelInfo: match.info,
        coordUri: coord.uri,
        coordInfo: coord.info,
      });
      continue;
    }

    // Fallback: scan the coordinate file's parent directory for a matching sibling topology/structure.
    const parentUri = vscode.Uri.file(coordDir);
    let siblingMatch: { uri: vscode.Uri; info: TrajectoryFileInfo } | undefined;
    try {
      const entries = await vscode.workspace.fs.readDirectory(parentUri);
      const candidates = entries
        .filter(([, type]) => type === vscode.FileType.File)
        .map(([name]) => ({
          uri: vscode.Uri.joinPath(parentUri, name),
          info: getTrajectoryFileInfo(name),
        }))
        .filter(
          (entry): entry is { uri: vscode.Uri; info: TrajectoryFileInfo } =>
            entry.info !== null && entry.info.role === "model",
        );
      const exactSibling = candidates
        .filter((c) => c.info.stem.toLowerCase() === coord.info.stem.toLowerCase())
        .sort((a, b) => modelPriority(b.info) - modelPriority(a.info));
      siblingMatch =
        exactSibling[0] ??
        candidates.sort((a, b) => modelPriority(b.info) - modelPriority(a.info))[0];
    } catch {
      // Ignore directory scan failure; report missing topology below.
    }

    if (siblingMatch) {
      pairs.push({
        modelUri: siblingMatch.uri,
        modelInfo: siblingMatch.info,
        coordUri: coord.uri,
        coordInfo: coord.info,
      });
    } else {
      errors.push(
        `${path.basename(coord.uri.fsPath)}: MD trajectory coordinates require a matching topology or structure file (.psf, .prmtop, .gro, .pdb) in the same folder.`,
      );
    }
  }

  const remaining = [...nonTraj];
  for (const model of models) {
    if (model.used) {
      continue;
    }
    if (model.info.pureTopology) {
      errors.push(
        `${path.basename(model.uri.fsPath)}: topology files require a matching coordinate trajectory (.xtc, .trr, .dcd, .nc).`,
      );
    } else {
      remaining.push(model.uri);
    }
  }

  return { pairs, remaining, errors };
}

/** Loads files in order, auto-pairing MD trajectories and prefetching the next file while the viewer parses. */
async function loadFiles(
  panel: BioViewerPanel,
  files: vscode.Uri[],
  outputChannel: vscode.OutputChannel,
  target: LoadTarget,
): Promise<void> {
  await panel.waitForReady();
  const { pairs, remaining, errors: pairingErrors } = await pairTrajectoryUris(files);
  const failures: string[] = [...pairingErrors];
  const totalItems = pairs.length + remaining.length;

  await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Window, title: "BioViewer" },
    async (progress) => {
      let itemIndex = 0;
      for (const pair of pairs) {
        itemIndex += 1;
        const coordName = path.basename(pair.coordUri.fsPath);
        progress.report({
          message:
            totalItems > 1
              ? `loading ${coordName} (${itemIndex}/${totalItems})`
              : `loading ${coordName}`,
        });
        try {
          const [model, coordinates] = await Promise.all([
            readTrajectoryPart(pair.modelUri, pair.modelInfo, outputChannel),
            readTrajectoryPart(pair.coordUri, pair.coordInfo, outputChannel),
          ]);
          const payload: TrajectoryLoad = {
            command: "loadTrajectory",
            label: coordName,
            model,
            coordinates,
          };
          await panel.loadContent({ ...payload, target });
          outputChannel.appendLine(`trajectory loaded: ${coordName}`);
        } catch (error) {
          const message = `${coordName}: ${getErrorMessage(error)}`;
          failures.push(message);
          outputChannel.appendLine(`Error: failed to load ${message}`);
        }
      }

      if (remaining.length > 0) {
        const read = (index: number) => {
          const reading = readFileLoad(remaining[index], outputChannel);
          // Failures surface when the read is awaited; this keeps an early prefetch from going unhandled.
          reading.catch(() => {});
          return reading;
        };
        let next = read(0);
        for (let index = 0; index < remaining.length; index++) {
          itemIndex += 1;
          const fileName = path.basename(remaining[index].fsPath);
          const current = next;
          if (index + 1 < remaining.length) {
            next = read(index + 1);
          }
          progress.report({
            message:
              totalItems > 1
                ? `loading ${fileName} (${itemIndex}/${totalItems})`
                : `loading ${fileName}`,
          });
          try {
            await panel.loadContent({ ...(await current), target });
            outputChannel.appendLine(`file loaded: ${fileName}`);
          } catch (error) {
            const message = `${fileName}: ${getErrorMessage(error)}`;
            failures.push(message);
            outputChannel.appendLine(`Error: failed to load ${message}`);
          }
        }
      }
    },
  );

  outputChannel.appendLine(
    `loaded ${totalItems - failures.length} of ${totalItems} item(s); ${failures.length} failed`,
  );
  if (failures.length > 0) {
    throw new Error(
      `Failed to load ${failures.length} of ${files.length} file(s): ${failures.join("; ")}`,
    );
  }
}

/**
 * Opens files in the active viewer tab, or in a fresh tab titled after them when none exists.
 * `tabId` scopes a load the viewer itself initiated to the tab it was invoked in.
 */
export async function openFiles(
  context: vscode.ExtensionContext,
  outputChannel: vscode.OutputChannel,
  fileArg?: FileCommandArg,
  selectedFiles?: vscode.Uri[],
  tabId?: string,
): Promise<void> {
  const resolvedFiles = resolveCommandFiles(fileArg, selectedFiles);
  const filesToOpen = resolvedFiles.length > 0 ? resolvedFiles : await selectFiles(outputChannel);

  if (filesToOpen.length === 0) {
    outputChannel.appendLine("No files selected to open");
    return;
  }

  const panel = BioViewerPanel.getOrCreate(context, outputChannel);
  const batchId = newBatchId();
  const target: LoadTarget = tabId
    ? { mode: "tab", tabId, batchId }
    : { mode: "current", batchId, tabTitle: tabTitle(filesToOpen) };
  await loadFiles(panel, filesToOpen, outputChannel, target);
}

/** A workspace tab title for a batch of files: the file name, or the first names when several load together. */
function tabTitle(files: vscode.Uri[]): string {
  const names = files.map((file) => path.basename(file.fsPath));
  if (names.length === 1) {
    return names[0];
  }
  return names.length > 3
    ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`
    : names.join(", ");
}

export async function openFolder(
  context: vscode.ExtensionContext,
  outputChannel: vscode.OutputChannel,
  folderUri?: vscode.Uri,
): Promise<void> {
  if (!folderUri) {
    outputChannel.appendLine("No folder provided to open");
    return;
  }

  const files = await findFolderFilesOrNotify(folderUri, outputChannel);
  if (files.length === 0) {
    return;
  }

  const panel = BioViewerPanel.getOrCreate(context, outputChannel);
  const folderName = path.basename(folderUri.fsPath);
  await loadFiles(panel, files, outputChannel, {
    mode: "current",
    batchId: newBatchId(),
    tabTitle: `${folderName} (${files.length} files)`,
  });
}
