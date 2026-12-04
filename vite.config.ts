import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";

// Vite otherwise resolves /prototype to the unrelated legacy prototype.html.
const prototypeRoute = (): Plugin => ({
  name: 'krapao-prototype-route',
  configureServer(server) { server.middlewares.use((req, _res, next) => { if (/^\/prototype\/?(?:\?|$)/.test(req.url ?? '')) req.url = '/index.html'; next(); }); },
  configurePreviewServer(server) { server.middlewares.use((req, _res, next) => { if (/^\/prototype\/?(?:\?|$)/.test(req.url ?? '')) req.url = '/index.html'; next(); }); },
});

export default defineConfig({
  plugins: [prototypeRoute(), react()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
