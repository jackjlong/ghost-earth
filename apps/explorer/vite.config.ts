import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  publicDir: path.resolve(__dirname, "../../public"),
  resolve: {
    alias: {
      "@ghost-earth/domain": path.resolve(__dirname, "../../packages/domain/src/index.ts"),
      "@ghost-earth/data-schema": path.resolve(__dirname, "../../packages/data-schema/src/index.ts"),
      "@ghost-earth/spatial-engine": path.resolve(__dirname, "../../packages/spatial-engine/src/index.ts"),
      "@ghost-earth/temporal-engine": path.resolve(__dirname, "../../packages/temporal-engine/src/index.ts"),
      "@ghost-earth/evidence-engine": path.resolve(__dirname, "../../packages/evidence-engine/src/index.ts"),
    },
  },
  build: {
    outDir: "dist",
    sourcemap: true,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks: {
          maplibre: ["maplibre-gl"],
          react: ["react", "react-dom"],
        },
      },
    },
  },
});
