import { resolve } from "node:path";
import { defineConfig } from "vite";

// Content scripts in MV3 manifest.json are classic scripts, so bundle as a self-contained IIFE.
export default defineConfig({
  publicDir: false,
  build: {
    outDir: "dist",
    emptyOutDir: false,
    sourcemap: false,
    lib: {
      entry: resolve(__dirname, "src/content/index.ts"),
      name: "HintBarContent",
      formats: ["iife"],
      fileName: () => "content.js",
    },
  },
});
