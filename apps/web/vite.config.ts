import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { build, defineConfig, type Plugin } from "vite";

// The Worker owns /api; in development Vite proxies to `wrangler dev` or `bun run dev:data`.
const WORKER = process.env["NAVIGATOR_WORKER"] ?? "http://127.0.0.1:8787";
const SERVICE_WORKER = "sw.js";

function filesUnder(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? filesUnder(path) : [path];
  });
}

/**
 * After the app is built, builds src/sw/sw.ts into dist/sw.js with the build's file list and a
 * version hashed from their contents. Production builds only.
 */
function serviceWorker(): Plugin {
  let root = "";
  let outDir = "";
  return {
    name: "navigator:service-worker",
    apply: "build",
    configResolved(config) {
      root = config.root;
      outDir = resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      const hash = createHash("sha256");
      const precache = filesUnder(outDir)
        .filter((path) => relative(outDir, path) !== SERVICE_WORKER && !path.endsWith(".map"))
        .sort()
        .map((path) => {
          const url = `/${relative(outDir, path).split(sep).join("/")}`;
          hash.update(url).update(readFileSync(path));
          return url;
        });
      await build({
        configFile: false,
        root,
        publicDir: false,
        logLevel: "warn",
        define: { __PRECACHE__: JSON.stringify(precache), __VERSION__: JSON.stringify(hash.digest("hex").slice(0, 16)) },
        build: {
          outDir,
          emptyOutDir: false,
          lib: { entry: resolve(root, "src/sw/sw.ts"), formats: ["iife"], name: "navigatorServiceWorker", fileName: () => SERVICE_WORKER },
        },
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorker()],
  server: { proxy: { "/api": WORKER } },
});
