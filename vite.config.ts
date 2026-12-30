import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: { host: "127.0.0.1", port: 5173 },
  preview: { host: "127.0.0.1", port: 4173 },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        bobblehead: resolve(__dirname, "bobblehead.html"),
      },
      output: {
        // Three.js is only used by the lazily loaded arena and inspect preview.
        // Keep it in one cacheable async chunk so the entry stays small.
        manualChunks(id) {
          if (id.includes("/node_modules/three/")) return "three";
          return undefined;
        },
      },
    },
  },
});
