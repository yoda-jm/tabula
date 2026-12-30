import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// The tabula binary serves the API; in development Vite serves the GUI and
// forwards /api (including the /api/events stream) to it. Point TABULA_API
// elsewhere if tabula listens on another port.
const api = process.env.TABULA_API ?? "http://localhost:8033";

// The oldest browsers the page is built for: musicians bring old phones and
// tablets. Vite's own default moves up with its major versions (Safari 16.4
// and Chrome 111 in Vite 8), which would leave these out without a word.
const browsers = ["es2020", "chrome87", "edge88", "firefox78", "safari14"];

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/api": { target: api, changeOrigin: true },
    },
  },
  preview: {
    proxy: {
      "/api": { target: api, changeOrigin: true },
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: browsers,
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
