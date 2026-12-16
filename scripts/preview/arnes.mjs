/**
 * Arnés de Playwright para probar el front local contra el backend de PREVIEW.
 * No es parte del build. Lo usan etapa1.mjs y las etapas siguientes.
 *
 * Requisitos (ver docs/revision/PRUEBA-PREVIEW-PROGRESO.md):
 *   1. Build SIEMPRE con:  MSYS_NO_PATHCONV=1 VITE_API_URL=/api/v1 npm run build
 *      (sin VITE_API_URL=/api/v1 el build apunta a PRODUCCIÓN).
 *   2. Servidor:           npm run preview -- --port 4173 --strictPort
 *      (el proxy /api va a https://api-preview.fiestasreligiosas.com; sin API_PROXY_TARGET).
 *   3. Credenciales en el entorno: E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD. Nunca se imprimen.
 *
 * Variables opcionales:
 *   BASE_URL      default http://localhost:4173
 *   CHROME_PATH   default C:/Program Files/Google/Chrome/Application/chrome.exe
 *   SESION_PATH   dónde guardar el storageState (tiene la cookie de sesión: FUERA del repo).
 *                 default: %TEMP%/claude/fr-preview-sesion.json
 *   HEADED=1      ver el navegador.
 *
 * Qué da:
 *   - abrirNavegador(), nuevoContexto(browser, { sesion }) con:
 *       · guard: cualquier request a api.fiestasreligiosas.com o a (www.)fiestasreligiosas.com/api
 *         se ABORTA, se anota en `PROD_TOCADO` y se corta la corrida (exit 3).
 *       · registro de red de /api/ (método, path, status, body enviado y respuesta recortados),
 *         redactado: sin headers, sin bodies de /auth/login ni /users/auth/login, y el email y la
 *         contraseña del entorno reemplazados por <admin-email>/<redactado> en cualquier texto.
 *       · errores de consola y de página.
 *   - verificarPreview(): GET /api/v1/public/provinces tiene que dar 200 antes de loguearse.
 *   - ingresarPorUI(page, ruta): login por /ingresar y guarda el storageState (cuenta los logins).
 *   - red.desde(marca) / red.marca(): pedidos desde un punto, para verificar un paso.
 *   - api(context, método, path, body): pedido directo con la sesión del contexto (para leer el
 *     estado original antes de un cambio reversible y verificar la restauración).
 */
