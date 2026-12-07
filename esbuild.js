const esbuild = require("esbuild");
const fs = require("fs");
const path = require("path");

const production = process.argv.includes("--production");
const watch = process.argv.includes("--watch");

/**
 * @param {string} buildName
 * @returns {import('esbuild').Plugin}
 */
function createProblemMatcherPlugin(buildName) {
  return {
    name: `esbuild-problem-matcher-${buildName}`,
    setup(build) {
      build.onStart(() => {
        console.log(`[watch] ${buildName} build started`);
      });
      build.onEnd((result) => {
        result.errors.forEach(({ text, location }) => {
          console.error(`✘ [ERROR] ${text}`);
          if (location) {
            console.error(`    ${location.file}:${location.line}:${location.column}:`);
          }
        });
        console.log(`[watch] ${buildName} build finished`);
      });
    },
  };
}

const copyResourcesPlugin = {
  name: "copy-resources-plugin",
  setup(build) {
    build.onEnd(() => {
      const resourcesSrcDir = path.join(__dirname, "resources");
      const resourcesDestDir = path.join(__dirname, "dist", "resources");
      fs.mkdirSync(resourcesDestDir, { recursive: true });
      fs.cpSync(resourcesSrcDir, resourcesDestDir, { recursive: true });
      console.log("Copied resources to dist/resources/");
    });
  },
};

/** The prebuilt Mol* Viewer app that the classic viewer loads as `window.molstar`. */
/** Mol*'s prebuilt viewer and its light and dark skins, by source path under build/viewer. */
const MOLSTAR_RUNTIME_FILES = ["molstar.js", "theme/light.css", "theme/dark.css"];

const copyMolstarPlugin = {
  name: "copy-molstar-plugin",
  setup(build) {
    build.onEnd(() => {
      const molstarSrcDir = path.join(__dirname, "node_modules", "molstar", "build", "viewer");
      const molstarDestDir = path.join(__dirname, "dist", "molstar");
      fs.rmSync(molstarDestDir, { recursive: true, force: true });
      fs.mkdirSync(molstarDestDir, { recursive: true });
      for (const file of MOLSTAR_RUNTIME_FILES) {
        fs.copyFileSync(
          path.join(molstarSrcDir, file),
          path.join(molstarDestDir, path.basename(file)),
        );
      }
      console.log("Copied Mol* runtime to dist/molstar/");
    });
  },
};

/** The wasm engines the studio viewer fetches; they are copied to dist/molstudio/. */
const MOLSTUDIO_WASM_ENGINES = [
  "molstudio-wasm-engine.wasm",
  "molstudio-metrics.wasm",
  "molstudio-vesper.wasm",
  "molstudio-trajectory.wasm",
];

const copyMolstudioWasmPlugin = {
  name: "copy-molstudio-wasm-plugin",
  setup(build) {
    build.onEnd(() => {
      const sourceDir = path.join(
        __dirname,
        "node_modules",
        "@molstudio",
        "core",
        "dist",
        "assets",
      );
      const destDir = path.join(__dirname, "dist", "molstudio");
      fs.mkdirSync(destDir, { recursive: true });
      for (const file of MOLSTUDIO_WASM_ENGINES) {
        fs.copyFileSync(path.join(sourceDir, file), path.join(destDir, file));
      }
      console.log("Copied the MolStudio wasm engines to dist/molstudio/");
    });
  },
};

const WEBVIEW_TEMPLATES = ["bioviewer.html", "classic.html"];

/**
 * @type {import('esbuild').Plugin}
 */
const copyHtmlPlugin = {
  name: "copy-html-plugin",
  setup(build) {
    build.onEnd(() => {
      const destDir = path.join(__dirname, "dist", "webview");
      fs.mkdirSync(destDir, { recursive: true });
      for (const template of WEBVIEW_TEMPLATES) {
        fs.copyFileSync(
          path.join(__dirname, "src", "webview", template),
          path.join(destDir, template),
        );
      }
      console.log("Copied webview templates to dist/webview/");
    });
  },
};

async function main() {
  const extensionContext = await esbuild.context({
    entryPoints: ["src/extension.ts"],
    bundle: true,
    format: "cjs",
    minify: production,
    sourcemap: !production,
    sourcesContent: false,
    platform: "node",
    outfile: "dist/extension.js",
    external: ["vscode"],
    logLevel: "silent",
    plugins: [
      createProblemMatcherPlugin("extension"),
      copyHtmlPlugin,
      copyMolstarPlugin,
      copyResourcesPlugin,
      copyMolstudioWasmPlugin,
    ],
  });

  // The studio viewer starts these workers with `new Worker(url, { type: "module" })`;
  // bundling each keeps it a single file that imports nothing at runtime.
  const studioWorkerContext = await esbuild.context({
    entryPoints: {
      "molstudio-worker": path.join(
        __dirname,
        "node_modules",
        "@molstudio",
        "core",
        "dist",
        "compute",
        "worker.js",
      ),
      "molstudio-metrics-worker": path.join(
        __dirname,
        "node_modules",
        "@molstudio",
        "core",
        "dist",
        "compute",
        "metrics-worker.js",
      ),
      "molstudio-vesper-worker": path.join(
        __dirname,
        "node_modules",
        "@molstudio",
        "core",
        "dist",
        "compute",
        "vesper-worker.js",
      ),
      "molstudio-vesper-cpu-worker": path.join(
        __dirname,
        "node_modules",
        "@molstudio",
        "core",
        "dist",
        "compute",
        "vesper-cpu-worker.js",
      ),
      "molstudio-trajectory-worker": path.join(
        __dirname,
        "node_modules",
        "@molstudio",
        "core",
        "dist",
        "compute",
        "trajectory-worker.js",
      ),
    },
    bundle: true,
    format: "esm",
    minify: production,
    sourcemap: !production,
    sourcesContent: false,
    platform: "browser",
    target: ["es2022"],
    outdir: "dist/webview",
    logLevel: "silent",
    plugins: [createProblemMatcherPlugin("studio workers")],
  });

  const webviewContext = await esbuild.context({
    // The harness is a test-only entry: the vscode-test suite drives a real MolStudio through it.
    entryPoints: {
      app: "src/webview/main.tsx",
      classic: "src/webview/classic.ts",
      harness: "src/webview/harness.ts",
    },
    bundle: true,
    format: "iife",
    minify: production,
    sourcemap: !production,
    platform: "browser",
    target: ["es2022"],
    outdir: "dist/webview",
    logLevel: "silent",
    plugins: [createProblemMatcherPlugin("webview")],
    define: {
      "process.env.NODE_ENV": production ? '"production"' : '"development"',
    },
  });

  if (watch) {
    await Promise.all([
      extensionContext.watch(),
      studioWorkerContext.watch(),
      webviewContext.watch(),
    ]);
    return;
  }

  await Promise.all([
    extensionContext.rebuild(),
    studioWorkerContext.rebuild(),
    webviewContext.rebuild(),
  ]);
  await Promise.all([
    extensionContext.dispose(),
    studioWorkerContext.dispose(),
    webviewContext.dispose(),
  ]);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
