/**
 * Etapa 3 de la prueba contra PREVIEW: Novedades (y el bug viejo de "0 fotos"), Tienda, Pedidos,
 * Comunidad (solo lectura con el admin) y la limpieza final de todo lo [PRUEBA]. Usa arnes.mjs
 * (guard de producción, registro de red redactado). Solo crea y cambia cosas propias con "[PRUEBA]".
 *
 * Uso (con el preview levantado y la sesión guardada por `etapa1.mjs login`):
 *   SESION_PATH=<fuera del repo> node scripts/preview/etapa3.mjs <bloque> [salida.json]
 * Bloques:
 *   estado      Solo lectura: libro de Novedades, novedades, productos, pedidos y fotos [PRUEBA].
 *   novedades   Crear «[PRUEBA] Novedad auditoría» (texto + 2 fotos [PRUEBA], portada), borrador → editar →
 *               publicar → /novedades y su detalle → pasar a borrador. Mira el «N fotos» del listado (bug G).
 *   tienda      Producto [PRUEBA] del libro [PRUEBA]: crear, editar precio (isActive en el PATCH), stock +/−
 *               con motivo [PRUEBA], historial, activo en /tienda y su ficha.
 *   pedido      Carrito → checkout como invitado con datos [PRUEBA] → respuesta. Si quedó un pedido
 *               PENDING_PAYMENT propio, se cancela desde el panel (stock liberado). Filtros y búsqueda.
 *   comunidad   Panel › Comunidad, SOLO LECTURA: cola, denuncias, usuarios, filtros, detalle.
 *   simulacion  Comunidad en simulación (otro build con VITE_COMMUNITY_MOCKS=true, BASE_URL propio, sin preview):
 *               publicar [PRUEBA], comentar, like, denunciar.
 *   limpieza    Lo máximo que permite el backend para todo lo [PRUEBA] (etapas 1, 2 y 3) y tabla final por GET.
 * Salida: JSON con { bloque, pasos: [{ paso, ok, nota, red, consola }] } (redactado).
 */
import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import {
  BASE, SESION, abrirNavegador, nuevoContexto, verificarPreview, quieto, api, chequearGuard, estado, Red,
} from "./arnes.mjs";

const BLOQUE = process.argv[2] || "";
const SALIDA = process.argv[3] || "";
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
const corto = (p) => p.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, (x) => x.slice(0, 8));
const resumenEscritos = (red, m) => red.desde(m).filter((r) => r.metodo !== "GET").map((r) => `${r.metodo} ${corto(r.path)} ${r.status}`);

async function detalle(context, path) {
  const r = await api(context, "GET", path);
  assert(r.status === 200, `GET ${path} ${r.status}`);
  return r.json.data;
}
const lista = detalle;
/** Público sin sesión (otro contexto) para no confundir con el admin. */
async function publico(browser, path) {
  const { context } = await nuevoContexto(browser);
  const r = await api(context, "GET", path);
  await context.close();
  return r;
}

/** En localhost el front usa la nube de Cloudinary de producción: se redirige a la de preview (ver etapa2.mjs). */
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

/* ---------- datos [PRUEBA] ---------- */
const FOTOS = {
  "35dacd3b-336b-439e-bbb8-7fe1ba9f4597": "[PRUEBA] Foto 1",
  "fcd9cd07-b4a7-47bf-826c-ecb78d8d84d3": "[PRUEBA] Foto 2",
  "1505813f-2c20-42e0-ac63-9f689a3547cf": "[PRUEBA] Foto 3",
  "04a494b9-3942-46c7-867f-9e3280489323": "[PRUEBA] Foto 4",
};
const LIBRO_PRUEBA = "0afaf9c3-8f29-45de-8c53-a7cbf6d00d4c";
const NOVEDAD = "[PRUEBA] Novedad auditoría";
const SKU = "PRUEBA-ETAPA3";
const esPrueba = (t) => /\[PRUEBA\]/.test(String(t || ""));
const tituloLibro = (b) => es(b).title || b.title || "";

const bloques = {};

bloques.estado = async (browser) => {
  const red = new Red();
  const context = await contextoAdmin(browser, red);
  await paso("Estado inicial (solo lectura)", red, async () => {
    const libros = await lista(context, "/admin/books");
    const notas = [`libros: ${libros.map((b) => `${b.id.slice(0, 8)} ${tituloLibro(b)} ${b.status}`).join(" | ")}`];
    for (const b of libros) {
      const r = await api(context, "GET", `/admin/books/${b.id}/news`);
      if (r.status === 200 && r.json.data.length) notas.push(`novedades de ${b.id.slice(0, 8)}: ${r.json.data.map((x) => `${x.id.slice(0, 8)} «${x.title}» ${x.status} keys=${Object.keys(x).join(",")}`).join(" | ")}`);
    }
    const prods = await lista(context, "/admin/products");
    notas.push(`productos: ${prods.map((p) => `${p.id.slice(0, 8)} ${p.sku} ${p.isActive ? "activo" : "inactivo"} $${p.price} stock ${JSON.stringify(p.inventory ?? p.stock ?? p.availableStock)} libro ${p.bookId?.slice(0, 8) || p.book?.id?.slice(0, 8)}`).join(" | ")}`);
    const ped = await api(context, "GET", "/admin/orders?page=1&pageSize=20");
    notas.push(`pedidos (${ped.json?.total ?? ped.json?.meta?.total ?? "?"}): ${(ped.json?.data || []).map((o) => `${o.orderNumber} ${o.status} ${o.customerFirstName || ""} ${o.customerLastName || ""}`).join(" | ")}`);
    const media = await lista(context, "/admin/media");
    notas.push(`media [PRUEBA]: ${media.filter((m) => esPrueba(es(m).title || m.title)).map((m) => `${m.id.slice(0, 8)} ${es(m).title || m.title}`).join(" | ")}`);
    console.log(notas.join("\n"));
    return `${notas.length} bloques leídos`;
  });
  await context.close();
};

/* ---------- Novedades ---------- */
const FOTOS_DIR = process.env.FOTOS_DIR || "";
/** 2 PNG chicos generados en el navegador (no sale nada de afuera), en FOTOS_DIR (fuera del repo). */
async function generarFotosNovedad(browser) {
  assert(FOTOS_DIR, "falta FOTOS_DIR (fuera del repo)");
  mkdirSync(FOTOS_DIR, { recursive: true });
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  const archivos = [];
  for (const [i, color] of ["#8c3f5b", "#2f6f8f"].entries()) {
    const b64 = await p.evaluate(
      ({ texto, color }) => {
        const c = document.createElement("canvas");
        c.width = 640;
        c.height = 420;
        const g = c.getContext("2d");
        g.fillStyle = color;
        g.fillRect(0, 0, 640, 420);
        g.fillStyle = "#fff";
        g.font = "bold 46px sans-serif";
        g.textAlign = "center";
        g.fillText(texto, 320, 200);
        g.font = "24px sans-serif";
        g.fillText("Novedad de prueba · borrar", 320, 250);
        return c.toDataURL("image/png").split(",")[1];
      },
      { texto: `[PRUEBA] Novedad ${i + 1}`, color },
    );
    const f = `${FOTOS_DIR}/prueba-novedad-${i + 1}.png`;
    writeFileSync(f, Buffer.from(b64, "base64"));
    archivos.push(f);
  }
  await ctx.close();
  return archivos;
}
async function libroNovedades(context) {
  const libros = await publicoLibros(context);
  return libros[0].id;
}
async function publicoLibros(context) {
  const r = await api(context, "GET", "/public/books?locale=es");
  assert(r.status === 200, `GET /public/books ${r.status}`);
  return Array.isArray(r.json.data) ? r.json.data : r.json.data.items;
}
async function buscarNovedad(context, libro) {
  return (await lista(context, `/admin/books/${libro}/news`)).find((x) => x.title.startsWith(NOVEDAD));
}
async function filaNovedad(titulo) {
  const fila = page.locator("main tr", { hasText: titulo }).first();
  await fila.waitFor({ timeout: 15000 });
  return (await fila.innerText()).replace(/\s+/g, " ").trim();
}
async function abrirNovedad(titulo) {
  await page.getByRole("button", { name: `Editar ${titulo}` }).first().click();
  await dialog().waitFor();
  await dialog().getByLabel(/^Título/).waitFor();
  await quieto(page, 500);
}

