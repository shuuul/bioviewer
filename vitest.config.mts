import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Pure webview service unit tests; the vscode-test suite under src/test is separate.
    include: ["src/webview/**/*.test.ts"],
    environment: "node",
  },
});
