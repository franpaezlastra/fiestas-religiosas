/**
 * Etapa 1 de la prueba contra PREVIEW: pasos de la §7 de docs/revision/INFORME-AUDITORIA.md,
 * sesión (E) y sitio público (F). Usa arnes.mjs (guard de producción, registro redactado).
 *
 * Uso (con el preview levantado, ver arnes.mjs):
 *   SESION_PATH=<fuera del repo> node scripts/preview/etapa1.mjs <bloque> [salida.json]
 * Bloques:
 *   login       paso 1: /ingresar → /users/auth/login 401 → /auth/login 200 → /admin. Guarda la sesión.
 *   lectura     pasos 2, 3, 4, 5, 14, 15 (no escriben).
 *   fiesta      pasos 6, 7, 8 (crea "[PRUEBA] Fiesta auditoría").
 *   archivar    paso 12 (archivar, Deshacer, archivar de nuevo).
 *   personas    paso 9 (reversible).   videos  paso 10 (reversible).
 *   libros      paso 11 (reversible).  tienda  paso 13 (guarda sin cambios).
 *   sesion      E: logout + sesión vencida (usa 1 login).
 *   publico     F: cada ruta pública sin 4xx/5xx ni GET repetidos.
 * La sesión se reusa desde SESION_PATH: solo `login` y `sesion` hacen login.
 * Salida: JSON con { bloque, pasos: [{ paso, ok, nota, red, consola }] } (redactado).
 */
import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import {
  BASE, SESION, abrirNavegador, nuevoContexto, verificarPreview, ingresarPorUI, guardarSesion,
  quieto, api, spa, chequearGuard, estado, Red,
} from "./arnes.mjs";

const BLOQUE = process.argv[2] || "lectura";
const SALIDA = process.argv[3] || "";
const resultados = [];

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
  } catch (err) {
    resultados.push({ paso: nombre, ok: false, nota: err.message.split("\n")[0], red: red.desde(m), consola: red.consola.slice(mc) });
    console.log(`❌ ${nombre} — ${err.message.split("\n")[0]}`);
    console.log("   red:", red.resumen(m).join(" | "));
    if (page && process.env.CAPTURAS) {
      await page.screenshot({ path: `${process.env.CAPTURAS}/falla-${nombre.replace(/\W+/g, "-")}.png` }).catch(() => {});
    }
  }
}

const n = (arr) => arr.length;
const dialog = () => page.getByRole("dialog").last();
async function menu(label) {
  await page.getByRole("navigation", { name: "Secciones del panel" }).first().getByRole("link", { name: new RegExp(`${label}$`) }).click();
}
async function irPanel(ruta) {
  await page.goto(`${BASE}/admin${ruta ? "/" + ruta : ""}`, { waitUntil: "load" });
  await quieto(page);
  assert(!page.url().includes("/ingresar"), "sin sesión: el panel mandó a /ingresar");
}

/* ===================== bloques ===================== */
const bloques = {};

bloques.login = async (browser) => {
  const red = new Red();
  const { context } = await nuevoContexto(browser, { red });
  page = await context.newPage();
  await paso("1 · ingreso único con admin", red, async (m) => {
    await page.goto(`${BASE}/ingresar`, { waitUntil: "networkidle" });
    const antes = red.marca();
    await ingresarPorUI(page);
    await guardarSesion(context);
    await quieto(page, 1500);
    assert(new URL(page.url()).pathname.startsWith("/admin"), `quedó en ${page.url()}`);
    const u = red.buscar(antes, "POST", /^\/users\/auth\/login$/);
    const a = red.buscar(antes, "POST", /^\/auth\/login$/);
    assert(n(u) === 1 && u[0].status === 401, `POST /users/auth/login: ${u.map((x) => x.status)}`);
    assert(n(a) === 1 && a[0].status === 200, `POST /auth/login: ${a.map((x) => x.status)}`);
    /* El /users/auth/me de la carga de /ingresar es del sitio público (Layout), antes del login */
    const me = red.buscar(antes, "GET", /^\/auth\/me$/);
    const ume = red.buscar(antes, "GET", /^\/users\/auth\/me$/);
    const rep = red.repetidos(antes);
    assert(n(ume) === 0, `hubo ${n(ume)} GET /users/auth/me después del login`);
    assert(n(me) <= 1, `hubo ${n(me)} GET /auth/me`);
    assert(!rep.length, `GET repetidos: ${rep}`);
    return `users/auth/login 401 → auth/login 200 → ${new URL(page.url()).pathname}; después del login GET /auth/me ×${n(me)}, /users/auth/me ×0, sin repetidos (${red.desde(antes).length} pedidos)`;
  });
  await context.close();
};