bloques.novedades = async (browser) => {
  const red = new Red();
  const context = await contextoAdmin(browser, red);
  page = await context.newPage();
  const libro = await libroNovedades(context);
  const archivos = await generarFotosNovedad(browser);
  let novedad = await buscarNovedad(context, libro);
  let fotosNuevas = [];

  await paso("Novedades · crear borrador con texto y 2 fotos [PRUEBA], portada la 2.ª", red, async () => {
    if (novedad) return `ya existía (${novedad.id}), no se crea otra`;
    await irPanel("novedades");
    await page.getByRole("button", { name: "+ Nueva novedad" }).click();
    await dialog().waitFor();
    await dialog().getByLabel(/^Título/).fill(NOVEDAD);
    await dialog().getByLabel(/^Texto completo/).fill("[PRUEBA] Texto de la novedad de la auditoría.\n\nSegundo párrafo de prueba.");
    const m = red.marca();
    await dialog().locator('input[type="file"]').setInputFiles(archivos);
    await page.waitForFunction(() => !document.querySelector('[role=dialog] progress'), null, { timeout: 60000 });
    await quieto(page, 800);
    const subidas = red.buscar(m, "POST", /^\/admin\/media$/);
    assert(n(subidas) === 2 && subidas.every((r) => r.status === 201), `POST /admin/media ${subidas.map((r) => r.status)}`);
    fotosNuevas = subidas.map((r) => {
      const d = JSON.parse(r.respuesta).data;
      return (Array.isArray(d) ? d[0] : d).id;
    });
    console.log(`   media [PRUEBA] creadas (novedad): ${fotosNuevas.join(", ")}`);
    await dialog().getByRole("radio", { name: "Portada" }).nth(1).check();
    const m2 = red.marca();
    await dialog().getByRole("button", { name: "Guardar borrador" }).click();
    await toast("Guardada como borrador.");
    await quieto(page, 800);
    const post = red.buscar(m2, "POST", /^\/admin\/books\/[^/]+\/news$/);
    assert(n(post) === 1 && post[0].status === 201, `POST news ${post.map((r) => `${r.status} ${r.respuesta?.slice(0, 300)}`)}`);
    const enviado = JSON.parse(post[0].body);
    assert(enviado.status === "DRAFT" && enviado.gallery?.mediaIds?.length === 2, `body ${post[0].body}`);
    assert(enviado.gallery.coverMediaId === fotosNuevas[1], `portada enviada ${enviado.gallery.coverMediaId}`);
    sinErrores(red, m);
    novedad = JSON.parse(post[0].respuesta).data;
    console.log(`   novedad [PRUEBA] creada: ${novedad.id} ${novedad.slug}`);
    /* Título [PRUEBA] a las 2 fotos nuevas para poder encontrarlas y borrarlas en la limpieza */
    for (const [i, id] of fotosNuevas.entries()) {
      const r = await api(context, "PATCH", `/admin/media/${id}`, { title: `[PRUEBA] Foto novedad ${i + 1}` });
      assert(r.status === 200, `PATCH media ${r.status}`);
    }
    return `POST /admin/media 201 ×2 (${fotosNuevas.map((x) => x.slice(0, 8)).join(", ")}); POST /admin/books/${libro.slice(0, 8)}/news 201 id ${novedad.id} body ${post[0].body}; respuesta images ${JSON.stringify(novedad.images.map((i) => [i.mediaId.slice(0, 8), i.displayOrder, i.isCover]))}`;
  });

  await paso("Novedades · G: el listado dice cuántas fotos tiene (antes «0 fotos»)", red, async () => {
    await irPanel("novedades");
    const fila = await filaNovedad(NOVEDAD);
    const tarjetas = (await page.locator("main").innerText()).match(/Fotos\s*\n?\s*(\S+)/)?.[1];
    const det = await detalle(context, `/admin/books/${libro}/news/${novedad.id}`);
    const listado = (await lista(context, `/admin/books/${libro}/news`)).find((x) => x.id === novedad.id);
    assert(!/\b0 fotos\b/.test(fila), `la fila dice «0 fotos» y tiene ${det.images.length}: «${fila}»`);
    return `fila «${fila}»; tarjeta Fotos «${tarjetas}»; detalle con ${det.images.length} fotos; el listado admin trae claves ${Object.keys(listado).join(",")} (sin images)`;
  });

  await paso("Novedades · editar el texto (las fotos y la portada siguen)", red, async () => {
    await irPanel("novedades");
    const m = red.marca();
    await abrirNovedad(NOVEDAD);
    const det = red.buscar(m, "GET", /^\/admin\/books\/[^/]+\/news\/[^/]+$/);
    assert(n(det) === 1 && det[0].status === 200, `GET detalle ${det.map((r) => r.status)}`);
    const miniaturas = await dialog().locator("img").count();
    const portadaMarcada = await dialog().getByRole("radio", { name: "Portada" }).nth(1).isChecked();
    await dialog().getByLabel(/^Texto completo/).fill("[PRUEBA] Texto editado de la novedad de la auditoría.");
    const m2 = red.marca();
    await dialog().getByRole("button", { name: "Guardar borrador" }).click();
    await toast("Guardada como borrador.");
    await quieto(page, 800);
    const patch = red.buscar(m2, "PATCH", /^\/admin\/books\/[^/]+\/news\/[^/]+$/);
    assert(n(patch) === 1 && patch[0].status === 200, `PATCH ${patch.map((r) => r.status)}`);
    await page.reload({ waitUntil: "load" });
    await quieto(page);
    const d = await detalle(context, `/admin/books/${libro}/news/${novedad.id}`);
    assert(d.body.includes("editado") && d.images.length === 2 && d.images[1].isCover, `después: ${JSON.stringify({ body: d.body, images: d.images.map((i) => i.isCover) })}`);
    sinErrores(red, m);
    return `GET detalle 200 al abrir (${miniaturas} miniaturas, portada 2.ª marcada: ${portadaMarcada}); PATCH 200 body ${patch[0].body}; al recargar: texto editado, 2 fotos, portada la 2.ª, ${d.status}`;
  });

  await paso("Novedades · publicar y verla en /novedades y en su detalle", red, async () => {
    await irPanel("novedades");
    await abrirNovedad(NOVEDAD);
    await dialog().getByRole("radio", { name: /^Publicado/ }).check();
    const m = red.marca();
    await dialog().getByRole("button", { name: "Guardar cambios" }).click();
    await toast("Novedad publicada: ya se ve en el sitio.");
    await quieto(page, 800);
    const patch = red.buscar(m, "PATCH", /^\/admin\/books\/[^/]+\/news\/[^/]+$/);
    assert(n(patch) === 1 && patch[0].status === 200 && JSON.parse(patch[0].body).status === "PUBLISHED", `PATCH ${patch.map((r) => `${r.status} ${r.body}`)}`);
    const d = await detalle(context, `/admin/books/${libro}/news/${novedad.id}`);
    assert(d.status === "PUBLISHED" && d.publishedAt, `estado ${d.status}`);
    const pub = await publico(browser, `/public/books/${libro}/news`);
    const enLista = pub.json.data.find((x) => x.id === novedad.id);
    assert(enLista, "no está en /public/books/{id}/news");
    /* Sitio */
    const redP = new Red();
    const { context: cp } = await nuevoContexto(browser, { red: redP });
    await comoEnPreview(cp);
    const p = await cp.newPage();
    await p.goto(`${BASE}/novedades`, { waitUntil: "load" });
    await quieto(p, 2000);
    const tarjeta = p.locator(`a[href="/novedades/${d.slug}"]`).first();
    await tarjeta.waitFor({ timeout: 15000 });
    const portadaOk = await p.evaluate((slug) => {
      const img = document.querySelector(`a[href="/novedades/${slug}"] img`);
      return img ? { src: img.currentSrc || img.src, ok: img.complete && img.naturalWidth > 0 } : null;
    }, d.slug);
    await tarjeta.click();
    await p.waitForURL(`**/novedades/${d.slug}`);
    await quieto(p, 2000);
    const texto = await p.locator("main").innerText();
    const imgs = await p.evaluate(() => [...document.querySelectorAll("main img")].map((i) => ({ src: i.currentSrc || i.src, ok: i.complete && i.naturalWidth > 0 })));
    await p.reload({ waitUntil: "load" });
    await quieto(p, 1500);
    const tituloRecarga = await p.getByRole("heading", { name: NOVEDAD }).count();
    const errP = redP.desde(0).filter((r) => r.status >= 400);
    await cp.close();
    assert(texto.includes(NOVEDAD) && texto.includes("Texto editado"), "el detalle no muestra título y texto");
    assert(tituloRecarga >= 1, "al recargar el detalle no muestra el título");
    assert(!errP.length, `errores en el sitio: ${errP.map((r) => `${r.path} ${r.status}`)}`);
    return `PATCH 200 ${patch[0].body}; publishedAt ${d.publishedAt}; /public/…/news la incluye (cover ${enLista.coverImage ? "sí" : "no"}); /novedades: tarjeta con portada ${JSON.stringify(portadaOk)}; /novedades/${d.slug}: título y texto, fotos ${JSON.stringify(imgs.map((i) => i.ok))}; recarga OK; sitio: ${redP.resumen(0).filter((x) => x.includes("news") || x.includes("books")).join(", ")}`;
  });

  await paso("Novedades · pasar a borrador (despublicar)", red, async () => {
    await irPanel("novedades");
    const m = red.marca();
    await page.getByRole("button", { name: `Quitar ${NOVEDAD}` }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Pasar a borrador" }).click();
    await toast("Novedad pasada a borrador.");
    await quieto(page, 800);
    const patch = red.buscar(m, "PATCH", /^\/admin\/books\/[^/]+\/news\/[^/]+$/);
    assert(n(patch) === 1 && patch[0].status === 200, `PATCH ${patch.map((r) => r.status)}`);
    await page.reload({ waitUntil: "load" });
    await quieto(page);
    const fila = await filaNovedad(NOVEDAD);
    const d = await detalle(context, `/admin/books/${libro}/news/${novedad.id}`);
    const pub = await publico(browser, `/public/books/${libro}/news`);
    const det = await publico(browser, `/public/books/${libro}/news/${d.slug}`);
    assert(d.status === "DRAFT", `estado ${d.status}`);
    assert(!pub.json.data.some((x) => x.id === novedad.id), "sigue en el público");
    return `PATCH 200 ${patch[0].body}; al recargar fila «${fila}»; GET admin ${d.status} con ${d.images.length} fotos; público: fuera del listado, detalle ${det.status}`;
  });
  await context.close();
};

/* ---------- Tienda ---------- */
async function productoPrueba(context) {
  return (await lista(context, "/admin/products")).find((p) => p.sku === SKU) || null;
}
async function abrirProducto() {
  await irPanel("tienda");
  await buscarEnListado(SKU);
  await page.locator("main").getByRole("button", { name: /^Editar / }).first().click();
  await dialog().waitFor();
  await quieto(page, 500);
}
async function guardarProducto(red, textoToast = "Producto guardado.") {
  const m = red.marca();
  await dialog().getByRole("button", { name: /^(Guardar cambios|Crear producto)$/ }).click();
  await toast(textoToast);
  await quieto(page, 800);
  return red.desde(m).filter((r) => r.metodo !== "GET" && /^\/admin\/products/.test(r.path));
}

bloques.tienda = async (browser) => {
  const red = new Red();
  const context = await contextoAdmin(browser, red);
  page = await context.newPage();
  let prod = await productoPrueba(context);

  await paso("Tienda · crear producto [PRUEBA] del libro [PRUEBA] (archivado), fuera de la venta", red, async () => {
    if (prod) return `ya existía (${prod.id}), no se crea otro`;
    const libro = (await lista(context, "/admin/books")).find((b) => b.id === LIBRO_PRUEBA);
    assert(libro, "no está el libro [PRUEBA]");
    await irPanel("tienda");
    await page.getByRole("button", { name: "+ Nuevo producto" }).click();
    await dialog().waitFor();
    await quieto(page, 800);
    const opcion = dialog().locator(`option[value="${LIBRO_PRUEBA}"]`);
    assert(await opcion.count(), "el libro [PRUEBA] archivado no aparece en el selector");
    await dialog().getByLabel(/^Libro/).selectOption(LIBRO_PRUEBA);
    await dialog().getByLabel(/^Precio/).fill("1.234");
    await dialog().getByLabel(/^Stock inicial/).fill("3");
    await dialog().getByLabel(/^Código del producto/).fill(SKU);
    await dialog().getByLabel(/^Peso en gramos/).fill("400");
    await dialog().getByLabel(/^Largo en cm/).fill("22");
    await dialog().getByLabel(/^Ancho en cm/).fill("15");
    await dialog().getByLabel(/^Alto en cm/).fill("2");
    const escritos = await guardarProducto(red, "Producto creado.");
    const post = escritos.filter((r) => r.metodo === "POST");
    assert(n(post) === 1 && post[0].status === 201, `POST ${post.map((r) => `${r.status} ${r.respuesta?.slice(0, 300)}`)}`);
    prod = JSON.parse(post[0].respuesta).data;
    console.log(`   producto [PRUEBA] creado: ${prod.id} ${prod.sku}`);
    await page.reload({ waitUntil: "load" });
    await quieto(page);
    const g = await detalle(context, `/admin/products/${prod.id}`);
    assert(g.sku === SKU && g.isActive === false && g.stock === 3 && g.price.startsWith("1234"), `GET ${JSON.stringify({ sku: g.sku, isActive: g.isActive, stock: g.stock, price: g.price })}`);
    return `POST /admin/products 201 body ${post[0].body}; GET: sku ${g.sku}, $${g.price}, stock ${g.stock}, isActive ${g.isActive}, libro ${g.bookId.slice(0, 8)}`;
  });

  await paso("Tienda · ponerlo a la venta", red, async () => {
    if ((await detalle(context, `/admin/products/${prod.id}`)).isActive) return "ya estaba a la venta";
    await abrirProducto();
    await dialog().getByLabel("A la venta").check();
    const escritos = await guardarProducto(red);
    const patch = escritos.filter((r) => r.metodo === "PATCH");
    assert(n(patch) === 1 && patch[0].status === 200 && JSON.parse(patch[0].body).isActive === true, `PATCH ${patch.map((r) => `${r.status} ${r.body}`)}`);
    const g = await detalle(context, `/admin/products/${prod.id}`);
    assert(g.isActive === true, `isActive ${g.isActive}`);
    return `PATCH 200 ${patch[0].body}; GET isActive ${g.isActive}`;
  });

  let precio = 1500;
  await paso("Tienda · editar el precio: el PATCH lleva isActive y no lo desactiva", red, async () => {
    if (Number((await detalle(context, `/admin/products/${prod.id}`)).price) === 1500) precio = 1600;
    await abrirProducto();
    await dialog().getByLabel(/^Precio/).fill(precio.toLocaleString("es-AR"));
    const escritos = await guardarProducto(red);
    const patch = escritos.filter((r) => r.metodo === "PATCH");
    assert(n(patch) === 1 && patch[0].status === 200, `PATCH ${patch.map((r) => r.status)}`);
    const body = JSON.parse(patch[0].body);
    assert(body.isActive === true && Number(body.price) === precio, `body ${patch[0].body}`);
    await page.reload({ waitUntil: "load" });
    const g = await detalle(context, `/admin/products/${prod.id}`);
    assert(g.isActive === true && Number(g.price) === precio, `GET isActive ${g.isActive} price ${g.price}`);
    return `PATCH 200 body ${patch[0].body}; al recargar GET: $${g.price}, isActive ${g.isActive}`;
  });

  await paso("Tienda · stock +2 y −1 con motivo [PRUEBA] e historial", red, async () => {
    const antes = (await detalle(context, `/admin/products/${prod.id}`)).stock;
    await irPanel("tienda");
    await buscarEnListado(SKU);
    await page.locator("main").getByRole("button", { name: "Stock", exact: true }).first().click();
    await dialog().getByText("Historial de movimientos").waitFor();
    await quieto(page, 500);
    const m = red.marca();
    await dialog().getByLabel("Cantidad").fill("2");
    await dialog().getByLabel("Motivo").fill("[PRUEBA] reposición auditoría");
    await dialog().getByRole("button", { name: "+ Sumar" }).click();
    await toast(/Stock de .* actualizado\./);
    await quieto(page, 800);
    await dialog().getByLabel("Cantidad").fill("1");
    await dialog().getByLabel("Motivo").fill("[PRUEBA] ajuste auditoría");
    await dialog().getByRole("button", { name: "− Restar" }).click();
    await page.waitForTimeout(500);
    await quieto(page, 1200);
    const adj = red.buscar(m, "POST", /^\/admin\/products\/[^/]+\/inventory-adjustments$/);
    assert(n(adj) === 2 && adj.every((r) => r.status === 201), `POST ajustes ${adj.map((r) => `${r.status} ${r.body}`)}`);
    const filas = (await dialog().locator("table tbody tr").allInnerTexts()).map((f) => f.replace(/\s+/g, " ").trim());
    const despues = (await detalle(context, `/admin/products/${prod.id}`)).stock;
    assert(despues === antes + 1, `stock ${antes} → ${despues}`);
    assert(filas.some((f) => f.includes("[PRUEBA] reposición")) && filas.some((f) => f.includes("[PRUEBA] ajuste")), `historial: ${filas.join(" | ")}`);
    const mov = await api(context, "GET", `/admin/products/${prod.id}/inventory-movements?page=1&pageSize=20`);
    await page.keyboard.press("Escape");
    return `POST ajustes 201 ×2 (${adj.map((r) => r.body).join(" ; ")}); stock ${antes} → ${despues}; historial en pantalla: ${filas.join(" | ")}; API: ${(mov.json?.data || []).map((x) => `${x.type} ${x.quantityDelta}`).join(", ")}`;
  });

  await paso("Tienda · a la venta en /tienda y su ficha", red, async () => {
    const redP = new Red();
    const { context: cp } = await nuevoContexto(browser, { red: redP });
    await comoEnPreview(cp);
    const p = await cp.newPage();
    await p.goto(`${BASE}/tienda`, { waitUntil: "load" });
    await quieto(p, 2000);
    const tarjeta = p.locator('main a[href^="/tienda/"]', { hasText: "[PRUEBA]" }).first();
    await tarjeta.waitFor({ timeout: 15000 });
    const href = await tarjeta.getAttribute("href");
    await tarjeta.click();
    await p.waitForURL(`**${href}`);
    await quieto(p, 1500);
    const ficha = (await p.locator("main").innerText()).replace(/\s+/g, " ");
    await p.reload({ waitUntil: "load" });
    await quieto(p, 1500);
    const ficha2 = (await p.locator("main").innerText()).replace(/\s+/g, " ");
    const errP = redP.desde(0).filter((r) => r.status >= 400);
    await cp.close();
    assert(!/Andreani/.test(ficha), `la ficha promete envíos por Andreani (no hay envío en el backend): ${ficha.slice(0, 400)}`);
    assert(ficha.includes(precio.toLocaleString("es-AR")) && ficha.includes("[PRUEBA]"), `ficha: ${ficha.slice(0, 300)}`);
    assert(ficha2.includes("[PRUEBA]"), "al recargar la ficha no está");
    assert(!errP.length, `errores: ${errP.map((r) => `${r.path} ${r.status}`)}`);
    return `/tienda → ${href}: «${ficha.slice(0, 160)}…»; recarga OK; ${redP.resumen(0).filter((x) => /products/.test(x)).join(", ")}`;
  });
  await context.close();
};

/* ---------- Pedidos ---------- */
const COMPRADOR = { firstName: "[PRUEBA] Auditoría", lastName: "[PRUEBA] Etapa 3", email: "prueba+auditoria@example.com", phone: "1100000000" };
const esMercadoPago = (url) => /(^|\.)mercadopago\.com(\.ar)?$|(^|\.)mercadolibre\.com$|(^|\.)mercadopago\.com\.ar$/.test(new URL(url).hostname);
async function pedidosPrueba(context) {
  const r = await api(context, "GET", `/admin/orders?page=1&pageSize=100&customerEmail=${encodeURIComponent(COMPRADOR.email)}`);
  assert(r.status === 200, `GET /admin/orders ${r.status}`);
  return r.json.data;
}

bloques.pedido = async (browser) => {
  const red = new Red();
  const context = await contextoAdmin(browser, red);
  /* No se abre nunca Mercado Pago: si el front redirige, se corta y se anota la URL. */
  const mpBloqueado = [];
  await context.route((url) => {
    try {
      return esMercadoPago(url.toString());
    } catch {
      return false;
    }
  }, (route) => {
    mpBloqueado.push(route.request().url());
    route.abort("blockedbyclient").catch(() => {});
  });
  page = await context.newPage();
  const prod = await productoPrueba(context);
  assert(prod, "no está el producto [PRUEBA] (correr el bloque tienda)");
  let pedido = null;
  let checkout = null;

  await paso("Pedidos · carrito → checkout como invitado con datos [PRUEBA]", red, async () => {
    const stockAntes = (await detalle(context, `/admin/products/${prod.id}`)).stock;
    const yaHechos = await pedidosPrueba(context);
    if (yaHechos.length) {
      /* Cada intento reserva stock y crea una orden en Mercado Pago: uno solo por corrida completa. */
      pedido = yaHechos.find((o) => o.status === "PENDING_PAYMENT") || yaHechos[0];
      return `ya había un pedido [PRUEBA] (${pedido.orderNumber}, ${pedido.status}): no se crea otro`;
    }
    assert(prod.isActive, "el producto [PRUEBA] no está a la venta (correr el bloque tienda)");
    await page.goto(`${BASE}/tienda/${prod.id}`, { waitUntil: "load" });
    await quieto(page, 1500);
    await page.getByRole("button", { name: "Agregar al carrito" }).click();
    await page.waitForTimeout(500);
    await page.goto(`${BASE}/carrito`, { waitUntil: "load" });
    await quieto(page, 1500);
    const carrito = (await page.locator("main").innerText()).replace(/\s+/g, " ");
    assert(carrito.includes("[PRUEBA]"), `carrito: ${carrito.slice(0, 200)}`);
    const otros = await page.evaluate(() => localStorage.length);
    await page.getByRole("link", { name: /Iniciar compra/ }).first().click();
    await page.waitForURL("**/checkout");
    await quieto(page, 800);
    for (const [id, v] of Object.entries(COMPRADOR)) await page.locator(`#${id}`).fill(v);
    if (await page.locator("#dni").count()) await page.locator("#dni").fill("30000000");
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.waitForTimeout(500);
    const pagar = page.getByRole("button", { name: "Pagar con Mercado Pago" });
    assert(await pagar.count(), "no llegó al resumen (¿hay paso de envío?)");
    await page.getByRole("checkbox").last().check();
    const m = red.marca();
    await pagar.click();
    await page.waitForTimeout(8000);
    await quieto(page, 1000);
    const post = red.buscar(m, "POST", /^\/public\/checkout$/);
    assert(n(post) === 1, `POST /public/checkout ×${n(post)}`);
    checkout = post[0];
    const enPantalla = (await page.locator("main").innerText().catch(() => "")).replace(/\s+/g, " ");
    const propios = await pedidosPrueba(context);
    pedido = propios.find((o) => o.status === "PENDING_PAYMENT") || propios[0] || null;
    const stockDespues = (await detalle(context, `/admin/products/${prod.id}`)).stock;
    let url = null;
    try {
      url = JSON.parse(checkout.respuesta).data?.checkoutUrl || null;
    } catch {
      url = pedido?.payment?.checkoutUrl || null; /* el front ya navegó (bloqueado) y no se pudo leer el cuerpo */
    }
    console.log(`   checkout: ${checkout.status} ${String(checkout.respuesta).slice(0, 300)}`);
    if (pedido) console.log(`   pedido [PRUEBA]: ${pedido.id} ${pedido.orderNumber} ${pedido.status}`);
    return `POST /public/checkout ${checkout.status} body ${checkout.body} → ${String(checkout.respuesta).slice(0, 400)}; URL de pago ${url || "—"} (navegación a Mercado Pago bloqueada: ${mpBloqueado.length ? mpBloqueado[0] : "no hubo"}); pantalla: «${enPantalla.slice(0, 220)}»; pedido propio: ${pedido ? `${pedido.orderNumber} ${pedido.status} (pago ${pedido.payment?.status}, checkoutUrl ${pedido.payment?.checkoutUrl || "—"})` : "ninguno"}; stock ${stockAntes} → ${stockDespues}; localStorage ${otros} claves`;
  });

  await paso("Pedidos · buscar por número y por email, filtrar por estado", red, async () => {
    assert(pedido, "no hay pedido [PRUEBA]");
    await irPanel("pedidos");
    const notas = [];
    const buscar = page.locator("main").getByRole("textbox", { name: /^Buscar/ }).first();
    let m = red.marca();
    await buscar.fill(pedido.orderNumber.slice(-8));
    await page.waitForTimeout(1200);
    await quieto(page, 500);
    let g = red.buscar(m, "GET", /^\/admin\/orders\?.*orderNumber=/);
    let filas = await page.locator("main tbody tr").allInnerTexts();
    assert(g.length && g.at(-1).status === 200 && filas.length === 1 && filas[0].includes(pedido.orderNumber), `por número: ${g.map((r) => r.path)} filas ${filas.length}`);
    notas.push(`número «${pedido.orderNumber.slice(-8)}»: ${g.at(-1).path} → 1 fila`);
    m = red.marca();
    await buscar.fill(COMPRADOR.email);
    await page.waitForTimeout(1200);
    await quieto(page, 500);
    g = red.buscar(m, "GET", /^\/admin\/orders\?.*customerEmail=/);
    filas = await page.locator("main tbody tr").allInnerTexts();
    assert(g.length && g.at(-1).status === 200 && filas.length >= 1 && filas.every((f) => f.includes("[PRUEBA]")), `por email: filas ${filas.length}`);
    notas.push(`email: ${g.at(-1).path} → ${filas.length} fila(s), todas [PRUEBA]`);
    m = red.marca();
    await page.getByLabel("Filtrar por estado").selectOption({ index: 1 });
    await page.waitForTimeout(800);
    await quieto(page, 500);
    g = red.buscar(m, "GET", /^\/admin\/orders\?/);
    notas.push(`filtro «${await page.getByLabel("Filtrar por estado").inputValue()}»: ${g.at(-1)?.path} ${g.at(-1)?.status}`);
    const opciones = await page.getByLabel("Filtrar por estado").locator("option").allInnerTexts();
    await page.getByLabel("Filtrar por estado").selectOption("");
    await quieto(page, 500);
    sinErrores(red, m);
    return `${notas.join("; ")}; opciones del filtro: ${opciones.join(", ")}`;
  });

  await paso("Pedidos · cancelar el pedido [PRUEBA] pendiente desde el panel (stock liberado)", red, async () => {
    assert(pedido, "no hay pedido [PRUEBA]");
    const antes = await detalle(context, `/admin/orders/${pedido.id}`);
    assert(antes.items.every((i) => i.skuSnapshot === SKU), `el pedido tiene otros productos: ${antes.items.map((i) => i.skuSnapshot)}`);
    assert(antes.customerEmail === COMPRADOR.email, "no es un pedido [PRUEBA] propio");
    if (antes.status !== "PENDING_PAYMENT") return `el pedido ya estaba ${antes.status}`;
    const stockAntes = (await detalle(context, `/admin/products/${prod.id}`)).stock;
    await irPanel("pedidos");
    await page.locator("main").getByRole("textbox", { name: /^Buscar/ }).first().fill(pedido.orderNumber);
    await page.waitForTimeout(1200);
    await quieto(page, 500);
    await page.locator("main tbody tr", { hasText: pedido.orderNumber }).getByRole("button", { name: "Ver" }).click();
    await dialog().waitFor();
    await quieto(page, 500);
    const detalleTxt = (await dialog().innerText()).replace(/\s+/g, " ");
    const m = red.marca();
    await dialog().getByRole("button", { name: "Cancelar pedido" }).click();
    await page.getByRole("dialog").filter({ hasText: "¿Cancelar el pedido" }).getByRole("button", { name: "Cancelar pedido", exact: true }).click();
    await toast(`Pedido ${pedido.orderNumber} cancelado.`);
    await quieto(page, 800);
    const post = red.buscar(m, "POST", /^\/admin\/orders\/[^/]+\/cancel$/);
    assert(n(post) === 1 && post[0].status === 200, `POST cancel ${post.map((r) => `${r.status} ${r.respuesta?.slice(0, 200)}`)}`);
    await page.reload({ waitUntil: "load" });
    const despues = await detalle(context, `/admin/orders/${pedido.id}`);
    const stockDespues = (await detalle(context, `/admin/products/${prod.id}`)).stock;
    assert(despues.status === "CANCELLED", `estado ${despues.status}`);
    assert(stockDespues === stockAntes + antes.items[0].quantity, `stock ${stockAntes} → ${stockDespues}`);
    const pub = await publico(browser, `/public/orders/${pedido.id}/status`);
    return `detalle «${detalleTxt.slice(0, 200)}…»; POST /admin/orders/${pedido.id.slice(0, 8)}/cancel ${post[0].status} (Idempotency-Key en el header, body ${post[0].body}); GET: ${despues.status}, pago ${despues.payment?.status}, inventario ${despues.inventoryStatus}; stock ${stockAntes} → ${stockDespues}; público /status ${pub.status} ${JSON.stringify(pub.json?.data)}`;
  });

  await paso("Pedidos · /compra/resultado y /pedido/:id con el pedido [PRUEBA] cancelado (vuelta simulada de Mercado Pago)", red, async () => {
    assert(pedido, "no hay pedido [PRUEBA]");
    const redP = new Red();
    const { context: cp } = await nuevoContexto(browser, { red: redP });
    const p = await cp.newPage();
    const notas = [];
    for (const ruta of [`/compra/resultado?external_reference=${pedido.id}&status=null`, `/pedido/${pedido.id}`]) {
      const m = redP.marca();
      await p.goto(BASE + ruta, { waitUntil: "load" });
      await quieto(p, 2500);
      const txt = (await p.locator("main").innerText()).replace(/\s+/g, " ");
      notas.push(`${ruta.replace(pedido.id, pedido.id.slice(0, 8))}: ${redP.resumen(m).filter((x) => /orders/.test(x)).join(", ")} → «${txt.slice(0, 220)}»`);
    }
    const err = redP.desde(0).filter((r) => r.status >= 400);
    await cp.close();
    assert(!err.length, `errores: ${err.map((r) => `${r.path} ${r.status}`)}`);
    return notas.join(" | ");
  });

  await paso("Tienda · sacar de la venta el producto [PRUEBA] (isActive:false)", red, async () => {
    if (!(await detalle(context, `/admin/products/${prod.id}`)).isActive) return "ya estaba fuera de la venta";
    await irPanel("tienda");
    await buscarEnListado(SKU);
    const m = red.marca();
    await page.locator("main").getByRole("button", { name: /^Sacar de la venta / }).first().click();
    await page.getByRole("dialog").last().getByRole("button", { name: "Sacar de la venta" }).click();
    await toast("Producto sacado de la venta.");
    await quieto(page, 800);
    const escritos = red.desde(m).filter((r) => r.metodo !== "GET");
    await page.reload({ waitUntil: "load" });
    const g = await detalle(context, `/admin/products/${prod.id}`);
    const pub = await publico(browser, "/public/products?locale=es");
    assert(g.isActive === false, `isActive ${g.isActive}`);
    assert(!pub.json.data.some((p) => p.id === prod.id), "sigue en /public/products");
    return `${escritos.map((r) => `${r.metodo} ${corto(r.path)} ${r.status} ${r.body}`).join("; ")}; GET isActive ${g.isActive}, stock ${g.stock}; fuera de /public/products`;
  });
  await context.close();
};

/** Textos de envío (sin escribir nada): ficha, carrito (con CHECKOUT-PRUEBA-LOCAL, solo en el navegador) y Pedidos. */
bloques.textosEnvio = async (browser) => {
  const red = new Red();
  const context = await contextoAdmin(browser, red);
  page = await context.newPage();
  await paso("Tienda · textos de envío sin Andreani (ficha, carrito, Pedidos)", red, async (m) => {
    const real = (await lista(context, "/admin/products")).find((p) => p.sku === "CHECKOUT-PRUEBA-LOCAL");
    await page.goto(`${BASE}/tienda/${real.id}`, { waitUntil: "load" });
    await quieto(page, 1500);
    const ficha = (await page.locator("main").innerText()).replace(/\s+/g, " ");
    await page.getByRole("button", { name: "Agregar al carrito" }).click();
    await page.goto(`${BASE}/carrito`, { waitUntil: "load" });
    await quieto(page, 1500);
    const carrito = (await page.getByLabel("Resumen del carrito").innerText()).replace(/\s+/g, " ");
    await page.evaluate(() => localStorage.clear());
    await irPanel("pedidos");
    const sub = (await page.locator("main header, main").first().innerText()).split("\n").slice(0, 3).join(" ");
    const escritos = red.desde(m).filter((r) => r.metodo !== "GET");
    assert(!escritos.length, `hubo escrituras: ${escritos.map((r) => r.path)}`);
    assert(![ficha, carrito, sub].some((t) => /Andreani|se calculan en el checkout/.test(t)), `ficha «${ficha.slice(-200)}» carrito «${carrito}» pedidos «${sub}»`);
    return `ficha: «…${ficha.match(/Descripción.{0,120}/)?.[0]}»; carrito: «${carrito}»; Pedidos: «${sub}»; sin escrituras`;
  });
  await context.close();
};

/* ---------- Comunidad (solo lectura) ---------- */
bloques.comunidad = async (browser) => {
  const red = new Red();
  const context = await contextoAdmin(browser, red);
  /* Red de seguridad: en este bloque NINGUNA escritura sale del navegador. */
  const bloqueadas = [];
  await context.route(/\/api\/v\d+\//, (route) => {
    if (route.request().method() !== "GET") {
      bloqueadas.push(`${route.request().method()} ${route.request().url()}`);
      return route.abort("blockedbyclient").catch(() => {});
    }
    return route.fallback().catch(() => {});
  });
  page = await context.newPage();
  const pestañas = [
    { tab: "Cola de moderación", abrir: "Revisar" },
    { tab: "Denuncias", abrir: null },
    { tab: "Usuarios", abrir: "Ver" },
    { tab: "Palabras bloqueadas", abrir: null },
  ];
  await irPanel("comunidad");
  for (const { tab, abrir } of pestañas) {
    await paso(`Comunidad · ${tab} (solo lectura: carga, filtros, detalle)`, red, async (m) => {
      const t = page.getByRole("tab", { name: new RegExp(`^${tab}`) });
      if (!(await t.count())) return "pestaña escondida (capacidad apagada)";
      await t.click();
      await quieto(page, 800);
      const notas = [];
      const panel = page.getByRole("tabpanel").first();
      const texto0 = (await panel.innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 160);
      notas.push(`carga: ${red.resumen(m).filter((x) => /community/.test(x)).join(", ") || "sin pedidos"} «${texto0}»`);
      for (const sel of await panel.locator("select").all()) {
        const etiqueta = await sel.getAttribute("aria-label");
        const original = await sel.inputValue();
        const valores = await sel.locator("option").evaluateAll((os) => os.map((o) => o.value));
        for (const v of valores) {
          if (v === original) continue;
          const mf = red.marca();
          await sel.selectOption(v);
          await quieto(page, 600);
          const filas = await panel.locator("tbody tr").count();
          notas.push(`${etiqueta}=${v || "(todos)"}: ${red.resumen(mf).filter((x) => /community/.test(x)).join(", ") || "sin pedido"} · ${filas} filas`);
        }
        await sel.selectOption(original);
        await quieto(page, 500);
      }
      if (abrir) {
        const boton = panel.getByRole("button", { name: abrir, exact: true }).first();
        if (await boton.count()) {
          const md = red.marca();
          await boton.click();
          await quieto(page, 1000);
          const det = (await page.getByRole("dialog").last().innerText().catch(() => "")).replace(/\s+/g, " ");
          notas.push(`detalle: ${red.resumen(md).filter((x) => /community/.test(x)).join(", ")} «${det.slice(0, 120)}…»`);
          await page.getByRole("dialog").last().getByRole("button", { name: "Cerrar", exact: true }).click().catch(() => page.keyboard.press("Escape"));
          await quieto(page, 400);
        } else notas.push("sin filas para abrir");
      } else if (tab === "Denuncias") {
        const grupos = await panel.locator("article, li").count();
        notas.push(`${grupos} grupos de denuncias en pantalla (no se abre ni se resuelve nada)`);
      }
      sinErrores(red, m);
      assert(!bloqueadas.length, `se intentaron escrituras: ${bloqueadas.join(", ")}`);
      return notas.join("; ");
    });
  }
  await context.close();
};

