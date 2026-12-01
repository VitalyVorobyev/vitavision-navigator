import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The Worker owns /api; in development Vite proxies to `wrangler dev`.
const WORKER = process.env["NAVIGATOR_WORKER"] ?? "http://127.0.0.1:8787";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { proxy: { "/api": WORKER } },
});