bloques.lectura = async (browser) => {
  const red = new Red();
  const { context } = await nuevoContexto(browser, { sesion: true, red });
  page = await context.newPage();

  await paso("2 · Inicio → Fiestas → Inicio sin repetir", red, async (m) => {
    await irPanel("");
    const carga = red.resumen(m);
    const repCarga = red.repetidos(m);
    const m2 = red.marca();
    await menu("Fiestas");
    await quieto(page);
    const m3 = red.marca();
    await menu("Inicio");
    await quieto(page);
    /* Por diseño (PEDIDOS-REPETIDOS.md P5) el conteo de pedidos pagados se pide en cada visita:
       no es un listado. Los listados no tienen que repetirse dentro del minuto. */
    const vuelta = red.desde(m3).filter((r) => r.metodo === "GET");
    const listados = vuelta.filter((r) => !/^\/admin\/orders\?page=1&pageSize=1&status=/.test(r.path));
    assert(!repCarga.length, `repetidos en la carga: ${repCarga}`);
    assert(listados.length === 0, `al volver a Inicio se pidió: ${listados.map((r) => r.path).join(", ")}`);
    return `carga: ${carga.length} pedidos, sin repetidos; Fiestas: ${red.resumen(m2).slice(0, m3 - m2).join(", ") || "nada (ya en Redux)"}; vuelta a Inicio: ${vuelta.map((r) => r.path).join(", ") || "nada"} (conteo, por diseño)`;
  });

  await paso("3 · Redes", red, async (m) => {
    await irPanel("redes");
    const sl = red.buscar(m, "GET", /^\/public\/social-links/);
    const adm = red.buscar(m, null, /^\/admin\/social-links/);
    const err = red.desde(m).filter((r) => r.status >= 400);
    assert(n(sl) === 1, `GET /public/social-links ×${n(sl)}`);
    assert(n(adm) === 0, `pidió ${adm.map((r) => r.path)}`);
    assert(!err.length, `errores: ${err.map((r) => `${r.path} ${r.status}`)}`);
    return red.resumen(m).join(", ");
  });

  await paso("4 · Imágenes", red, async (m) => {
    await irPanel("media");
    const med = red.buscar(m, "GET", /^\/admin\/media/);
    assert(n(med) === 1, `GET /admin/media ×${n(med)}: ${med.map((r) => r.path)}`);
    const rotas = await page.evaluate(() => [...document.images].filter((i) => i.complete && i.naturalWidth === 0).length);
    return `${red.resumen(m).join(", ")}; imágenes rotas en pantalla: ${rotas}`;
  });

  await paso("5 · menú sin Conferencias, /conferencias → /novedades, /public/products una vez", red, async (m) => {
    await page.goto(`${BASE}/`, { waitUntil: "load" });
    await quieto(page);
    const enMenu = await page.locator("header, nav").getByRole("link", { name: /Conferencias/i }).count();
    assert(enMenu === 0, `hay ${enMenu} enlaces "Conferencias" en el menú`);
    const m2 = red.marca();
    await spa(page, "/conferencias");
    await quieto(page);
    assert(new URL(page.url()).pathname === "/novedades", `/conferencias quedó en ${page.url()}`);
    assert(!red.buscar(m2, null, /conferences/).length, "pidió /public/conferences");
    const m3 = red.marca();
    await spa(page, "/tienda");
    await quieto(page);
    const prod = await page.locator('main a[href^="/tienda/"]').first().getAttribute("href");
    assert(prod, "no hay productos en /tienda");
    await page.locator(`main a[href="${prod}"]`).first().click();
    await quieto(page);
    await spa(page, "/tienda");
    await quieto(page);
    const lista = red.buscar(m3, "GET", /^\/public\/products(\?|$)/);
    assert(n(lista) === 1, `/public/products ×${n(lista)}`);
    return `menú sin Conferencias; /conferencias → /novedades sin /conferences; tienda→${prod}→tienda: ${red.resumen(m3).join(", ")}`;
  });

  await paso("14 · Pedidos: filtro Pago rechazado", red, async (m) => {
    await irPanel("pedidos");
    const textos = await page.locator("main").innerText();
    for (const prohibido of ["En preparación", "Enviado", "Entregado"]) {
      assert(!textos.includes(prohibido), `aparece "${prohibido}" en Pedidos`);
    }
    const m2 = red.marca();
    const filtro = page.locator("main").getByRole("button", { name: /Pago rechazado/ }).first();
    if (await filtro.count()) await filtro.click();
    else await page.locator("main select").first().selectOption({ label: "Pago rechazado" });
    await quieto(page);
    const g = red.buscar(m2, "GET", /^\/admin\/orders\?.*paymentStatus=REJECTED/);
    assert(n(g) >= 1, `no hubo GET con paymentStatus=REJECTED: ${red.resumen(m2)}`);
    assert(g.every((r) => r.status === 200), `status ${g.map((r) => r.status)}`);
    return `carga: ${red.resumen(m, m2).slice(0, m2 - m).join(", ")}; filtro: ${red.resumen(m2).join(", ")}`;
  });

  await paso("15 · Comunidad: pestañas y Denuncias", red, async (m) => {
    await irPanel("comunidad");
    const tabs = page.getByRole("tab");
    const nt = await tabs.count();
    const etiquetas = [];
    const mt = red.marca();
    let denuncias = null;
    for (let i = 0; i < nt; i += 1) {
      const et = (await tabs.nth(i).innerText()).trim().split("\n")[0];
      etiquetas.push(et);
      const mi = red.marca();
      await tabs.nth(i).click();
      await quieto(page, 500);
      if (/Denuncias/.test(et)) denuncias = red.desde(mi);
    }
    await tabs.nth(0).click();
    await quieto(page, 500);
    const stats = red.buscar(m, "GET", /^\/admin\/community\/posts\?page=1&pageSize=1$/);
    const rep = red.buscar(m, "GET", /^\/admin\/community\/reports/);
    const err = red.desde(m).filter((r) => r.status >= 400);
    assert(n(stats) <= 1, `estadísticas pedidas ${n(stats)} veces`);
    assert(red.buscar(mt, "GET", /^\/admin\/community\/posts\?page=1&pageSize=1$/).length === 0, "las estadísticas se piden en cada clic");
    assert(denuncias, "no hay pestaña Denuncias");
    const repDen = denuncias.filter((r) => /^\/admin\/community\/reports/.test(r.path));
    assert(n(repDen) === 1, `la pestaña Denuncias hizo ${n(repDen)} GET /admin/community/reports`);
    assert(!err.length, `errores: ${err.map((r) => `${r.metodo} ${r.path} ${r.status}`)}`);
    return `pestañas: ${etiquetas.join(" / ")}; estadísticas 1 vez al entrar; Denuncias: ${denuncias.map((r) => r.path).join(", ")}; total reports en la visita ×${n(rep)} (1 estadísticas + 1 pestaña)`;
  });

  await context.close();
};

/* ---------- Fiesta [PRUEBA] ---------- */
export const NOMBRE_FIESTA = "[PRUEBA] Fiesta auditoría";
const esNombre = (c, nombre) => (c.translations || []).some((t) => t.locale === "es" && t.name === nombre);
async function buscarFiesta(context) {
  const r = await api(context, "GET", "/admin/celebrations");
  return (r.json?.data || []).find((c) => esNombre(c, NOMBRE_FIESTA)) || null;
}
/** Los listados del panel están paginados: se filtra con el buscador. */
async function buscarEnListado(texto) {
  await page.locator("main").getByRole("textbox", { name: /^Buscar/ }).first().fill(texto);
  await page.waitForTimeout(500);
}
async function abrirEdicionFiesta() {
  await irPanel("celebraciones");
  await buscarEnListado(NOMBRE_FIESTA);
  await page.getByRole("button", { name: `Editar ${NOMBRE_FIESTA}` }).first().click();
  await dialog().waitFor();
  await quieto(page);
}

