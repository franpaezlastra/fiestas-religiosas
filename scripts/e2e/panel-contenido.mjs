/**
 * Recorrido del panel de contenido contra el backend falso (scripts/e2e/backend-falso.mjs).
 * No es parte del build. Uso, con el backend falso y el front levantados (ver README):
 *   node scripts/e2e/panel-contenido.mjs [http://localhost:5174] [ruta-capturas]
 * Variable opcional CHROME_PATH si el Chromium de Playwright no está instalado.
 *
 * Cada paso imprime ✅ o ❌ con el motivo, y al final lo que el front mandó al backend.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync } from "node:fs";

const BASE = process.argv[2] || "http://localhost:5174";
const SHOTS = process.argv[3] || "";
const FAKE = process.env.FAKE_URL || "http://localhost:8787";
const resultados = [];

async function log() {
  return (await fetch(`${FAKE}/__log`)).json();
}
async function limpiarLog() {
  await fetch(`${FAKE}/__log`, { method: "DELETE" });
}
function ultimo(entries, method, re) {
  return [...entries].reverse().find((e) => e.method === method && re.test(e.path));
}

async function paso(nombre, fn) {
  try {
    const nota = await fn();
    resultados.push({ nombre, ok: true, nota });
    console.log(`✅ ${nombre}${nota ? ` — ${nota}` : ""}`);
  } catch (err) {
    resultados.push({ nombre, ok: false, nota: err.message });
    console.log(`❌ ${nombre} — ${err.message.split("\n")[0]}`);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/falla-${nombre.replace(/\W+/g, "-")}.png` }).catch(() => {});
    await page.keyboard.press("Escape").catch(() => {});
    const cerrarIgual = page.getByRole("button", { name: "Cerrar igual" });
    if (await cerrarIgual.isVisible().catch(() => false)) await cerrarIgual.click();
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

if (SHOTS && !existsSync(SHOTS)) mkdirSync(SHOTS, { recursive: true });
await fetch(`${FAKE}/__reset`, { method: "POST" });

const executablePath = process.env.CHROME_PATH || undefined;
const browser = await chromium.launch({ executablePath });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
const erroresConsola = [];
page.on("console", (m) => {
  /* Las miniaturas de preview dan 404 en Cloudinary: no es un error del panel */
  if (m.type() === "error" && !/Failed to load resource/.test(m.text())) erroresConsola.push(m.text().slice(0, 200));
});
page.on("pageerror", (e) => erroresConsola.push(`pageerror: ${e.message.slice(0, 200)}`));

/* Sesión de admin en el backend falso (el login simulado de Comunidad no crea una) */
await context.request.post(`${BASE}/api/v1/auth/login`, { data: { email: "admin@prueba.com", password: "x" } });
await page.goto(`${BASE}/admin`, { waitUntil: "networkidle" });
if (page.url().includes("/ingresar")) {
  await page.locator('input[type="email"]').first().fill("admin@prueba.com");
  await page.locator('input[type="password"]').first().fill("peregrina2026");
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForURL(/\/admin/, { timeout: 10000 });
}

const dialog = () => page.getByRole("dialog").last();

