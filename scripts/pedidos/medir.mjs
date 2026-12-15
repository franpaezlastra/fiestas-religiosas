/**
 * Medidor de pedidos al backend por pantalla (auditoría fase 3: pedidos repetidos).
 * No es parte del build. Mide sobre un build de producción servido con `vite preview`
 * (en `npm run dev` StrictMode monta dos veces y duplica todo).
 *
 * Uso:
 *   node scripts/pedidos/medir.mjs <baseUrl> <publico|panel> <salida.json>
 *   node scripts/pedidos/medir.mjs http://localhost:4180 publico docs/revision/pedidos/antes-publico.json
 *   node scripts/pedidos/medir.mjs http://localhost:4181 panel   docs/revision/pedidos/antes-panel.json
 *
 * Variables opcionales:
 *   CHROME_PATH   ejecutable de Chrome/Edge si el Chromium de Playwright no está instalado.
 *   ESPERA_MS     espera extra después de networkidle en cada paso (default 1200).
 *   ETIQUETA      texto libre que queda en el JSON (ej. "panel con mocks").
 *   PERMITIR_ESCRITURAS=1  (solo modo panel, solo contra el backend falso) deja pasar POST/PATCH/...
 *
 * Guard: por defecto TODO request a /api/ que no sea GET/HEAD/OPTIONS se ABORTA y se registra
 * en `abortados` (nunca se escribe en preview). El login del panel se hace con context.request
 * (no pasa por el guard) y solo tiene sentido contra el backend falso.
 *
 * Salida: { meta, pasos: [{ pantalla, paso, requests: [{ clave, veces, estados }] }],
 *           repetidos: [...], abortados: [...] }
 * clave = "MÉTODO /path?query" con /api/v1 quitado, ids → {id} y query ordenada.
 */
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const BASE = (process.argv[2] || "http://localhost:4180").replace(/\/+$/, "");
const MODO = process.argv[3] || "publico";
const SALIDA = process.argv[4] || `docs/revision/pedidos/medicion-${MODO}.json`;
const ESPERA = Number(process.env.ESPERA_MS || 1200);
const PERMITIR = MODO === "panel" && process.env.PERMITIR_ESCRITURAS === "1";

if (!["publico", "panel"].includes(MODO)) {
  console.error("modo debe ser publico o panel");
  process.exit(2);
}

/* ---------- normalización ---------- */
const ES_ID = [
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, // uuid
  /^c[a-z0-9]{20,}$/, // cuid
  /^[0-9a-f]{24}$/i, // objectid
  /^\d+$/, // numérico
];
export function normalizar(method, url) {
  const u = new URL(url);
  let p = u.pathname.replace(/^.*?\/api\/v\d+/, "").replace(/^.*?\/api(?=\/)/, "");
  p = p
    .split("/")
    .map((seg) => (ES_ID.some((re) => re.test(seg)) ? "{id}" : seg))
    .join("/");
  const q = [...u.searchParams.entries()].sort(([a], [b]) => a.localeCompare(b));
  /* En la query solo uuid/cuid son ids (limit=20 o page=1 quedan como están) */
  const qs = q.length ? "?" + q.map(([k, v]) => `${k}=${ES_ID.slice(0, 3).some((re) => re.test(v)) ? "{id}" : v}`).join("&") : "";
  return `${method} ${p}${qs}`;
}
const esApi = (url) => /\/api\//.test(url) && !/\.(js|css|png|jpe?g|webp|svg|json)$/.test(new URL(url).pathname);

/* ---------- navegador ---------- */
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const pasos = [];
const abortados = [];
let actual = null; // { pantalla, paso, mapa: Map<clave, {veces, estados}> }

function empezar(pantalla, paso) {
  actual = { pantalla, paso, mapa: new Map() };
}
function cerrarPaso() {
  if (!actual) return;
  const requests = [...actual.mapa.entries()]
    .map(([clave, v]) => ({ clave, veces: v.veces, estados: v.estados }))
    .sort((a, b) => a.clave.localeCompare(b.clave));
  pasos.push({ pantalla: actual.pantalla, paso: actual.paso, requests });
  const rep = requests.filter((r) => r.veces > 1);
  console.log(
    `${actual.pantalla} · ${actual.paso}: ${requests.reduce((n, r) => n + r.veces, 0)} pedidos` +
      (rep.length ? `  ⚠ repetidos: ${rep.map((r) => `${r.clave}×${r.veces}`).join(", ")}` : ""),
  );
  actual = null;
}