bloques.fiesta = async (browser) => {
  const red = new Red();
  const { context } = await nuevoContexto(browser, { sesion: true, red });
  page = await context.newPage();
  let fiesta = await buscarFiesta(context);

  await paso("6 · crear [PRUEBA] Fiesta auditoría (borrador)", red, async () => {
    if (fiesta) {
      await irPanel("celebraciones");
      await buscarEnListado(NOMBRE_FIESTA);
      const fila = await page.getByRole("button", { name: `Editar ${NOMBRE_FIESTA}` }).count();
      assert(fila >= 1, "no aparece en el listado");
      return `ya existía ${fiesta.id} (creada en una corrida anterior con POST 201); aparece en el listado`;
    }
    await irPanel("");
    await page.getByRole("link", { name: "+ Cargar una fiesta" }).click();
    await dialog().waitFor();
    await quieto(page);
    const d = dialog();
    await d.getByLabel("Nombre de la fiesta").fill(NOMBRE_FIESTA);
    await d.getByLabel("Provincia").selectOption({ label: "Salta" });
    await d.getByLabel("Día", { exact: true }).fill("15");
    await d.getByLabel("de", { exact: true }).first().selectOption({ label: "Agosto" });
    const m = red.marca();
    await d.getByRole("button", { name: "Crear fiesta" }).click();
    await page.getByText("Fiesta creada.").first().waitFor({ timeout: 15000 });
    await quieto(page, 1500);
    const post = red.buscar(m, "POST", /^\/admin\/celebrations$/);
    assert(n(post) === 1 && post[0].status === 201, `POST ${post.map((r) => r.status)} ${post[0]?.respuesta?.slice(0, 300)}`);
    const gets = red.buscar(m, "GET", /^\/admin\/celebrations(\?|$)/);
    assert(n(gets) === 0, `GET de listado después de crear ×${n(gets)}`);
    fiesta = JSON.parse(post[0].respuesta).data;
    await buscarEnListado(NOMBRE_FIESTA);
    const fila = await page.getByRole("button", { name: `Editar ${NOMBRE_FIESTA}` }).count();
    assert(fila >= 1, "no aparece en el listado");
    const body = JSON.parse(post[0].body);
    return `POST 201 id ${fiesta.id}, slug ${body.translations[0].slug}, status ${body.status}; aparece en el listado sin GET de listado`;
  });
  if (!fiesta) fiesta = await buscarFiesta(context);
  assert(fiesta, "no hay fiesta [PRUEBA] para seguir");
  console.log(`   fiesta [PRUEBA]: ${fiesta.id}`);

  await paso("7 · editar localidad: solo PATCH, sin GET, slug igual", red, async () => {
    const antes = (await api(context, "GET", `/admin/celebrations/${fiesta.id}`)).json.data;
    const slugAntes = antes.translations.find((t) => t.locale === "es").slug;
    await abrirEdicionFiesta();
    const m = red.marca();
    const nueva = antes.locality === "Cafayate" ? "Cachi" : "Cafayate";
    await dialog().getByLabel("Localidad").fill(nueva);
    await dialog().getByRole("button", { name: "Guardar cambios" }).click();
    await page.getByText("Fiesta guardada.").first().waitFor({ timeout: 15000 });
    await quieto(page, 1500);
    const todos = red.desde(m);
    const patch = red.buscar(m, "PATCH", new RegExp(`^/admin/celebrations/${fiesta.id}$`));
    assert(n(patch) === 1 && patch[0].status === 200, `PATCH ${patch.map((r) => r.status)}`);
    assert(todos.length === 1, `además del PATCH: ${red.resumen(m)}`);
    const body = JSON.parse(patch[0].body);
    const slugEnviado = body.translations.find((t) => t.locale === "es").slug;
    assert(slugEnviado === slugAntes, `slug cambió: ${slugAntes} → ${slugEnviado}`);
    await page.reload({ waitUntil: "load" });
    await quieto(page);
    const despues = (await api(context, "GET", `/admin/celebrations/${fiesta.id}`)).json.data;
    assert(despues.locality === nueva, `al recargar localidad = ${despues.locality}`);
    assert(despues.translations.find((t) => t.locale === "es").slug === slugAntes, "slug guardado distinto");
    return `PATCH 200 (único pedido), locality ${antes.locality ?? "null"} → ${nueva}, slug ${slugAntes} igual; persiste al recargar`;
  });

  await paso("8 · fotos: 2 de la biblioteca, principal la 2ª, reordenar", red, async () => {
    const previas = (await api(context, "GET", `/admin/celebrations/${fiesta.id}`)).json.data.images.length;
    if (previas === 2 && process.env.SOLO_VERIFICAR === "1") {
      await abrirEdicionFiesta();
      const filasUI = dialog().locator('li[draggable="true"]');
      assert((await filasUI.count()) === 2, `filas en pantalla: ${await filasUI.count()}`);
      assert((await filasUI.nth(0).getByRole("button", { name: "Hacer principal" }).count()) === 0, "en pantalla la primera no es la principal");
      assert((await filasUI.nth(1).getByRole("button", { name: "Hacer principal" }).count()) === 1, "la segunda también es principal");
      await page.keyboard.press("Escape");
      return "re-verificación en pantalla: 2 fotos, la primera es la principal (corrida anterior hizo POST ×2, PATCH principal y reorden)";
    }
    assert(previas === 0, `la fiesta ya tiene ${previas} fotos`);
    await abrirEdicionFiesta();
    const d = dialog();
    const m = red.marca();
    for (let i = 0; i < 2; i += 1) {
      await d.getByRole("button", { name: "+ Agregar foto" }).click();
      await d.getByRole("button", { name: /^Elegir / }).first().click();
      await page.getByText("Foto agregada.").first().waitFor({ timeout: 15000 });
      await quieto(page, 800);
    }
    let det = (await api(context, "GET", `/admin/celebrations/${fiesta.id}`)).json.data;
    assert(det.images.length === 2, `fotos: ${det.images.length}`);
    const ordenadas = [...det.images].sort((a, b) => a.displayOrder - b.displayOrder);
    const segunda = ordenadas[1];
    const mp = red.marca();
    await d.getByRole("button", { name: "Hacer principal" }).first().click();
    await page.getByText("Ahora es la foto principal.").first().waitFor({ timeout: 15000 });
    await quieto(page, 800);
    const patchPrincipal = red.buscar(mp, "PATCH", /\/images\/[^/]+$/);
    assert(n(patchPrincipal) === 1 && patchPrincipal[0].status === 200, `PATCH principal ${patchPrincipal.map((r) => r.status)}`);
    det = (await api(context, "GET", `/admin/celebrations/${fiesta.id}`)).json.data;
    assert(det.images.filter((x) => x.isPrimary).length === 1, `principales: ${det.images.filter((x) => x.isPrimary).length}`);
    assert(det.images.find((x) => x.isPrimary).id === segunda.id, "la principal no es la segunda");
    /* reordenar: arrastrar la 2ª fila arriba de la 1ª */
    const mr = red.marca();
    const filas = d.locator('li[draggable="true"]');
    assert((await filas.count()) === 2, `filas arrastrables: ${await filas.count()}`);
    await filas.nth(1).dragTo(filas.nth(0));
    await page.getByText("Orden de las fotos guardado.").first().waitFor({ timeout: 15000 });
    await quieto(page, 1000);
    const patchesOrden = red.buscar(mr, "PATCH", /\/images\/[^/]+$/);
    const puts = red.buscar(m, "PUT", /reorder/);
    assert(n(puts) === 0, "hubo PUT …/images/reorder");
    assert(patchesOrden.every((r) => r.status === 200), `PATCH orden ${patchesOrden.map((r) => r.status)}`);
    const posts = red.buscar(m, "POST", /\/admin\/celebrations\/[^/]+\/images$/);
    assert(n(posts) === 2 && posts.every((r) => r.status === 201), `POST images ${posts.map((r) => r.status)}`);
    await page.keyboard.press("Escape");
    await page.reload({ waitUntil: "load" });
    await quieto(page);
    det = (await api(context, "GET", `/admin/celebrations/${fiesta.id}`)).json.data;
    const final = [...det.images].sort((a, b) => a.displayOrder - b.displayOrder);
    assert(final[0].id === segunda.id, "al recargar el orden no se mantuvo");
    assert(det.images.filter((x) => x.isPrimary).length === 1, "más de una principal");
    /* y en pantalla */
    await abrirEdicionFiesta();
    const filasUI = dialog().locator('li[draggable="true"]');
    /* innerText respeta text-transform (la insignia sale "PRINCIPAL"): se mira el botón */
    assert((await filasUI.count()) === 2, `filas en pantalla: ${await filasUI.count()}`);
    assert((await filasUI.nth(0).getByRole("button", { name: "Hacer principal" }).count()) === 0, "en pantalla la primera no es la principal");
    assert((await filasUI.nth(1).getByRole("button", { name: "Hacer principal" }).count()) === 1, "en pantalla la segunda también es principal");
    await page.keyboard.press("Escape");
    return `POST images 201 ×2; PATCH isPrimary 200; reorden ${n(patchesOrden)} PATCH (${patchesOrden.map((r) => r.body).join(" ")}); sin PUT; al recargar orden ${final.map((x) => x.displayOrder)} y 1 principal`;
  });
  await context.close();
};