async function abrir(ruta, boton) {
  await page.goto(`${BASE}/admin/${ruta}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: boton }).first().click();
  await dialog().waitFor();
}

async function guardar() {
  await page.keyboard.press("Control+s");
  await page.waitForTimeout(900);
}

/* ---------- Fiestas ---------- */
await paso("Fiestas: crear con nombre, provincia y fecha", async () => {
  await limpiarLog();
  await abrir("celebraciones", "+ Nueva fiesta");
  const d = dialog();
  await d.getByLabel("Nombre de la fiesta").fill("[PRUEBA] Fiesta de San Ramón Nonato");
  await d.getByLabel("Provincia").selectOption({ label: "Salta" });
  await d.getByLabel("Día", { exact: true }).fill("31");
  await d.getByLabel("de", { exact: true }).first().selectOption({ label: "Agosto" });
  const texto = await d.getByLabel("Así se lee en el sitio").inputValue();
  assert(texto === "31 de agosto", `texto de fecha "${texto}"`);
  await guardar();
  const post = ultimo(await log(), "POST", /\/admin\/celebrations$/);
  assert(post, "no hubo POST");
  assert(post.status === 201, `POST ${post.status} ${post.code || ""} ${JSON.stringify(post.details || "")}`);
  const t = post.body.translations[0];
  assert(t.slug === "prueba-fiesta-de-san-ramon-nonato", `slug ${t.slug}`);
  assert(typeof post.body.displayOrder === "number", "sin displayOrder");
  assert(!("description" in t), "manda description");
  return `slug ${t.slug}, orden ${post.body.displayOrder}`;
});

await paso("Fiestas: publicar sin foto ni ubicación marca los campos", async () => {
  await limpiarLog();
  await abrir("celebraciones", "+ Nueva fiesta");
  const d = dialog();
  await d.getByLabel("Nombre de la fiesta").fill("[PRUEBA] Otra fiesta");
  await d.getByLabel("Día", { exact: true }).fill("3");
  await d.getByLabel("de", { exact: true }).first().selectOption({ label: "Mayo" });
  await d.getByText("Publicado", { exact: true }).click();
  await guardar();
  const entries = await log();
  assert(!ultimo(entries, "POST", /\/admin\/celebrations$/), "mandó el POST igual");
  const alerta = await d.getByRole("alert").first().innerText();
  assert(/Foto principal/.test(alerta) && /Ubicación/.test(alerta), `resumen: ${alerta}`);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Cerrar igual" }).click();
  return alerta.replace(/\s+/g, " ");
});

await paso("Fiestas: nombre repetido → aviso en la dirección y 'Usar -2'", async () => {
  await limpiarLog();
  await abrir("celebraciones", "+ Nueva fiesta");
  const d = dialog();
  await d.getByLabel("Nombre de la fiesta").fill("[PRUEBA] Fiesta de San Ramón Nonato");
  await d.getByLabel("Día", { exact: true }).fill("1");
  await d.getByLabel("de", { exact: true }).first().selectOption({ label: "Enero" });
  await guardar();
  const post = ultimo(await log(), "POST", /\/admin\/celebrations$/);
  assert(post?.status === 409, `esperaba 409 y fue ${post?.status}`);
  const usar = d.getByRole("button", { name: /Usar «prueba-fiesta-de-san-ramon-nonato-2»/ });
  await usar.click();
  await guardar();
  const post2 = ultimo(await log(), "POST", /\/admin\/celebrations$/);
  assert(post2.status === 201, `segundo intento ${post2.status}`);
  return `guardada como ${post2.body.translations[0].slug}`;
});

await paso("Fiestas: editar conserva el inglés y no cambia la dirección", async () => {
  /* Los datos de prueba no traen inglés: se lo agregamos a todas por la API */
  const lista = await (await context.request.get(`${BASE}/api/v1/admin/celebrations`)).json();
  for (const c of lista.data) {
    const es = c.translations.find((t) => t.locale === "es");
    await context.request.patch(`${BASE}/api/v1/admin/celebrations/${c.id}`, {
      data: {
        translations: [
          { locale: "es", name: es.name, slug: es.slug, shortDescription: es.shortDescription },
          { locale: "en", name: `${es.name} (EN)`, slug: `${es.slug}-en`, shortDescription: "English text" },
        ],
      },
    });
  }
  await limpiarLog();
  await page.goto(`${BASE}/admin/celebraciones`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Editar" }).first().click();
  const d = dialog();
  await d.getByLabel("Texto de la ficha").waitFor();
  await d.getByLabel("Texto de la ficha").fill("Texto editado por la prueba.");
  await guardar();
  const patch = ultimo(await log(), "PATCH", /\/admin\/celebrations\/[^/]+$/);
  assert(patch?.status === 200, `PATCH ${patch?.status} ${patch?.code || ""} ${JSON.stringify(patch?.details || "")}`);
  const locales = patch.body.translations.map((t) => t.locale);
  assert(locales.includes("en"), `solo mandó ${locales.join(", ")}: borraría el inglés`);
  const en = patch.body.translations.find((t) => t.locale === "en");
  assert(en.shortDescription === "English text", "el inglés cambió");
  return `idiomas enviados: ${locales.join(", ")}`;
});

await paso("Fiestas: agregar foto a la galería desde la biblioteca", async () => {
  await limpiarLog();
  await page.goto(`${BASE}/admin/celebraciones`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Editar" }).first().click();
  const d = dialog();
  await d.getByRole("button", { name: "+ Agregar foto" }).click();
  await d.getByRole("button", { name: /^Elegir / }).first().click();
  await page.waitForTimeout(800);
  const post = ultimo(await log(), "POST", /\/images$/);
  assert(post?.status === 201, `POST imagen ${post?.status} ${post?.code || ""}`);
  await page.keyboard.press("Escape");
  return `orden ${post.body.displayOrder}, alt "${post.body.translations?.[0]?.altText}"`;
});

await paso("Fiestas: archivar", async () => {
  await limpiarLog();
  await page.goto(`${BASE}/admin/celebraciones`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Archivar" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Archivar" }).click();
  await page.waitForTimeout(700);
  const del = ultimo(await log(), "DELETE", /\/admin\/celebrations\//);
  assert(del?.status === 204, `DELETE ${del?.status}`);
});

/* ---------- Personas ---------- */
await paso("Personas: crear con libro", async () => {
  await limpiarLog();
  await abrir("personas", "+ Nueva persona");
  const d = dialog();
  await d.getByLabel(/^Nombre( \*)?$/).fill("[PRUEBA] Beata Mamá Antula");
  await d.getByLabel("Etapa de canonización").selectOption("BLESSED");
  const libro = d.getByLabel("Libro");
  const opciones = await libro.locator("option").count();
  if (opciones > 1) {
    await libro.selectOption({ index: 1 });
    await d.getByLabel(/^Número en el mapa de santos/).fill("97");
  }
  await guardar();
  const post = ultimo(await log(), "POST", /\/admin\/people$/);
  assert(post?.status === 201, `POST ${post?.status} ${post?.code || ""} ${JSON.stringify(post?.details || "")}`);
  return `slug ${post.body.translations[0].slug}, libros ${post.body.bookAssociations.length}`;
});

await paso("Personas: editar número en el libro usa PATCH", async () => {
  await limpiarLog();
  await page.goto(`${BASE}/admin/personas`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Editar" }).first().click();
  const d = dialog();
  await d.getByLabel(/^Nombre( \*)?$/).waitFor();
  const libro = d.getByLabel("Libro");
  if ((await libro.inputValue()) === "") {
    await libro.selectOption({ index: 1 });
    await d.getByLabel(/^Número en el mapa de santos/).fill("98");
  } else {
    await d.getByLabel(/^Número en el mapa de santos/).fill("99");
  }
  await guardar();
  const entries = await log();
  const patch = ultimo(entries, "PATCH", /\/admin\/people\//);
  assert(patch?.status === 200, `PATCH persona ${patch?.status} ${patch?.code || ""} ${JSON.stringify(patch?.details || "")}`);
  const libroReq = entries.filter((e) => /\/admin\/books\/[^/]+\/people/.test(e.path)).map((e) => `${e.method} ${e.status}`);
  assert(libroReq.length, "no tocó el vínculo con el libro");
  assert(!libroReq.some((r) => r.startsWith("DELETE")) || libroReq.length === 2, `requests: ${libroReq}`);
  return libroReq.join(", ");
});

/* ---------- Cronologías ---------- */
await paso("Cronologías: crear con un hito", async () => {
  await limpiarLog();
  await abrir("cronologias", "+ Nueva cronología");
  const d = dialog();
  await d.getByLabel(/^Título( \*)?$/).fill("[PRUEBA] Cronología de prueba");
  await d.getByRole("button", { name: "+ Agregar hito" }).click();
  await d.getByLabel(/^Título( \*)?$/).nth(1).fill("Primer hito");
  await d.getByLabel("Fecha", { exact: true }).fill("2013-03-13");
  const texto = await d.getByLabel("Así se lee la fecha").inputValue();
  assert(texto === "13 de marzo de 2013", `texto "${texto}"`);
  await guardar();
  const post = ultimo(await log(), "POST", /\/admin\/timelines$/);
  assert(post?.status === 201, `POST ${post?.status} ${post?.code || ""} ${JSON.stringify(post?.details || "")}`);
  return `código ${post.body.code}`;
});

await paso("Cronologías: hito sin título marca el error en el hito", async () => {
  await limpiarLog();
  await page.goto(`${BASE}/admin/cronologias`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Editar" }).first().click();
  const d = dialog();
  await d.getByRole("button", { name: "+ Agregar hito" }).click();
  await guardar();
  const alerta = await d.getByRole("alert").first().innerText();
  assert(/Hito \d+ \(título\)/.test(alerta), `resumen: ${alerta}`);
  assert(!ultimo(await log(), "PATCH", /\/admin\/timelines\//), "mandó el PATCH");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Cerrar igual" }).click();
});

/* ---------- Videos ---------- */
await paso("Videos: crear pegando el link", async () => {
  await limpiarLog();
  await abrir("videos", "+ Nuevo video");
  const d = dialog();
  await d.getByLabel("Link de YouTube").fill("https://youtu.be/dQw4w9WgXcQ");
  await page.waitForTimeout(2000);
  const titulo = await d.getByLabel(/^Título( \*)?$/).inputValue();
  if (!titulo) await d.getByLabel(/^Título( \*)?$/).fill("[PRUEBA] Video");
  else await d.getByLabel(/^Título( \*)?$/).fill(`[PRUEBA] ${titulo}`.slice(0, 250));
  await guardar();
  const post = ultimo(await log(), "POST", /\/admin\/videos$/);
  assert(post?.status === 201, `POST ${post?.status} ${post?.code || ""}`);
  return `externalId ${post.body.externalId}, título de YouTube: ${titulo ? "sí" : "no"}`;
});

/* ---------- Libros ---------- */
await paso("Libros: crear con título, ISBN y un autor buscado por nombre", async () => {
  await limpiarLog();
  await abrir("libros", "+ Nuevo libro");
  const d = dialog();
  await d.getByLabel(/^Título( \*)?$/).fill("[PRUEBA] Peregrinos, segunda edición");
  await d.getByLabel(/^ISBN( \*)?$/).fill("978-0-00-000000-2");
  await d.getByRole("button", { name: "+ Agregar autor o colaborador" }).click();
  const persona = d.getByRole("combobox").first();
  await persona.click();
  await persona.fill("a");
  await page.keyboard.press("Enter");
  await guardar();
  const post = ultimo(await log(), "POST", /\/admin\/books$/);
  assert(post?.status === 201, `POST ${post?.status} ${post?.code || ""} ${JSON.stringify(post?.details || "")}`);
  assert(post.body.contributors.length === 1, `autores ${post.body.contributors.length}`);
  assert(post.body.contributors[0].displayOrder === 0, "orden del autor");
  return `autor ${post.body.contributors[0].role}, estado ${post.body.status}`;
});

await paso("Libros: publicar sin tapa marca tapa y contratapa (sin llamar al backend)", async () => {
  await limpiarLog();
  await abrir("libros", "+ Nuevo libro");
  const d = dialog();
  await d.getByLabel(/^Título( \*)?$/).fill("[PRUEBA] Libro sin tapa");
  await d.getByLabel(/^ISBN( \*)?$/).fill("978-0-00-000000-3");
  await d.getByRole("radio", { name: /Publicado/ }).check();
  await guardar();
  assert(!ultimo(await log(), "POST", /\/admin\/books$/), "llamó al backend igual");
  assert(await d.getByText("hace falta la foto de la tapa").isVisible(), "no marca la tapa");
  assert(await d.getByText("hace falta la foto de la contratapa").isVisible(), "no marca la contratapa");
  await page.keyboard.press("Escape");
  const cerrarIgual = page.getByRole("button", { name: "Cerrar igual" });
  if (await cerrarIgual.isVisible().catch(() => false)) await cerrarIgual.click();
});

await paso("Libros: editar intercambia números de personas sin chocar y conserva el inglés", async () => {
  await limpiarLog();
  await page.goto(`${BASE}/admin/libros`, { waitUntil: "networkidle" });
  await page.getByRole("row").filter({ hasNotText: "[PRUEBA]" }).getByRole("button", { name: /^Editar/ }).first().click();
  const d = dialog();
  await d.getByLabel(/^Título( \*)?$/).waitFor();
  const numeros = d.getByLabel("Número", { exact: true });
  const n = await numeros.count();
  let nota = "sin personas para intercambiar";
  if (n >= 2) {
    const a = await numeros.nth(0).inputValue();
    const b = await numeros.nth(1).inputValue();
    await numeros.nth(0).fill(b);
    await numeros.nth(1).fill(a);
    nota = `intercambió ${a} y ${b}`;
  } else {
    await d.getByLabel(/^Subtítulo/).fill("Edición de prueba");
  }
  await guardar();
  const entries = await log();
  const patch = ultimo(entries, "PATCH", /\/admin\/books\/[^/]+$/);
  assert(patch?.status === 200, `PATCH ${patch?.status} ${patch?.code || ""} ${JSON.stringify(patch?.details || "")}`);
  assert(!("people" in patch.body), "manda people en el PATCH (el backend lo ignora)");
  assert(!("images" in patch.body), "mandó las fotos sin tocarlas");
  const personasReq = entries.filter((e) => /\/people\//.test(e.path));
  assert(personasReq.every((e) => e.status < 300), `personas: ${personasReq.map((e) => `${e.method} ${e.status} ${e.code || ""}`)}`);
  const idiomas = patch.body.translations.map((t) => t.locale).join(", ");
  return `${nota}; ${personasReq.length} cambios de personas; idiomas ${idiomas}`;
});

/* ---------- Imágenes ---------- */
const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

await paso("Imágenes: subir una foto abre sus datos y guarda título y fotógrafo", async () => {
  await limpiarLog();
  await abrir("media", "+ Subir fotos");
  const d = dialog();
  await d.getByLabel("Fotógrafo").fill("[PRUEBA] Fotógrafa");
  await d.locator('input[type="file"]').setInputFiles({ name: "prueba.png", mimeType: "image/png", buffer: PNG_1PX });
  await page.getByRole("dialog", { name: "Datos de la foto" }).waitFor({ timeout: 8000 });
  const post = ultimo(await log(), "POST", /\/admin\/media$/);
  assert(post?.status === 201, `POST ${post?.status} ${post?.code || ""}`);
  const e = dialog();
  assert((await e.getByLabel("Fotógrafo").inputValue()) === "[PRUEBA] Fotógrafa", "no aplicó el fotógrafo de la subida");
  await e.getByLabel("Título").fill("[PRUEBA] Foto de prueba");
  await e.getByLabel("Fotógrafo").fill("");
  await guardar();
  const patch = ultimo(await log(), "PATCH", /\/admin\/media\//);
  assert(patch?.status === 200, `PATCH ${patch?.status} ${patch?.code || ""} ${JSON.stringify(patch?.details || "")}`);
  assert(patch.body.photographer === "", "no mandó el fotógrafo borrado");
  return `PATCH ${JSON.stringify(patch.body)}`;
});

await paso("Imágenes: borrar el año avisa en el campo (el backend no lo deja)", async () => {
  await limpiarLog();
  await page.goto(`${BASE}/admin/media`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /^Editar \[PRUEBA\] Foto de prueba/ }).first().click();
  const d = dialog();
  await d.getByLabel("Año").fill("2019");
  await guardar();
  await page.getByRole("button", { name: /^Editar \[PRUEBA\] Foto de prueba/ }).first().click();
  await dialog().getByLabel("Año").fill("");
  await guardar();
  const patches = (await log()).filter((x) => x.method === "PATCH");
  assert(patches.length === 1 && patches[0].body.takenYear === 2019, `PATCH: ${JSON.stringify(patches.map((x) => x.body))}`);
  assert(await dialog().getByText("se puede cambiar pero no borrar").isVisible(), "no avisa");
  await page.keyboard.press("Escape");
  const cerrarIgual = page.getByRole("button", { name: "Cerrar igual" });
  if (await cerrarIgual.isVisible().catch(() => false)) await cerrarIgual.click();
});

/* ---------- Novedades (simulación) ---------- */
await paso("Novedades: publicar sin texto marca el campo; con texto publica", async () => {
  await abrir("novedades", "+ Nueva novedad");
  const d = dialog();
  await d.getByLabel(/^Título( \*)?$/).fill("[PRUEBA] Presentación en Salta");
  await page.getByRole("button", { name: "Guardar y publicar" }).click();
  await page.waitForTimeout(300);
  assert(await d.getByText("Para publicar hace falta el texto.").isVisible(), "no marca el texto");
  const enfocado = await page.evaluate(() => document.activeElement?.tagName);
  await d.getByLabel(/^Texto completo/).fill("Fue una presentación con mucha gente.");
  await page.getByRole("button", { name: "Guardar y publicar" }).click();
  await page.getByRole("link", { name: "Ver en el sitio" }).last().waitFor({ timeout: 5000 });
  return `foco en ${enfocado}`;
});

/* ---------- Conferencias (simulación) ---------- */
await paso("Conferencias: sin título marca el campo; asistentes con texto da error en el campo", async () => {
  await abrir("conferencias", "+ Nueva publicación");
  const d = dialog();
  await d.getByLabel(/^Asistentes/).fill("muchos");
  await guardar();
  assert(await d.getByText("Faltan").or(d.getByText("Revisá")).first().isVisible(), "sin resumen de errores");
  assert(await d.getByText("Un número entero, aproximado").isVisible(), "no marca asistentes");
  const foco = await page.evaluate(() => document.activeElement?.getAttribute("aria-invalid"));
  assert(foco === "true", "el foco no fue al primer error");
  await d.getByLabel(/^Título( \*)?$/).fill("[PRUEBA] Charla en Salta");
  await d.getByLabel(/^Asistentes/).fill("120");
  await guardar();
  await page.getByText("Guardada como borrador.").waitFor({ timeout: 5000 });
});

/* ---------- Redes ---------- */
await paso("Redes: editar una red (antes fallaba siempre)", async () => {
  await limpiarLog();
  await page.goto(`${BASE}/admin/redes`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Editar" }).first().click();
  const d = dialog();
  const plataforma = await d.getByLabel(/^Red/).inputValue();
  await d.getByLabel(/^Dirección de la cuenta/).fill("@peregrinos.prueba");
  await guardar();
  const post = ultimo(await log(), "POST", /\/admin\/social-links$/);
  assert(post?.status === 201, `POST ${post?.status} ${post?.code || ""} ${JSON.stringify(post?.details || "")}`);
  assert(/^https:\/\/(www\.)?[a-z]+\.com\/(@)?peregrinos\.prueba$/.test(post.body.url), `url ${post.body.url}`);
  return `${plataforma}: ${post.body.url}`;
});

/* ---------- Reordenar ---------- */
for (const [ruta, re] of [
  ["cronologias", /\/admin\/timelines/],
  ["videos", /\/admin\/videos/],
  ["celebraciones", /\/admin\/celebrations/],
]) {
  await paso(`Reordenar ${ruta}`, async () => {
    await limpiarLog();
    await page.goto(`${BASE}/admin/${ruta}`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Reordenar" }).click();
    const filas = page.locator("[draggable='true']");
    await filas.nth(1).dragTo(filas.nth(0));
    await page.waitForTimeout(2500);
    const entries = (await log()).filter((e) => re.test(e.path) && e.method !== "GET");
    const malos = entries.filter((e) => e.status >= 400 && e.status !== 404);
    assert(entries.length, "no mandó nada");
    assert(!malos.length, `errores: ${malos.map((e) => `${e.method} ${e.status} ${e.code}`).join(", ")}`);
    return `${entries.length} requests`;
  });
}

console.log("\nErrores de consola:", erroresConsola.length ? erroresConsola : "ninguno");
const fallas = resultados.filter((r) => !r.ok).length;
console.log(`\n${resultados.length - fallas}/${resultados.length} pasos OK`);
await browser.close();
process.exit(fallas ? 1 : 0);
