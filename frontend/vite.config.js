import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Proxy /api and /uploads requests to Express during development so the
    // browser does not need CORS configuration when running npm run dev.
    proxy: {
      "/api": {
        target: "http://localhost:5000",
        changeOrigin: true,
      },
      "/uploads": {
        target: "http://localhost:5000",
        changeOrigin: true,
      },
    },
  },
  build: {
    // Warn but do not block the build on large chunks; note that jsQR and
    // Leaflet are intentionally bundled. Consider dynamic imports in a future
    // optimisation pass.
    chunkSizeWarningLimit: 600,
  },
});
