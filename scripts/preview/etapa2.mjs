/**
 * Etapa 2 de la prueba contra PREVIEW: contenido del panel (C) y lo que quedó sin probar en vivo (B),
 * más el bug viejo de reordenar fiestas con un filtro puesto (G). Usa arnes.mjs (guard de
 * producción, registro de red redactado). Solo crea y cambia cosas propias con "[PRUEBA]"; lo real
 * solo de forma reversible (se guarda el original, se restaura y se compara con GET).
 *
 * Uso (con el preview levantado y la sesión guardada por `etapa1.mjs login`):
 *   SESION_PATH=<fuera del repo> FOTOS_DIR=<fuera del repo> node scripts/preview/etapa2.mjs <bloque> [salida.json]
 * Bloques:
 *   fotos        Imágenes: sube 4 fotos [PRUEBA] chicas (generadas acá), les pone título, y prueba una de más de 4 MB.
 *   ordenFiltro  G: reordenar fiestas con el filtro «Borradores» (dos fiestas [PRUEBA] en borrador).
 *   fiestas      C + B: fiesta [PRUEBA] publicada en el mapa, editar, fotos (agregar, principal, reordenar, quitar),
 *                horarios y traducciones de una fiesta [PRUEBA] bilingüe con 2 horarios, archivar.
 *   personas     C + B: persona [PRUEBA] santa publicada (/santos), fotos, dos principales por API, bilingüe.
 *   cronologias  C + B: dos cronologías [PRUEBA] con hitos (agregar, editar, quitar, reordenar), reordenar las dos.
 *   videos       C: dos videos [PRUEBA] (/video), editar, reordenar entre ellos, archivar.
 *   libros       C + B: libro [PRUEBA] con tapa y contratapa, personas [PRUEBA] con 32767 / 32768 e intercambio.
 *   redes        Redes: reordenar y volver (reversible), comparando url y orden de cada red.
 *   limpieza     Archiva lo [PRUEBA] que no hace falta para la etapa 3 y borra las fotos [PRUEBA] sin uso.
 * Salida: JSON con { bloque, pasos: [{ paso, ok, nota, red, consola }] } (redactado).
 */
import { writeFileSync, mkdirSync, existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import {
  BASE, SESION, abrirNavegador, nuevoContexto, verificarPreview, quieto, api, chequearGuard, estado, Red,
} from "./arnes.mjs";

const BLOQUE = process.argv[2] || "";
const SALIDA = process.argv[3] || "";
const FOTOS_DIR = process.env.FOTOS_DIR || join(tmpdir(), "claude", "fr-preview-fotos");
const resultados = [];
const originales = {};

function assert(c, msg) {
  if (!c) throw new Error(msg);
}

let page;
async function paso(nombre, red, fn) {
  const m = red.marca();
  const mc = red.consola.length;
  try {
    const nota = await fn(m);
    resultados.push({ paso: nombre, ok: true, nota, red: red.resumen(m), consola: red.consola.slice(mc) });
    console.log(`✅ ${nombre}${nota ? ` — ${nota}` : ""}`);
    return true;
  } catch (err) {
    resultados.push({ paso: nombre, ok: false, nota: err.message.split("\n")[0], red: red.desde(m), consola: red.consola.slice(mc) });
    console.log(`❌ ${nombre} — ${err.message.split("\n")[0]}`);
    console.log("   red:", red.resumen(m).filter((x) => !x.startsWith("GET /public/provinces")).slice(-25).join(" | "));
    if (page && process.env.CAPTURAS) {
      await page.screenshot({ path: `${process.env.CAPTURAS}/falla-${nombre.replace(/\W+/g, "-")}.png` }).catch(() => {});
    }
    return false;
  }
}

const n = (arr) => arr.length;
const dialog = () => page.getByRole("dialog").last();
async function irPanel(ruta) {
  await page.goto(`${BASE}/admin${ruta ? "/" + ruta : ""}`, { waitUntil: "load" });
  await quieto(page);
  assert(!page.url().includes("/ingresar"), "sin sesión: el panel mandó a /ingresar");
}
async function buscarEnListado(texto) {
  await page.locator("main").getByRole("textbox", { name: /^Buscar/ }).first().fill(texto);
  await page.waitForTimeout(500);
}
async function toast(texto, timeout = 20000) {
  await page.getByText(texto).first().waitFor({ timeout });
}
const es = (x) => (x?.translations || []).find((t) => t.locale === "es") || {};
const errores = (red, m) => red.desde(m).filter((r) => typeof r.status === "number" && r.status >= 400);
const sinErrores = (red, m) => {
  const e = errores(red, m);
  assert(!e.length, `errores: ${e.map((r) => `${r.metodo} ${r.path} ${r.status} ${String(r.respuesta || "").slice(0, 200)}`).join(" | ")}`);
};
const escritos = (red, m) => red.desde(m).filter((r) => r.metodo !== "GET");
const resumenEscritos = (red, m) => escritos(red, m).map((r) => `${r.metodo} ${r.path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, (x) => x.slice(0, 8))} ${r.status}`);

/** Compara ignorando lo que el backend cambia en cada escritura (updatedAt, ids de filas recreadas). */
function sinFechas(x) {
  return JSON.parse(
    JSON.stringify(x, function (k, v) {
      if (k === "updatedAt") return undefined;
      if (k === "translations" && Array.isArray(v)) {
        return [...v]
          .map((t) => Object.fromEntries(Object.entries(t).filter(([kk]) => !["id", "createdAt"].includes(kk) && !kk.endsWith("Id"))))
          .sort((a, b) => String(a.locale).localeCompare(String(b.locale)));
      }
      return v;
    }),
  );
}
function primeraDiferencia(a, b, ruta = "") {
  if (JSON.stringify(a) === JSON.stringify(b)) return null;
  if (a && b && typeof a === "object" && typeof b === "object") {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const d = primeraDiferencia(a[k], b[k], `${ruta}.${k}`);
      if (d) return d;
    }
  }
  return `${ruta}: ${JSON.stringify(a)?.slice(0, 160)} ≠ ${JSON.stringify(b)?.slice(0, 160)}`;
}

async function lista(context, path) {
  const r = await api(context, "GET", path);
  assert(r.status === 200, `GET ${path} ${r.status}`);
  return r.json.data;
}
async function detalle(context, path) {
  const r = await api(context, "GET", path);
  assert(r.status === 200, `GET ${path} ${r.status}`);
  return r.json.data;
}
/** Público sin sesión (otro contexto) para no confundir con el admin. */
async function publico(browser, path) {
  const { context } = await nuevoContexto(browser);
  const r = await api(context, "GET", path);
  await context.close();
  return r;
}
async function publicoPagina(browser, ruta, fn) {
  const red = new Red();
  const { context } = await nuevoContexto(browser, { red });
  await comoEnPreview(context);
  const p = await context.newPage();
  await p.goto(BASE + ruta, { waitUntil: "domcontentloaded", timeout: 60000 });
  await quieto(p, 2500);
  try {
    return await fn(p, red);
  } finally {
    await context.close();
  }
}

/* ---------- fotos [PRUEBA] ---------- */
export const FOTOS = ["[PRUEBA] Foto 1", "[PRUEBA] Foto 2", "[PRUEBA] Foto 3", "[PRUEBA] Foto 4"];
async function fotosPrueba(context) {
  const media = await lista(context, "/admin/media");
  const porTitulo = new Map();
  for (const m of media) {
    const t = es(m).title || m.title;
    if (FOTOS.includes(t)) porTitulo.set(t, m);
  }
  return porTitulo;
}
/** PNG chico con el texto, generado en el navegador (no sale nada de afuera). */
async function generarImagenes(browser) {
  mkdirSync(FOTOS_DIR, { recursive: true });
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  const archivos = [];
  const colores = ["#2b6777", "#c06014", "#5b3f8c", "#3f7d3a"];
  for (let i = 0; i < 4; i += 1) {
    const b64 = await p.evaluate(
      ({ texto, color }) => {
        const c = document.createElement("canvas");
        c.width = 480;
        c.height = 360;
        const g = c.getContext("2d");
        g.fillStyle = color;
        g.fillRect(0, 0, 480, 360);
        g.fillStyle = "#fff";
        g.font = "bold 44px sans-serif";
        g.textAlign = "center";
        g.fillText(texto, 240, 170);
        g.font = "22px sans-serif";
        g.fillText("Prueba de panel · borrar", 240, 215);
        return c.toDataURL("image/png").split(",")[1];
      },
      { texto: `[PRUEBA] ${i + 1}`, color: colores[i] },
    );
    const f = join(FOTOS_DIR, `prueba-${i + 1}.png`);
    writeFileSync(f, Buffer.from(b64, "base64"));
    archivos.push(f);
  }
  /* Una de más de 4 MB: ruido aleatorio (no se comprime) */
  const grande = await p.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 1400;
    c.height = 1000;
    const g = c.getContext("2d");
    const img = g.createImageData(1400, 1000);
    for (let i = 0; i < img.data.length; i += 1) img.data[i] = (Math.random() * 256) | 0;
    g.putImageData(img, 0, 0);
    g.fillStyle = "#000";
    g.font = "bold 80px sans-serif";
    g.fillText("[PRUEBA] grande", 300, 500);
    return c.toDataURL("image/png").split(",")[1];
  });
  const fg = join(FOTOS_DIR, "prueba-grande.png");
  writeFileSync(fg, Buffer.from(grande, "base64"));
  await ctx.close();
  return { archivos, grande: fg };
}

/**
 * En localhost el front elige la nube de Cloudinary por hostname (src/utils/cloudinary.js) y usa la
 * de PRODUCCIÓN: las fotos subidas a preview salen rotas solo por estar en localhost. Para ver lo
 * mismo que en preview.fiestasreligiosas.com se redirige m6cqtqba → duuwqmpmn (solo imágenes).
 */
async function comoEnPreview(context) {
  await context.route(/res\.cloudinary\.com\/m6cqtqba\//, (route) =>
    route.continue({ url: route.request().url().replace("/m6cqtqba/", "/duuwqmpmn/") }).catch(() => {}),
  );
  return context;
}
async function contextoAdmin(browser, red) {
  const { context } = await nuevoContexto(browser, { sesion: true, red });
  await comoEnPreview(context);
  return context;
}

const bloques = {};