import { chromium } from "playwright";
import { existsSync, rmSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

export const BASE = (process.env.BASE_URL || "http://localhost:4173").replace(/\/+$/, "");
export const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
export const SESION = process.env.SESION_PATH || join(tmpdir(), "claude", "fr-preview-sesion.json");

const EMAIL = process.env.E2E_ADMIN_EMAIL || "";
const PASS = process.env.E2E_ADMIN_PASSWORD || "";

export const estado = { logins: 0, prodTocado: [] };

/* ---------- redacción ---------- */
const RUTAS_SECRETAS = /\/(users\/)?auth\/login$/;
export function redactar(texto) {
  if (texto == null) return texto;
  let s = String(texto);
  if (PASS) s = s.split(PASS).join("<redactado>");
  if (EMAIL) s = s.split(EMAIL).join("<admin-email>");
  return s;
}

/* ---------- guard de producción ---------- */
export function esProduccion(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  const h = u.hostname.toLowerCase();
  if (h === "api.fiestasreligiosas.com") return true;
  if ((h === "fiestasreligiosas.com" || h === "www.fiestasreligiosas.com") && /^\/api(\/|$)/.test(u.pathname)) return true;
  return false;
}

/* ---------- navegador y contexto ---------- */
export async function abrirNavegador() {
  return chromium.launch({ executablePath: CHROME, headless: process.env.HEADED !== "1" });
}

export function pathApi(url) {
  const u = new URL(url);
  return u.pathname.replace(/^.*?\/api\/v\d+/, "") + u.search;
}
const esApi = (url) => {
  try {
    return /\/api\/v\d+\//.test(new URL(url).pathname);
  } catch {
    return false;
  }
};

export class Red {
  constructor() {
    this.items = [];
    this.consola = [];
  }
  marca() {
    return this.items.length;
  }
  desde(m = 0) {
    return this.items.slice(m);
  }
  /** Busca pedidos por método y regex sobre el path (sin /api/v1). */
  buscar(m, metodo, re) {
    return this.desde(m).filter((r) => (!metodo || r.metodo === metodo) && re.test(r.path));
  }
  /** GET repetidos (mismo método+URL) desde la marca. */
  repetidos(m = 0) {
    const c = new Map();
    for (const r of this.desde(m)) {
      const k = `${r.metodo} ${r.path}`;
      c.set(k, (c.get(k) || 0) + 1);
    }
    return [...c.entries()].filter(([k, n]) => n > 1 && k.startsWith("GET ")).map(([k, n]) => `${k}×${n}`);
  }
  resumen(m = 0) {
    return this.desde(m).map((r) => `${r.metodo} ${r.path} → ${r.status ?? "?"}`);
  }
}

export async function nuevoContexto(browser, { sesion = false, red = new Red() } = {}) {
  const opciones = { viewport: { width: 1280, height: 900 } };
  if (sesion && existsSync(SESION)) opciones.storageState = SESION;
  const context = await browser.newContext(opciones);
  await context.route("**/*", (route) => {
    const url = route.request().url();
    if (esProduccion(url)) {
      estado.prodTocado.push(`${route.request().method()} ${url}`);
      console.error(`\n⛔ GUARD: request a PRODUCCIÓN abortado: ${route.request().method()} ${url}\n   Se corta la corrida.`);
      route.abort("blockedbyclient").catch(() => {});
      setTimeout(() => process.exit(3), 50);
      return;
    }
    route.continue().catch(() => {});
  });
  context.on("request", (req) => {
    if (!esApi(req.url())) return;
    const path = pathApi(req.url());
    const secreto = RUTAS_SECRETAS.test(new URL(req.url()).pathname);
    const item = {
      t: Date.now(),
      metodo: req.method(),
      path,
      body: secreto ? "<redactado>" : redactar((req.postData() || "").slice(0, 4000)) || undefined,
    };
    red.items.push(item);
    req
      .response()
      .then(async (res) => {
        if (!res) {
          item.status = "sin respuesta";
          return;
        }
        item.status = res.status();
        if (secreto) {
          item.respuesta = "<redactado>";
          return;
        }
        try {
          const txt = await res.text();
          item.respuesta = redactar(txt.slice(0, 4000));
        } catch {
          /* sin cuerpo */
        }
      })
      .catch(() => {
        item.status = "falló";
      });
  });
  context.on("page", (page) => escucharConsola(page, red));
  return { context, red };
}

export function escucharConsola(page, red) {
  page.on("console", (m) => {
    if (m.type() === "error") red.consola.push({ url: page.url(), origen: m.location()?.url || "", texto: redactar(m.text().slice(0, 300)) });
  });
  page.on("pageerror", (e) => red.consola.push({ url: page.url(), texto: `pageerror: ${redactar(e.message.slice(0, 300))}` }));
}

/* ---------- verificaciones previas ---------- */
export async function verificarPreview() {
  const r = await fetch(`${BASE}/api/v1/public/provinces`);
  if (r.status !== 200) throw new Error(`GET /public/provinces dio ${r.status}: el preview no responde`);
  const j = await r.json();
  if (!Array.isArray(j.data) || !j.data.length) throw new Error("GET /public/provinces sin datos");
  return j.data.length;
}

/* ---------- sesión ---------- */
export async function ingresarPorUI(page, ruta = "/ingresar") {
  if (!EMAIL || !PASS) throw new Error("Faltan E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD en el entorno");
  if (estado.logins >= 4) throw new Error("Demasiados logins en esta corrida (límite del arnés: 4)");
  if (!page.url().includes("/ingresar")) await page.goto(BASE + ruta, { waitUntil: "networkidle" });
  await page.locator("#email").fill(EMAIL);
  await page.locator("#password").fill(PASS);
  estado.logins += 1;
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForURL((u) => !u.pathname.startsWith("/ingresar"), { timeout: 20000 });
  await page.waitForLoadState("networkidle").catch(() => {});
}

export async function guardarSesion(context) {
  mkdirSync(dirname(SESION), { recursive: true });
  await context.storageState({ path: SESION });
}
export function borrarSesion() {
  if (existsSync(SESION)) rmSync(SESION);
}

/* ---------- utilidades ---------- */
export async function quieto(page, ms = 800) {
  await page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(ms);
  await page.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {});
}

/** Pedido directo con la cookie del contexto (no pasa por el guard de rutas: se chequea acá). */
export async function api(context, metodo, path, body) {
  const url = `${BASE}/api/v1${path}`;
  if (esProduccion(url)) throw new Error("guard: URL de producción");
  const r = await context.request.fetch(url, { method: metodo, data: body });
  let json = null;
  try {
    json = await r.json();
  } catch {
    /* sin cuerpo */
  }
  return { status: r.status(), json };
}

/** Navegación SPA sin recargar (React Router escucha popstate). */
export async function spa(page, ruta) {
  await page.evaluate((r) => {
    window.history.pushState({}, "", r);
    window.dispatchEvent(new PopStateEvent("popstate", { state: {} }));
  }, ruta);
}

export function chequearGuard() {
  if (estado.prodTocado.length) {
    console.error("⛔ Hubo requests a producción:", estado.prodTocado);
    process.exit(3);
  }
}
