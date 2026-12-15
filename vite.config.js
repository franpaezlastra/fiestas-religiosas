import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { visualizer } from "rollup-plugin-visualizer";

/**
 * API_PROXY_TARGET (en .env.development.local, no se sube): a qué backend apunta el proxy
 * de `npm run dev`. Por defecto, PREVIEW: así probar el panel en local no toca datos reales.
 * Para apuntar a producción hay que pedirlo a propósito:
 *   API_PROXY_TARGET=https://api.fiestasreligiosas.com
 * y el panel muestra un aviso rojo mientras tanto.
 */
const PROD_API = "https://api.fiestasreligiosas.com";
const PREVIEW_API = "https://api-preview.fiestasreligiosas.com";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const proxyTarget = (env.API_PROXY_TARGET || PREVIEW_API).replace(/\/+$/, "");
  const proxyEsProduccion = proxyTarget === PROD_API;
  if (mode === "development" && proxyEsProduccion) {
    console.warn("\n⚠  npm run dev apunta a la API de PRODUCCIÓN (" + PROD_API + "). Los cambios del panel son reales.\n");
  }
  return {
  define: {
    __DEV_API_ES_PRODUCCION__: JSON.stringify(mode === "development" && proxyEsProduccion),
  },
  plugins: [
    react(),
    tailwindcss(),
    visualizer({
      filename: "dist/stats.html",
      gzipSize: true,
      brotliSize: true,
      template: "treemap",
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/maplibre-gl") || id.includes("node_modules/react-map-gl")) {
            return "maplibre";
          }
          if (id.includes("/src/admin/")) {
            return "admin";
          }
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: proxyTarget,
        changeOrigin: true,
        secure: true,
        cookieDomainRewrite: "",
        cookiePathRewrite: "/",
        configure(proxy) {
          proxy.on("proxyRes", (proxyResponse) => {
            const cookies = proxyResponse.headers["set-cookie"];
            if (cookies) {
              proxyResponse.headers["set-cookie"] = cookies.map((cookie) =>
                cookie.replace(/;\s*Secure/gi, ""),
              );
            }
          });
        },
      },
    },
  },
};
});
