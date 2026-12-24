import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// The prepared source (.build/core) has Core at its root and the Desk version beside it.
const root = new URL("../../../../", import.meta.url);
const version = (name: string) => JSON.stringify(readFileSync(new URL(name, root), "utf8").trim());
const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// The same interface as in the app; only the bridge to the worker is replaced.
export default defineConfig({
  root: here("."),
  base: "./",
  publicDir: here("../public"),
  define: { __DESK_VERSION__: version("APP_VERSION"), __CORE_VERSION__: version("VERSION") },
  resolve: { alias: { "@wailsio/runtime": here("./runtime.ts") } },
  build: { outDir: here("../dist-demo"), emptyOutDir: true, assetsInlineLimit: 0, license: { fileName: "licenses.md" } },
});