async function nuevoContexto() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.route("**/api/**", async (route) => {
    const req = route.request();
    const m = req.method();
    if (PERMITIR || ["GET", "HEAD", "OPTIONS"].includes(m)) return route.continue();
    abortados.push({
      pantalla: actual?.pantalla ?? "?",
      paso: actual?.paso ?? "?",
      clave: normalizar(m, req.url()),
      url: req.url(),
      body: (req.postData() || "").slice(0, 300),
    });
    console.log(`  ⛔ abortado ${m} ${req.url()}`);
    return route.abort("blockedbyclient");
  });
  context.on("request", (req) => {
    if (!actual || !esApi(req.url())) return;
    const clave = normalizar(req.method(), req.url());
    const e = actual.mapa.get(clave) || { veces: 0, estados: [] };
    e.veces += 1;
    actual.mapa.set(clave, e);
    const destino = e;
    req
      .response()
      .then((r) => destino.estados.push(r ? r.status() : "abortado"))
      .catch(() => destino.estados.push("falló"));
  });
  return context;
}

async function quieto(page) {
  await page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(ESPERA);
  await page.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {});
}

async function medir(page, pantalla, paso, accion) {
  empezar(pantalla, paso);
  try {
    await accion();
    await quieto(page);
  } catch (err) {
    console.log(`  ✗ ${pantalla} · ${paso}: ${err.message.split("\n")[0]}`);
    actual && (actual.error = err.message.split("\n")[0]);
  }
  const error = actual?.error;
  cerrarPaso();
  if (error) pasos[pasos.length - 1].error = error;
}

/** Navegación SPA (React Router escucha popstate): no recarga la página ni el store. */
async function spa(page, ruta) {
  await page.evaluate((r) => {
    window.history.pushState({}, "", r);
    window.dispatchEvent(new PopStateEvent("popstate", { state: {} }));
  }, ruta);
}

async function primerHref(page, re) {
  const hrefs = await page.$$eval("a[href]", (as) => as.map((a) => a.getAttribute("href")));
  return hrefs.find((h) => h && new RegExp(re).test(h)) || null;
}

/**
 * Carga completa con contexto nuevo (Redux vacío). Preview a veces da 502 sueltos: si un paso
 * tuvo algún 5xx se repite (hasta 2 veces) y queda el último intento, marcado con `reintentos`.
 */
async function cargaCompleta(ruta, paso, despues) {
  for (let intento = 0; intento < 3; intento += 1) {
    if (intento) pasos.pop();
    const context = await nuevoContexto();
    const page = await context.newPage();
    await medir(page, ruta, paso, () => page.goto(BASE + ruta, { waitUntil: "load", timeout: 60000 }));
    await page.waitForTimeout(300);
    const ultimo = pasos[pasos.length - 1];
    const hubo5xx = ultimo.requests.some((r) => r.estados.some((e) => typeof e === "number" && e >= 500));
    if (despues) await despues(page);
    await context.close();
    if (intento) ultimo.reintentos = intento;
    if (!hubo5xx) return;
    console.log(`  ↻ 5xx en ${ruta}, reintento`);
    await new Promise((r) => setTimeout(r, 1500));
  }
}

