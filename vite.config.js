import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { visualizer } from "rollup-plugin-visualizer";

/**
 * API_PROXY_TARGET (en .env.development.local, no se sube): a qué backend apunta el proxy
 * de `npm run dev`. Por defecto, producción. Para probar Preview:
 *   API_PROXY_TARGET=https://api-preview.fiestasreligiosas.com
 */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const proxyTarget = env.API_PROXY_TARGET || "https://api.fiestasreligiosas.com";
  return {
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