/* ---------- Comunidad en simulación (sin preview) ----------
 * Build aparte: MSYS_NO_PATHCONV=1 VITE_API_URL=/api/v1 VITE_COMMUNITY_MOCKS=true npm run build -- --outDir dist-comunidad
 * Backend falso: node scripts/e2e/backend-falso.mjs (8787). Server: API_PROXY_TARGET=http://localhost:8787
 *   node node_modules/vite/bin/vite.js preview --outDir dist-comunidad --port 4174. Correr con BASE_URL=http://localhost:4174.
 * La comunidad vive en el localStorage del navegador; el panel entra con el login del backend falso.
 */
const PUB_A = "[PRUEBA] Publicación simulada A";
const PUB_B = "[PRUEBA] Publicación simulada B";
async function entrarComoNuevo() {
  await page.goto(`${BASE}/comunidad`, { waitUntil: "load" });
  await quieto(page, 800);
  await page.getByRole("button", { name: /simulación/i }).last().click();
  const panel = page.locator("#panel-simulacion");
  await panel.waitFor();
  const tab = panel.getByRole("tab", { name: "Comunidad" });
  if (await tab.count()) await tab.click();
  const fila = panel.locator("li", { hasText: "nueva: publica con revisión" }).first();
  const nombre = (await fila.locator("strong").innerText()).trim();
  await fila.getByRole("button", { name: /Entrar|Activa/ }).click();
  await panel.getByRole("status").waitFor({ timeout: 10000 }).catch(() => {});
  await page.getByRole("button", { name: /simulación/i }).last().click().catch(() => {});
  return nombre;
}
async function publicar(titulo) {
  await page.goto(`${BASE}/comunidad/publicar`, { waitUntil: "load" });
  await quieto(page, 800);
  const deCero = page.getByRole("button", { name: "Empezar de cero" });
  if (await deCero.count()) await deCero.click();
  await page.locator("#title").fill(titulo);
  await page.locator("#body").fill("[PRUEBA] Relato de prueba de la auditoría, en simulación: no es una publicación real.");
  for (const c of await page.locator("form input[type=checkbox]").all()) if (!(await c.isChecked())) await c.check();
  await page.getByRole("button", { name: /^(Enviar a revisión|Publicar)$/ }).click();
  await page.getByRole("link", { name: "Ver cómo quedó" }).waitFor({ timeout: 15000 });
  return (await page.locator("main").innerText()).replace(/\s+/g, " ").slice(0, 160);
}

