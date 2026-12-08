import type { FileLoadCommand } from "../shared/webviewProtocol";

interface FileKind {
  group: string;
  command: FileLoadCommand;
  /** Mol* format per extension. Every extension also opens with a `.gz` suffix. */
  formats: Record<string, string>;
}

// Keep the extension lists in sync with the explorer menu `when` clauses in package.json.
const FILE_KINDS: FileKind[] = [
  {
    group: "Structure Files",
    command: "loadStructure",
    formats: {
      pdb: "pdb",
      ent: "pdb",
      cif: "mmcif",
      mmcif: "mmcif",
      mcif: "mmcif",
      bcif: "mmcif",
      gro: "gro",
      xyz: "xyz",
    },
  },
  {
    group: "Volume/Density Maps",
    command: "loadVolume",
    formats: { map: "ccp4", mrc: "ccp4", ccp4: "ccp4" },
  },
  {
    group: "Small Molecules",
    command: "loadStructure",
    formats: { sdf: "sdf", sd: "sdf", mol: "mol", mol2: "mol2", pdbqt: "pdbqt" },
  },
  {
    group: "Marker Files",
    command: "loadMarkers",
    formats: { cmm: "cmm" },
  },
];

const TRAJECTORY_TOPOLOGY_FORMATS: Record<string, { format: string; isBinary: boolean }> = {
  psf: { format: "psf", isBinary: false },
  prmtop: { format: "prmtop", isBinary: false },
  parm7: { format: "prmtop", isBinary: false },
  top: { format: "top", isBinary: false },
};

const TRAJECTORY_COORDINATE_FORMATS: Record<string, { format: string; isBinary: boolean }> = {
  xtc: { format: "xtc", isBinary: true },
  trr: { format: "trr", isBinary: true },
  dcd: { format: "dcd", isBinary: true },
  nc: { format: "nctraj", isBinary: true },
  nctraj: { format: "nctraj", isBinary: true },
  ncdf: { format: "nctraj", isBinary: true },
  lammpstrj: { format: "lammpstrj", isBinary: false },
};

const SUPPORTED_EXTENSIONS = [
  ...FILE_KINDS.flatMap((kind) => Object.keys(kind.formats)),
  ...Object.keys(TRAJECTORY_TOPOLOGY_FORMATS),
  ...Object.keys(TRAJECTORY_COORDINATE_FORMATS),
];

export interface TrajectoryFileInfo {
  role: "model" | "coordinates";
  format: string;
  isBinary: boolean;
  isCompressed: boolean;
  stem: string;
  pureTopology: boolean;
}

/** Classifies a file for MD trajectory pairing (models/topologies + coordinates). */
export function getTrajectoryFileInfo(fileName: string): TrajectoryFileInfo | null {
  const isCompressed = fileName.toLowerCase().endsWith(".gz");
  const base = isCompressed ? fileName.slice(0, -3) : fileName;
  const dot = base.lastIndexOf(".");
  if (dot <= 0) {
    return null;
  }
  const ext = base.slice(dot + 1).toLowerCase();
  const stem = base.slice(0, dot);

  const coord = TRAJECTORY_COORDINATE_FORMATS[ext];
  if (coord) {
    return {
      role: "coordinates",
      format: coord.format,
      isBinary: coord.isBinary,
      isCompressed,
      stem,
      pureTopology: false,
    };
  }
  const topo = TRAJECTORY_TOPOLOGY_FORMATS[ext];
  if (topo) {
    return {
      role: "model",
      format: topo.format,
      isBinary: topo.isBinary,
      isCompressed,
      stem,
      pureTopology: true,
    };
  }
  const fileConfig = getFileConfig(fileName);
  if (fileConfig && fileConfig.command === "loadStructure") {
    return {
      role: "model",
      format: fileConfig.format,
      isBinary: ext === "bcif",
      isCompressed,
      stem,
      pureTopology: false,
    };
  }
  return null;
}

export interface FileLoadConfig {
  command: FileLoadCommand;
  format: string;
  /** File name without its format extension and `.gz` suffix. */
  label: string;
  isCompressed: boolean;
}

/** Resolves how to load `name.ext` or `name.ext.gz`; null when the format is unsupported. */
export function getFileConfig(fileName: string): FileLoadConfig | null {
  const isCompressed = fileName.toLowerCase().endsWith(".gz");
  const base = isCompressed ? fileName.slice(0, -3) : fileName;
  const dot = base.lastIndexOf(".");
  if (dot <= 0) {
    return null;
  }
  const extension = base.slice(dot + 1).toLowerCase();
  for (const kind of FILE_KINDS) {
    const format = kind.formats[extension];
    if (format) {
      return { command: kind.command, format, label: base.slice(0, dot), isCompressed };
    }
  }
  return null;
}

export function isSupportedFileName(fileName: string): boolean {
  return getFileConfig(fileName) !== null || getTrajectoryFileInfo(fileName) !== null;
}

export function buildFileFilters(): Record<string, string[]> {
  const withGzip = (extensions: string[]) =>
    extensions.flatMap((extension) => [extension, `${extension}.gz`]);
  const filters: Record<string, string[]> = {
    "All Supported Files": withGzip(SUPPORTED_EXTENSIONS),
  };
  for (const kind of FILE_KINDS) {
    filters[kind.group] = withGzip(Object.keys(kind.formats));
  }
  filters["MD Trajectories"] = withGzip([
    ...Object.keys(TRAJECTORY_TOPOLOGY_FORMATS),
    ...Object.keys(TRAJECTORY_COORDINATE_FORMATS),
  ]);
  return filters;
}
