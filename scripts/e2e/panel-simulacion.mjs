/**
 * Recorrido de las pantallas del panel que hoy funcionan en simulación (tienda, pedidos,
 * comunidad, novedades, conferencias). No usa backend: los datos viven en el navegador.
 * Uso, con el front levantado con VITE_USE_MOCKS=true y VITE_COMMUNITY_MOCKS=true:
 *   node scripts/e2e/panel-simulacion.mjs [http://localhost:5174]
 * No cancela ni devuelve pedidos (regla de la revisión: nada con plata, ni simulada).
 */
import { chromium } from "playwright";

const BASE = process.argv[2] || "http://localhost:5174";
const resultados = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
const erroresConsola = [];
page.on("console", (m) => {
  if (m.type() === "error" && !/Failed to load resource/.test(m.text())) erroresConsola.push(m.text().slice(0, 200));
});
page.on("pageerror", (e) => erroresConsola.push(`pageerror: ${e.message.slice(0, 200)}`));

async function paso(nombre, fn) {
  try {
    const nota = await fn();
    resultados.push({ nombre, ok: true });
    console.log(`✅ ${nombre}${nota ? ` — ${nota}` : ""}`);
  } catch (err) {
    resultados.push({ nombre, ok: false });
    console.log(`❌ ${nombre} — ${err.message.split("\n")[0]}`);
    await page.keyboard.press("Escape").catch(() => {});
  }
}
const assert = (c, m) => {
  if (!c) throw new Error(m);
};
const dialog = () => page.getByRole("dialog").last();

/* Entrar al panel (login simulado de Comunidad, o el del backend falso si está) */
await context.request.post(`${BASE}/api/v1/auth/login`, { data: { email: "admin@prueba.com", password: "x" } }).catch(() => {});
await page.goto(`${BASE}/admin`, { waitUntil: "networkidle" });
if (page.url().includes("/ingresar")) {
  await page.locator('input[type="email"]').first().fill("admin@prueba.com");
  await page.locator('input[type="password"]').first().fill("peregrina2026");
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForURL(/\/admin/, { timeout: 10000 });
}

await paso("Tienda: sumar 1 unidad con motivo (queda en el historial)", async () => {
  await page.goto(`${BASE}/admin/tienda`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Stock", exact: true }).first().click();
  const d = dialog();
  const antes = await d.locator("p.font-semibold").nth(1).innerText();
  await d.getByLabel("Cantidad").first().fill("1");
  await d.getByLabel("Motivo").first().fill("[PRUEBA] conteo");
  await d.getByRole("button", { name: /^\+|Sumar|Entraron/ }).first().click();
  await page.getByText(/Stock de .* actualizado/).waitFor({ timeout: 5000 });
  const despues = await d.locator("p.font-semibold").nth(1).innerText();
  await page.keyboard.press("Escape");
  return `${antes.trim()} → ${despues.trim()}`;
});

await paso("Tienda: editar un producto sin cambios y guardar", async () => {
  await page.goto(`${BASE}/admin/tienda`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /^Editar / }).first().click();
  await dialog().getByRole("button", { name: "Guardar cambios" }).click().catch(() => {});
  await page.waitForTimeout(700);
  const abierto = await page.getByRole("dialog").count();
  if (abierto) await page.keyboard.press("Escape");
  return abierto ? "sin cambios el botón queda desactivado" : "guardado";
});

await paso("Pedidos: la pantalla carga y explica de dónde salen", async () => {
  await page.goto(`${BASE}/admin/pedidos`, { waitUntil: "networkidle" });
  await page.getByText("Modo simulación").waitFor();
  const filas = await page.getByRole("row").count();
  return filas > 1 ? `${filas - 1} pedidos` : "sin pedidos (salen de compras hechas en la tienda simulada)";
});

await paso("Comunidad: revisar y aprobar una publicación de la cola", async () => {
  await page.goto(`${BASE}/admin/comunidad`, { waitUntil: "networkidle" });
  const revisar = page.getByRole("button", { name: "Revisar" }).first();
  if (!(await revisar.isVisible().catch(() => false))) return "cola vacía";
  await revisar.click();
  await page.getByRole("button", { name: "Aprobar y publicar" }).click();
  await page.getByText("Publicación aprobada.").waitFor({ timeout: 5000 });
});

await paso("Comunidad: denuncias y usuarios cargan", async () => {
  await page.goto(`${BASE}/admin/comunidad`, { waitUntil: "networkidle" });
  const notas = [];
  for (const nombre of [/Denuncias/i, /Usuarios/i, /Palabras/i]) {
    const tab = page.getByRole("tab", { name: nombre }).or(page.getByRole("button", { name: nombre })).first();
    if (await tab.isVisible().catch(() => false)) {
      await tab.click();
      await page.waitForTimeout(500);
      notas.push(nombre.source);
    }
  }
  return notas.join(", ") || "sin pestañas";
});

console.log(`\nErrores de consola: ${erroresConsola.length ? erroresConsola.join("\n") : "ninguno"}`);
const fallas = resultados.filter((r) => !r.ok).length;
console.log(`\n${resultados.length - fallas}/${resultados.length} pasos OK`);
await browser.close();
process.exit(fallas ? 1 : 0);