bloques.archivar = async (browser) => {
  const red = new Red();
  const { context } = await nuevoContexto(browser, { sesion: true, red });
  page = await context.newPage();
  const fiesta = await buscarFiesta(context);
  assert(fiesta, "no hay fiesta [PRUEBA]");
  await paso("12 · archivar, Deshacer, archivar de nuevo", red, async () => {
    const estadoAntes = fiesta.status;
    await irPanel("celebraciones");
    await buscarEnListado(NOMBRE_FIESTA);
    let m = red.marca();
    await page.getByRole("button", { name: `Archivar ${NOMBRE_FIESTA}` }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Archivar" }).click();
    await page.getByText("Fiesta archivada.").first().waitFor({ timeout: 15000 });
    const del1 = red.buscar(m, "DELETE", new RegExp(`^/admin/celebrations/${fiesta.id}$`));
    assert(n(del1) === 1 && [200, 204].includes(del1[0].status), `DELETE ${del1.map((r) => r.status)}`);
    m = red.marca();
    await page.getByRole("button", { name: "Deshacer" }).first().click();
    await quieto(page, 1500);
    const patch = red.buscar(m, "PATCH", new RegExp(`^/admin/celebrations/${fiesta.id}$`));
    assert(n(patch) === 1, `Deshacer: ${red.resumen(m)}`);
    const recuperada = (await api(context, "GET", `/admin/celebrations/${fiesta.id}`)).json.data;
    const notaDeshacer = `Deshacer → PATCH ${patch[0].status} ${patch[0].body}; estado ${recuperada.status}`;
    if (patch[0].status !== 200) {
      const aviso = await page.getByText(/No se pudo|rechaz/i).first().isVisible().catch(() => false);
      assert(aviso, `Deshacer falló (${patch[0].status}) y no se mostró el error`);
    } else {
      assert(recuperada.status === estadoAntes, `después de Deshacer el estado es ${recuperada.status}`);
    }
    /* archivar de nuevo */
    await irPanel("celebraciones");
    await buscarEnListado(NOMBRE_FIESTA);
    m = red.marca();
    await page.getByRole("button", { name: `Archivar ${NOMBRE_FIESTA}` }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Archivar" }).click();
    await page.getByText("Fiesta archivada.").first().waitFor({ timeout: 15000 });
    await quieto(page);
    const del2 = red.buscar(m, "DELETE", new RegExp(`^/admin/celebrations/${fiesta.id}$`));
    assert(n(del2) === 1 && [200, 204].includes(del2[0].status), `segundo DELETE ${del2.map((r) => r.status)}`);
    await page.reload({ waitUntil: "load" });
    await quieto(page);
    await page.getByLabel("Filtrar por estado").selectOption("ARCHIVED");
    await buscarEnListado(NOMBRE_FIESTA);
    await quieto(page, 500);
    const visible = await page.getByRole("button", { name: `Editar ${NOMBRE_FIESTA}` }).count();
    assert(visible >= 1, "no aparece con el filtro Archivadas");
    const fin = (await api(context, "GET", `/admin/celebrations/${fiesta.id}`)).json.data;
    assert(fin.status === "ARCHIVED", `estado final ${fin.status}`);
    return `DELETE ${del1[0].status}; ${notaDeshacer}; DELETE ${del2[0].status}; visible en «Archivadas»; estado final ARCHIVED`;
  });
  await context.close();
};

/* ---------- reversibles: se guarda el original, se cambia, se restaura y se compara ---------- */
const originales = {};
/**
 * Saca lo que cambia solo con cualquier escritura para comparar valores: `updatedAt` en todo, y
 * `id`/`createdAt` de las filas de `translations` (el backend reemplaza la lista entera en cada
 * PATCH que la trae: borra y vuelve a crear las filas con ids nuevos y los mismos valores).
 */
function sinFechas(x) {
  return JSON.parse(
    JSON.stringify(x, function (k, v) {
      if (k === "updatedAt") return undefined;
      if (k === "translations" && Array.isArray(v)) {
        return [...v]
          .map((t) => Object.fromEntries(Object.entries(t).filter(([kk]) => kk !== "id" && kk !== "createdAt")))
          .sort((a, b) => String(a.locale).localeCompare(String(b.locale)));
      }
      return v;
    }),
  );
}
function igual(a, b) {
  return JSON.stringify(sinFechas(a)) === JSON.stringify(sinFechas(b));
}
function primeraDiferencia(a, b, ruta = "") {
  if (JSON.stringify(a) === JSON.stringify(b)) return null;
  if (a && b && typeof a === "object" && typeof b === "object") {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const d = primeraDiferencia(a[k], b[k], `${ruta}.${k}`);
      if (d) return d;
    }
  }
  return `${ruta}: ${JSON.stringify(a)?.slice(0, 120)} ≠ ${JSON.stringify(b)?.slice(0, 120)}`;
}

export const PERSONA_PRUEBA = {
  firstName: "[PRUEBA]",
  lastName: "Persona bilingüe",
  status: "DRAFT",
  translations: [
    { locale: "es", displayName: "[PRUEBA] Persona bilingüe", slug: "prueba-persona-bilingue", shortBio: "Bio corta de prueba" },
    { locale: "en", displayName: "[PRUEBA] Bilingual person", slug: "prueba-bilingual-person", shortBio: "Short test bio" },
  ],
};

bloques.personas = async (browser) => {
  const red = new Red();
  const { context } = await nuevoContexto(browser, { sesion: true, red });
  page = await context.newPage();
  await paso("9 · Personas: editar la bio corta conserva el inglés", red, async () => {
    /* Ninguna persona de preview tiene inglés: se usa una [PRUEBA] creada por API con es + en. */
    const lista = (await api(context, "GET", "/admin/people")).json.data;
    let persona = lista.find((p) => p.translations?.some((t) => t.locale === "en")) || null;
    let creada = "";
    if (!persona) {
      persona = lista.find((p) => p.firstName === PERSONA_PRUEBA.firstName && p.lastName === PERSONA_PRUEBA.lastName) || null;
      if (!persona) {
        const r = await api(context, "POST", "/admin/people", PERSONA_PRUEBA);
        assert(r.status === 201, `POST /admin/people ${r.status} ${JSON.stringify(r.json).slice(0, 200)}`);
        persona = r.json.data;
        creada = ` (creada por API: POST /admin/people 201 id ${persona.id})`;
        console.log(`   persona [PRUEBA] creada: ${persona.id}`);
      }
    }
    const original = (await api(context, "GET", `/admin/people/${persona.id}`)).json.data;
    originales.persona = original;
    const esOrig = original.translations.find((t) => t.locale === "es");
    const enOrig = original.translations.find((t) => t.locale === "en");
    assert(enOrig, "la persona no tiene inglés");
    const nombre = esOrig.displayName;
    const editar = async (valor) => {
      await irPanel("personas");
      await buscarEnListado(nombre);
      await page.getByRole("button", { name: `Editar ${nombre}` }).first().click();
      await dialog().waitFor();
      await quieto(page);
      const campo = dialog().getByLabel("Resumen");
      const m = red.marca();
      await campo.fill(valor(await campo.inputValue()));
      await dialog().getByRole("button", { name: "Guardar cambios" }).click();
      await page.getByText("Persona guardada.").first().waitFor({ timeout: 15000 });
      await quieto(page, 1000);
      const patch = red.buscar(m, "PATCH", new RegExp(`^/admin/people/${persona.id}$`));
      assert(n(patch) === 1 && patch[0].status === 200, `PATCH ${patch.map((r) => r.status)} ${patch[0]?.respuesta?.slice(0, 200)}`);
      const body = JSON.parse(patch[0].body);
      const en = body.translations?.find((t) => t.locale === "en");
      assert(body.translations?.some((t) => t.locale === "es"), "el PATCH no lleva es");
      assert(en, "el PATCH no lleva en: borraría el inglés");
      for (const k of ["displayName", "slug", "shortBio", "biography", "birthPlace"]) {
        assert((en[k] ?? null) === (enOrig[k] ?? null), `en.${k} cambió: ${enOrig[k]} → ${en[k]}`);
      }
      const despues = (await api(context, "GET", `/admin/people/${persona.id}`)).json.data;
      const enDesp = despues.translations.find((t) => t.locale === "en");
      assert(enDesp && enDesp.shortBio === enOrig.shortBio && enDesp.displayName === enOrig.displayName, "después de guardar el inglés no está igual");
      return { body, despues };
    };
    const conPunto = await editar((v) => `${v}.`);
    assert(conPunto.despues.translations.find((t) => t.locale === "es").shortBio === `${esOrig.shortBio}.`, "el punto no se guardó");
    const restaurada = await editar((v) => v.replace(/\.$/, ""));
    const dif = primeraDiferencia(sinFechas(original), sinFechas(restaurada.despues));
    assert(!dif, `no quedó igual que el original: ${dif}`);
    return `${nombre}${creada}: PATCH 200 ×2 con translations [${conPunto.body.translations.map((t) => t.locale)}], en intacto; restaurada = original (salvo updatedAt)`;
  });
  await context.close();
};

bloques.videos = async (browser) => {
  const red = new Red();
  const { context } = await nuevoContexto(browser, { sesion: true, red });
  page = await context.newPage();
  await paso("10 · Videos: mover uno y dejarlo como estaba", red, async () => {
    const original = (await api(context, "GET", "/admin/videos")).json.data;
    originales.videos = original;
    assert(original.length >= 2, "hacen falta 2 videos");
    const ordenOrig = Object.fromEntries(original.map((v) => [v.id, v.displayOrder]));
    const mover = async () => {
      await irPanel("videos");
      await page.locator("main").getByRole("button", { name: "Reordenar" }).click();
      const filas = page.locator('main li[draggable="true"]');
      await filas.first().waitFor();
      const m = red.marca();
      await filas.nth(1).dragTo(filas.nth(0));
      await page.getByText("Orden de videos actualizado.").first().waitFor({ timeout: 20000 });
      await quieto(page, 1000);
      const patches = red.buscar(m, "PATCH", /^\/admin\/videos\/[^/]+$/);
      const malos = red.desde(m).filter((r) => r.metodo === "PUT" || r.status >= 400);
      assert(!malos.length, `PUT o errores: ${malos.map((r) => `${r.metodo} ${r.path} ${r.status}`)}`);
      assert(n(patches) === 2 * original.length && patches.every((r) => r.status === 200), `PATCH ${patches.map((r) => r.status)}`);
      return patches.map((r) => JSON.parse(r.body).displayOrder);
    };
    const primera = await mover();
    await page.reload({ waitUntil: "load" });
    await quieto(page);
    const movidos = (await api(context, "GET", "/admin/videos")).json.data;
    const cambio = movidos.some((v) => v.displayOrder !== ordenOrig[v.id]);
    assert(cambio, "al recargar el orden no cambió");
    const segunda = await mover();
    const fin = (await api(context, "GET", "/admin/videos")).json.data;
    const porId = (l) => [...l].sort((a, b) => a.id.localeCompare(b.id));
    const dif = primeraDiferencia(sinFechas(porId(original)), sinFechas(porId(fin)));
    assert(!dif, `no quedó igual: ${dif}`);
    return `ida: PATCH displayOrder [${primera}] (provisorio + final), persiste al recargar; vuelta: [${segunda}]; final = original (salvo updatedAt); sin PUT ni 404`;
  });
  await context.close();
};

bloques.libros = async (browser) => {
  const red = new Red();
  const { context } = await nuevoContexto(browser, { sesion: true, red });
  page = await context.newPage();
  await paso("11 · Libros: intercambiar el número de dos personas y volver", red, async () => {
    const libros = (await api(context, "GET", "/admin/books")).json.data;
    const libro = libros[0];
    originales.libro = libro;
    const titulo = libro.translations.find((t) => t.locale === "es").title;
    const intercambiar = async () => {
      await irPanel("libros");
      await page.getByRole("button", { name: `Editar ${titulo}` }).first().click();
      await dialog().waitFor();
      await quieto(page);
      const nums = dialog().getByLabel("Número", { exact: true });
      const vals = await nums.evaluateAll((els) => els.map((e) => e.value));
      const i1 = vals.indexOf("1");
      const i2 = vals.indexOf("2");
      assert(i1 >= 0 && i2 >= 0, `números en pantalla: ${vals.slice(0, 5)}`);
      await nums.nth(i1).fill("2");
      await nums.nth(i2).fill("1");
      const m = red.marca();
      await dialog().getByRole("button", { name: "Guardar cambios" }).click();
      await page.getByText("Libro guardado.").first().waitFor({ timeout: 20000 });
      await quieto(page, 1000);
      const patches = red.buscar(m, "PATCH", /^\/admin\/books\/[^/]+\/people\/[^/]+$/);
      const errores = red.desde(m).filter((r) => r.status >= 400);
      assert(!errores.length, `errores: ${errores.map((r) => `${r.metodo} ${r.path} ${r.status} ${r.respuesta?.slice(0, 150)}`)}`);
      const numeros = patches.map((r) => JSON.parse(r.body).displayNumber);
      assert(numeros.some((x) => x > 2 && x <= 32767), `sin provisorio: ${numeros}`);
      assert(numeros.every((x) => x <= 32767), `provisorio > 32767: ${numeros}`);
      return { numeros, todos: red.resumen(m).filter((x) => !x.startsWith("GET")) };
    };
    const ida = await intercambiar();
    const medio = (await api(context, "GET", "/admin/books")).json.data[0];
    const num = (b) => Object.fromEntries(b.people.map((p) => [p.personId, p.displayNumber]));
    const pOrig = num(libro);
    const pMedio = num(medio);
    const cambiados = Object.keys(pOrig).filter((k) => pOrig[k] !== pMedio[k]);
    assert(cambiados.length === 2, `cambiaron ${cambiados.length} números`);
    const vuelta = await intercambiar();
    const fin = (await api(context, "GET", "/admin/books")).json.data[0];
    const dif = primeraDiferencia(sinFechas(libro), sinFechas(fin));
    assert(!dif, `no quedó igual: ${dif}`);
    return `ida: ${ida.todos.join(", ")} · números [${ida.numeros}]; vuelta [${vuelta.numeros}]; libro final = original (salvo updatedAt)`;
  });
  await context.close();
};

bloques.tienda = async (browser) => {
  const red = new Red();
  const { context } = await nuevoContexto(browser, { sesion: true, red });
  page = await context.newPage();
  await paso("13 · Tienda: guardar CHECKOUT-PRUEBA-LOCAL sin cambios + historial", red, async () => {
    const lista = (await api(context, "GET", "/admin/products")).json.data;
    const prod = lista.find((p) => p.sku === "CHECKOUT-PRUEBA-LOCAL" || JSON.stringify(p.translations || p.name).includes("CHECKOUT-PRUEBA-LOCAL"));
    assert(prod, "no está el producto CHECKOUT-PRUEBA-LOCAL");
    const original = (await api(context, "GET", `/admin/products/${prod.id}`)).json?.data || prod;
    originales.producto = original;
    await irPanel("tienda");
    /* El nombre del producto es el título del libro: se busca por SKU */
    await buscarEnListado("CHECKOUT-PRUEBA-LOCAL");
    await page.locator("main").getByRole("button", { name: /^Editar / }).first().click();
    await dialog().waitFor();
    await quieto(page);
    const m = red.marca();
    await dialog().getByRole("button", { name: "Guardar cambios" }).click();
    await page.getByText("Producto guardado.").first().waitFor({ timeout: 20000 });
    await quieto(page, 1000);
    const patch = red.buscar(m, "PATCH", /^\/admin\/products\/[^/]+$/);
    assert(n(patch) === 1 && patch[0].status === 200, `PATCH ${patch.map((r) => `${r.status} ${r.respuesta?.slice(0, 200)}`)}`);
    const body = JSON.parse(patch[0].body);
    assert(body.isActive === true, `isActive en el PATCH: ${body.isActive}`);
    const fin = (await api(context, "GET", `/admin/products/${prod.id}`)).json?.data;
    assert(fin?.isActive === true, `después: isActive ${fin?.isActive}`);
    const dif = primeraDiferencia(sinFechas(original), sinFechas(fin));
    /* historial */
    await page.keyboard.press("Escape");
    await dialog().waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
    await page.locator("main").getByRole("button", { name: "Stock", exact: true }).first().click();
    await dialog().getByText("Historial de movimientos").waitFor();
    await quieto(page);
    const filas = await dialog().locator("table tbody tr").allInnerTexts();
    const ingles = filas.filter((f) => /\b(initial|stock|sale|adjustment|restock|order|refund|cancel)\b/i.test(f.split("\t").slice(-2).join(" ")) && !/Stock inicial/i.test(f));
    const conFR = filas.filter((f) => /inicial/i.test(f) && /\(FR-/.test(f));
    const hayInicial = filas.some((f) => /inicial/i.test(f));
    const enIngles = filas.filter((f) => /Reserved|Released|for order|Initial|Return/i.test(f));
    assert(!conFR.length, `stock inicial con (FR-…): ${conFR}`);
    assert(!ingles.length && !enIngles.length, `movimientos en inglés: ${[...ingles, ...enIngles]}`);
    return `PATCH 200 con isActive:true; ${dif ? `cambió: ${dif}` : "producto igual al original (salvo updatedAt)"}; historial: ${filas.length} movimientos en castellano${hayInicial ? ", stock inicial sin (FR-…)" : " (este producto no tiene movimiento de stock inicial: no verificable en vivo)"}, primeros: ${filas.map((f) => f.replace(/\s+/g, " ").trim()).slice(0, 3).join(" | ")}; últimos: ${filas.map((f) => f.replace(/\s+/g, " ").trim()).slice(-2).join(" | ")}`;
  });
  await context.close();
};

/* ---------- E · sesión ---------- */
bloques.sesion = async (browser) => {
  const red = new Red();
  /* Arranca con la sesión guardada; borrar cookies del contexto no la revoca en el servidor,
     así la sesión guardada sigue sirviendo para las otras corridas. El logout final revoca solo
     la sesión abierta en este contexto (auth.service.ts: revokeSession del token). */
  const { context } = await nuevoContexto(browser, { sesion: true, red });
  page = await context.newPage();

  await paso("E1 · sesión vencida + acción → /ingresar → vuelve a la misma pantalla", red, async () => {
    await irPanel("personas");
    await context.clearCookies();
    const m = red.marca();
    await page.locator("main").getByRole("button", { name: /^Editar / }).first().click();
    await page.waitForURL(/\/ingresar/, { timeout: 15000 });
    const r401 = red.desde(m).filter((r) => r.status === 401);
    assert(n(r401) >= 1, `sin 401: ${red.resumen(m)}`);
    const aviso = (await page.locator("main").innerText()).slice(0, 300).replace(/\s+/g, " ");
    await ingresarPorUI(page);
    await quieto(page);
    const ruta = new URL(page.url()).pathname;
    assert(ruta === "/admin/personas", `después de ingresar quedó en ${ruta}`);
    return `${r401.map((r) => `${r.metodo} ${r.path} 401`).join(", ")} → /ingresar («${aviso.slice(0, 120)}») → login → ${ruta}`;
  });

  await paso("E2 · sesión vencida + recargar → /ingresar → vuelve a la misma pantalla", red, async () => {
    await menu("Videos");
    await quieto(page);
    await context.clearCookies();
    const m = red.marca();
    await page.reload({ waitUntil: "load" });
    await page.waitForURL(/\/ingresar/, { timeout: 15000 });
    const me = red.buscar(m, "GET", /^\/auth\/me$/);
    assert(n(me) === 1 && me[0].status === 401, `GET /auth/me ${me.map((r) => r.status)}`);
    await ingresarPorUI(page);
    await quieto(page);
    const ruta = new URL(page.url()).pathname;
    assert(ruta === "/admin/videos", `después de ingresar quedó en ${ruta}`);
    return `recarga → GET /auth/me 401 → /ingresar → login → ${ruta}`;
  });

  await paso("E3 · logout → /admin vuelve a pedir ingreso", red, async () => {
    const m = red.marca();
    await page.getByRole("button", { name: "Salir" }).first().click();
    await page.waitForURL(/\/ingresar/, { timeout: 15000 });
    await quieto(page);
    const lo = red.buscar(m, "POST", /^\/auth\/logout$/);
    assert(n(lo) === 1 && lo[0].status < 300, `POST /auth/logout ${lo.map((r) => r.status)}`);
    const m2 = red.marca();
    await page.goto(`${BASE}/admin`, { waitUntil: "load" });
    await page.waitForURL(/\/ingresar/, { timeout: 15000 });
    await quieto(page);
    const me = red.buscar(m2, "GET", /^\/auth\/me$/);
    assert(me.every((r) => r.status === 401), `GET /auth/me ${me.map((r) => r.status)}`);
    const adminPedidos = red.desde(m2).filter((r) => /^\/admin\//.test(r.path));
    assert(!adminPedidos.length, `pidió datos del panel sin sesión: ${adminPedidos.map((r) => r.path)}`);
    return `${red.resumen(m).filter((x) => /logout/.test(x))} → /ingresar; /admin → GET /auth/me ${me.map((r) => r.status)} → /ingresar`;
  });
  await context.close();
};

/* ---------- F · sitio público ---------- */
/* Rutas públicas de src/App.jsx. `esperado`: respuestas 4xx que la página maneja (slug/token
   inventado); no cuentan como error si la pantalla lo muestra bien. */
const RUTAS_PUBLICAS = [
  "/", "/mapa", "/galeria", "/francisco", "/tres-argentinos", "/escritores", "/santos", "/autor",
  "/video", "/creditos", "/el-libro", "/novedades", "/conferencias", "/conferencias/algo",
  "/tienda", "/carrito", "/checkout", "/checkout/resultado", "/compra/resultado",
  "/terminos", "/cambios-y-devoluciones", "/arrepentimiento", "/privacidad",
  "/comunidad", "/comunidad/normas", "/ingresar", "/comunidad/ingresar", "/comunidad/registro",
  "/comunidad/verificar", "/comunidad/recuperar", "/comunidad/restablecer",
  "/comunidad/publicar", "/comunidad/mi-cuenta", "/admin/login", "/ruta-que-no-existe",
];
const DETALLES = [
  { lista: "/novedades", re: /^\/novedades\/[^/]+$/, porDefecto: "/novedades/slug-que-no-existe" },
  { lista: "/tienda", re: /^\/tienda\/[^/]+$/, porDefecto: "/tienda/slug-que-no-existe" },
  { lista: "/comunidad", re: /^\/comunidad\/p\/[^/]+$/, porDefecto: "/comunidad/p/slug-que-no-existe" },
  { lista: "/comunidad", re: /^\/comunidad\/u\/[^/]+$/, porDefecto: "/comunidad/u/usuario-que-no-existe" },
];
const INEXISTENTES = ["/tienda/slug-que-no-existe", "/novedades/slug-que-no-existe", "/pedido/token-que-no-existe"];

bloques.publico = async (browser) => {
  const encontrados = new Map();
  async function cargar(ruta, { inventada = false } = {}) {
    const red = new Red();
    const { context } = await nuevoContexto(browser, { red });
    page = await context.newPage();
    const fallas = [];
    /* Fotos de Cloudinary que no existen (borradas: handoff #8). En localhost la primera prueba va
       a la cuenta de producción (ERR_BLOCKED_BY_ORB) y después a la de preview. Se informan aparte. */
    const cloudinary = new Map();
    const esCloudinary = (u) => /res\.cloudinary\.com\//.test(u);
    const fotoCld = (u) => {
      const clave = u.split("/").pop();
      if (!cloudinary.has(clave)) cloudinary.set(clave, { pedidos: 0, estados: new Set() });
      return cloudinary.get(clave);
    };
    /* Se cuentan PEDIDOS (no respuestas): los bloqueados por ORB no generan "response". */
    context.on("request", (req) => {
      if (esCloudinary(req.url())) fotoCld(req.url()).pedidos += 1;
    });
    context.on("requestfailed", (req) => {
      if (esCloudinary(req.url())) fotoCld(req.url()).estados.add(req.failure()?.errorText || "falló");
    });
    context.on("response", (res) => {
      if (esCloudinary(res.url())) {
        fotoCld(res.url()).estados.add(res.status());
        return;
      }
      if (res.status() >= 400) fallas.push(`${res.request().method()} ${res.url().replace(BASE, "")} ${res.status()}`);
    });
    const todos = new Map();
    context.on("request", (req) => {
      if (req.method() !== "GET") return;
      const k = req.url().replace(BASE, "");
      todos.set(k, (todos.get(k) || 0) + 1);
    });
    await paso(`F · ${ruta}`, red, async () => {
      /* domcontentloaded: el mapa sigue bajando teselas y "load" puede tardar más de un minuto */
      await page.goto(BASE + ruta, { waitUntil: "domcontentloaded", timeout: 60000 });
      await quieto(page, 2500);
      const final = new URL(page.url()).pathname;
      const repApi = red.repetidos(0);
      const repOtros = [...todos.entries()].filter(([k, v]) => v > 1 && !/\/api\/v\d+\//.test(k)).map(([k, v]) => `${k}×${v}`);
      const consola = red.consola.filter((c) => !esCloudinary(c.origen) && (!/Failed to load resource/.test(c.texto) || !inventada));
      const fotos404 = [...cloudinary.entries()].filter(([, e]) => e.estados.size && !e.estados.has(200) && !e.estados.has(304));
      const bucles = [...cloudinary.entries()].filter(([, e]) => e.pedidos > 6).map(([k, e]) => `${k}×${e.pedidos}`);
      assert(!bucles.length, `la misma foto se pide en bucle: ${bucles.slice(0, 3)}`);
      const totalCld = [...cloudinary.values()].reduce((a, e) => a + e.pedidos, 0);
      const notaFotos = fotos404.length ? `; fotos que no cargan desde Cloudinary: ${fotos404.length} (${totalCld} pedidos a Cloudinary)` : "";
      for (const d of DETALLES) {
        if (d.lista === ruta && !encontrados.has(d.re)) {
          const hrefs = await page.$$eval("a[href]", (as) => as.map((a) => a.getAttribute("href")));
          const h = hrefs.find((x) => x && d.re.test(x));
          if (h) encontrados.set(d.re, h);
        }
      }
      const texto = (await page.locator("main").first().innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 90);
      if (inventada) {
        const pantallaRota = !texto || /Cargando/.test(texto);
        assert(!pantallaRota, `la página no maneja el 404: «${texto}»`);
        assert(!repApi.length, `GET repetidos: ${repApi}`);
        return `→ ${final}; 4xx esperados: ${fallas.join(", ") || "ninguno"}; pantalla: «${texto}»${notaFotos}`;
      }
      assert(!fallas.length, `4xx/5xx: ${fallas.join(", ")}`);
      assert(!consola.length, `consola: ${consola.map((c) => c.texto).join(" | ")}`);
      assert(!repApi.length, `GET repetidos: ${repApi}`);
      return `→ ${final}; ${red.items.length} pedidos a la API${notaFotos}${repOtros.length ? `; recursos repetidos (no API): ${repOtros.slice(0, 3).map((x) => x.slice(-70)).join(", ")}` : ""}`;
    });
    await context.close();
  }
  for (const ruta of RUTAS_PUBLICAS) await cargar(ruta);
  for (const d of DETALLES) {
    const h = encontrados.get(d.re);
    if (h) await cargar(h);
    else console.log(`   (no hay enlace de detalle para ${d.re}; se prueba ${d.porDefecto} como inexistente)`);
    if (!h && !INEXISTENTES.includes(d.porDefecto)) INEXISTENTES.push(d.porDefecto);
  }
  for (const ruta of INEXISTENTES) await cargar(ruta, { inventada: true });
};

/* ===================== main ===================== */
const total = await verificarPreview();
console.log(`preview OK (${total} provincias) · ${BASE} · bloque ${BLOQUE}`);
if (BLOQUE !== "login" && BLOQUE !== "publico" && !existsSync(SESION)) {
  console.error("No hay sesión guardada: corré primero el bloque login");
  process.exit(2);
}
const browser = await abrirNavegador();
try {
  if (!bloques[BLOQUE]) throw new Error(`bloque desconocido: ${BLOQUE}`);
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
