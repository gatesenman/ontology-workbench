import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  base: "./",
  build: { sourcemap: false, outDir: "dist-v10" },
  server: { host: "127.0.0.1" },
});