/* ---------- sitio público ---------- */
async function publico() {
  const rutas = [
    "/", "/mapa", "/galeria", "/francisco", "/tres-argentinos", "/escritores", "/santos", "/autor",
    "/video", "/creditos", "/novedades", "/conferencias", "/tienda", "/carrito", "/checkout",
    "/comunidad", "/ingresar", "/comunidad/registro", "/comunidad/normas", "/terminos",
    "/cambios-y-devoluciones", "/arrepentimiento", "/privacidad",
  ];
  /* Si el listado no trae ningún enlace (preview sin datos), se mide igual con un slug inventado:
     la página pide lo mismo aunque después muestre "no encontrado". */
  const detalles = [
    { lista: "/novedades", re: "^/novedades/[^/]+$", porDefecto: "/novedades/slug-de-prueba" },
    { lista: "/conferencias", re: "^/conferencias/[^/]+$", porDefecto: "/conferencias/slug-de-prueba" },
    { lista: "/tienda", re: "^/tienda/[^/]+$", porDefecto: "/tienda/slug-de-prueba" },
    { lista: "/comunidad", re: "^/comunidad/p/[^/]+$", porDefecto: "/comunidad/p/slug-de-prueba" },
    { lista: "/comunidad", re: "^/comunidad/u/[^/]+$", porDefecto: "/comunidad/u/usuario-de-prueba" },
  ];
  const encontrados = {};

  // 1) Carga completa por ruta, cada una con contexto nuevo (Redux vacío)
  for (const ruta of rutas) {
    await cargaCompleta(ruta, "carga completa", async (page) => {
      for (const d of detalles) {
        if (d.lista === ruta && !encontrados[d.re]) encontrados[d.re] = await primerHref(page, d.re);
      }
    });
  }
  for (const d of detalles) {
    if (!encontrados[d.re]) {
      console.log(`  (sin enlace de detalle para ${d.re}: uso ${d.porDefecto})`);
      encontrados[d.re] = d.porDefecto;
    }
    await cargaCompleta(encontrados[d.re], "carga completa (detalle)");
  }

  // 2) Navegación SPA en una sola pestaña: lo ya cargado en Redux no debería volver a pedirse
  const context = await nuevoContexto();
  const page = await context.newPage();
  const det = (re) => encontrados[re];
  const recorrido = [
    "/", "/mapa", "/galeria", "/", "/francisco", "/santos", "/francisco",
    "/novedades", det("^/novedades/[^/]+$"), "/novedades",
    "/conferencias", det("^/conferencias/[^/]+$"), "/conferencias",
    "/tienda", det("^/tienda/[^/]+$"), "/tienda", "/carrito",
    "/comunidad", det("^/comunidad/p/[^/]+$"), "/comunidad", det("^/comunidad/u/[^/]+$"), "/comunidad",
    "/", "/mapa",
  ].filter(Boolean);
  await medir(page, "SPA", `carga inicial ${recorrido[0]}`, () => page.goto(BASE + recorrido[0], { waitUntil: "load" }));
  const vistas = new Set([recorrido[0]]);
  for (const ruta of recorrido.slice(1)) {
    const etiqueta = `${vistas.has(ruta) ? "vuelta a" : "ir a"} ${ruta}`;
    vistas.add(ruta);
    await medir(page, "SPA", etiqueta, () => spa(page, ruta));
  }
  await context.close();
}

