import * as vscode from "vscode";
import { BioViewerPanel } from "../panels/BioViewerPanel";
import type { DatabaseCommand } from "../shared/webviewProtocol";

interface DatabaseConfig {
  placeholder: string;
  command: DatabaseCommand;
}

const DATABASE_CONFIG: Record<string, DatabaseConfig> = {
  PDB: { placeholder: "Enter PDB ID (e.g. 6giq)", command: "loadPdb" },
  "AlphaFoldDB (UniProt)": {
    placeholder: "Enter UniProt ID (e.g. P68871)",
    command: "loadAlphaFoldDb",
  },
  EMDB: { placeholder: "Enter EMDB ID (e.g. 1234)", command: "loadEmdb" },
};

export async function openFromDatabase(
  context: vscode.ExtensionContext,
  outputChannel: vscode.OutputChannel,
): Promise<void> {
  outputChannel.appendLine("Opening structure from database");

  const options = Object.keys(DATABASE_CONFIG);
  const selection = await vscode.window.showQuickPick(options, {
    placeHolder: "Select database type",
  });

  if (!selection) {
    outputChannel.appendLine("user cancelled database selection");
    return;
  }

  outputChannel.appendLine(`user selected: ${selection}`);

  const config = DATABASE_CONFIG[selection];
  if (!config) {
    throw new Error(`Unknown database selection: ${selection}`);
  }

  const accession = (
    await vscode.window.showInputBox({
      placeHolder: config.placeholder,
      prompt: `Enter the ${selection} identifier`,
    })
  )?.trim();

  if (!accession) {
    outputChannel.appendLine("user cancelled or entered empty accession");
    return;
  }

  outputChannel.appendLine(`user entered accession: ${accession}`);

  const panel = BioViewerPanel.getOrCreate(context, outputChannel);

  outputChannel.appendLine(`loading ${selection} structure: ${accession}`);
  await panel.loadContent({
    command: config.command,
    accession,
    target: {
      mode: "current",
      batchId: `batch-database-${accession}-${Date.now()}`,
      tabTitle: `${selection}: ${accession}`,
    },
  });
  outputChannel.appendLine(`loaded ${selection} structure: ${accession}`);
}