bloques.fotos = async (browser) => {
  const red = new Red();
  const context = await contextoAdmin(browser, red);
  page = await context.newPage();
  const { archivos, grande } = await generarImagenes(browser);
  const pesoGrande = readFileSync(grande).length;

  await paso("B · Imágenes: subir 4 fotos [PRUEBA] chicas y ponerles título", red, async () => {
    const ya = await fotosPrueba(context);
    const notas = [];
    for (let i = 0; i < FOTOS.length; i += 1) {
      if (ya.has(FOTOS[i])) {
        notas.push(`${FOTOS[i]} ya estaba (${ya.get(FOTOS[i]).id.slice(0, 8)})`);
        continue;
      }
      await irPanel("media");
      await page.getByRole("button", { name: "+ Subir fotos" }).first().click();
      await dialog().waitFor();
      const m = red.marca();
      await dialog().locator('input[type="file"]').setInputFiles(archivos[i]);
      await toast("Foto subida.");
      await quieto(page, 800);
      const post = red.buscar(m, "POST", /^\/admin\/media$/);
      assert(n(post) === 1 && post[0].status === 201, `POST /admin/media ${post.map((r) => `${r.status} ${r.respuesta?.slice(0, 200)}`)}`);
      const subida = JSON.parse(post[0].respuesta).data;
      const media = Array.isArray(subida) ? subida[0] : subida;
      /* Se abre "Datos de la foto": título */
      await dialog().getByLabel("Título").fill(FOTOS[i]);
      const m2 = red.marca();
      await dialog().getByRole("button", { name: /Guardar/ }).click();
      await toast("Datos de la foto guardados.");
      await quieto(page, 500);
      const patch = red.buscar(m2, "PATCH", /^\/admin\/media\/[^/]+$/);
      assert(n(patch) === 1 && patch[0].status === 200, `PATCH media ${patch.map((r) => r.status)}`);
      sinErrores(red, m);
      notas.push(`${FOTOS[i]}: POST 201 id ${media.id} (${media.sizeBytes} bytes, ${media.mimeType}) + PATCH ${patch[0].body}`);
      console.log(`   media [PRUEBA] creada: ${media.id} ${FOTOS[i]}`);
    }
    /* Al recargar: están y la foto existe en Cloudinary */
    await irPanel("media");
    await buscarEnListado("[PRUEBA] Foto");
    await quieto(page, 1500);
    const tarjetas = await page.locator("main figure").count();
    const rotas = await page.evaluate(() => [...document.querySelectorAll("main figure img")].filter((i) => i.complete && i.naturalWidth === 0).length);
    assert(tarjetas === 4, `en el listado hay ${tarjetas} fotos [PRUEBA]`);
    assert(rotas === 0, `${rotas} miniaturas rotas`);
    return `${notas.join(" · ")}; al recargar: 4 tarjetas, 0 miniaturas rotas`;
  });

  await paso(`B · Imágenes: una de ${(pesoGrande / 1048576).toFixed(1)} MB → aviso antes de mandar`, red, async () => {
    assert(pesoGrande > 4 * 1024 * 1024, `la grande pesa ${pesoGrande}`);
    await irPanel("media");
    await page.getByRole("button", { name: "+ Subir fotos" }).first().click();
    await dialog().waitFor();
    const m = red.marca();
    await dialog().locator('input[type="file"]').setInputFiles(grande);
    const aviso = dialog().getByRole("alert");
    await aviso.waitFor({ timeout: 5000 });
    const texto = (await aviso.innerText()).trim();
    await page.waitForTimeout(1500);
    const posts = red.buscar(m, "POST", /^\/admin\/media$/);
    assert(n(posts) === 0, `se mandó igual: ${posts.map((r) => r.status)}`);
    assert(/4 MB/.test(texto), `aviso: ${texto}`);
    await page.keyboard.press("Escape");
    return `sin POST; aviso «${texto}»`;
  });

  await paso("B · Imágenes: la misma de más de 4 MB mandada directo al backend", red, async () => {
    /* Lo que pasaría si el front no avisara: se manda por API (multipart) y se mira la respuesta. */
    const r = await context.request.post(`${BASE}/api/v1/admin/media`, {
      multipart: { images: { name: "prueba-grande.png", mimeType: "image/png", buffer: readFileSync(grande) } },
    });
    const txt = (await r.text()).slice(0, 300);
    if (r.status() === 201) {
      const d = JSON.parse(txt).data;
      const id = (Array.isArray(d) ? d[0] : d).id;
      await api(context, "DELETE", `/admin/media/${id}`);
      throw new Error(`el backend la aceptó (201, id ${id}, borrada)`);
    }
    assert(r.status() === 413, `status ${r.status()} ${txt}`);
    return `POST /admin/media ${r.status()} → ${txt.replace(/\s+/g, " ")}`;
  });
  await context.close();
};

/* ---------- G · reordenar fiestas con un filtro puesto ---------- */
export const ORDEN_A = "[PRUEBA] Orden A";
export const ORDEN_B = "[PRUEBA] Orden B";
const nombreFiesta = (c) => es(c).name;
const ordenes = (lista) => Object.fromEntries(lista.map((c) => [c.id, c.displayOrder]));
function repetidos(lista) {
  const c = new Map();
  for (const x of lista) c.set(x.displayOrder, [...(c.get(x.displayOrder) || []), x.id.slice(0, 8)]);
  return [...c.entries()].filter(([, ids]) => ids.length > 1).map(([o, ids]) => `${o}:${ids.join("+")}`);
}

async function crearFiestaUI(nombre, { dia = "10", mes = "Octubre" } = {}) {
  await irPanel("celebraciones");
  await page.getByRole("button", { name: "+ Nueva fiesta" }).first().click();
  await dialog().waitFor();
  await quieto(page);
  const d = dialog();
  await d.getByLabel("Nombre de la fiesta").fill(nombre);
  await d.getByLabel("Provincia").selectOption({ label: "Jujuy" });
  await d.getByLabel("Día", { exact: true }).fill(dia);
  await d.getByLabel("de", { exact: true }).first().selectOption({ label: mes });
  await d.getByRole("button", { name: "Crear fiesta" }).click();
  await toast("Fiesta creada.");
  await quieto(page, 1000);
}

bloques.ordenFiltro = async (browser) => {
  const red = new Red();
  const context = await contextoAdmin(browser, red);
  page = await context.newPage();
  const antes = await lista(context, "/admin/celebrations");
  originales.ordenFiestas = ordenes(antes);
  /* El original se guarda una sola vez (la primera corrida): las siguientes lo comparan contra ese. */
  const archivoOrden = join(FOTOS_DIR, "orden-fiestas-original.json");
  if (!existsSync(archivoOrden)) writeFileSync(archivoOrden, JSON.stringify(originales.ordenFiestas));

  await paso("G · preparar dos fiestas [PRUEBA] en borrador", red, async () => {
    const notas = [];
    for (const [nombre, dia] of [[ORDEN_A, "10"], [ORDEN_B, "11"]]) {
      const ya = antes.find((c) => nombreFiesta(c) === nombre);
      if (ya) {
        notas.push(`${nombre} ya estaba (${ya.id.slice(0, 8)}, orden ${ya.displayOrder}, ${ya.status})`);
        continue;
      }
      const m = red.marca();
      await crearFiestaUI(nombre, { dia });
      const post = red.buscar(m, "POST", /^\/admin\/celebrations$/);
      assert(n(post) === 1 && post[0].status === 201, `POST ${post.map((r) => r.status)}`);
      const c = JSON.parse(post[0].respuesta).data;
      notas.push(`${nombre}: POST 201 id ${c.id}, orden ${c.displayOrder}, ${c.status}`);
      console.log(`   fiesta [PRUEBA] creada: ${c.id} ${nombre}`);
    }
    return notas.join(" · ");
  });

  await paso("G · reordenar con el filtro «Borradores» no deja números repetidos ni toca las demás", red, async () => {
    const todas = await lista(context, "/admin/celebrations");
    const pruebas = todas.filter((c) => [ORDEN_A, ORDEN_B].includes(nombreFiesta(c)));
    assert(pruebas.length === 2, `fiestas [PRUEBA] de orden: ${pruebas.length}`);
    for (const p of pruebas) assert(p.status === "DRAFT", `${nombreFiesta(p)} está ${p.status}`);
    const borradores = todas.filter((c) => c.status === "DRAFT");
    assert(borradores.length === 2, `hay ${borradores.length} borradores (se esperaban solo los 2 [PRUEBA]): no se reordena para no tocar otras`);
    const repAntes = repetidos(todas);
    const antesOrd = ordenes(todas);
    await irPanel("celebraciones");
    await page.getByLabel("Filtrar por estado").selectOption("DRAFT");
    await page.locator("main").getByRole("button", { name: "Reordenar" }).click();
    const filas = page.locator('main li[draggable="true"]');
    await filas.first().waitFor();
    assert((await filas.count()) === 2, `filas para ordenar: ${await filas.count()}`);
    const m = red.marca();
    await filas.nth(1).dragTo(filas.nth(0));
    await toast("Orden de fiestas actualizado.");
    await quieto(page, 1500);
    sinErrores(red, m);
    const patches = red.buscar(m, "PATCH", /^\/admin\/celebrations\/[^/]+$/);
    const despues = await lista(context, "/admin/celebrations");
    const desp = ordenes(despues);
    const otrasCambiadas = despues.filter((c) => !pruebas.some((p) => p.id === c.id) && desp[c.id] !== antesOrd[c.id]);
    const repDesp = repetidos(despues);
    const nuevos = repDesp.filter((r) => !repAntes.includes(r));
    const [pa, pb] = pruebas;
    const nota = `PATCH ×${n(patches)} [${patches.map((r) => r.body).join(" ")}]; ${nombreFiesta(pa)} ${antesOrd[pa.id]}→${desp[pa.id]}, ${nombreFiesta(pb)} ${antesOrd[pb.id]}→${desp[pb.id]}; repetidos antes [${repAntes}] después [${repDesp}]`;
    assert(!otrasCambiadas.length, `cambiaron fiestas que no estaban en el filtro: ${otrasCambiadas.map((c) => c.id.slice(0, 8))}. ${nota}`);
    assert(!nuevos.length, `quedaron números repetidos nuevos: ${nuevos}. ${nota}`);
    assert(desp[pa.id] === antesOrd[pb.id] && desp[pb.id] === antesOrd[pa.id], `no se intercambiaron. ${nota}`);
    /* Al recargar, en la pantalla el orden nuevo */
    await page.reload({ waitUntil: "load" });
    await quieto(page);
    await page.getByLabel("Filtrar por estado").selectOption("DRAFT");
    await page.locator("main").getByRole("button", { name: "Reordenar" }).click();
    const primera = await page.locator('main li[draggable="true"]').first().innerText();
    const primeraEsperada = desp[pa.id] < desp[pb.id] ? nombreFiesta(pa) : nombreFiesta(pb);
    assert(primera.includes(primeraEsperada), `al recargar la primera es «${primera.split("\n")[1] || primera}»`);
    return `${nota}; al recargar primera «${primeraEsperada}»`;
  });
  await context.close();
};

/** Restaura el displayOrder de las fiestas [PRUEBA] de orden y verifica TODAS contra el original. */
bloques.ordenRestaurar = async (browser) => {
  const red = new Red();
  const { context } = await nuevoContexto(browser, { sesion: true, red });
  const archivo = join(FOTOS_DIR, "orden-fiestas-original.json");
  const original = JSON.parse(readFileSync(archivo, "utf8"));
  await paso("G · restaurar y comparar el orden de TODAS las fiestas", red, async () => {
    const ahora = await lista(context, "/admin/celebrations");
    /* Las [PRUEBA] de orden se crearon después de guardar el original: vuelven a donde se crearon
       (después de la última real), A y después B. */
    let siguiente = Math.max(...Object.values(original).map(Number)) + 1;
    for (const nombre of [ORDEN_A, ORDEN_B]) {
      const c = ahora.find((x) => nombreFiesta(x) === nombre);
      if (c && !(c.id in original)) original[c.id] = siguiente++;
    }
    writeFileSync(archivo, JSON.stringify(original));
    const cambios = [];
    for (const c of ahora) {
      if (!(c.id in original)) continue;
      if (c.displayOrder !== original[c.id]) {
        const esPrueba = /^\[PRUEBA\]/.test(nombreFiesta(c));
        cambios.push(`${c.id.slice(0, 8)} ${nombreFiesta(c)} ${c.displayOrder}→${original[c.id]}${esPrueba ? "" : " (REAL)"}`);
        const r = await api(context, "PATCH", `/admin/celebrations/${c.id}`, { displayOrder: original[c.id] });
        assert(r.status === 200, `PATCH ${c.id} ${r.status}`);
      }
    }
    const fin = await lista(context, "/admin/celebrations");
    const malas = fin.filter((c) => c.id in original && c.displayOrder !== original[c.id]);
    assert(!malas.length, `distintas: ${malas.map((c) => c.id.slice(0, 8))}`);
    const comparadas = fin.filter((c) => c.id in original).length;
    return `restaurado: ${cambios.join(", ") || "nada que restaurar"}; ${comparadas} fiestas comparadas una por una = original`;
  });
  await context.close();
};