bloques.simulacion = async (browser) => {
  assert(!/4173/.test(BASE), "la simulación va con BASE_URL=http://localhost:4174 (build dist-comunidad + backend falso)");
  const red = new Red();
  const { context } = await nuevoContexto(browser, { red });
  page = await context.newPage();
  let usuario = "";
  let denunciado = "";

  await paso("Simulación · usuario de comunidad: entrar, publicar 2 [PRUEBA] (a revisión)", red, async () => {
    usuario = await entrarComoNuevo();
    const a = await publicar(PUB_A);
    const b = await publicar(PUB_B);
    return `entró como «${usuario}» (publica con revisión); A: «${a}»; B enviada`;
  });

  await paso("Simulación · comentar, me gusta y denunciar una publicación publicada", red, async () => {
    await page.goto(`${BASE}/comunidad`, { waitUntil: "load" });
    await quieto(page, 1000);
    const enlace = page.locator('main a[href^="/comunidad/p/"]').first();
    const href = await enlace.getAttribute("href");
    await page.goto(BASE + href, { waitUntil: "load" });
    await quieto(page, 1000);
    denunciado = (await page.locator("main h1").first().innerText()).trim();
    const like = page.locator("main button[aria-pressed]").first();
    const antes = `${await like.getAttribute("aria-label")} pressed=${await like.getAttribute("aria-pressed")}`;
    const pressedAntes = (await like.getAttribute("aria-pressed")) === "true";
    await like.click();
    await page.waitForFunction((v) => document.querySelector("main button[aria-pressed]")?.getAttribute("aria-pressed") === String(v), !pressedAntes, { timeout: 10000 });
    const despues = `${await like.getAttribute("aria-label")} pressed=${await like.getAttribute("aria-pressed")}`;
    if (!(await page.locator("#comentarios textarea").count())) await page.locator("#comentarios").getByRole("button", { name: "Comentar" }).first().click();
    const caja = page.locator("#comentarios textarea").first();
    await caja.fill("[PRUEBA] Comentario simulado de la auditoría.");
    await page.locator("#comentarios").getByRole("button", { name: "Comentar" }).first().click();
    await page.locator("#comentarios").getByText("[PRUEBA] Comentario simulado").first().waitFor({ timeout: 10000 });
    await page.getByRole("button", { name: "Denunciar" }).first().click();
    const d = page.getByRole("dialog").last();
    await d.waitFor();
    await d.getByRole("radio").first().check();
    const det = d.locator("#denuncia-detalle");
    if (await det.count()) await det.fill("[PRUEBA] denuncia simulada");
    await d.getByRole("button", { name: "Enviar denuncia" }).click();
    await d.getByRole("status").waitFor({ timeout: 10000 });
    const aviso = (await d.getByRole("status").innerText()).replace(/\s+/g, " ");
    await d.getByRole("button").first().click().catch(() => {});
    await page.reload({ waitUntil: "load" });
    await quieto(page, 800);
    const sigueLike = (await page.locator("main button[aria-pressed]").first().getAttribute("aria-pressed")) === String(!pressedAntes);
    const sigueComent = await page.locator("#comentarios").getByText("[PRUEBA] Comentario simulado").count();
    assert(sigueLike && sigueComent, `al recargar: like ${sigueLike}, comentario ${sigueComent}`);
    return `${href}: «${antes}» → «${despues}»; comentario publicado; denuncia: «${aviso.slice(0, 120)}»; al recargar siguen el me gusta y el comentario`;
  });

  await paso("Simulación · panel: entrar con el backend falso y abrir Comunidad", red, async () => {
    const r = await context.request.post(`${BASE}/api/v1/auth/login`, { data: { email: "admin@prueba.com", password: "x" } });
    assert(r.status() === 200, `login falso ${r.status()}`);
    await irPanel("comunidad");
    const txt = (await page.locator("main").innerText()).replace(/\s+/g, " ");
    assert(/simulación/i.test(txt) || txt.includes("Cola de moderación"), `panel: ${txt.slice(0, 200)}`);
    return `POST /auth/login (backend falso) 200 → /admin/comunidad: «${txt.slice(0, 200)}»`;
  });

  async function revisar(titulo) {
    await page.getByRole("tab", { name: /^Cola de moderación/ }).click();
    await quieto(page, 600);
    await page.locator("main tr", { hasText: titulo }).getByRole("button", { name: "Revisar" }).click();
    await page.getByRole("dialog").last().waitFor();
    await quieto(page, 500);
  }
  await paso("Simulación · panel: aprobar A y rechazar B (con motivo)", red, async () => {
    await revisar(PUB_A);
    await page.getByRole("dialog").last().getByRole("button", { name: "Aprobar y publicar" }).click();
    await toast("Publicación aprobada.");
    await quieto(page, 600);
    await revisar(PUB_B);
    await page.getByRole("dialog").last().getByRole("button", { name: "Rechazar", exact: true }).click();
    const nota = page.getByRole("dialog").filter({ hasText: "Rechazar publicación" });
    await nota.locator("textarea").fill("[PRUEBA] motivo de rechazo simulado");
    await nota.getByRole("button", { name: "Rechazar", exact: true }).click();
    await toast("Publicación rechazada. Le avisamos al autor.");
    await quieto(page, 600);
    const cola = (await page.getByRole("tabpanel").first().innerText()).replace(/\s+/g, " ");
    assert(!cola.includes(PUB_A) && !cola.includes(PUB_B), `siguen en la cola: ${cola.slice(0, 200)}`);
    /* en el sitio: A publicada, B no */
    await page.goto(`${BASE}/comunidad`, { waitUntil: "load" });
    await quieto(page, 1000);
    const sitio = await page.locator("main").innerText();
    assert(sitio.includes(PUB_A) && !sitio.includes(PUB_B), "en /comunidad: A no está o B sí");
    return "A aprobada (sale de la cola y aparece en /comunidad); B rechazada con motivo (no aparece)";
  });

  await paso("Simulación · panel: resolver la denuncia", red, async () => {
    await irPanel("comunidad");
    await page.getByRole("tab", { name: /^Denuncias/ }).click();
    await quieto(page, 800);
    const panel = page.getByRole("tabpanel").first();
    const tarjeta = panel.locator("div").filter({ hasText: denunciado }).filter({ has: page.getByRole("button", { name: "Descartar" }) }).last();
    assert(await tarjeta.count(), `no está la denuncia de «${denunciado}»`);
    await tarjeta.locator("summary").first().click().catch(() => {});
    const conNota = (await tarjeta.innerText()).includes("[PRUEBA] denuncia simulada");
    await tarjeta.getByRole("button", { name: "Descartar" }).click();
    const conf = page.getByRole("dialog");
    if (await conf.count()) await conf.last().getByRole("button").filter({ hasText: /Descartar|Confirmar/ }).last().click().catch(() => {});
    await quieto(page, 1000);
    const abiertas = (await panel.innerText()).replace(/\s+/g, " ");
    assert(!abiertas.includes(denunciado), "sigue entre las abiertas");
    await panel.getByLabel("Estado").selectOption("DISMISSED");
    await quieto(page, 800);
    const desc = (await panel.innerText()).replace(/\s+/g, " ");
    assert(desc.includes(denunciado), "no aparece en Descartadas");
    return `denuncia de «${denunciado}» (con el detalle [PRUEBA]: ${conNota}) → Descartar → sale de Abiertas y aparece en Descartadas`;
  });

  await paso("Simulación · panel: suspender y reactivar al usuario simulado", red, async () => {
    await irPanel("comunidad");
    await page.getByRole("tab", { name: /^Usuarios/ }).click();
    await quieto(page, 800);
    const panel = page.getByRole("tabpanel").first();
    await panel.locator("tr", { hasText: usuario }).first().getByRole("button", { name: "Ver" }).click();
    const det = page.getByRole("dialog").last();
    await det.waitFor();
    await det.getByRole("button", { name: "Suspender", exact: true }).click();
    const conf = page.getByRole("dialog").filter({ hasText: "Suspender a @" });
    await conf.waitFor();
    const nota = conf.locator("textarea");
    if (await nota.count()) await nota.fill("[PRUEBA] suspensión simulada");
    await conf.getByRole("button", { name: "Suspender", exact: true }).click();
    await page.getByRole("dialog").last().getByRole("button", { name: "Reactivar" }).waitFor({ timeout: 10000 });
    const suspendido = (await panel.locator("tr", { hasText: usuario }).first().innerText()).replace(/\s+/g, " ");
    await page.getByRole("dialog").last().getByRole("button", { name: "Reactivar" }).click();
    await page.getByRole("dialog").filter({ hasText: "Reactivar cuenta" }).getByRole("button", { name: "Reactivar" }).click();
    await toast("Cuenta reactivada.");
    await quieto(page, 600);
    const activo = (await panel.locator("tr", { hasText: usuario }).first().innerText()).replace(/\s+/g, " ");
    return `suspendido: «${suspendido}»; reactivado: «${activo}»`;
  });

  const aPreview = red.desde(0).filter((r) => /api-preview/.test(r.url || ""));
  console.log(`   pedidos /api en la simulación: ${red.desde(0).length} (todos al backend falso por el proxy de 4174)`);
  assert(!aPreview.length, "hubo pedidos a preview");
  await context.close();
};

