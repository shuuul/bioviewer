# Changelog

All notable changes to this project will be documented in this file. See [commit-and-tag-version](https://github.com/absolute-version/commit-and-tag-version) for commit guidelines.

## [0.7.2](https://github.com/shuuul/vsc-bioviewer/compare/v0.7.1...v0.7.2) (2026-12-09)

- feat: update MolStudio to 0.3.6 and bridge `vscode.workspace.fs` as a `HostFileProvider` so users can browse Workspace/Remote files or switch to Local files directly inside MolStudio's file and trajectory dialogs (with automatic >1 MB gzip compression in remote sessions).
- feat: support MD trajectory coordinate files (`.xtc`, `.trr`, `.dcd`, `.nc`, `.nctraj`, `.ncdf`, `.lammpstrj`), topologies (`.psf`, `.prmtop`, `.parm7`, `.top`), and `.bcif`/`.gro`/`.xyz` from the Explorer menu, multi-select, and folder opens with automatic same-directory topology/coordinate pairing.

## [0.7.1](https://github.com/shuuul/vsc-bioviewer/compare/v0.7.0...v0.7.1) (2026-12-08)

- feat: use the MolStudio mark as the extension icon and align the gallery banner with MolStudio's night color.
- docs: the repository moved to [shuuul/vsc-bioviewer](https://github.com/shuuul/vsc-bioviewer); the extension ID stays `shuuul.bioviewer`.
- ci: run `oxfmt --check` in CI before the test suite, so unformatted changes fail fast.

## [0.7.0](https://github.com/shuuul/bioviewer/compare/v0.6.0...v0.7.0) (2026-12-08)

- feat: update MolStudio to 0.3.5: the objects panel grows with its content instead of a fixed height, the viewport toolbar is a two-column grid grouped by purpose and roughly half as tall, the orientation axes stay clear of the objects panel, trajectory playback prefetches frames and preserves the camera across frame changes, and the published JavaScript is minified.
- feat!: one open action instead of separate open and add commands. `Open Files`, `Open Folder` and `Open Structure from Database` now load into the active viewer tab, opening a tab titled after the files or accession when none exists; the `Add Files to Current Tab` and `Add Folder to Current Tab` commands and their context menu entries are removed.
- feat: the BioViewer panel is a single window. Commands always reuse the open panel, including after switching the `bioviewer.viewer` setting; the new viewer setting applies the next time the panel is opened.
- feat: opening files from a tab's own file picker still loads into that tab.
- chore: refresh dev tooling and pin patched transitive versions (cross-spawn 7.1.2, fast-xml-parser 5.12.1, glob 14.0.8, minimatch 11.0.11), clearing the npm audit findings.

## [0.6.0](https://github.com/shuuul/bioviewer/compare/v0.5.5...v0.6.0) (2026-12-07)

- feat: the studio viewer now organizes structures in its own workspace tabs inside a single BioViewer panel: `Open Files`/`Open Folder`/database loads open a new viewer tab (titled after the files or accession) instead of spawning a VS Code editor tab per open, `Add Files`/`Add Folder` load into the active viewer tab, and tabs can be renamed, closed, and compared side-by-side in a camera-synced Split View. Repeated opens in the classic viewer also reuse one panel.
- feat: objects can be moved or duplicated across viewer tabs from the objects panel's context menu (MolStudio 0.3.2).
- feat: update MolStudio to 0.3.x, adding structure superposition (US-align, TM-align, sequence-guided), FlashVESPER fit-to-map and map simulation, validation metrics (pLDDT/PAE confidence, cryo-EM Q-score/CC/FSC, lDDT/DockQ comparison, MolProbity stereochemistry), MD trajectory loading and playback with RMSD/RMSF/Rg analysis, animation export (MP4/WebM/PNG sequences), live viewport styles, and adjustable render settings and camera motion. Their wasm engines and workers are bundled with the extension and load lazily.
- feat: deprecate the classic Mol* viewer: it will be removed in release 0.8.0, its setting now says so, users who open it see a one-time warning pointing at the studio viewer, and the README documents the deprecation.
- fix: loads that are in flight or queued when their viewer tab is closed now fail loudly instead of completing into a disposed viewer or hanging until timeout, and the rest of a batch whose tab was closed fails instead of silently reopening a replacement tab.
- fix: a multi-file `Add Files`/`Add Folder` batch can no longer scatter across tabs when the user switches focus or a tab finishes mounting mid-batch, and files opened from a tab's own file picker land in the panel that owns the tab even when focus moved to another panel.
- fix: a viewer that fails to start now fails the open command immediately instead of timing out after 30 seconds, and the broken panel is closed so the next command starts a fresh one.
- fix: closing a viewer tab now aborts its in-flight database downloads (PDB, AlphaFold, EMDB, trajectories) instead of letting them finish in the background (MolStudio 0.3.3).
- fix: the studio viewer's own file picker now adds files to the workspace tab it was invoked in instead of whichever tab was active.
- perf: exported files (images, mmCIF structures, MRC maps, scene bundles) of 256 KB or more are gzipped in the webview before they cross back to the extension host for saving — in remote SSH sessions this is the reverse trip over the network, and uncompressed TIFF/MRC/mmCIF exports compress well.
- test: unit-test workspace tab routing (first-batch replacement of the initial tab, batch pinning across focus changes, mounting-tab routing, per-tab serial loading, close-time disposal of queued and in-flight loads) with vitest, and panel singleton reuse with vscode-test.
- test: prove the compute features inside the real webview host: every engine worker compiles its wasm and answers init, and a harness-driven MolStudio reproduces upstream reference values for validation metrics (geometry, pLDDT/PAE, Q-score/CC/FSC, lDDT comparison), FlashVESPER fitting of a rigidly moved backbone (CC > 0.9, sub-angstrom coordinate recovery), and MP4 animation export with a valid ISOBMFF header.
- test: cover the remote-transfer compression gate (large uncompressed files compress only in remote sessions).
- chore: lint and formatting migrate to the oxc toolchain (oxlint with warnings denied, oxfmt as the repo formatter); ESLint and typescript-eslint are no longer dependencies.

## [0.5.5](https://github.com/shuuul/bioviewer/compare/v0.5.4...v0.5.5) (2026-11-10)

- feat: update MolStudio to 0.1.9. Failed structure and volume loads now reject after removing their partial data instead of leaving it behind, and a malformed map reports that its data could not be parsed instead of opening nothing. Loading markers can no longer be affected by later changes to the parsed file content, invalid opacity and isolevel input is rejected, the spin animation no longer throws, and image exports run one at a time.
- fix: the studio viewer reports an unreadable injected config as a startup failure right away instead of leaving the command waiting for a ready signal.
- chore: ESLint ignores the downloaded VS Code test host and generated build output, so `npm run lint` no longer crashes after the integration tests have run.

## [0.5.4](https://github.com/shuuul/bioviewer/compare/v0.5.3...v0.5.4) (2026-11-09)

- feat: update MolStudio to 0.1.8. Periodic solid cryo-EM maps use Mol*'s GPU isosurface again (the same `useGpu` gate as 0.1.5); the wasm engine starts only for CPU-path visuals (wireframe, missing float textures). File loads skip the parse-time isosurface, and oversized maps downsample in-process; a 512³ grid that reduces to 256³ then stays on GPU. Hardware (ANGLE Metal): 300³ periodic solid opens at parity with 0.1.5 (~455–473 ms, no worker); iso-drag ~17 ms (same band as 0.1.5); wireframe iso ~8× (~1 s → ~120 ms); 512³ open 2.9 → 1.3 s, iso ~230–280× vs 0.1.5's ~4 s CPU mesh.

## [0.5.3](https://github.com/shuuul/bioviewer/compare/v0.5.1...v0.5.3) (2026-10-29)

- feat: CMM marker files with several `marker_set` elements load each set as its own object, named `<set name> · <file>`, instead of failing; marker ids and links are scoped to their set.
- feat: marker sets appear in the objects list and open in the inspector, where they can be hidden, focused, removed, recolored (a uniform color or their own colors), resized and made transparent. This updates MolStudio to 0.1.4; the classic viewer still draws markers as a mesh.
- ci: GitHub Release notes group the CHANGELOG entries under Features, Bug Fixes, Performance and other headings by their type prefix.
- ci: the VSIX attached to a GitHub Release is named with its version (`bioviewer-<version>.vsix`) instead of `bioviewer.vsix`.

## [0.5.1](https://github.com/shuuul/bioviewer/compare/v0.5.0...v0.5.1) (2026-10-29)

- fix: update MolStudio to 0.1.3: the viewer now starts where WebGL is only software-rendered, such as virtual machines and remote desktops, instead of failing with "could not create a WebGL context".
- ci: GitHub Release notes list the version's CHANGELOG entries instead of only a compare link; the release fails if CHANGELOG.md has no section for the tagged version.

## [0.5.0](https://github.com/shuuul/bioviewer/compare/v0.4.1...v0.5.0) (2026-10-29)

- feat: replace the Mol* control panels with the MolStudio interface (`@molstudio/react`): an objects list, a per-object inspector for representation, color, opacity and focus, a sequence panel, and a viewport toolbar. Panels float over the viewer and size to their content; the inspector appears only while an object is selected (Escape or a click on empty space dismisses it), a toolbar button hides all panels, and narrow panels switch to a compact layout automatically. The viewer follows the VS Code light/dark theme and display language, and remembers the chosen language and custom colors across tabs and sessions.
- feat: the `bioviewer.viewer` setting switches new tabs back to the classic Mol* viewer (`classic`) or keeps the new interface (`studio`, the default). The first time the new viewer opens, a notification explains the change and offers to switch.
- feat: export publication images (PNG, TIFF, JPEG) at a chosen size and PPI; files are saved through the VS Code save dialog.
- feat: the viewer's "+" menu opens files through `BioViewer: Add Files to Current Tab`.
- fix: structure files that parse to no atoms now fail their load instead of opening an empty structure.
- fix: the classic Mol* viewer follows the VS Code light/dark theme, switching its panels and canvas background live; it previously always used Mol*'s light skin.
- fix: update MolStudio to 0.1.2: pLDDT coloring is offered only for predicted models, ligand carbons are colored by element so ligands stand out from their pocket, focusing a ligand or residue keeps its surroundings in view, Reset camera fits the visible structures instead of a map's whole box, and short labels no longer fade at the edge.
- fix: cancelling the image save dialog no longer shows an error.
- fix: when the viewer fails to start, commands fail right away with the reason instead of waiting 30 seconds for a ready signal.
- perf: files are posted to the viewer as raw bytes instead of base64 text, which cuts transfer size by a quarter and removes the ~400 MB string limit for large maps; exported images return the same way.
- perf: in Remote SSH and other remote sessions, uncompressed files over 1 MB are gzipped on the remote host before they are sent to the viewer, which unpacks them locally.
- perf: when loading several files, the next file is read from disk while the viewer parses the current one; the status bar shows which file is loading.
- docs: new README screenshots of a cryo-EM map with its fitted model, a protein–RNA–DNA complex, and a ligand in its binding pocket.
- ci: one release workflow packages the VSIX once and publishes that file to the GitHub Release, the VS Code Marketplace and Open VSX.
- perf: the new viewer bundles only the Mol* modules it uses; its webview JavaScript is 3.3 MB instead of Mol*'s 5.3 MB prebuilt viewer, and its content security policy no longer allows `unsafe-eval`. The classic viewer still loads Mol*'s prebuilt viewer.

## [0.4.1](https://github.com/shuuul/bioviewer/compare/v0.4.0...v0.4.1) (2026-10-25)

- fix: clean up closed viewer tabs, reject pending loads and readiness waits on disposal, and target the focused surviving viewer when adding files.
- fix: select the native MOL, MOL2, and PDBQT parsers and correctly open gzip files with uppercase extensions such as `.PDB.GZ`.
- fix: wait for Mol* to finish loading before commands succeed; reject failed or undelivered loads and report actual batch success/failure counts without duplicate error dialogs.
- fix: trim pasted database identifiers before loading.
- test: verify actual viewer loading, parsing failures, gzip handling, native small molecule formats, and panel lifecycle; run build and integration tests on pushes and pull requests.

## [0.4.0](https://github.com/shuuul/bioviewer/compare/v0.3.9...v0.4.0) (2026-10-25)

- fix: stop duplicate error dialogs when a queued file fails to load in the webview (the failure was reported once by the loader and again by the loading queue).
- fix: fail with an error after 30 seconds when the webview never reports ready, instead of leaving `Open Files` / `Open Folder` / `Add Files` / `Add Folder` / database loading hanging forever with no feedback.
- fix: `Add Files to Current Tab` / `Add Folder to Current Tab` now target the most recently created viewer tab instead of whichever panel happened to report ready last when several tabs are opened in quick succession.
- feat: `Open Folder` / `Add Folder` scan subdirectories recursively and also work for folders outside the workspace; hidden directories (dot-prefixed), `node_modules`, and symlinks are skipped.
- perf: faster file decoding in the webview (native base64 decoding, one fewer full-buffer copy) — most noticeable for large MRC/CCP4 maps.
- docs: document that files larger than 50 MB are only noted in the BioViewer output log; loading proceeds without a confirmation dialog.

- chore: resize the extension icon from 2245×2245 to 1024×1024 pixels; the VS Marketplace now rejects icons above the 1024×1024 limit, which blocked the marketplace publish.

## [0.3.9](https://github.com/shuuul/bioviewer/compare/v0.3.8...v0.3.9) (2026-10-09)

- chore(deps): bump `molstar` from `^5.12.0` to `^5.13.1`; brings BinaryCIF masked-field fixes (masked `int`/`float` values now return the default `0`, matching text/mmCIF parsers), PDB polymer entity fixes for structures with protein caps listed in SEQRES, faster hover/select via separated marking passes, solid-interior rendering for surface representations, and packed-depth outline/occlusion fixes.
- chore(deps): bump `eslint` from `^10.8.0` to `^10.12.0`, `@typescript-eslint/eslint-plugin` and `@typescript-eslint/parser` from `^8.71.0` to `^8.71.1`, and `@types/node` from `^24.10.13` to `^24.19.1`.
- chore(deps): bump transitive `js-yaml` from 4.3.1 to 4.3.2, clearing the critical `shell-quote` command-injection advisory (`npm audit fix`); supersedes Dependabot PR #22.
- chore(deps): keep `@types/vscode` at `1.125.0` (highest published types below the Cursor 1.128.0 host API; published versions jump from 1.125.0 to 1.134.0) and `@types/node` on 24.x (matches the Node 24 runtime); npm audit reports 6 high findings in the `braces` chain (`ovsx` → `@vscode/vsce` → `secretlint` → `globby` → `micromatch`), which affects all `braces` versions with no fix released — build-time only, not shipped in the VSIX.

## [0.3.8](https://github.com/shuuul/bioviewer/compare/v0.3.7...v0.3.8) (2026-10-01)

- chore(deps): bump `molstar` from `^5.11.0` to `^5.12.0`; brings case-insensitive mmCIF field lookup (fixes structures whose `_atom_site.cartn_x`-style fields previously resolved to zero coordinates), PDB altloc atom-name fixes, and MRC/CCP4 writer corrections.
- chore(deps): bump `@typescript-eslint/eslint-plugin` and `@typescript-eslint/parser` from `^8.66.0` to `^8.71.0`.
- chore(deps): `npm update` refreshes in-range dependencies (`react`/`react-dom` 19.2.8 → 19.3.0, `esbuild` 0.28.1 → 0.28.2, `eslint` 10.8.0 → 10.11.0, `@types/node` 24.13.6 → 24.19.0) and removes nested duplicate packages via dedupe.
- chore(deps): refresh security override pins within their major lines (`undici` 7.29.1 → 7.30.0, `serialize-javascript` 7.1.1 → 7.1.2); npm audit reports 0 vulnerabilities.
- chore: deny the new transitive `keytar@7.9.0` install script in `allowScripts` (only the vsce/ovsx keychain path uses it; CI publishes with PATs).
- chore: skip cross-major bumps for `fast-uri` 4 / `undici` 8 / `diff` 9 overrides, keep `@types/vscode` at 1.125.0 and `@types/node` on 24.x (matches the Node 24 runtime and Cursor 1.128.0 host API).

## [0.3.7](https://github.com/shuuul/bioviewer/compare/v0.3.6...v0.3.7) (2026-09-22)

- chore(deps): bump `@vscode/vsce` to `^4.0.0` and refresh security override pins to latest (`brace-expansion` `5.0.12`, `path-to-regexp` `8.4.2`, `fast-xml-parser` `5.11.1`, `fast-uri` `3.1.8`, `undici` `7.29.1`, `serialize-javascript` `7.1.1`); npm audit reports 0 vulnerabilities.
- chore: declare `"types": ["node", "mocha"]` in `tsconfig.json`; the updated dependency tree no longer auto-includes `@types/node` under `tsc7`, which broke type checking with 14 TS2591 errors.
- chore(deps): keep `@types/vscode` at `1.125.0` (highest types below the Cursor 1.128.0 host API) and `@types/node` on `24.x` (matches the Node 24 runtime); skip cross-major override bumps for `fast-uri` 4 / `undici` 8 / `diff` 9 to avoid breaking the vsce/ovsx toolchain.

## [0.3.6](https://github.com/shuuul/bioviewer/compare/v0.3.5...v0.3.6) (2026-09-03)

- ci: upgrade GitHub Actions to Node 24 runtimes (`actions/checkout@v7`, `actions/setup-node@v7`, `softprops/action-gh-release@v3`).
- chore(deps): bump `js-yaml` from 4.3.0 to 4.3.1 and `qs` from 6.15.3 to 6.16.0.
- chore(deps): bump `fast-uri` override from 3.1.5 to 3.1.7 to clear remaining npm audit findings.

## [0.3.5](https://github.com/shuuul/bioviewer/compare/v0.3.4...v0.3.5) (2026-08-06)

- perf: ship only Mol* runtime assets (`molstar.js`, `molstar.css`) and exclude duplicate top-level `resources/` from the VSIX; optional Mol* demo themes/images are not packaged.

## [0.3.4](https://github.com/shuuul/bioviewer/compare/v0.3.3...v0.3.4) (2026-08-06)

- chore: raise `engines.vscode` to `^1.128.0` now that Cursor exposes VS Code Extension API 1.128.0; update `@types/vscode` to `1.125.0`.
- chore: raise `engines.node` to `>=22.22.2` and move GitHub Actions to Node 24 for tooling compatibility.
- chore(deps): bump runtime deps (`molstar` `^5.11.0`, `react`/`react-dom` `^19.2.8`) and refresh dev tooling (`@typescript-eslint/*` `^8.66.0`, `@vscode/vsce` `^3.9.2`).
- chore(deps): major bumps for `ovsx` `^1.1.0`, `@vscode/test-electron` `^3.1.0`, `commit-and-tag-version` `^13.1.2`, `npm-run-all2` `^9.0.3`, and `@types/node` `^24`.
- chore(deps): resolve npm audit findings via overrides (`fast-uri` `3.1.5`, `brace-expansion` `5.0.9`, `undici` `7.29.0`).

## [0.3.3](https://github.com/shuuul/bioviewer/compare/v0.3.2...v0.3.3) (2026-07-25)

- chore(deps): adopt TypeScript 7 side-by-side (`typescript-7` for `tsc`, `@typescript/typescript6` alias for `typescript-eslint`).
- chore(deps): refresh lockfile and dev tooling (`eslint` `^10.8.0`, `@typescript-eslint/*` `^8.65.0`, `@vscode/test-cli` `^0.0.15`).
- chore(deps): bump transitive security fixes for `immutable` `5.1.9`, `linkify-it` `5.0.2`, and related npm audit findings via `brace-expansion` override `5.0.8`.

## [0.3.2](https://github.com/shuuul/bioviewer/compare/v0.3.1...v0.3.2) (2026-07-16)

- chore(deps): bump `undici` override to `7.28.0` to address SOCKS5 proxy pool reuse and related npm audit findings in the `@vscode/vsce` → `cheerio` dependency chain.
- chore(deps): update `eslint` to `^10.7.0` and `@typescript-eslint/*` to `^8.64.0`.

## [0.3.1](https://github.com/shuuul/bioviewer/compare/v0.3.0...v0.3.1) (2026-06-17)

- fix: replace retired VS Marketplace sidebar badge URLs with `vsmarketplacebadges.dev` badges.
- ci: allow VS Marketplace and OpenVSX publishing to run independently from manual workflow dispatch.

## [0.3.0](https://github.com/shuuul/bioviewer/compare/v0.2.4...v0.3.0) (2026-06-17)

- feat: add Chimera `.cmm` marker model support for prompt-point overlays, including marker spheres, optional marker links, `.cmm.gz` loading, Explorer menu entries, and folder loading.
- fix: render CMM markers as generated PLY meshes through the existing Mol* shape loader, avoiding mixed Mol* runtime state-transform errors while preserving marker spheres and link tubes.
- fix: reduce rendered CMM marker sphere radii so prompt points obscure less density.
- docs: document CMM file contents, marker attributes, and overlay behavior in README.

## [0.2.4](https://github.com/shuuul/bioviewer/compare/v0.2.2...v0.2.4) (2026-03-29)

- chore(deps): resolve npm audit findings via targeted overrides (`handlebars`, `path-to-regexp`, `fast-xml-parser`, `undici`, `diff`, `serialize-javascript`)
- chore(deps): align test dependency chain by updating `@vscode/test-cli` to `0.0.11`
- fix: keep `engines.vscode` pinned at `^1.105.1` for Cursor compatibility

### [0.2.2](https://github.com/shuuul/bioviewer/compare/v0.2.0...v0.2.2) (2026-03-19)

- fix: keep `engines.vscode` at `^1.105.1` for Cursor compatibility
- chore: add GitHub workflow to publish releases to VS Code Marketplace and OpenVSX

### [0.2.0](https://github.com/shuuul/bioviewer/compare/v0.1.20...v0.2.0) (2026-03-08)

- perf: add `.vscodeignore` to exclude `node_modules/`, `src/`, `out/`, `test-resources/`, and source maps from VSIX package (44 MB → 3.2 MB)
- chore: remove redundant `"files"` field from `package.json` in favor of `.vscodeignore`

### [0.1.20](https://github.com/shuuul/bioviewer/compare/v0.1.18...v0.1.20) (2026-03-08)

- chore(deps): upgrade Mol\* from v4.18.0 to v5.7.0
- chore(deps): replace deprecated `standard-version` with `commit-and-tag-version`
- chore(deps): replace unmaintained `npm-run-all` with `npm-run-all2`
- chore(deps): update `@vscode/test-cli` to 0.0.12 and refresh all dev dependencies
- docs: update Mol\* version references in AGENTS.md and README.md

### [0.1.18](https://github.com/shuuul/bioviewer/compare/v0.1.16...v0.1.18) (2026-02-12)

- refactor: modularize extension command handling into `src/commands` and keep `src/extension.ts` as a thin entrypoint
- refactor: reorganize React webview into `components`, `hooks`, and `services` and remove legacy empty scaffolding directories
- docs: refresh `CONTRIBUTING.md` and `AGENTS.md` with current architecture, release workflow, and offline packaging guidance

### [0.1.16](https://github.com/shuuul/bioviewer/compare/v0.1.14...v0.1.16) (2026-02-12)

- refactor: migrate the webview runtime to a React + TypeScript architecture with typed extension/webview messaging
- refactor: remove outdated legacy webview/test scaffolding and simplify build/package outputs
- test: optimize extension test speed and reliability with shared setup utilities and table-driven cases

### [0.1.14](https://github.com/shuuul/bioviewer/compare/v0.1.12...v0.1.14) (2026-02-12)

### [0.1.13](https://github.com/shuuul/bioviewer/compare/v0.1.12...v0.1.13) (2026-02-12)

- chore: refresh dependencies and lockfile for maintenance
- docs: rename `CLAUDE.md` to `AGENTS.md` and clarify changelog/versioning workflow
- docs: rewrite changelog sections to match git tag/commit history
- docs: update user-facing wording from "panel" to "tab" in command titles and README

### [0.1.12](https://github.com/shuuul/bioviewer/compare/v0.1.11...v0.1.12) (2025-12-22)

- fix: replace fs-extra with native fs modules ([db8b45b](https://github.com/shuuul/bioviewer/commit/db8b45be2cfc6956f51ddf206108fa005e05fad5))
- chore(release): 0.1.12 ([4349a42](https://github.com/shuuul/bioviewer/commit/4349a424e43c7bf6ec585488146ac65b8ad1d418))

### [0.1.11](https://github.com/shuuul/bioviewer/compare/v0.1.10...v0.1.11) (2025-12-22)

- chore(release): 0.1.11 ([af6b685](https://github.com/shuuul/bioviewer/commit/af6b6858454a61f88cbafd9debb39cd2e06cfe54))

### [0.1.10](https://github.com/shuuul/bioviewer/compare/v0.1.9...v0.1.10) (2025-12-22)

- fix: resolve F5 debug issue by adding one-time build task ([f69ad10](https://github.com/shuuul/bioviewer/commit/f69ad100a5149bf5b13d77b5b274b5f121a1040f))
- perf: implement multiple optimizations ([47f966a](https://github.com/shuuul/bioviewer/commit/47f966a36b6113a78032ea2f3e8853cacf43e753))
- chore(release): 0.1.10 ([ae2318b](https://github.com/shuuul/bioviewer/commit/ae2318b965f70a7a8478a78243bba19fa2319537))

### [0.1.9](https://github.com/shuuul/bioviewer/compare/v0.1.8...v0.1.9) (2025-12-21)

- refactor: remove redundant legacy commands and consolidate to 5 main commands ([0cc2844](https://github.com/shuuul/bioviewer/commit/0cc2844fa952f4fd343a7b62294a8824b009e969))

### [0.1.8](https://github.com/shuuul/bioviewer/compare/v0.1.7...v0.1.8) (2025-12-21)

- chore(release): 0.1.8 ([db110f2](https://github.com/shuuul/bioviewer/commit/db110f2bdb62f92342c93e25db71d4f8af9e11ab))

### [0.1.7](https://github.com/shuuul/bioviewer/compare/v0.1.6...v0.1.7) (2025-12-21)

- feat: add legacy commands and sdf test ([1f1eac5](https://github.com/shuuul/bioviewer/commit/1f1eac5591273e1c9acf308f712f7cd739c7231a))
- chore(release): 0.1.7 ([5fd1794](https://github.com/shuuul/bioviewer/commit/5fd1794a044182c1b273fac356e4a7034efd9c84))
- fix: restore activation events for publish ([255bcc4](https://github.com/shuuul/bioviewer/commit/255bcc4f25fc5532f084b50575293bbb1996ca33))

### [0.1.6](https://github.com/shuuul/bioviewer/compare/v0.1.5...v0.1.6) (2025-12-21)

- docs: update documentation for VS Code 1.105.1 compatibility ([f690575](https://github.com/shuuul/bioviewer/commit/f690575f980f696b48f9a35eacf104dbc0701da2))
- feat: add small molecule support (SDF, MOL, MOL2, PDBQT) ([42a1858](https://github.com/shuuul/bioviewer/commit/42a1858d7f2857714540295e13056fafb4958375))
- chore(release): 0.1.6 ([e8ab14e](https://github.com/shuuul/bioviewer/commit/e8ab14ee0bd69e1c76fae1787f8b36f0889eb755))

### [0.1.5](https://github.com/shuuul/bioviewer/compare/v0.1.4...v0.1.5) (2025-12-21)

- fix: resolve folder loading issue for files outside workspace ([7cfcf3e](https://github.com/shuuul/bioviewer/commit/7cfcf3ec13660ef9b953331ff2bee31dc016d085))
- chore(deps): bump glob from 10.4.5 to 10.5.0 ([4822334](https://github.com/shuuul/bioviewer/commit/482233460274b9507aa3bdc02591442d70903fd3))
- Merge pull request #1 from shuuul/dependabot/npm_and_yarn/glob-10.5.0 ([866f09a](https://github.com/shuuul/bioviewer/commit/866f09ae5784c8facb5f7b018b1a7aad7d2a6bcf))
- chore(release): 0.1.5 ([cec122d](https://github.com/shuuul/bioviewer/commit/cec122d411a87f73b24cea0eba695f0201f7c576))

### [0.1.4](https://github.com/shuuul/bioviewer/compare/v0.1.3...v0.1.4) (2025-06-24)

- feat: add 'Add Folder to Current Panel' command ([20c0dd3](https://github.com/shuuul/bioviewer/commit/20c0dd3561dff7eb77d3add5b126f67db3b54f26))
- chore(release): 0.1.4 ([8a752e2](https://github.com/shuuul/bioviewer/commit/8a752e251790cd43133d04ebc581819b66269ec8))

### [0.1.3](https://github.com/shuuul/bioviewer/compare/v0.1.2...v0.1.3) (2025-06-24)

- chore(release): 0.1.3 ([a935eee](https://github.com/shuuul/bioviewer/commit/a935eee975a502a5c46fe220284bcf8808da2c2e))

### [0.1.2](https://github.com/shuuul/bioviewer/compare/v0.1.0...v0.1.2) (2025-06-19)

- feat: update extension functionality and documentation ([9d71bd5](https://github.com/shuuul/bioviewer/commit/9d71bd56866a0a87a6b1d3cbaef987bd9882092b))
- chore(release): 0.1.2 ([6fc5e0d](https://github.com/shuuul/bioviewer/commit/6fc5e0d6e2c0845e5c565a9f1ca9a03735c169bf))

### [0.1.0](https://github.com/shuuul/bioviewer/compare/v0.0.16...v0.1.0) (2025-06-17)

- fix: include LICENSE file in package distribution ([1601369](https://github.com/shuuul/bioviewer/commit/16013699fab5eed50d3bc20e3ba8c15974b643ef))
- chore: update version history for v0.0.16 with bug fixes and packaging details ([22f086a](https://github.com/shuuul/bioviewer/commit/22f086ab7aa4a343c884d08bd9ff92bba23ed7d1))
- fix: resolve MRC/MAP volume naming issue with blob URLs ([6dfafda](https://github.com/shuuul/bioviewer/commit/6dfafdae30a4514b5af60337f66d7fe89d3e211e))
- feat: release v0.1.0 with compressed file support and remote SSH optimization ([c29b11d](https://github.com/shuuul/bioviewer/commit/c29b11dffadde32c0cd9aaec542ecbfcb23d2a8b))

### [0.0.16](https://github.com/shuuul/bioviewer/compare/v0.0.15...v0.0.16) (2025-06-14)

- feat: improve memory efficiency with binary blob handling for all file types ([b38cdfd](https://github.com/shuuul/bioviewer/commit/b38cdfd1c1fc28b7ded8717ef507f2b2830804f0))
- chore: update version to 0.0.16 and downgrade vscode dependencies for compatibility ([0404623](https://github.com/shuuul/bioviewer/commit/0404623dab8b41b91b0a8ab3bd7da7ee0f8c4a27))

### [0.0.15](https://github.com/shuuul/bioviewer/compare/v0.0.14...v0.0.15) (2025-06-14)

- chore(release): 0.0.15 ([294f652](https://github.com/shuuul/bioviewer/commit/294f652c8704b9a0e88a022d5284c943516b63c6))

### [0.0.14](https://github.com/shuuul/bioviewer/compare/v0.0.12...v0.0.14) (2025-06-14)

- chore: update dependencies and version for BioViewer extension ([28958fa](https://github.com/shuuul/bioviewer/commit/28958fa69741ea239eb4c26ee6d7ae498ca67467))
- Enhance BioViewerPanel and webview HTML for improved functionality and user experience ([82d9f65](https://github.com/shuuul/bioviewer/commit/82d9f657572e7685acf49973af36287cc28edcae))
- chore: release v0.0.14 ([fdd733e](https://github.com/shuuul/bioviewer/commit/fdd733e9b4618b9bb6c7b0053d1e95bef6595aa7))

### [0.0.12](https://github.com/shuuul/bioviewer/compare/v0.0.11...v0.0.12) (2024-11-29)

- refactor(add comitizen support.): add comitizen support ([35276e7](https://github.com/shuuul/bioviewer/commit/35276e78a230c62cd24b55e6e441c72047de09a1))
- chore(release): 0.0.12 ([bca7cfd](https://github.com/shuuul/bioviewer/commit/bca7cfdc95acae06bb7a2f22e68575a94cd89231))
- Update icon. ([d7fe9b0](https://github.com/shuuul/bioviewer/commit/d7fe9b032975634d00c29490b60b8b0fbf592f0b))
- fix: update release workflow to handle icon and LICENSE ([e8f48b5](https://github.com/shuuul/bioviewer/commit/e8f48b5dd508528c076e0d7a5c9a903ce4ad4971))
- fix: update esbuild to copy resources and fix icon path ([7128bef](https://github.com/shuuul/bioviewer/commit/7128befb191e2a72cdf04433604c381d514f58e8))

### [0.0.11](https://github.com/shuuul/bioviewer/compare/v0.0.10...v0.0.11) (2024-11-22)

- chore(release): 0.0.11 ([dcf2728](https://github.com/shuuul/bioviewer/commit/dcf2728bbf0d8e168c72ba2fa6247a11cefecc67))

### [0.0.10](https://github.com/shuuul/bioviewer/compare/v0.0.9...v0.0.10) (2024-11-19)

- Update icon. ([e35fdc9](https://github.com/shuuul/bioviewer/commit/e35fdc9ec0867423710f17b7b4b89abedd180af0))
- Remove all .DS_Store ([d3d7f2c](https://github.com/shuuul/bioviewer/commit/d3d7f2c6de887202b928b4f3ccf297383b33403b))

### [0.0.9](https://github.com/shuuul/bioviewer/compare/v0.0.8...v0.0.9) (2024-11-16)

- fix: update Node.js to v20 in release workflow ([127cf99](https://github.com/shuuul/bioviewer/commit/127cf9934509a48ba337467592c0b1303c5683d6))
- feat: enhance logging and debugging capabilities ([4e26df0](https://github.com/shuuul/bioviewer/commit/4e26df0fb3c3ccd1cfa370884ed4be9d7609bdae))
- Filter .DS_Stroe. ([c4d3ca5](https://github.com/shuuul/bioviewer/commit/c4d3ca5eb76c7ca4b5d752d9e4a691d98dab47e4))
- fix: update tests to work with enhanced logging ([a6032c6](https://github.com/shuuul/bioviewer/commit/a6032c6bb96f11dba2e7026076b6813f991a960c))

### [0.0.8](https://github.com/shuuul/bioviewer/releases/tag/v0.0.8) (2024-11-15)

- Initialization. ([d96e88d](https://github.com/shuuul/bioviewer/commit/d96e88dae90a60eda8246c8015ca3aa4fd3da97e))
- Read BioStructures. ([aeeb376](https://github.com/shuuul/bioviewer/commit/aeeb376bccf7ba7d74d0dec0694398ed2caaf951))
- Update html template. ([300cf79](https://github.com/shuuul/bioviewer/commit/300cf791ca59fa4831034ab49dd55239876914f2))
- Read map/mrc file from explorer. ([3cd9407](https://github.com/shuuul/bioviewer/commit/3cd94073c5d42f88635b938a11d8a9b181ccadde))
- Append file into one panel. ([3604da9](https://github.com/shuuul/bioviewer/commit/3604da96df08a969cf4d737afe44b661cc534df3))
- stable. Fix bugs in loading strutrues. ([69ab756](https://github.com/shuuul/bioviewer/commit/69ab75629a3a0fe190d74c75de0c316dc8851e2a))
- The problem is append also create a new panel. ([def33d7](https://github.com/shuuul/bioviewer/commit/def33d79523b89dad4f414dc30a58af45e86eb96))
- Update README. ([9afea44](https://github.com/shuuul/bioviewer/commit/9afea44345efec30e2806a5b8359d60f1d66fc57))
- Update README and CHANGELOG. ([9b4f02a](https://github.com/shuuul/bioviewer/commit/9b4f02adeab745757cda6a07ea4969229c0291f4))
- Bump the version to 0.0.3 ([81bb3e6](https://github.com/shuuul/bioviewer/commit/81bb3e6b7dc0a407bc24b98bc17b9ed9a1ecdbfb))
- Fix bug when loading webview.html. ([f5942a1](https://github.com/shuuul/bioviewer/commit/f5942a19d6310944f44883c527f20228b234ddad))
- Refactor command name to startBioViewer with ID in new panel. ([dbad4cb](https://github.com/shuuul/bioviewer/commit/dbad4cbb8910c6428158d0a08357ae0ba98e4b12))
- Bump the version to 0.0.4. ([a55cf4b](https://github.com/shuuul/bioviewer/commit/a55cf4bb1849a9c743c21b6a943635ba7d2cf3fd))
- Add PDB extension support. ([0eb9c1e](https://github.com/shuuul/bioviewer/commit/0eb9c1e9ccf0a5d7c70930c753bf87d6a08e2517))
- Support Cursor. ([318d58a](https://github.com/shuuul/bioviewer/commit/318d58a6ac28634f3f96ebe348628ea8db334b48))
- Add icon to the package. ([af8d5e1](https://github.com/shuuul/bioviewer/commit/af8d5e1497380e1a7540d75d4f0668b3f23bd756))
- feat: bump version to 0.0.7 ([471fe7c](https://github.com/shuuul/bioviewer/commit/471fe7c93a73ac46283cf6eb9ab523185af779d3))
- Update config. ([554a06d](https://github.com/shuuul/bioviewer/commit/554a06d585fc97aa32ddeb1a5a592c080f0dbc96))
- chore: bump version to 0.0.8 ([95adb93](https://github.com/shuuul/bioviewer/commit/95adb93b155393d7c586dfba9a5cf429a23652f8))
- fix: improve release workflow to properly include .vsix file ([d118fb5](https://github.com/shuuul/bioviewer/commit/d118fb56fd84e23f70c85f8307fd5e33711d0ec5))
- chore: remove test step from release workflow ([1d1d6c7](https://github.com/shuuul/bioviewer/commit/1d1d6c79c06020cfddbba83a8d80ff5f8b15ca99))
- fix: remove .vscodeignore in favor of package.json files ([2c2079a](https://github.com/shuuul/bioviewer/commit/2c2079a436b282d68c2c93885c184170b24f1fe9))