/* ---------- panel ---------- */
async function panel() {
  const context = await nuevoContexto();
  const login = await context.request.post(`${BASE}/api/v1/auth/login`, {
    data: { email: "admin@prueba.com", password: "x" },
  });
  console.log(`login backend falso: ${login.status()}`);
  const page = await context.newPage();
  const dialog = () => page.getByRole("dialog").last();

  async function cerrarDialogo() {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    const cerrarIgual = page.getByRole("button", { name: "Cerrar igual" });
    if (await cerrarIgual.isVisible().catch(() => false)) await cerrarIgual.click();
    if (await page.getByRole("dialog").count()) {
      const b = page.getByRole("dialog").last().getByRole("button", { name: /^(Cancelar|Cerrar)$/ }).first();
      if (await b.isVisible().catch(() => false)) await b.click();
    }
    await page.getByRole("dialog").first().waitFor({ state: "detached", timeout: 3000 }).catch(() => {});
  }

  async function clickSidebar(label) {
    const nav = page.locator("aside, nav").getByRole("link", { name: new RegExp(`^\\W*${label}$`) }).first();
    await nav.click({ timeout: 5000 });
  }

  const secciones = [
    { ruta: "", label: "Inicio" },
    { ruta: "celebraciones", label: "Fiestas" },
    { ruta: "personas", label: "Personas" },
    { ruta: "cronologias", label: "Cronologías" },
    { ruta: "videos", label: "Videos" },
    { ruta: "libros", label: "Libros" },
    { ruta: "novedades", label: "Novedades" },
    { ruta: "conferencias", label: "Conferencias" },
    { ruta: "redes", label: "Redes" },
    { ruta: "media", label: "Imágenes" },
    { ruta: "pedidos", label: "Pedidos" },
    { ruta: "tienda", label: "Tienda" },
    { ruta: "comunidad", label: "Comunidad" },
  ];

  for (const s of secciones) {
    const nombre = `/admin${s.ruta ? "/" + s.ruta : ""}`;
    await medir(page, nombre, "carga completa", () => page.goto(`${BASE}${nombre}`, { waitUntil: "load" }));
    if (page.url().includes("/ingresar") || page.url().includes("/login")) {
      console.log("  ✗ sin sesión: el panel mandó al login");
      continue;
    }
    if (s.ruta === "") {
      continue;
    }
    // nuevo
    const nuevo = page.locator("main").getByRole("button", { name: /^\+ / }).first();
    /* "+ Agregar red" queda deshabilitado si ya están las tres redes: se saltea */
    if ((await nuevo.isVisible().catch(() => false)) && (await nuevo.isEnabled().catch(() => false))) {
      await medir(page, nombre, "abrir nuevo", async () => {
        await nuevo.click();
        await dialog().waitFor({ timeout: 5000 });
      });
      await medir(page, nombre, "cerrar nuevo", cerrarDialogo);
    }
    // editar / ver
    const editar = page.locator("main").getByRole("button", { name: /^(Editar|Ver$)/ }).first();
    if ((await editar.isVisible().catch(() => false)) && (await editar.isEnabled().catch(() => false))) {
      await medir(page, nombre, "abrir editar", async () => {
        await editar.click();
        await dialog().waitFor({ timeout: 5000 });
      });
      await medir(page, nombre, "cerrar editar", cerrarDialogo);
    }
    // pestañas (Comunidad)
    const tabs = page.getByRole("tab");
    const nTabs = await tabs.count();
    for (let i = 1; i < nTabs; i += 1) {
      const t = tabs.nth(i);
      const label = (await t.innerText()).trim().split("\n")[0];
      await medir(page, nombre, `pestaña ${label}`, () => t.click());
    }
    if (nTabs > 1) await medir(page, nombre, `vuelta a pestaña 1`, () => tabs.nth(0).click());
    // salir y volver por el menú (SPA)
    await medir(page, nombre, "ir a Inicio (menú)", () => clickSidebar("Inicio"));
    await medir(page, nombre, "volver por el menú", () => clickSidebar(s.label));
  }

  /* Guardar una edición y contar lo que se pide después. Solo con PERMITIR_ESCRITURAS=1 y SOLO
     contra el backend falso (escribe). Cambia un texto y guarda con Ctrl+S. */
  if (PERMITIR) {
    const ediciones = [
      { ruta: "media", campo: /^Título/ },
      { ruta: "celebraciones", campo: /^Nombre de la fiesta/ },
      { ruta: "personas", campo: /^Nombre( \*)?$/ },
      { ruta: "cronologias", campo: /^Título( \*)?$/ },
      { ruta: "videos", campo: /^Título( \*)?$/ },
    ];
    for (const e of ediciones) {
      const nombre = `/admin/${e.ruta}`;
      await page.goto(`${BASE}${nombre}`, { waitUntil: "networkidle" });
      const editar = page.locator("main").getByRole("button", { name: /^Editar/ }).first();
      if (!(await editar.isVisible().catch(() => false))) continue;
      await editar.click();
      await dialog().waitFor({ timeout: 5000 }).catch(() => {});
      await quieto(page);
      await medir(page, nombre, "guardar edición", async () => {
        const campo = dialog().getByLabel(e.campo).first();
        const valor = await campo.inputValue();
        await campo.fill(`${valor.replace(/ \[M\]$/, "")} [M]`);
        await page.keyboard.press("Control+s");
        await page.waitForTimeout(1500);
      });
      if (await page.getByRole("dialog").count()) {
        await page.keyboard.press("Escape");
        const cerrarIgual = page.getByRole("button", { name: "Cerrar igual" });
        if (await cerrarIgual.isVisible().catch(() => false)) await cerrarIgual.click();
      }
    }
  }

  // recorrido SPA completo por el menú, sin recargar
  await medir(page, "SPA panel", "carga /admin", () => page.goto(`${BASE}/admin`, { waitUntil: "load" }));
  for (const s of secciones.slice(1)) await medir(page, "SPA panel", `ir a ${s.label}`, () => clickSidebar(s.label));
  for (const s of secciones.slice(1)) await medir(page, "SPA panel", `vuelta a ${s.label}`, () => clickSidebar(s.label));
  await context.close();
}

if (MODO === "publico") await publico();
else await panel();
await browser.close();

const repetidos = pasos.flatMap((p) =>
  p.requests.filter((r) => r.veces > 1).map((r) => ({ pantalla: p.pantalla, paso: p.paso, ...r })),
);
const salida = {
  meta: { baseUrl: BASE, modo: MODO, etiqueta: process.env.ETIQUETA || "", fecha: new Date().toISOString(), esperaMs: ESPERA, guard: !PERMITIR },
  pasos,
  repetidos,
  abortados,
};
mkdirSync(dirname(SALIDA), { recursive: true });
writeFileSync(SALIDA, JSON.stringify(salida, null, 2));
console.log(`\n${repetidos.length} repeticiones dentro de un paso, ${abortados.length} no-GET abortados. → ${SALIDA}`);
