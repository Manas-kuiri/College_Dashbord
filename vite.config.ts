import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
export default defineConfig({
  root: "frontend",
  plugins: [react()],
  resolve: {
    alias: [
      {
        find: "@/components",
        replacement: fileURLToPath(
          new URL("./frontend/components", import.meta.url),
        ),
      },
      {
        find: "@/features",
        replacement: fileURLToPath(
          new URL("./frontend/features", import.meta.url),
        ),
      },
      {
        find: "@/hooks",
        replacement: fileURLToPath(
          new URL("./frontend/hooks", import.meta.url),
        ),
      },
      {
        find: "@",
        replacement: fileURLToPath(new URL(".", import.meta.url)),
      },
    ],
  },
  build: { outDir: "../dist/client", emptyOutDir: true },
});
