import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@ghost-earth/domain": path.resolve(__dirname, "packages/domain/src/index.ts"),
      "@ghost-earth/data-schema": path.resolve(__dirname, "packages/data-schema/src/index.ts"),
      "@ghost-earth/spatial-engine": path.resolve(__dirname, "packages/spatial-engine/src/index.ts"),
      "@ghost-earth/temporal-engine": path.resolve(__dirname, "packages/temporal-engine/src/index.ts"),
      "@ghost-earth/evidence-engine": path.resolve(__dirname, "packages/evidence-engine/src/index.ts"),
    },
  },
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts", "tests/geospatial/**/*.test.ts"],
    environment: "node",
    globals: false,
  },
});
