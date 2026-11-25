import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    include: ["tests/**/*.test.mjs"],
    exclude: [
      "**/node_modules/**",
      "**/.wine-build/**",
      "release*/**",
      "dist*/**",
    ],
    testTimeout: 10000,
    hookTimeout: 10000,
  },
});