/* ---------- C + B · Fiestas ---------- */
export const FIESTA = "[PRUEBA] Fiesta etapa 2";
export const FIESTA_BILINGUE = "[PRUEBA] Fiesta bilingüe";
async function buscarPorNombre(context, nombre) {
  return (await lista(context, "/admin/celebrations")).find((c) => nombreFiesta(c) === nombre) || null;
}
async function abrirEdicion(ruta, nombre) {
  await irPanel(ruta);
  await buscarEnListado(nombre);
  await page.getByRole("button", { name: `Editar ${nombre}` }).first().click();
  await dialog().waitFor();
  await quieto(page);
}
async function elegirFotoEnSelector(contenedor, titulo, boton = /^(Elegir foto|Cambiar foto|\+ Agregar foto)$/) {
  await contenedor.getByRole("button", { name: boton }).first().click();
  await contenedor.getByLabel("Buscar foto en la biblioteca").last().fill(titulo);
  await contenedor.getByRole("button", { name: `Elegir ${titulo}` }).first().click();
}
const filasFotos = () => dialog().locator('li[draggable="true"]');

bloques.fiestas = async (browser) => {
  const red = new Red();
  const context = await contextoAdmin(browser, red);
  page = await context.newPage();
  const fotos = await fotosPrueba(context);
  assert(fotos.size === 4, "faltan las fotos [PRUEBA]: corré el bloque fotos");
  let fiesta = await buscarPorNombre(context, FIESTA);

  await paso("C · Fiestas: publicar sin foto → el front lo frena", red, async () => {
    if (fiesta) return `ya existía ${fiesta.id} (no se repite)`;
    await irPanel("celebraciones");
    await page.getByRole("button", { name: "+ Nueva fiesta" }).first().click();
    await dialog().waitFor();
    await quieto(page);
    const d = dialog();
    await d.getByLabel("Nombre de la fiesta").fill(FIESTA);
    await d.getByLabel("Provincia").selectOption({ label: "Jujuy" });
    await d.getByLabel("Día", { exact: true }).fill("12");
    await d.getByLabel("de", { exact: true }).first().selectOption({ label: "Diciembre" });
    await d.getByRole("radio", { name: /^Publicado/ }).check();
    const m = red.marca();
    await d.getByRole("button", { name: "Crear fiesta" }).click();
    await page.waitForTimeout(800);
    const texto = await d.innerText();
    assert(!red.buscar(m, "POST", /^\/admin\/celebrations$/).length, "mandó el POST sin foto");
    assert(/hace falta una foto principal/.test(texto), "no avisó de la foto");
    assert(/hace falta la ubicación/.test(texto), "no avisó de la ubicación");
    return "sin POST; avisa «Para publicar hace falta una foto principal…» y «…hace falta la ubicación»";
  });

  await paso("C · Fiestas: crear publicada con foto [PRUEBA] y ubicación", red, async () => {
    if (fiesta) return `ya existía ${fiesta.id}`;
    const d = dialog();
    await d.getByLabel("Ubicación en el mapa").fill("-23.2, -65.35");
    await elegirFotoEnSelector(d, FOTOS[0]);
    const m = red.marca();
    await d.getByRole("button", { name: "Crear fiesta" }).click();
    await toast("Fiesta creada.");
    await quieto(page, 1500);
    sinErrores(red, m);
    const post = red.buscar(m, "POST", /^\/admin\/celebrations$/);
    assert(n(post) === 1 && post[0].status === 201, `POST ${post.map((r) => r.status)}`);
    const body = JSON.parse(post[0].body);
    fiesta = JSON.parse(post[0].respuesta).data;
    console.log(`   fiesta [PRUEBA] creada: ${fiesta.id} ${FIESTA}`);
    assert(fiesta.status === "PUBLISHED", `estado ${fiesta.status}`);
    assert(body.images.length === 1 && body.images[0].isPrimary && body.images[0].mediaId === fotos.get(FOTOS[0]).id, `images ${JSON.stringify(body.images)}`);
    await buscarEnListado(FIESTA);
    assert(await page.getByRole("button", { name: `Editar ${FIESTA}` }).count(), "no aparece en el listado");
    await page.reload({ waitUntil: "load" });
    await quieto(page);
    const g = await detalle(context, `/admin/celebrations/${fiesta.id}`);
    assert(g.status === "PUBLISHED" && g.images.length === 1 && Number(g.latitude) === -23.2, "al recargar no está igual");
    return `POST 201 id ${fiesta.id} (PUBLISHED, slug ${es(body).slug}, lat/lng ${body.latitude}/${body.longitude}, schedules ${body.schedules.length}, images [${FOTOS[0]} principal]); en el listado; al recargar igual`;
  });
  if (!fiesta) fiesta = await buscarPorNombre(context, FIESTA);
  assert(fiesta, "no hay fiesta [PRUEBA]");

  await paso("C · Fiestas: se ve en el sitio (API pública, /mapa con el calendario, /galeria)", red, async () => {
    const r = await publico(browser, "/public/celebrations?locale=es");
    const enApi = (r.json?.data || []).find((c) => c.id === fiesta.id);
    assert(enApi, `no está en GET /public/celebrations (${r.status})`);
    const enMapa = await publicoPagina(browser, "/mapa", async (p) => {
      await p.getByText(FIESTA).first().waitFor({ timeout: 15000 });
      return true;
    });
    const enGaleria = await publicoPagina(browser, `/galeria?fiesta=${fiesta.id}`, async (p) => {
      await p.getByText(FIESTA).first().waitFor({ timeout: 15000 });
      const rotas = await p.evaluate(() => [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && /PRUEBA|cloudinary/.test(i.src)).length);
      return `/galeria?fiesta: aparece (imágenes rotas en la página: ${rotas})`;
    });
    return `GET /public/celebrations 200 la incluye (${es(enApi).slug || enApi.slug || enApi.name}); /mapa: aparece en el calendario (${enMapa}); ${enGaleria}`;
  });

  await paso("C · Fiestas: editar localidad y texto de la ficha", red, async () => {
    await abrirEdicion("celebraciones", FIESTA);
    const m = red.marca();
    await dialog().getByLabel("Localidad").fill("Humahuaca");
    await dialog().getByLabel("Texto de la ficha").fill("Ficha de prueba, editada.");
    await dialog().getByRole("button", { name: "Guardar cambios" }).click();
    await toast("Fiesta guardada.");
    await quieto(page, 1200);
    sinErrores(red, m);
    const patch = red.buscar(m, "PATCH", new RegExp(`^/admin/celebrations/${fiesta.id}$`));
    assert(n(patch) === 1 && patch[0].status === 200, `PATCH ${patch.map((r) => r.status)}`);
    await page.reload({ waitUntil: "load" });
    await quieto(page);
    const g = await detalle(context, `/admin/celebrations/${fiesta.id}`);
    assert(g.locality === "Humahuaca" && es(g).shortDescription === "Ficha de prueba, editada.", "no quedó guardado");
    assert(g.images.length === 1 && g.status === "PUBLISHED", "perdió la foto o el estado");
    return `PATCH 200 (${resumenEscritos(red, m).join(", ")}); al recargar: localidad y ficha guardadas, sigue PUBLISHED con su foto`;
  });

  await paso("B · Fiestas: fotos — agregar, cambiar principal, reordenar, quitar", red, async () => {
    let g = await detalle(context, `/admin/celebrations/${fiesta.id}`);
    if (g.images.length !== 1) return `la fiesta ya tiene ${g.images.length} fotos (corrida anterior): no se repite`;
    await abrirEdicion("celebraciones", FIESTA);
    const d = dialog();
    const m = red.marca();
    for (const t of [FOTOS[1], FOTOS[2]]) {
      await elegirFotoEnSelector(d, t, "+ Agregar foto");
      await toast("Foto agregada.");
      await quieto(page, 800);
    }
    const posts = red.buscar(m, "POST", /\/images$/);
    assert(n(posts) === 2 && posts.every((r) => r.status === 201), `POST images ${posts.map((r) => r.status)}`);
    assert(posts.every((r) => JSON.parse(r.body).isPrimary === false), "una foto agregada salió como principal");
    g = await detalle(context, `/admin/celebrations/${fiesta.id}`);
    assert(g.images.length === 3 && g.images.filter((i) => i.isPrimary).length === 1, `fotos ${g.images.length}`);
    /* Quitar la principal en una publicada: el botón está deshabilitado */
    const filas = filasFotos();
    const quitarPrincipal = filas.nth(0).getByRole("button", { name: "Quitar" });
    assert(await quitarPrincipal.isDisabled(), "se puede quitar la principal de una fiesta publicada");
    /* Hacer principal la 3.ª */
    const mp = red.marca();
    await filas.nth(2).getByRole("button", { name: "Hacer principal" }).click();
    await toast("Ahora es la foto principal.");
    await quieto(page, 800);
    const pp = red.buscar(mp, "PATCH", /\/images\/[^/]+$/);
    assert(n(pp) === 1 && pp[0].status === 200 && JSON.parse(pp[0].body).isPrimary === true, `PATCH principal ${pp.map((r) => r.status)}`);
    g = await detalle(context, `/admin/celebrations/${fiesta.id}`);
    const principal = g.images.find((i) => i.isPrimary);
    assert(g.images.filter((i) => i.isPrimary).length === 1 && principal.mediaId === fotos.get(FOTOS[2]).id, "la principal no es la Foto 3");
    /* En pantalla no hay dos principales */
    assert((await d.getByText("Principal", { exact: true }).count()) === 1, "en pantalla hay más de una «Principal»");
    /* Reordenar: la última arriba */
    const antesOrden = Object.fromEntries(g.images.map((i) => [i.id, i.displayOrder]));
    const mr = red.marca();
    await filas.nth(2).dragTo(filas.nth(0));
    await toast("Orden de las fotos guardado.");
    await quieto(page, 1000);
    const po = red.buscar(mr, "PATCH", /\/images\/[^/]+$/);
    assert(po.every((r) => r.status === 200), `PATCH orden ${po.map((r) => r.status)}`);
    g = await detalle(context, `/admin/celebrations/${fiesta.id}`);
    const ord = [...g.images].sort((a, b) => a.displayOrder - b.displayOrder);
    const numeros = ord.map((i) => i.displayOrder);
    assert(new Set(numeros).size === 3, `números repetidos ${numeros}`);
    assert(ord[0].mediaId === fotos.get(FOTOS[2]).id, "la Foto 3 no quedó primera");
    /* Quitar la Foto 2 (no principal) */
    const fila2 = filasFotos().filter({ has: page.locator(`img[src*="${fotos.get(FOTOS[1]).storageKey.split("/").pop()}"]`) });
    const md = red.marca();
    let quitada = "";
    if (await fila2.count()) {
      await fila2.first().getByRole("button", { name: "Quitar" }).click();
      quitada = "por la miniatura";
    } else {
      /* sin miniatura identificable: la última fila no principal */
      await filasFotos().nth(2).getByRole("button", { name: "Quitar" }).click();
      quitada = "la última";
    }
    await toast("Foto quitada.");
    await quieto(page, 800);
    const del = red.buscar(md, "DELETE", /\/images\/[^/]+$/);
    assert(n(del) === 1 && del[0].status === 204, `DELETE ${del.map((r) => r.status)}`);
    await page.keyboard.press("Escape");
    await page.reload({ waitUntil: "load" });
    await quieto(page);
    g = await detalle(context, `/admin/celebrations/${fiesta.id}`);
    const finales = [...g.images].sort((a, b) => a.displayOrder - b.displayOrder);
    assert(finales.length === 2, `quedaron ${finales.length}`);
    assert(finales.filter((i) => i.isPrimary).length === 1 && finales[0].isPrimary, "la principal no es la primera");
    return `POST images 201 ×2 (isPrimary:false); «Quitar» de la principal deshabilitado (publicada); PATCH {isPrimary:true} 200 → 1 sola principal en API y en pantalla; reorden: ${po.map((r) => r.body).join(" ")} (antes ${Object.values(antesOrden)}, después ${numeros}); DELETE 204 (${quitada}); al recargar 2 fotos, órdenes ${finales.map((i) => i.displayOrder)}, 1 principal`;
  });

  await paso("C · Fiestas: archivar la publicada → deja de verse en el sitio", red, async () => {
    await irPanel("celebraciones");
    await buscarEnListado(FIESTA);
    const m = red.marca();
    await page.getByRole("button", { name: `Archivar ${FIESTA}` }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Archivar" }).click();
    await toast("Fiesta archivada.");
    await quieto(page);
    const del = red.buscar(m, "DELETE", new RegExp(`^/admin/celebrations/${fiesta.id}$`));
    assert(n(del) === 1 && del[0].status === 204, `DELETE ${del.map((r) => r.status)}`);
    await page.reload({ waitUntil: "load" });
    await quieto(page);
    const g = await detalle(context, `/admin/celebrations/${fiesta.id}`);
    assert(g.status === "ARCHIVED", `estado ${g.status}`);
    const r = await publico(browser, "/public/celebrations?locale=es");
    assert(!(r.json?.data || []).some((c) => c.id === fiesta.id), "sigue en /public/celebrations");
    return `DELETE 204 → ARCHIVED al recargar; ya no está en GET /public/celebrations`;
  });
  await context.close();
};

bloques.fiestaBilingue = async (browser) => {
  const red = new Red();
  const context = await contextoAdmin(browser, red);
  page = await context.newPage();
  const HORARIOS_BILINGUE = [
    { scheduleType: "FIXED_ANNUAL", startMonth: 3, startDay: 5, displayOrder: 0, translations: [{ locale: "es", dateDescription: "5 de marzo" }, { locale: "en", dateDescription: "March 5" }] },
    { scheduleType: "FIXED_ANNUAL", startMonth: 9, startDay: 8, displayOrder: 1, translations: [{ locale: "es", dateDescription: "8 de septiembre (segunda fecha)" }, { locale: "en", dateDescription: "September 8 (second date)" }] },
  ];
  /* ---- B · traducciones y horarios con una fiesta [PRUEBA] bilingüe con 2 horarios (por API) ---- */
  let bil = await buscarPorNombre(context, FIESTA_BILINGUE);
  await paso("B · Fiestas: preparar [PRUEBA] Fiesta bilingüe (es + en, 2 horarios) por API", red, async () => {
    if (bil) {
      if (bil.schedules.length === 2) return `ya existía ${bil.id} con 2 horarios`;
      /* Una corrida anterior (antes del arreglo) le borró el 2.º horario: se le vuelven a poner los 2 */
      const r = await api(context, "PATCH", `/admin/celebrations/${bil.id}`, { schedules: HORARIOS_BILINGUE });
      assert(r.status === 200, `PATCH schedules ${r.status}`);
      return `ya existía ${bil.id} con ${bil.schedules.length} horario(s): PATCH por API con los 2 horarios originales → 200`;
    }
    const prov = (await publico(browser, "/public/provinces")).json.data.find((p) => p.name === "Jujuy");
    const todas = await lista(context, "/admin/celebrations");
    const body = {
      provinceId: prov.id,
      locality: "Prueba",
      status: "DRAFT",
      isFeatured: false,
      showOnMap: false,
      showOnCalendar: false,
      displayOrder: Math.max(...todas.map((c) => c.displayOrder ?? 0)) + 1,
      translations: [
        { locale: "es", name: FIESTA_BILINGUE, slug: "prueba-fiesta-bilingue", shortDescription: "Texto de prueba" },
        { locale: "en", name: "[PRUEBA] Bilingual feast", slug: "prueba-bilingual-feast", shortDescription: "Test text" },
      ],
      schedules: HORARIOS_BILINGUE,
      images: [],
      bookAssociations: [],
    };
    const r = await api(context, "POST", "/admin/celebrations", body);
    assert(r.status === 201, `POST ${r.status} ${JSON.stringify(r.json).slice(0, 300)}`);
    bil = r.json.data;
    console.log(`   fiesta [PRUEBA] creada: ${bil.id} ${FIESTA_BILINGUE}`);
    return `POST /admin/celebrations 201 id ${bil.id} (DRAFT, translations es+en, 2 schedules con es+en)`;
  });
  if (!bil) bil = await buscarPorNombre(context, FIESTA_BILINGUE);

  const horarios = (c) =>
    [...(c.schedules || [])]
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((s) => `${s.startDay}/${s.startMonth} [${[...s.translations].sort((a, b) => a.locale.localeCompare(b.locale)).map((t) => `${t.locale}:${t.dateDescription}`).join(" | ")}]`);

  await paso("B · Fiestas: editar en castellano no borra el inglés ni el 2.º horario", red, async () => {
    const antes = await detalle(context, `/admin/celebrations/${bil.id}`);
    originales.fiestaBilingue = antes;
    const enAntes = antes.translations.find((t) => t.locale === "en");
    await abrirEdicion("celebraciones", FIESTA_BILINGUE);
    const m = red.marca();
    const campo = dialog().getByLabel("Texto de la ficha");
    await campo.fill(`${await campo.inputValue()} (editado)`);
    await dialog().getByRole("button", { name: "Guardar cambios" }).click();
    await toast("Fiesta guardada.");
    await quieto(page, 1000);
    sinErrores(red, m);
    const patch = red.buscar(m, "PATCH", new RegExp(`^/admin/celebrations/${bil.id}$`));
    const body = JSON.parse(patch[0].body);
    const g = await detalle(context, `/admin/celebrations/${bil.id}`);
    const en = g.translations.find((t) => t.locale === "en");
    const nota = `PATCH 200 con translations [${body.translations.map((t) => t.locale)}] y schedules ×${body.schedules?.length ?? "—"}; horarios antes ${horarios(antes).join(" ; ")} → después ${horarios(g).join(" ; ")}`;
    assert(en && en.name === enAntes.name && en.shortDescription === enAntes.shortDescription && en.slug === enAntes.slug, `se perdió o cambió el inglés. ${nota}`);
    assert(g.schedules.length === 2, `quedaron ${g.schedules.length} horarios. ${nota}`);
    assert(JSON.stringify(horarios(g)) === JSON.stringify(horarios(antes)), `cambiaron los horarios. ${nota}`);
    return nota;
  });

  await paso("B · Fiestas: cambiar el día del 1.er horario deja el 2.º y el inglés", red, async () => {
    const antes = await detalle(context, `/admin/celebrations/${bil.id}`);
    const dia = antes.schedules.find((s) => s.displayOrder === 0)?.startDay === 6 ? "5" : "6";
    await abrirEdicion("celebraciones", FIESTA_BILINGUE);
    const m = red.marca();
    await dialog().getByLabel("Día", { exact: true }).fill(dia);
    await dialog().getByRole("button", { name: "Guardar cambios" }).click();
    await toast("Fiesta guardada.");
    await quieto(page, 1000);
    sinErrores(red, m);
    await page.reload({ waitUntil: "load" });
    await quieto(page);
    const g = await detalle(context, `/admin/celebrations/${bil.id}`);
    const h = horarios(g);
    const nota = `horarios ${horarios(antes).join(" ; ")} → ${h.join(" ; ")}`;
    assert(g.schedules.length === 2, `quedaron ${g.schedules.length} horarios. ${nota}`);
    assert(h[0].startsWith(`${dia}/3`), `el 1.º no cambió. ${nota}`);
    assert(h[1] === horarios(antes)[1], `el 2.º cambió. ${nota}`);
    assert(g.translations.some((t) => t.locale === "en"), "se perdió el inglés");
    return `PATCH 200; ${nota}; al recargar igual`;
  });

  await context.close();
};

/* ---------- C + B · Personas ---------- */
export const PERSONA = "[PRUEBA] Persona etapa 2";
export const PERSONA_BILINGUE = "[PRUEBA] Persona bilingüe";
const nombrePersona = (p) => es(p).displayName;
async function buscarPersona(context, nombre) {
  return (await lista(context, "/admin/people")).find((p) => nombrePersona(p) === nombre) || null;
}

bloques.personas = async (browser) => {
  const red = new Red();
  const context = await contextoAdmin(browser, red);
  page = await context.newPage();
  const fotos = await fotosPrueba(context);
  let persona = await buscarPersona(context, PERSONA);

  await paso("C · Personas: crear santa publicada con 2 fotos (la 2.ª principal)", red, async () => {
    if (persona) return `ya existía ${persona.id}`;
    await irPanel("personas");
    await page.locator("main").getByRole("button", { name: /^\+ Nueva persona/ }).first().click();
    await dialog().waitFor();
    await quieto(page);
    const d = dialog();
    await d.getByRole("textbox", { name: /^Nombre/ }).first().fill(PERSONA);
    await d.getByLabel("Etapa de canonización").selectOption("SAINT");
    await d.getByLabel("Resumen").fill("Persona de prueba del panel.");
    await d.getByRole("radio", { name: /^Publicado/ }).check();
    for (const t of [FOTOS[0], FOTOS[1]]) {
      await elegirFotoEnSelector(d, t, "+ Agregar foto");
      await page.waitForTimeout(300);
    }
    const filas = filasFotos();
    assert((await filas.count()) === 2, `filas de fotos ${await filas.count()}`);
    await filas.nth(1).getByRole("button", { name: "Hacer principal" }).click();
    assert((await d.getByText("Principal", { exact: true }).count()) === 1, "en pantalla hay dos principales");
    assert((await d.getByRole("button", { name: "Hacer principal" }).count()) === 1, "botones «Hacer principal»");
    const m = red.marca();
    await d.getByRole("button", { name: "Crear persona" }).click();
    await toast("Persona creada.");
    await quieto(page, 1500);
    sinErrores(red, m);
    const post = red.buscar(m, "POST", /^\/admin\/people$/);
    assert(n(post) === 1 && post[0].status === 201, `POST ${post.map((r) => r.status)}`);
    const body = JSON.parse(post[0].body);
    persona = JSON.parse(post[0].respuesta).data;
    console.log(`   persona [PRUEBA] creada: ${persona.id} ${PERSONA}`);
    const prim = body.images.filter((i) => i.isPrimary);
    assert(prim.length === 1 && prim[0].mediaId === fotos.get(FOTOS[1]).id, `principal enviada: ${JSON.stringify(body.images.map((i) => [i.mediaId.slice(0, 8), i.isPrimary]))}`);
    await buscarEnListado(PERSONA);
    assert(await page.getByRole("button", { name: `Editar ${PERSONA}` }).count(), "no aparece en el listado");
    await page.reload({ waitUntil: "load" });
    await quieto(page);
    const g = await detalle(context, `/admin/people/${persona.id}`);
    assert(g.status === "PUBLISHED" && g.canonizationStage === "SAINT" && g.images.length === 2, "al recargar no está igual");
    assert(g.images.find((i) => i.isPrimary)?.mediaId === fotos.get(FOTOS[1]).id, "la principal guardada no es la Foto 2");
    return `POST 201 id ${persona.id} (PUBLISHED, SAINT, images: 2 con una sola isPrimary = ${FOTOS[1]}); en pantalla 1 sola «Principal»; en el listado; al recargar igual`;
  });
  if (!persona) persona = await buscarPersona(context, PERSONA);
  assert(persona, "no hay persona [PRUEBA]");

  await paso("C · Personas: se ve en /santos", red, async () => {
    const r = await publico(browser, "/public/people/holiness?locale=es");
    const enApi = (r.json?.data || []).some((p) => p.id === persona.id);
    assert(enApi, `no está en GET /public/people/holiness (${r.status})`);
    const nota = await publicoPagina(browser, "/santos", async (p) => {
      await p.getByText(PERSONA).first().waitFor({ timeout: 20000 });
      return "aparece en /santos";
    });
    return `GET /public/people/holiness 200 la incluye; ${nota}`;
  });

  await paso("C · Personas: editar el resumen no toca las fotos; quitar una foto", red, async () => {
    await abrirEdicion("personas", PERSONA);
    let m = red.marca();
    await dialog().getByLabel("Resumen").fill("Persona de prueba del panel, editada.");
    await dialog().getByRole("button", { name: "Guardar cambios" }).click();
    await toast("Persona guardada.");
    await quieto(page, 1000);
    sinErrores(red, m);
    let patch = red.buscar(m, "PATCH", new RegExp(`^/admin/people/${persona.id}$`));
    assert(n(patch) === 1 && !("images" in JSON.parse(patch[0].body)), "el PATCH del resumen mandó images");
    let g = await detalle(context, `/admin/people/${persona.id}`);
    assert(g.images.length === 2 && es(g).shortBio === "Persona de prueba del panel, editada.", "no quedó bien");
    const nota1 = `PATCH 200 sin images; fotos siguen 2`;
    if (g.images.length === 2) {
      await abrirEdicion("personas", PERSONA);
      m = red.marca();
      /* quitar la que no es principal */
      const noPrincipal = filasFotos().filter({ has: page.getByRole("button", { name: "Hacer principal" }) });
      await noPrincipal.first().getByRole("button", { name: "Quitar" }).click();
      await dialog().getByRole("button", { name: "Guardar cambios" }).click();
      await toast("Persona guardada.");
      await quieto(page, 1000);
      sinErrores(red, m);
      patch = red.buscar(m, "PATCH", new RegExp(`^/admin/people/${persona.id}$`));
      const body = JSON.parse(patch[0].body);
      await page.reload({ waitUntil: "load" });
      await quieto(page);
      g = await detalle(context, `/admin/people/${persona.id}`);
      assert(g.images.length === 1 && g.images[0].isPrimary && g.images[0].mediaId === fotos.get(FOTOS[1]).id, `fotos después: ${g.images.length}`);
      return `${nota1}; quitar: PATCH 200 con images ×${body.images.length} (isPrimary ${body.images.map((i) => i.isPrimary)}); al recargar 1 foto, principal`;
    }
    return nota1;
  });

  await paso("B · Personas: dos principales mandadas por API → el backend las rechaza", red, async () => {
    const antes = await detalle(context, `/admin/people/${persona.id}`);
    const body = {
      images: [FOTOS[1], FOTOS[2]].map((t, i) => ({
        mediaId: fotos.get(t).id,
        isPrimary: true,
        displayOrder: i,
        translations: [{ locale: "es", caption: null, altText: null }],
      })),
    };
    const r = await api(context, "PATCH", `/admin/people/${persona.id}`, body);
    const despues = await detalle(context, `/admin/people/${persona.id}`);
    const igual = JSON.stringify(despues.images.map((i) => [i.mediaId, i.isPrimary])) === JSON.stringify(antes.images.map((i) => [i.mediaId, i.isPrimary]));
    if (r.status === 200) {
      /* se restaura */
      await api(context, "PATCH", `/admin/people/${persona.id}`, { images: antes.images.map((i) => ({ mediaId: i.mediaId, isPrimary: i.isPrimary, displayOrder: i.displayOrder, translations: (i.translations || []).map((t) => ({ locale: t.locale, caption: t.caption ?? null, altText: t.altText ?? null })) })) });
      throw new Error(`el backend aceptó dos principales (200, ${despues.images.filter((i) => i.isPrimary).length} principales); restaurado`);
    }
    assert(r.status === 409, `status ${r.status} ${JSON.stringify(r.json).slice(0, 200)}`);
    assert(igual, "las fotos cambiaron aunque dio error");
    return `PATCH /admin/people/{id} con 2 isPrimary:true → ${r.status} ${JSON.stringify(r.json?.error || r.json).slice(0, 160)}; las fotos quedaron como estaban (transacción)`;
  });

  await paso("B · Personas: editar en castellano conserva el inglés ([PRUEBA] Persona bilingüe)", red, async () => {
    const bil = await buscarPersona(context, PERSONA_BILINGUE);
    assert(bil, "no está la persona bilingüe de la etapa 1");
    const original = await detalle(context, `/admin/people/${bil.id}`);
    originales.personaBilingue = original;
    const enOrig = original.translations.find((t) => t.locale === "en");
    assert(enOrig, "no tiene inglés");
    const editar = async (valor) => {
      await abrirEdicion("personas", PERSONA_BILINGUE);
      const campo = dialog().getByLabel("Resumen");
      const m = red.marca();
      await campo.fill(valor(await campo.inputValue()));
      await dialog().getByRole("button", { name: "Guardar cambios" }).click();
      await toast("Persona guardada.");
      await quieto(page, 1000);
      sinErrores(red, m);
      const patch = red.buscar(m, "PATCH", new RegExp(`^/admin/people/${bil.id}$`));
      const body = JSON.parse(patch[0].body);
      const en = body.translations.find((t) => t.locale === "en");
      assert(en && en.shortBio === enOrig.shortBio && en.displayName === enOrig.displayName, "el PATCH no lleva el inglés igual");
      return body;
    };
    const b1 = await editar((v) => `${v} (etapa 2)`);
    let g = await detalle(context, `/admin/people/${bil.id}`);
    assert(es(g).shortBio.endsWith("(etapa 2)") && g.translations.find((t) => t.locale === "en")?.shortBio === enOrig.shortBio, "no quedó bien");
    await editar((v) => v.replace(/ \(etapa 2\)$/, ""));
    g = await detalle(context, `/admin/people/${bil.id}`);
    const dif = primeraDiferencia(sinFechas(original), sinFechas(g));
    assert(!dif, `no volvió al original: ${dif}`);
    return `PATCH 200 ×2 con translations [${b1.translations.map((t) => t.locale)}]; inglés intacto; restaurada = original (salvo updatedAt e ids de filas)`;
  });

  await paso("C · Personas: archivar → sale de /santos; Deshacer la vuelve a publicar", red, async () => {
    await irPanel("personas");
    await buscarEnListado(PERSONA);
    let m = red.marca();
    await page.getByRole("button", { name: `Archivar ${PERSONA}` }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Archivar" }).click();
    await toast("Persona archivada.");
    const del = red.buscar(m, "DELETE", new RegExp(`^/admin/people/${persona.id}$`));
    assert(n(del) === 1 && del[0].status === 204, `DELETE ${del.map((r) => r.status)}`);
    let g = await detalle(context, `/admin/people/${persona.id}`);
    assert(g.status === "ARCHIVED", `estado ${g.status}`);
    const r = await publico(browser, "/public/people/holiness?locale=es");
    const sigue = (r.json?.data || []).some((p) => p.id === persona.id);
    m = red.marca();
    await page.getByRole("button", { name: "Deshacer" }).first().click();
    await quieto(page, 1500);
    const patch = red.buscar(m, "PATCH", new RegExp(`^/admin/people/${persona.id}$`));
    g = await detalle(context, `/admin/people/${persona.id}`);
    assert(!sigue, "archivada sigue en /public/people/holiness");
    assert(n(patch) === 1 && patch[0].status === 200 && g.status === "PUBLISHED", `Deshacer: ${patch.map((x) => `${x.status} ${x.body}`)} → ${g.status}`);
    return `DELETE 204 → ARCHIVED, fuera de /public/people/holiness; Deshacer → PATCH ${patch[0].body} 200 → PUBLISHED (queda publicada para el libro [PRUEBA]; se archiva en la limpieza)`;
  });
  await context.close();
};

/* ---------- C + B · Cronologías ---------- */
export const CRONO_A = "[PRUEBA] Cronología A";
export const CRONO_B = "[PRUEBA] Cronología B";
const tituloCrono = (t) => es(t).title;
async function buscarCrono(context, titulo) {
  return (await lista(context, "/admin/timelines")).find((t) => tituloCrono(t) === titulo) || null;
}
const filasHitos = () => dialog().locator('li[draggable="true"]');
async function completarHito(fila, titulo, fecha) {
  await fila.getByRole("textbox", { name: /^Título/ }).fill(titulo);
  await fila.getByLabel("Fecha", { exact: true }).fill(fecha);
}
async function cerrarHitos() {
  for (let i = 0; i < 6; i += 1) {
    const abierto = dialog().locator('li[draggable="true"] button[aria-expanded="true"]');
    if (!(await abierto.count())) return;
    await abierto.first().click();
  }
}
const hitos = (t) =>
  [...(t.events || [])].sort((a, b) => a.displayOrder - b.displayOrder).map((e) => `${e.displayOrder}:${es(e).title}${e.images?.length ? `(${e.images.length} foto)` : ""}`);

async function crearCrono(titulo, titulosHitos, { publicar, foto }) {
  await irPanel("cronologias");
  await page.locator("main").getByRole("button", { name: "+ Nueva cronología" }).first().click();
  await dialog().waitFor();
  await quieto(page);
  const d = dialog();
  await d.getByRole("textbox", { name: /^Título/ }).first().fill(titulo);
  if (publicar) await d.getByRole("radio", { name: /^Publicado/ }).check();
  for (let i = 0; i < titulosHitos.length; i += 1) {
    await d.getByRole("button", { name: "+ Agregar hito" }).click();
    const fila = filasHitos().nth(i);
    await completarHito(fila, titulosHitos[i], `2001-01-0${i + 1}`);
    if (i === 0 && foto) await elegirFotoEnSelector(fila, foto, "+ Agregar foto");
  }
  await d.getByRole("button", { name: "Crear cronología" }).click();
  await toast("Cronología creada.");
  await quieto(page, 1200);
}

bloques.cronologias = async (browser) => {
  const red = new Red();
  const context = await contextoAdmin(browser, red);
  page = await context.newPage();
  const fotos = await fotosPrueba(context);
  const antesTodas = await lista(context, "/admin/timelines");
  originales.ordenCronologias = ordenes(antesTodas);
  let a = antesTodas.find((t) => tituloCrono(t) === CRONO_A);
  let b = antesTodas.find((t) => tituloCrono(t) === CRONO_B);

  await paso("C · Cronologías: crear A (publicada, 3 hitos, foto en el 1.º) y B (borrador, 1 hito)", red, async () => {
    const notas = [];
    if (!a) {
      const m = red.marca();
      await crearCrono(CRONO_A, ["[PRUEBA] Hito 1", "[PRUEBA] Hito 2", "[PRUEBA] Hito 3"], { publicar: true, foto: FOTOS[2] });
      sinErrores(red, m);
      const post = red.buscar(m, "POST", /^\/admin\/timelines$/);
      assert(n(post) === 1 && post[0].status === 201, `POST ${post.map((r) => r.status)}`);
      const body = JSON.parse(post[0].body);
      a = JSON.parse(post[0].respuesta).data;
      console.log(`   cronología [PRUEBA] creada: ${a.id} ${CRONO_A}`);
      notas.push(`A: POST 201 id ${a.id} code ${body.code}, orden ${body.displayOrder}, events ${body.events.map((e) => `${e.displayOrder}:${es(e).dateDescription}`).join(", ")}, foto en hito 1: ${body.events[0].images.length}`);
    } else notas.push(`A ya existía ${a.id}`);
    if (!b) {
      const m = red.marca();
      await crearCrono(CRONO_B, ["[PRUEBA] Hito B1"], { publicar: false });
      sinErrores(red, m);
      const post = red.buscar(m, "POST", /^\/admin\/timelines$/);
      b = JSON.parse(post[0].respuesta).data;
      console.log(`   cronología [PRUEBA] creada: ${b.id} ${CRONO_B}`);
      notas.push(`B: POST 201 id ${b.id}, orden ${JSON.parse(post[0].body).displayOrder}`);
    } else notas.push(`B ya existía ${b.id}`);
    await irPanel("cronologias");
    await buscarEnListado("[PRUEBA] Cronología");
    assert((await page.getByRole("button", { name: /^Editar \[PRUEBA\] Cronología/ }).count()) === 2, "no aparecen las dos en el listado");
    const ga = await detalle(context, `/admin/timelines/${a.id}`);
    return `${notas.join(" · ")}; en el listado; al recargar A: ${hitos(ga).join(", ")}`;
  });
  if (!a) a = await buscarCrono(context, CRONO_A);
  if (!b) b = await buscarCrono(context, CRONO_B);

  await paso("C · Cronologías: A publicada está en la API pública; /francisco solo muestra códigos fijos", red, async () => {
    const r = await publico(browser, "/public/timelines");
    const enApi = (r.json?.data || []).find((t) => t.id === a.id);
    assert(enApi, `no está en GET /public/timelines (${r.status})`);
    assert(!(r.json?.data || []).some((t) => t.id === b.id), "B (borrador) está en la API pública");
    const enFrancisco = await publicoPagina(browser, "/francisco", async (p) => (await p.getByText("[PRUEBA] Hito").count()) > 0);
    return `GET /public/timelines 200 incluye A (code ${enApi.code}), no B; /francisco ${enFrancisco ? "MUESTRA" : "no muestra"} los hitos [PRUEBA] (src/utils/timelinesAdapter.js usa solo FRANCISCO_ARGENTINA y FRANCISCO_PAPADO)`;
  });

  await paso("B · Cronologías: editar un hito, quitar otro y agregar uno: los demás quedan", red, async () => {
    const antes = await detalle(context, `/admin/timelines/${a.id}`);
    if (antes.events.length !== 3 || !antes.events.some((e) => es(e).title === "[PRUEBA] Hito 3")) return `ya editada en una corrida anterior: ${hitos(antes).join(", ")}`;
    await abrirEdicion("cronologias", CRONO_A);
    const filas = filasHitos();
    /* editar el 2.º */
    await filas.nth(1).locator("button[aria-expanded]").first().click();
    await filas.nth(1).getByRole("textbox", { name: /^Título/ }).fill("[PRUEBA] Hito 2 editado");
    /* quitar el 3.º */
    await filas.nth(2).locator("button[aria-expanded]").first().click();
    await filas.nth(2).getByRole("button", { name: "Quitar hito" }).click();
    /* agregar uno */
    await dialog().getByRole("button", { name: "+ Agregar hito" }).click();
    await completarHito(filasHitos().nth(2), "[PRUEBA] Hito 4", "2001-01-04");
    const m = red.marca();
    await dialog().getByRole("button", { name: "Guardar cambios" }).click();
    await toast("Cronología guardada.");
    await quieto(page, 1200);
    sinErrores(red, m);
    const patch = red.buscar(m, "PATCH", new RegExp(`^/admin/timelines/${a.id}$`));
    const body = JSON.parse(patch[0].body);
    await page.reload({ waitUntil: "load" });
    await quieto(page);
    const g = await detalle(context, `/admin/timelines/${a.id}`);
    const h = hitos(g);
    assert(JSON.stringify(h) === JSON.stringify(["0:[PRUEBA] Hito 1(1 foto)", "1:[PRUEBA] Hito 2 editado", "2:[PRUEBA] Hito 4"]), `hitos: ${h}`);
    return `PATCH 200 con events ×${body.events.length} [${body.events.map((e) => `${e.displayOrder}:${es(e).title}`).join(", ")}]; antes ${hitos(antes).join(", ")} → al recargar ${h.join(", ")} (la foto del 1.º sigue)`;
  });

  await paso("B · Cronologías: reordenar hitos (el último arriba) sin números repetidos", red, async () => {
    const antes = await detalle(context, `/admin/timelines/${a.id}`);
    await abrirEdicion("cronologias", CRONO_A);
    await cerrarHitos();
    const filas = filasHitos();
    await filas.nth(2).dragTo(filas.nth(0));
    const m = red.marca();
    await dialog().getByRole("button", { name: "Guardar cambios" }).click();
    await toast("Cronología guardada.");
    await quieto(page, 1200);
    sinErrores(red, m);
    const patch = red.buscar(m, "PATCH", new RegExp(`^/admin/timelines/${a.id}$`));
    const body = JSON.parse(patch[0].body);
    await page.reload({ waitUntil: "load" });
    await quieto(page);
    const g = await detalle(context, `/admin/timelines/${a.id}`);
    const nums = g.events.map((e) => e.displayOrder);
    assert(new Set(nums).size === nums.length, `repetidos ${nums}`);
    const ultimoAntes = hitos(antes).at(-1).split(":")[1];
    assert(hitos(g)[0].split(":")[1] === ultimoAntes, `el primero es ${hitos(g)[0]}`);
    return `PATCH 200 events [${body.events.map((e) => `${e.displayOrder}:${es(e).title}`).join(", ")}]; ${hitos(antes).join(", ")} → ${hitos(g).join(", ")}`;
  });

  await paso("B · Cronologías: reordenar A y B entre ellas sin tocar las reales", red, async () => {
    const antes = await lista(context, "/admin/timelines");
    const ordAntes = ordenes(antes);
    await irPanel("cronologias");
    await page.locator("main").getByRole("button", { name: "Reordenar" }).click();
    const filas = page.locator('main li[draggable="true"]');
    await filas.first().waitFor();
    const textos = await filas.allInnerTexts();
    const ia = textos.findIndex((t) => t.includes(CRONO_A));
    const ib = textos.findIndex((t) => t.includes(CRONO_B));
    assert(ia >= 0 && ib >= 0, "no están A y B en la lista para ordenar");
    const m = red.marca();
    await filas.nth(ib).dragTo(filas.nth(ia));
    await toast("Orden de cronologías actualizado.");
    await quieto(page, 1500);
    sinErrores(red, m);
    const patches = red.buscar(m, "PATCH", /^\/admin\/timelines\/[^/]+$/);
    const despues = await lista(context, "/admin/timelines");
    const ordDesp = ordenes(despues);
    const reales = despues.filter((t) => ![a.id, b.id].includes(t.id));
    const cambiadas = reales.filter((t) => ordDesp[t.id] !== ordAntes[t.id]);
    assert(!cambiadas.length, `cambiaron reales: ${cambiadas.map((t) => t.code)}`);
    assert(ordDesp[a.id] === ordAntes[b.id] && ordDesp[b.id] === ordAntes[a.id], `A ${ordAntes[a.id]}→${ordDesp[a.id]}, B ${ordAntes[b.id]}→${ordDesp[b.id]}`);
    assert(patches.every((r) => [a.id, b.id].some((id) => r.path.endsWith(id))), "PATCH a otras cronologías");
    await page.reload({ waitUntil: "load" });
    await quieto(page);
    const fin = await lista(context, "/admin/timelines");
    const dif = fin.filter((t) => ![a.id, b.id].includes(t.id)).filter((t) => t.displayOrder !== originales.ordenCronologias[t.id]);
    assert(!dif.length, "las reales no coinciden con el original");
    return `PATCH ×${n(patches)} solo a A y B [${patches.map((r) => r.body).join(" ")}]; A ${ordAntes[a.id]}→${ordDesp[a.id]}, B ${ordAntes[b.id]}→${ordDesp[b.id]}; las ${reales.length} reales con su número original (comparadas una por una)`;
  });

  await paso("C · Cronologías: archivar B", red, async () => {
    await irPanel("cronologias");
    await buscarEnListado(CRONO_B);
    const m = red.marca();
    await page.getByRole("button", { name: `Archivar ${CRONO_B}` }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Archivar" }).click();
    await toast("Cronología archivada.");
    await quieto(page);
    const del = red.buscar(m, "DELETE", new RegExp(`^/admin/timelines/${b.id}$`));
    assert(n(del) === 1 && del[0].status === 204, `DELETE ${del.map((r) => r.status)}`);
    await page.reload({ waitUntil: "load" });
    await quieto(page);
    const g = await detalle(context, `/admin/timelines/${b.id}`);
    assert(g.status === "ARCHIVED", `estado ${g.status}`);
    return "DELETE 204 → ARCHIVED al recargar";
  });
  await context.close();
};

/* ---------- C · Videos ---------- */
export const VIDEO_A = "[PRUEBA] Video A";
export const VIDEO_B = "[PRUEBA] Video B";
/* Videos públicos conocidos que no están en preview (se verifica antes) */
const YOUTUBE = { [VIDEO_A]: "https://www.youtube.com/watch?v=jNQXAC9IVRw", [VIDEO_B]: "https://youtu.be/aqz-KE-bpKQ" };
const tituloVideo = (v) => es(v).title;

bloques.videos = async (browser) => {
  const red = new Red();
  const context = await contextoAdmin(browser, red);
  page = await context.newPage();
  const antes = await lista(context, "/admin/videos");
  originales.videos = antes;
  let va = antes.find((v) => tituloVideo(v) === VIDEO_A);
  let vb = antes.find((v) => tituloVideo(v) === VIDEO_B);

  await paso("C · Videos: crear A (publicado) y B (borrador) con link de YouTube", red, async () => {
    const notas = [];
    for (const [titulo, publicar] of [[VIDEO_A, true], [VIDEO_B, false]]) {
      if ((titulo === VIDEO_A && va) || (titulo === VIDEO_B && vb)) {
        notas.push(`${titulo} ya existía`);
        continue;
      }
      const id = YOUTUBE[titulo].match(/(?:v=|be\/)([\w-]{11})/)[1];
      assert(!antes.some((v) => v.externalId === id), `${id} ya está en preview`);
      await irPanel("videos");
      await page.locator("main").getByRole("button", { name: "+ Nuevo video" }).first().click();
      await dialog().waitFor();
      const d = dialog();
      await d.getByRole("textbox", { name: /^Link de YouTube/ }).fill(YOUTUBE[titulo]);
      await page.waitForTimeout(2500);
      const tituloYoutube = await d.getByRole("textbox", { name: /^Título/ }).inputValue();
      await d.getByRole("textbox", { name: /^Título/ }).fill(titulo);
      if (publicar) await d.getByRole("radio", { name: /^Publicado/ }).check();
      const m = red.marca();
      await d.getByRole("button", { name: "Crear video" }).click();
      await toast("Video creado.");
      await quieto(page, 1000);
      sinErrores(red, m);
      const post = red.buscar(m, "POST", /^\/admin\/videos$/);
      assert(n(post) === 1 && post[0].status === 201, `POST ${post.map((r) => r.status)}`);
      const body = JSON.parse(post[0].body);
      const v = JSON.parse(post[0].respuesta).data;
      if (titulo === VIDEO_A) va = v;
      else vb = v;
      console.log(`   video [PRUEBA] creado: ${v.id} ${titulo}`);
      notas.push(`${titulo}: POST 201 id ${v.id} (externalId ${body.externalId}, orden ${body.displayOrder}, ${body.status}; título que trajo YouTube: «${tituloYoutube}»)`);
    }
    await irPanel("videos");
    await buscarEnListado("[PRUEBA] Video");
    assert((await page.getByRole("button", { name: /^Editar \[PRUEBA\] Video/ }).count()) === 2, "no aparecen en el listado");
    return `${notas.join(" · ")}; en el listado`;
  });
  if (!va || !vb) {
    const l = await lista(context, "/admin/videos");
    va = va || l.find((v) => tituloVideo(v) === VIDEO_A);
    vb = vb || l.find((v) => tituloVideo(v) === VIDEO_B);
  }

  await paso("C · Videos: A se ve en /video", red, async () => {
    const r = await publico(browser, "/public/videos?locale=es");
    assert((r.json?.data || []).some((v) => v.id === va.id), "A no está en GET /public/videos");
    assert(!(r.json?.data || []).some((v) => v.id === vb.id), "B (borrador) está en GET /public/videos");
    await publicoPagina(browser, "/video", async (p) => {
      await p.getByText(VIDEO_A).first().waitFor({ timeout: 15000 });
    });
    return "GET /public/videos 200 incluye A y no B; /video muestra «[PRUEBA] Video A»";
  });

  await paso("C · Videos: editar la descripción de A", red, async () => {
    await abrirEdicion("videos", VIDEO_A);
    const m = red.marca();
    await dialog().getByLabel("Descripción").fill("Descripción de prueba.");
    await dialog().getByRole("button", { name: "Guardar cambios" }).click();
    await toast("Video guardado.");
    await quieto(page, 800);
    sinErrores(red, m);
    const patch = red.buscar(m, "PATCH", new RegExp(`^/admin/videos/${va.id}$`));
    const body = JSON.parse(patch[0].body);
    await page.reload({ waitUntil: "load" });
    const g = (await lista(context, "/admin/videos")).find((v) => v.id === va.id);
    assert(es(g).description === "Descripción de prueba." && g.displayOrder === va.displayOrder, "no quedó bien");
    return `PATCH 200 (displayOrder ${body.displayOrder} igual, durationSeconds ${body.durationSeconds}); al recargar guardado`;
  });

  await paso("B · Videos: reordenar A y B entre ellos sin tocar los reales", red, async () => {
    const l = await lista(context, "/admin/videos");
    const ordAntes = ordenes(l);
    await irPanel("videos");
    await page.locator("main").getByRole("button", { name: "Reordenar" }).click();
    const filas = page.locator('main li[draggable="true"]');
    await filas.first().waitFor();
    const textos = await filas.allInnerTexts();
    const ia = textos.findIndex((t) => t.includes(VIDEO_A));
    const ib = textos.findIndex((t) => t.includes(VIDEO_B));
    const m = red.marca();
    await filas.nth(ib).dragTo(filas.nth(ia));
    await toast("Orden de videos actualizado.");
    await quieto(page, 1000);
    sinErrores(red, m);
    const patches = red.buscar(m, "PATCH", /^\/admin\/videos\/[^/]+$/);
    const fin = await lista(context, "/admin/videos");
    const ordFin = ordenes(fin);
    const reales = fin.filter((v) => ![va.id, vb.id].includes(v.id));
    assert(reales.every((v) => ordFin[v.id] === ordAntes[v.id]), "cambiaron videos reales");
    assert(ordFin[va.id] === ordAntes[vb.id] && ordFin[vb.id] === ordAntes[va.id], "no se intercambiaron");
    const real = antes.filter((v) => !/^\[PRUEBA\]/.test(tituloVideo(v)));
    const dif = primeraDiferencia(sinFechas(real), sinFechas(fin.filter((v) => real.some((r) => r.id === v.id))));
    assert(!dif, `reales distintos del original: ${dif}`);
    return `PATCH ×${n(patches)} solo a A y B [${patches.map((r) => r.body).join(" ")}]; A ${ordAntes[va.id]}→${ordFin[va.id]}, B ${ordAntes[vb.id]}→${ordFin[vb.id]}; los ${real.length} reales iguales al original`;
  });

  await paso("C · Videos: archivar A y B → A sale de /video", red, async () => {
    const notas = [];
    for (const [t, v] of [[VIDEO_A, va], [VIDEO_B, vb]]) {
      await irPanel("videos");
      await buscarEnListado(t);
      const m = red.marca();
      await page.getByRole("button", { name: `Archivar ${t}` }).first().click();
      await page.getByRole("dialog").getByRole("button", { name: "Archivar" }).click();
      await toast("Video archivado.");
      await quieto(page, 500);
      const del = red.buscar(m, "DELETE", new RegExp(`^/admin/videos/${v.id}$`));
      assert(n(del) === 1 && del[0].status === 204, `DELETE ${del.map((r) => r.status)}`);
      notas.push(`${t} DELETE 204`);
    }
    const r = await publico(browser, "/public/videos?locale=es");
    assert(!(r.json?.data || []).some((v) => v.id === va.id), "A sigue en /public/videos");
    const fin = await lista(context, "/admin/videos");
    assert(fin.filter((v) => [va.id, vb.id].includes(v.id)).every((v) => v.status === "ARCHIVED"), "no quedaron archivados");
    return `${notas.join(", ")}; ARCHIVED; A ya no está en GET /public/videos`;
  });
  await context.close();
};

/* ---------- C + B · Libros ---------- */
export const LIBRO = "[PRUEBA] Libro etapa 2";
const ISBN_PRUEBA = "PRUEBA-0000002";
const tituloLibro = (b) => es(b).title;
const filasPersonasLibro = () => dialog().locator('[data-campo="personas"] > div.grid');
async function agregarPersonaLibro(nombre, numero) {
  await dialog().getByRole("button", { name: "+ Agregar persona" }).click();
  const fila = filasPersonasLibro().last();
  await fila.getByRole("combobox").fill(nombre);
  await page.getByRole("option", { name: new RegExp(nombre.replace(/[[\]]/g, "\\$&")) }).first().click();
  await fila.getByRole("textbox", { name: /^Número/ }).fill(String(numero));
}
const numerosLibro = (b) => Object.fromEntries((b.people || []).map((p) => [p.personId, p.displayNumber]));

bloques.libros = async (browser) => {
  const red = new Red();
  const context = await contextoAdmin(browser, red);
  page = await context.newPage();
  const fotos = await fotosPrueba(context);
  const pEtapa = await buscarPersona(context, PERSONA);
  const pBil = await buscarPersona(context, PERSONA_BILINGUE);
  assert(pEtapa && pBil, "faltan las personas [PRUEBA] (bloque personas)");
  let libro = (await lista(context, "/admin/books")).find((b) => tituloLibro(b) === LIBRO);

  await paso("C · Libros: publicar sin tapa ni contratapa → el front lo frena", red, async () => {
    if (libro) return `ya existía ${libro.id}`;
    await irPanel("libros");
    await page.locator("main").getByRole("button", { name: "+ Nuevo libro" }).first().click();
    await dialog().waitFor();
    await quieto(page);
    const d = dialog();
    await d.getByRole("textbox", { name: /^Título/ }).fill(LIBRO);
    await d.getByRole("textbox", { name: /^ISBN/ }).fill(ISBN_PRUEBA);
    await d.getByRole("radio", { name: /^Publicado/ }).check();
    const m = red.marca();
    await d.getByRole("button", { name: "Crear libro" }).click();
    await page.waitForTimeout(800);
    const texto = await d.innerText();
    assert(!red.buscar(m, "POST", /^\/admin\/books$/).length, "mandó el POST");
    assert(/hace falta la foto de la tapa/.test(texto) && /hace falta la foto de la contratapa/.test(texto), "no avisó de tapa y contratapa");
    return "sin POST; avisa «Para publicar el libro hace falta la foto de la tapa / contratapa»";
  });

  await paso("C · Libros: crear publicado con tapa y contratapa [PRUEBA] y dos personas [PRUEBA] (32767 y 1)", red, async () => {
    if (libro) return `ya existía ${libro.id}`;
    const d = dialog();
    await elegirFotoEnSelector(d.locator('[data-campo="tapa"]'), FOTOS[2]);
    await elegirFotoEnSelector(d.locator('[data-campo="contratapa"]'), FOTOS[3]);
    await agregarPersonaLibro(PERSONA, 32767);
    await agregarPersonaLibro(PERSONA_BILINGUE, 1);
    const m = red.marca();
    await d.getByRole("button", { name: "Crear libro" }).click();
    await toast("Libro creado.");
    await quieto(page, 1500);
    sinErrores(red, m);
    const post = red.buscar(m, "POST", /^\/admin\/books$/);
    assert(n(post) === 1 && post[0].status === 201, `POST ${post.map((r) => `${r.status} ${r.respuesta?.slice(0, 200)}`)}`);
    const body = JSON.parse(post[0].body);
    /* la respuesta del libro pasa los 4000 caracteres del registro: se lee por API */
    libro = (await lista(context, "/admin/books")).find((b) => tituloLibro(b) === LIBRO);
    console.log(`   libro [PRUEBA] creado: ${libro.id} ${LIBRO}`);
    await page.reload({ waitUntil: "load" });
    await quieto(page);
    const g = (await lista(context, "/admin/books")).find((b) => b.id === libro.id);
    const nums = numerosLibro(g);
    assert(g.status === "PUBLISHED" && nums[pEtapa.id] === 32767 && nums[pBil.id] === 1, `al recargar: ${g.status} ${JSON.stringify(nums)}`);
    await buscarEnListado(LIBRO).catch(() => {});
    assert(await page.getByRole("button", { name: `Editar ${LIBRO}` }).count(), "no aparece en el listado");
    return `POST 201 id ${libro.id} (PUBLISHED, images ${body.images.map((i) => i.imageRole).join("+")}, people [${body.people.map((p) => p.displayNumber)}]); al recargar: números 32767 y 1 guardados (SmallInt al máximo aceptado); en el listado`;
  });
  if (!libro) libro = (await lista(context, "/admin/books")).find((b) => tituloLibro(b) === LIBRO);

  await paso("C · Libros: está en la API pública (el sitio no tiene página de libros)", red, async () => {
    const r = await publico(browser, "/public/books?locale=es");
    assert((r.json?.data || []).some((b) => b.id === libro.id), `no está en GET /public/books (${r.status})`);
    const enCreditos = await publicoPagina(browser, "/creditos", async (p) => (await p.getByText(LIBRO).count()) > 0);
    return `GET /public/books 200 lo incluye; /creditos ${enCreditos ? "lo muestra" : "no lo muestra (página fija: src/features/libro/SeccionCreditos.jsx no pide libros)"}`;
  });

  await paso("B · Libros: número 32768 → el front lo frena antes de mandar", red, async () => {
    await abrirEdicion("libros", LIBRO);
    const filas = filasPersonasLibro();
    const nums = await filas.getByRole("textbox", { name: /^Número/ }).evaluateAll((els) => els.map((e) => e.value));
    const i = nums.indexOf("32767");
    assert(i >= 0, `números en pantalla ${nums}`);
    await filas.nth(i).getByRole("textbox", { name: /^Número/ }).fill("32768");
    const m = red.marca();
    await dialog().getByRole("button", { name: "Guardar cambios" }).click();
    await page.waitForTimeout(1000);
    const texto = await dialog().innerText();
    const escr = escritos(red, m);
    assert(!escr.length, `mandó: ${resumenEscritos(red, m)}`);
    assert(/hasta 32767/.test(texto), "no avisó");
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").getByRole("button", { name: /Salir sin guardar|Descartar|Sí/ }).first().click({ timeout: 3000 }).catch(() => {});
    const g = (await lista(context, "/admin/books")).find((b) => b.id === libro.id);
    assert(numerosLibro(g)[pEtapa.id] === 32767, "cambió el número");
    return "sin pedidos; avisa «Cada persona necesita su número en el libro (1, 2, 3…, hasta 32767).»; sigue 32767";
  });

  await paso("B · Libros: intercambiar 32767 ↔ 1 con provisorios (≤ 32767)", red, async () => {
    const antes = numerosLibro((await lista(context, "/admin/books")).find((b) => b.id === libro.id));
    await abrirEdicion("libros", LIBRO);
    const campos = filasPersonasLibro().getByRole("textbox", { name: /^Número/ });
    const vals = await campos.evaluateAll((els) => els.map((e) => e.value));
    const a = vals.indexOf(String(antes[pEtapa.id]));
    const b = vals.indexOf(String(antes[pBil.id]));
    await campos.nth(a).fill(String(antes[pBil.id]));
    await campos.nth(b).fill(String(antes[pEtapa.id]));
    const m = red.marca();
    await dialog().getByRole("button", { name: "Guardar cambios" }).click();
    await toast("Libro guardado.");
    await quieto(page, 1200);
    sinErrores(red, m);
    const patches = red.buscar(m, "PATCH", /^\/admin\/books\/[^/]+\/people\/[^/]+$/);
    const numeros = patches.map((r) => JSON.parse(r.body).displayNumber);
    assert(numeros.every((x) => x >= 1 && x <= 32767), `fuera de rango: ${numeros}`);
    await page.reload({ waitUntil: "load" });
    await quieto(page);
    const despues = numerosLibro((await lista(context, "/admin/books")).find((x) => x.id === libro.id));
    assert(despues[pEtapa.id] === antes[pBil.id] && despues[pBil.id] === antes[pEtapa.id], `después ${JSON.stringify(despues)}`);
    return `${resumenEscritos(red, m).join(", ")}; números enviados [${numeros}]; al recargar ${PERSONA} ${antes[pEtapa.id]}→${despues[pEtapa.id]}, ${PERSONA_BILINGUE} ${antes[pBil.id]}→${despues[pBil.id]}`;
  });

  await paso("C · Libros: archivar → sale de la API pública", red, async () => {
    await irPanel("libros");
    await buscarEnListado(LIBRO).catch(() => {});
    const m = red.marca();
    await page.getByRole("button", { name: `Archivar ${LIBRO}` }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Archivar" }).click();
    await toast("Libro archivado.");
    await quieto(page);
    const del = red.buscar(m, "DELETE", new RegExp(`^/admin/books/${libro.id}$`));
    assert(n(del) === 1 && del[0].status === 204, `DELETE ${del.map((r) => r.status)}`);
    await page.reload({ waitUntil: "load" });
    const g = (await lista(context, "/admin/books")).find((b) => b.id === libro.id);
    assert(g.status === "ARCHIVED", `estado ${g.status}`);
    const r = await publico(browser, "/public/books?locale=es");
    assert(!(r.json?.data || []).some((b) => b.id === libro.id), "sigue en /public/books");
    return "DELETE 204 → ARCHIVED; fuera de GET /public/books";
  });
  await context.close();
};

/* ---------- Redes: solo reorden reversible ---------- */
bloques.redes = async (browser) => {
  const red = new Red();
  const context = await contextoAdmin(browser, red);
  page = await context.newPage();
  const original = (await publico(browser, "/public/social-links")).json.data;
  originales.redes = original;
  const clave = (l) => [...l].sort((a, b) => a.platform.localeCompare(b.platform)).map((x) => `${x.id}|${x.platform}|${x.url}|${x.displayOrder}`);
  await paso("Redes: leer (panel sin /admin/social-links)", red, async (m) => {
    await irPanel("redes");
    const filas = await page.locator("main table tbody tr").count();
    assert(!red.buscar(m, null, /^\/admin\/social-links/).length, "pidió /admin/social-links");
    return `GET /public/social-links: ${original.map((x) => `${x.platform} orden ${x.displayOrder}`).join(", ")}; ${filas} filas en el panel`;
  });
  const mover = async () => {
    await irPanel("redes");
    await page.locator("main").getByRole("button", { name: "Reordenar" }).click();
    const filas = page.locator('main li[draggable="true"]');
    await filas.first().waitFor();
    const m = red.marca();
    await filas.nth(1).dragTo(filas.nth(0));
    await toast("Orden de redes actualizado.");
    await quieto(page, 1000);
    sinErrores(red, m);
    return red.buscar(m, "POST", /^\/admin\/social-links$/).map((r) => JSON.parse(r.body));
  };
  await paso("Redes: reordenar (la 2.ª arriba) y volver; cada red con su url y orden originales", red, async () => {
    assert(original.length >= 2, "hacen falta 2 redes");
    const ida = await mover();
    const medio = (await publico(browser, "/public/social-links")).json.data;
    const porPlat = (l) => Object.fromEntries(l.map((x) => [x.platform, x]));
    const o = porPlat(original);
    const md = porPlat(medio);
    const cambio = original.filter((x) => md[x.platform].displayOrder !== x.displayOrder);
    assert(cambio.length === 2, `cambiaron ${cambio.length}`);
    assert(medio.every((x) => x.url === o[x.platform].url && x.id === o[x.platform].id), "cambió una url o un id");
    const vuelta = await mover();
    const fin = (await publico(browser, "/public/social-links")).json.data;
    assert(JSON.stringify(clave(fin)) === JSON.stringify(clave(original)), `no quedó igual: ${clave(fin)} vs ${clave(original)}`);
    const fmt = (l) => l.map((b) => `${b.platform}→${b.displayOrder}`).join(" ");
    return `ida: POST ×${ida.length} (${fmt(ida)}), en el medio ${medio.map((x) => `${x.platform} ${x.displayOrder}`).join(", ")} con las mismas url; vuelta: POST ×${vuelta.length} (${fmt(vuelta)}); final = original (id, plataforma, url y orden de cada una)`;
  });
  await context.close();
};

/* ---------- Limpieza de la etapa ---------- */
const FOTO_BORRAR = "[PRUEBA] Foto para borrar";
async function archivarPorUI(ruta, nombre, textoToast, red) {
  await irPanel(ruta);
  await buscarEnListado(nombre).catch(() => {});
  const boton = page.getByRole("button", { name: `Archivar ${nombre}` }).first();
  if (!(await boton.count())) return `${nombre}: no está en el listado`;
  const m = red.marca();
  await boton.click();
  await page.getByRole("dialog").getByRole("button", { name: "Archivar" }).click();
  await toast(textoToast);
  await quieto(page, 500);
  const del = red.desde(m).filter((r) => r.metodo === "DELETE");
  assert(del.length === 1 && del[0].status === 204, `${nombre}: DELETE ${del.map((r) => r.status)}`);
  return `${nombre} DELETE 204`;
}

bloques.limpieza = async (browser) => {
  const red = new Red();
  const context = await contextoAdmin(browser, red);
  page = await context.newPage();

  await paso("B · Imágenes: borrar una foto en uso → error claro; borrar una sin uso → se borra", red, async () => {
    const fotos = await fotosPrueba(context);
    /* en uso: Foto 4 es la contratapa del libro [PRUEBA] (archivado) */
    await irPanel("media");
    await buscarEnListado(FOTOS[3]);
    let m = red.marca();
    await page.getByRole("button", { name: `Borrar ${FOTOS[3]}` }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Borrar foto" }).click();
    await page.waitForTimeout(2500);
    const delUso = red.buscar(m, "DELETE", /^\/admin\/media\//);
    const avisoUso = (await page.locator("[role=status], [role=alert], .admin-toast, [class*=toast]").allInnerTexts()).join(" ").replace(/\s+/g, " ").slice(0, 200);
    assert(n(delUso) === 1 && delUso[0].status === 409, `DELETE en uso ${delUso.map((r) => `${r.status} ${r.respuesta}`)}`);
    const sigue = (await fotosPrueba(context)).has(FOTOS[3]);
    assert(sigue, "se borró una foto en uso");
    /* una sin uso: se sube y se borra */
    await page.getByRole("button", { name: "+ Subir fotos" }).first().click();
    await dialog().waitFor();
    await dialog().locator('input[type="file"]').setInputFiles(join(FOTOS_DIR, "prueba-1.png"));
    await toast("Foto subida.");
    await dialog().getByLabel("Título").fill(FOTO_BORRAR);
    await dialog().getByRole("button", { name: /Guardar/ }).click();
    await toast("Datos de la foto guardados.");
    const subida = (await lista(context, "/admin/media")).find((x) => es(x).title === FOTO_BORRAR);
    console.log(`   media [PRUEBA] creada: ${subida.id} ${FOTO_BORRAR}`);
    await buscarEnListado(FOTO_BORRAR);
    m = red.marca();
    await page.getByRole("button", { name: `Borrar ${FOTO_BORRAR}` }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Borrar foto" }).click();
    await toast("Foto borrada.");
    const del = red.buscar(m, "DELETE", /^\/admin\/media\//);
    assert(n(del) === 1 && del[0].status === 204, `DELETE ${del.map((r) => r.status)}`);
    await page.reload({ waitUntil: "load" });
    assert(!(await lista(context, "/admin/media")).some((x) => x.id === subida.id), "sigue en /admin/media");
    return `en uso: DELETE ${delUso[0].status} ${String(delUso[0].respuesta).slice(0, 120)} → aviso «${avisoUso}», la foto sigue; sin uso (${subida.id}): POST 201 + DELETE 204, ya no está al recargar. Fotos [PRUEBA] que quedan: ${[...fotos.keys()].join(", ")}`;
  });

  await paso("Limpieza: archivar lo [PRUEBA] de la etapa que sigue activo", red, async () => {
    const notas = [];
    for (const nombre of [ORDEN_A, ORDEN_B, FIESTA_BILINGUE]) notas.push(await archivarPorUI("celebraciones", nombre, "Fiesta archivada.", red));
    notas.push(await archivarPorUI("personas", PERSONA, "Persona archivada.", red));
    notas.push(await archivarPorUI("cronologias", CRONO_A, "Cronología archivada.", red));
    const est = [];
    for (const c of await lista(context, "/admin/celebrations")) if (/^\[PRUEBA\]/.test(nombreFiesta(c))) est.push(`fiesta ${c.id.slice(0, 8)} ${nombreFiesta(c)} ${c.status} orden ${c.displayOrder}`);
    for (const p of await lista(context, "/admin/people")) if (/^\[PRUEBA\]/.test(nombrePersona(p))) est.push(`persona ${p.id.slice(0, 8)} ${nombrePersona(p)} ${p.status}`);
    for (const t of await lista(context, "/admin/timelines")) if (/^\[PRUEBA\]/.test(tituloCrono(t))) est.push(`cronología ${t.id.slice(0, 8)} ${tituloCrono(t)} ${t.status} orden ${t.displayOrder}`);
    for (const v of await lista(context, "/admin/videos")) if (/^\[PRUEBA\]/.test(tituloVideo(v))) est.push(`video ${v.id.slice(0, 8)} ${tituloVideo(v)} ${v.status} orden ${v.displayOrder}`);
    for (const b of await lista(context, "/admin/books")) if (/^\[PRUEBA\]/.test(tituloLibro(b))) est.push(`libro ${b.id.slice(0, 8)} ${tituloLibro(b)} ${b.status}`);
    for (const [t, f] of await fotosPrueba(context)) est.push(`media ${f.id.slice(0, 8)} ${t}`);
    console.log(est.map((x) => `   · ${x}`).join("\n"));
    return `${notas.join("; ")}. Estado: ${est.join(" | ")}`;
  });
  await context.close();
};

/* ===================== main ===================== */
const total = await verificarPreview();
console.log(`preview OK (${total} provincias) · ${BASE} · bloque ${BLOQUE}`);
if (!existsSync(SESION)) {
  console.error("No hay sesión guardada: corré primero `node scripts/preview/etapa1.mjs login`");
  process.exit(2);
}
mkdirSync(FOTOS_DIR, { recursive: true });
const browser = await abrirNavegador();
try {
  if (!bloques[BLOQUE]) throw new Error(`bloque desconocido: ${BLOQUE} (hay: ${Object.keys(bloques).join(", ")})`);
  await bloques[BLOQUE](browser);
} finally {
  await browser.close();
}
chequearGuard();
console.log(`logins en esta corrida: ${estado.logins}`);
if (SALIDA) {
  mkdirSync(dirname(SALIDA), { recursive: true });
  writeFileSync(SALIDA, JSON.stringify({ bloque: BLOQUE, fecha: new Date().toISOString(), logins: estado.logins, originales, pasos: resultados }, null, 2));
}