/* ---------- Limpieza final ----------
 * Todo por API con la sesión del admin y SOLO sobre lo que tiene [PRUEBA] en el nombre/título o es un pedido
 * [PRUEBA] propio (email prueba+auditoria@example.com). Contenido → ARCHIVED (DELETE = archivar); cronologías
 * [PRUEBA] → DELETE /permanent; fotos [PRUEBA] → se desvinculan de lo [PRUEBA] archivado y se borran; novedad →
 * borrador sin fotos; producto → isActive:false; pedidos → cancelados. Al final, tabla por GET.
 */
const nombre = (x) => es(x).name || es(x).displayName || es(x).title || x.name || x.title || "";
bloques.limpieza = async (browser) => {
  const red = new Red();
  const context = await contextoAdmin(browser, red);
  const hechos = [];
  const hacer = async (desc, metodo, path, body) => {
    const r = await api(context, metodo, path, body);
    hechos.push(`${desc}: ${metodo} ${corto(path)} ${r.status}${r.status >= 400 ? ` ${JSON.stringify(r.json?.error || r.json).slice(0, 160)}` : ""}`);
    return r;
  };

  /* LIMPIEZA_SECO=1: solo la tabla (para ver qué se va a tocar antes de tocarlo). */
  if (!process.env.LIMPIEZA_SECO) await paso("Limpieza · contenido [PRUEBA]: desvincular fotos y archivar", red, async () => {
    /* Fiestas: quitar todas las fotos (son de lo [PRUEBA] archivado) y archivar */
    for (const c of await lista(context, "/admin/celebrations")) {
      if (!esPrueba(nombre(c))) continue;
      const d = await detalle(context, `/admin/celebrations/${c.id}`);
      if (d.status !== "ARCHIVED") await hacer(`fiesta ${nombre(c)} → archivar`, "DELETE", `/admin/celebrations/${c.id}`);
      for (const img of d.images || []) await hacer(`fiesta ${nombre(c)} → quitar foto ${String(img.mediaId || img.media?.id).slice(0, 8)}`, "DELETE", `/admin/celebrations/${c.id}/images/${img.id}`);
    }
    /* Personas: sin fotos y archivadas */
    for (const pr of await lista(context, "/admin/people")) {
      if (!esPrueba(nombre(pr))) continue;
      const d = await detalle(context, `/admin/people/${pr.id}`);
      if ((d.images || []).length) await hacer(`persona ${nombre(pr)} → sin fotos`, "PATCH", `/admin/people/${pr.id}`, { images: [] });
      if (d.status !== "ARCHIVED") await hacer(`persona ${nombre(pr)} → archivar`, "DELETE", `/admin/people/${pr.id}`);
    }
    /* Cronologías [PRUEBA]: borrado definitivo propio (se van sus hitos y las fotos de los hitos) */
    for (const t of await lista(context, "/admin/timelines")) {
      if (!esPrueba(nombre(t))) continue;
      await hacer(`cronología ${nombre(t)} → borrado definitivo`, "DELETE", `/admin/timelines/${t.id}/permanent`);
    }
    /* Videos */
    for (const v of await lista(context, "/admin/videos")) {
      if (esPrueba(nombre(v)) && v.status !== "ARCHIVED") await hacer(`video ${nombre(v)} → archivar`, "DELETE", `/admin/videos/${v.id}`);
    }
    /* Libros: sin tapa/contratapa y archivados */
    for (const b of await lista(context, "/admin/books")) {
      if (!esPrueba(nombre(b))) continue;
      if ((b.images || []).length) await hacer(`libro ${nombre(b)} → sin fotos`, "PATCH", `/admin/books/${b.id}`, { images: [] });
      if (b.status !== "ARCHIVED") await hacer(`libro ${nombre(b)} → archivar`, "DELETE", `/admin/books/${b.id}`);
    }
    /* Novedades [PRUEBA]: borrador y sin fotos (no hay DELETE) */
    const libro = await libroNovedades(context);
    for (const nv of await lista(context, `/admin/books/${libro}/news`)) {
      if (!esPrueba(nv.title)) continue;
      await hacer(`novedad ${nv.title} → borrador sin fotos`, "PATCH", `/admin/books/${libro}/news/${nv.id}`, { status: "DRAFT", gallery: { mediaIds: [] } });
    }
    /* Productos [PRUEBA]: fuera de la venta */
    for (const pr of await lista(context, "/admin/products")) {
      if ((esPrueba(pr.sku) || /PRUEBA/.test(pr.sku)) && pr.sku !== "CHECKOUT-PRUEBA-LOCAL" && pr.isActive) await hacer(`producto ${pr.sku} → isActive:false`, "PATCH", `/admin/products/${pr.id}`, { isActive: false });
    }
    /* Pedidos [PRUEBA] propios pendientes: cancelar */
    for (const o of await pedidosPrueba(context)) {
      if (o.status === "PENDING_PAYMENT" && o.items.every((i) => i.skuSnapshot === SKU)) {
        const r = await context.request.fetch(`${BASE}/api/v1/admin/orders/${o.id}/cancel`, { method: "POST", data: {}, headers: { "Idempotency-Key": crypto.randomUUID() } });
        hechos.push(`pedido ${o.orderNumber} → cancelar: POST ${r.status()}`);
      }
    }
    const fallas = hechos.filter((h) => / [45]\d\d/.test(h));
    console.log(hechos.map((h) => `   · ${h}`).join("\n"));
    assert(!fallas.length, `fallaron: ${fallas.join(" | ")}`);
    return hechos.join("; ");
  });

  if (!process.env.LIMPIEZA_SECO) await paso("Limpieza · borrar las fotos [PRUEBA] que ya no están en uso", red, async () => {
    const notas = [];
    for (const m of await lista(context, "/admin/media")) {
      const t = es(m).title || m.title;
      if (!esPrueba(t)) continue;
      const r = await api(context, "DELETE", `/admin/media/${m.id}`);
      notas.push(`${t} (${m.id.slice(0, 8)}): DELETE ${r.status}${r.status >= 400 ? ` ${r.json?.error?.code}` : ""}`);
    }
    console.log(notas.map((x) => `   · ${x}`).join("\n"));
    return notas.join("; ");
  });

  await paso("Limpieza · tabla final de lo [PRUEBA] que queda en preview (GET)", red, async () => {
    const filas = [];
    for (const c of await lista(context, "/admin/celebrations")) if (esPrueba(nombre(c))) filas.push(["Fiesta", c.id, nombre(c), `${c.status}, ${(await detalle(context, `/admin/celebrations/${c.id}`)).images?.length ?? "?"} fotos`]);
    for (const p of await lista(context, "/admin/people")) if (esPrueba(nombre(p))) filas.push(["Persona", p.id, nombre(p), `${p.status}, ${(await detalle(context, `/admin/people/${p.id}`)).images?.length ?? "?"} fotos`]);
    for (const t of await lista(context, "/admin/timelines")) if (esPrueba(nombre(t))) filas.push(["Cronología", t.id, nombre(t), t.status]);
    for (const v of await lista(context, "/admin/videos")) if (esPrueba(nombre(v))) filas.push(["Video", v.id, nombre(v), v.status]);
    for (const b of await lista(context, "/admin/books")) if (esPrueba(nombre(b))) filas.push(["Libro", b.id, nombre(b), `${b.status}, ${(b.images || []).length} fotos`]);
    const libro = await libroNovedades(context);
    for (const nv of await lista(context, `/admin/books/${libro}/news`)) if (esPrueba(nv.title)) filas.push(["Novedad", nv.id, nv.title, `${nv.status}, ${(await detalle(context, `/admin/books/${libro}/news/${nv.id}`)).images.length} fotos`]);
    for (const m of await lista(context, "/admin/media")) if (esPrueba(es(m).title || m.title)) filas.push(["Media", m.id, es(m).title || m.title, "sigue (no se pudo borrar)"]);
    for (const pr of await lista(context, "/admin/products")) if (/PRUEBA/.test(pr.sku) && pr.sku !== "CHECKOUT-PRUEBA-LOCAL") filas.push(["Producto", pr.id, pr.sku, `isActive ${pr.isActive}, stock ${pr.stock}`]);
    for (const o of await pedidosPrueba(context)) filas.push(["Pedido", o.id, o.orderNumber, `${o.status}, pago ${o.payment?.status}, inventario ${o.inventoryStatus}`]);
    const t = filas.map((f) => `| ${f[0]} | \`${f[1]}\` | ${f[2]} | ${f[3]} |`).join("\n");
    console.log(t);
    return t;
  });
  await context.close();
};

/* ===================== main ===================== */
const total = await verificarPreview();
console.log(`preview OK (${total} provincias) · ${BASE} · bloque ${BLOQUE}`);
if (BLOQUE !== "simulacion" && !existsSync(SESION)) {
  console.error("No hay sesión guardada: corré primero `node scripts/preview/etapa1.mjs login`");
  process.exit(2);
}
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
