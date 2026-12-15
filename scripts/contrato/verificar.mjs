/**
 * Compara lo que el frontend llama (docs/revision/inventario-front.json, de inventario.mjs) con el
 * contrato real del backend (docs/revision/contrato-api.json, de generar.mjs).
 *
 *   node scripts/contrato/inventario.mjs && node scripts/contrato/verificar.mjs
 *   (o: npm run contrato:verificar)
 *
 * No necesita ../backend-preview: usa el contrato commiteado. Sale con código 1 si hay diferencias.
 *
 * Diferencias (de más grave a menos; todas hacen fallar):
 *   PATH_INEXISTENTE        el backend no tiene ese path (con ningún método) → 404
 *   METODO_DISTINTO         el path existe pero no con ese método → 404
 *   CAMPO_RECHAZADO         campo que un z.strictObject rechaza → 400, no se guarda nada
 *   FALTA_OBLIGATORIO       el front no manda un campo obligatorio → 400
 *   TIPO_DISTINTO           tipo o valor de enum que el esquema no acepta → 400
 *   FALTA_HEADER            header obligatorio que no se manda (Idempotency-Key) → 400
 *   MULTIPART_CAMPO         archivo con otro nombre de campo, o JSON donde se espera multipart
 *   CAMPO_IGNORADO          campo que un z.object descarta EN SILENCIO → se pierde el dato
 *   RESPUESTA_FORMA         lee la respuesta con otra forma (.pagination sin raw, .items en lista…)
 *   CAMPO_RESPUESTA_INEXISTENTE  lee un campo que la respuesta (lista completa) no trae
 *   PATH_INEXISTENTE_CON_RESPALDO  path inexistente, pero el front cae a otra llamada con el 404
 * Avisos (no hacen fallar): OBLIGATORIO_CONDICIONAL, QUERY_IGNORADO, PATH_DINAMICO, BODY_ABIERTO,
 *   LECTURA_CON_RESPALDO (lee un campo que no viene, pero con `|| valor`/`?? valor`),
 *   LECTURA_DEFENSIVA (lee las dos formas posibles: `Array.isArray(r) ? r[0] : r`, `r.data ?? r`).
 *
 * Excepciones: scripts/contrato/excepciones.json →
 *   [{ "tipo": "CAMPO_IGNORADO", "llamada": "PATCH /admin/x/{}", "ubicacion": "src/…:12",
 *      "campo": "foo", "motivo": "…" }]
 * Solo para llamadas detrás de flag o falsos positivos del extractor (cada una con "motivo").
 * Nunca para tapar una diferencia real. Los campos tipo/ubicacion/campo son opcionales (filtran).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.resolve(HERE, "..", "..");
const DOCS = path.join(FRONTEND, "docs", "revision");
const contrato = JSON.parse(fs.readFileSync(path.join(DOCS, "contrato-api.json"), "utf8"));
const inventario = JSON.parse(fs.readFileSync(path.join(DOCS, "inventario-front.json"), "utf8"));
const RUTA_EXC = path.join(HERE, "excepciones.json");
const excepciones = fs.existsSync(RUTA_EXC) ? JSON.parse(fs.readFileSync(RUTA_EXC, "utf8")) : [];

const ORDEN = [
  "PATH_INEXISTENTE",
  "METODO_DISTINTO",
  "CAMPO_RECHAZADO",
  "FALTA_OBLIGATORIO",
  "TIPO_DISTINTO",
  "FALTA_HEADER",
  "MULTIPART_CAMPO",
  "CAMPO_IGNORADO",
  "RESPUESTA_FORMA",
  "CAMPO_RESPUESTA_INEXISTENTE",
  "PATH_INEXISTENTE_CON_RESPALDO",
];
const AVISOS = ["OBLIGATORIO_CONDICIONAL", "QUERY_IGNORADO", "PATH_DINAMICO", "BODY_ABIERTO", "LECTURA_CON_RESPALDO", "LECTURA_DEFENSIVA"];

for (const [i, e] of excepciones.entries()) {
  if (!e.llamada || !e.motivo || !String(e.motivo).trim()) {
    console.error(`[verificar] excepciones.json[${i}] necesita "llamada" y "motivo".`);
    process.exit(2);
  }
}

/* ───────────── Búsqueda del endpoint ───────────── */

const seg = (p) => p.split("/").filter(Boolean);
const esParam = (s) => /^\{.*\}$/.test(s);
function formatoParam(ep, nombre) {
  return ep.params?.properties?.[nombre]?.format ?? null;
}
/** Puntaje de coincidencia del path del front contra el del contrato (null = no coincide). */
function coincide(pf, ep) {
  const a = seg(pf);
  const b = seg(ep.path);
  if (a.length !== b.length) return null;
  let literales = 0;
  for (let i = 0; i < a.length; i += 1) {
    if (esParam(b[i])) {
      if (a[i] === "{}") continue;
      // literal del front contra {param}: solo si el param no es uuid (ej. "reorder" ≠ {id} uuid)
      if (formatoParam(ep, b[i].slice(1, -1)) === "uuid") return null;
      continue;
    }
    if (a[i] === "{}" || a[i] !== b[i]) return null;
    literales += 1;
  }
  return literales;
}
function buscar(l) {
  const candidatos = contrato.endpoints
    .map((ep) => ({ ep, puntos: coincide(l.path, ep) }))
    .filter((c) => c.puntos !== null)
    .sort((x, y) => y.puntos - x.puntos);
  if (!candidatos.length) return { tipo: "sinPath" };
  const mejor = candidatos[0].puntos;
  const mismos = candidatos.filter((c) => c.puntos === mejor).map((c) => c.ep);
  const ep = mismos.find((e) => e.method === l.metodo) ?? candidatos.find((c) => c.ep.method === l.metodo)?.ep;
  if (ep) return { tipo: "ok", ep };
  return { tipo: "sinMetodo", eps: mismos };
}

/* ───────────── Comparación de formas ───────────── */

const llamadaTxt = (l) => `${l.metodo}${l.metodoImplicito ? " (implícito)" : ""} ${l.path ?? l.pathDinamico}`;
const back = (ep) => (ep ? `${ep.method} ${ep.path} (backend-preview/${ep.fuente})` : "—");
const esquemaTxt = (ep, cual = "body") => (ep?.esquemas?.[cual] ? ` · ${ep.esquemas[cual].replace(" (", " en backend-preview/").replace(/\)$/, "")}` : "");

/** Opciones no nulas de un esquema (anyOf/oneOf) y si admite null. */
function opcionesDe(sch) {
  if (!sch) return { ops: [], nulo: false };
  const lista = sch.anyOf || sch.oneOf;
  if (lista) {
    let nulo = false;
    const ops = [];
    for (const o of lista) {
      const r = opcionesDe(o);
      nulo = nulo || r.nulo;
      ops.push(...r.ops);
    }
    return { ops, nulo };
  }
  if (sch.type === "null") return { ops: [], nulo: true };
  if (Array.isArray(sch.type)) return { ops: sch.type.filter((t) => t !== "null").map((t) => ({ ...sch, type: t })), nulo: sch.type.includes("null") };
  return { ops: [sch], nulo: false };
}
const TIPOS_FRONT = { string: ["string"], number: ["number", "integer"], boolean: ["boolean"], objeto: ["object"], lista: ["array"] };
function aceptaTipo(op, f) {
  if (!op.type && !op.enum && op.const === undefined) return true; // any
  if (op.const !== undefined) return f.valor === undefined || f.valor === op.const;
  const ok = TIPOS_FRONT[f.tipo];
  if (!ok) return true;
  if (op.type && !ok.includes(op.type)) return false;
  if (op.enum && f.valor !== undefined && !op.enum.includes(f.valor)) return false;
  return true;
}
const descTipo = (sch) => {
  const { ops, nulo } = opcionesDe(sch);
  const t = ops.map((o) => (o.enum ? `enum(${o.enum.join("|")})` : o.const !== undefined ? JSON.stringify(o.const) : o.type || "any"));
  return [...new Set(t)].join(" | ") + (nulo ? " | null" : "");
};
const descFront = (f) => (f.valor !== undefined ? `${f.tipo} ${JSON.stringify(f.valor)}` : f.tipo);

/** Compara la forma del front `f` contra el esquema `sch`. `ruta` = "body.translations[].name". */
function comparar(f, sch, ruta, out, ctx) {
  if (!f || !sch) return;
  if (f.tipo === "desconocido" || f.tipo === "undefined") return;
  if (f.tipo === "union") {
    for (const o of f.opciones) comparar(o, sch, ruta, out, ctx);
    return;
  }
  const { ops, nulo } = opcionesDe(sch);
  if (f.tipo === "null") {
    if (!nulo && ops.length) out.push({ tipo: "TIPO_DISTINTO", campo: ruta, detalle: `manda null; el backend espera ${descTipo(sch)}` });
    return;
  }
  if (!ops.length) return;
  const validas = ops.filter((o) => aceptaTipo(o, f));
  if (!validas.length) {
    out.push({ tipo: "TIPO_DISTINTO", campo: ruta, detalle: `manda ${descFront(f)}; el backend espera ${descTipo(sch)}` });
    return;
  }
  const op = validas[0];
  if (f.tipo === "objeto" && op.type === "object") compararObjeto(f, op, ruta, out, ctx);
  else if (f.tipo === "lista" && op.type === "array" && f.elemento && op.items) comparar(f.elemento, op.items, `${ruta}[]`, out, ctx);
}
function compararObjeto(f, sch, ruta, out, ctx) {
  const props = sch.properties || {};
  const modo = sch["x-modo"] || "strip";
  const pre = ruta ? `${ruta}.` : "";
  for (const [k, v] of Object.entries(f.campos || {})) {
    if (props[k]) {
      comparar(v, props[k], pre + k, out, ctx);
      continue;
    }
    if (modo === "passthrough") continue;
    if (v.tipo === "undefined") continue;
    out.push({
      tipo: modo === "strict" ? "CAMPO_RECHAZADO" : "CAMPO_IGNORADO",
      campo: pre + k,
      detalle:
        (modo === "strict" ? "z.strictObject: el backend responde 400 por este campo" : "z.object: el backend lo descarta en silencio") +
        (v.opcional ? " (se manda solo en algunos casos)" : ""),
    });
  }
  if (f.abierto) {
    out.push({ tipo: "BODY_ABIERTO", campo: ruta || "body", detalle: `no se pudieron resolver todas las claves (${f.motivo})` });
    return;
  }
  for (const req of sch.required || []) {
    if (props[req] && "default" in props[req]) continue;
    const v = f.campos?.[req];
    if (!v) out.push({ tipo: "FALTA_OBLIGATORIO", campo: pre + req, detalle: `obligatorio (${descTipo(props[req])}) y el front no lo manda` });
    else if (v.opcional) out.push({ tipo: "OBLIGATORIO_CONDICIONAL", campo: pre + req, detalle: "obligatorio; el front lo manda solo en algunos casos (revisar que siempre vaya)" });
  }
}

/* ───────────── Respuesta ───────────── */

const METODOS_LISTA = new Set(["map", "filter", "find", "length", "forEach", "some", "every", "reduce", "slice", "sort", "[i]", "includes", "flatMap", "concat", "at", "indexOf", "join", "findIndex", "entries"]);
function compararRespuesta(l, ep, out) {
  const r = ep.response || {};
  const lecturas = (l.lecturas || []).filter((x) => x.campo !== "Array.isArray");
  if (!lecturas.length) return;
  const camposData = new Set(r.campos || []);
  // Si el código pregunta Array.isArray(respuesta), contempla las dos formas (lista u objeto)
  const contemplaAmbas = (l.lecturas || []).some((x) => x.campo === "Array.isArray");
  const add = (x, tipo, detalle) => {
    let t = tipo === "RESPUESTA_FORMA_SIEMPRE" ? "RESPUESTA_FORMA" : tipo;
    if (tipo !== "RESPUESTA_FORMA_SIEMPRE") {
      if (x.defensiva || (tipo === "RESPUESTA_FORMA" && contemplaAmbas && /LISTA|OBJETO/.test(detalle))) t = "LECTURA_DEFENSIVA";
      else if (x.conRespaldo) t = "LECTURA_CON_RESPALDO";
    }
    out.push({ tipo: t, campo: `respuesta.${x.campo}${x.sub ? `.${x.sub}` : ""}`, detalle, en: x.en });
  };
  const revisarData = (x) => {
    if (r.envelope === "vacio") return add(x, "RESPUESTA_FORMA", `el endpoint responde ${r.status} sin cuerpo`);
    const forma = String(r.data || "");
    if (forma === "lista") {
      if (!METODOS_LISTA.has(x.campo)) add(x, "RESPUESTA_FORMA", `data es una LISTA; .${x.campo} no existe`);
      return;
    }
    if (forma === "cursor") {
      if (!["items", "nextCursor"].includes(x.campo)) add(x, "RESPUESTA_FORMA", `data es { items, nextCursor }; .${x.campo} no existe`);
      return;
    }
    if (forma.includes("objeto")) {
      if (METODOS_LISTA.has(x.campo) && x.campo !== "length") add(x, "RESPUESTA_FORMA", `data es un OBJETO; .${x.campo} es de listas`);
      else if (r.camposCompletos && camposData.size && !camposData.has(x.campo) && !METODOS_LISTA.has(x.campo))
        add(x, "CAMPO_RESPUESTA_INEXISTENTE", `la respuesta trae solo: ${[...camposData].join(", ")}`);
    }
  };
  for (const x of lecturas) {
    if (l.raw) {
      // { raw: true } → el front ve el cuerpo entero: { data, pagination? }
      if (x.campo === "pagination") {
        if (r.envelope !== "data+pagination") add(x, "RESPUESTA_FORMA", `el endpoint responde ${r.envelope === "vacio" ? "sin cuerpo" : "{ data } sin pagination"}`);
        else if (x.sub && r.pagination && !r.pagination.includes(x.sub)) add(x, "RESPUESTA_FORMA_SIEMPRE", `pagination trae ${r.pagination.join(", ")}; no "${x.sub}"`);
      } else if (x.campo !== "data") revisarData({ ...x, defensiva: true });
    } else if (x.campo === "pagination") {
      add({ ...x, defensiva: false }, "RESPUESTA_FORMA", "api() sin { raw: true } devuelve solo body.data: la paginación se pierde");
    } else if (x.campo === "data") {
      if (!x.defensiva) add(x, "RESPUESTA_FORMA", "api() ya devuelve body.data: .data es undefined");
    } else revisarData(x);
  }
}

/* ───────────── Recorrido ───────────── */

const diferencias = [];
const avisos = [];
const exceptuadas = [];
const detrasDeFlag = [];

function sugerencia(d, l, ep) {
  switch (d.tipo) {
    case "PATH_INEXISTENTE":
    case "PATH_INEXISTENTE_CON_RESPALDO": {
      const sin = contrato.sinEndpoint.find((s) => {
        const [m] = s.que.split(/\s+/);
        if (/^[A-Z]+$/.test(m) && m !== l.metodo) return false;
        return s.que.split(/\s+/).some((p) => p.includes("/") && l.path && coincideTexto(l.path, p));
      });
      return sin ? sin.detalle : "No existe en el backend: sacar la llamada o pedir el endpoint (FALTA-EN-BACKEND.md).";
    }
    case "METODO_DISTINTO":
      return `Usar ${d.permitidos} (lo que existe para ese path) o pedir el endpoint.`;
    case "CAMPO_RECHAZADO":
      return `Sacar "${d.campo}" del body: el esquema es estricto y rechaza toda la petición.`;
    case "CAMPO_IGNORADO": {
      const ult = d.campo.split(".").pop().replace("[]", "");
      const norm = (x) => x.replace(/\{[^}]+\}/g, "{}");
      const dedicado = ep && contrato.endpoints.find((e) => norm(e.path).startsWith(`${norm(ep.path)}/`) && seg(e.path).some((s) => s === ult || (ult === "bookAssociations" && s === "books")) && e.method === "POST");
      return dedicado
        ? `No mandarlo en ${l.metodo}: usar ${dedicado.method} ${dedicado.path} (backend-preview/${dedicado.fuente}).`
        : `No mandarlo (se pierde) o pedir al backend que lo acepte.`;
    }
    case "FALTA_OBLIGATORIO":
      return `Mandar "${d.campo}" siempre.`;
    case "TIPO_DISTINTO":
      return `Convertir "${d.campo}" al tipo del backend.`;
    case "FALTA_HEADER":
      return `Mandar el header ${d.campo} (una clave por intento de operación).`;
    case "MULTIPART_CAMPO":
      return d.detalle.includes("JSON") ? "Mandar multipart/form-data." : `Usar el campo de archivo "${ep?.multipart?.campo}".`;
    case "RESPUESTA_FORMA":
      return "Leer la respuesta con la forma del contrato (ver CONTRATO-API.md).";
    case "CAMPO_RESPUESTA_INEXISTENTE":
      return "No depender de ese campo o pedirlo al backend.";
    default:
      return "";
  }
}
function coincideTexto(pf, patron) {
  const a = seg(pf);
  const b = seg(patron.replace(/\?.*$/, ""));
  if (b[0] === "..." || b[0] === "…") return a.slice(-(b.length - 1)).join("/") === b.slice(1).join("/") || a[a.length - 1] === b[b.length - 1];
  if (a.length < b.length) return false;
  return b.every((s, i) => esParam(s) ? true : a[i] === s);
}

/** Para un path inexistente, el endpoint que hace lo mismo (ej. …/reorder → PATCH …/{id} con displayOrder). */
function alternativa(l) {
  const a = seg(l.path);
  if (a.at(-1) !== "reorder") return null;
  const base = `/${a.slice(0, -1).join("/")}/{}`;
  return contrato.endpoints.find((e) => e.method === "PATCH" && coincide(base, e) !== null) ?? null;
}

function exceptuada(d) {
  return excepciones.find(
    (e) =>
      e.llamada === `${d.l.metodo} ${d.l.path ?? d.l.pathDinamico}` &&
      (!e.tipo || e.tipo === d.tipo) &&
      (!e.ubicacion || e.ubicacion === d.l.ubicacion) &&
      (!e.campo || e.campo === d.campo),
  );
}

function revisar(l, destino) {
  const out = [];
  if (!l.path) {
    out.push({ tipo: "PATH_DINAMICO", campo: "path", detalle: `path no resuelto: ${l.pathDinamico}` });
    return out.map((d) => ({ ...d, l, ep: null }));
  }
  const m = buscar(l);
  if (m.tipo === "sinPath") {
    out.push({ tipo: l.respaldo404 ? "PATH_INEXISTENTE_CON_RESPALDO" : "PATH_INEXISTENTE", campo: "path", detalle: l.respaldo404 ? "404; el front atrapa el 404 y sigue por otro camino (pide una llamada de más)" : "404 ROUTE_NOT_FOUND" });
    return out.map((d) => ({ ...d, l, ep: alternativa(l) }));
  }
  if (m.tipo === "sinMetodo") {
    const permitidos = [...new Set(m.eps.map((e) => e.method))].join(", ");
    out.push({ tipo: l.respaldo404 ? "PATH_INEXISTENTE_CON_RESPALDO" : "METODO_DISTINTO", campo: "método", detalle: `${l.metodo} no existe; el path acepta ${permitidos}`, permitidos, epAlt: m.eps[0] });
    return out.map((d) => ({ ...d, l, ep: d.epAlt }));
  }
  const ep = m.ep;
  // Body JSON / multipart
  if (ep.multipart) {
    if (!l.multipart) out.push({ tipo: "MULTIPART_CAMPO", campo: ep.multipart.campo, detalle: "el backend espera multipart/form-data y el front manda JSON o nada" });
    else {
      if (!l.multipart.abierto && !l.multipart.campos.includes(ep.multipart.campo))
        out.push({ tipo: "MULTIPART_CAMPO", campo: ep.multipart.campo, detalle: `el archivo debe ir en "${ep.multipart.campo}"; el front manda ${l.multipart.campos.join(", ") || "nada"}` });
      const props = ep.body?.properties || {};
      for (const c of l.multipart.campos) if (c !== ep.multipart.campo && !props[c]) out.push({ tipo: "CAMPO_IGNORADO", campo: c, detalle: "campo de formulario que el backend no lee" });
    }
  } else if (l.multipart) {
    out.push({ tipo: "MULTIPART_CAMPO", campo: "body", detalle: "el front manda multipart y el backend no lo procesa (espera JSON)" });
  } else if (l.body) {
    if (ep.body) comparar(l.body, ep.body, "", out, {});
    else if (l.body.tipo === "objeto" && Object.keys(l.body.campos).length)
      for (const k of Object.keys(l.body.campos)) out.push({ tipo: "CAMPO_IGNORADO", campo: k, detalle: "el endpoint no lee body" });
  } else if (ep.body?.required?.length) {
    out.push({ tipo: "FALTA_OBLIGATORIO", campo: "body", detalle: `el backend exige body con ${ep.body.required.join(", ")}` });
  }
  // Query
  const q = l.query || { claves: [] };
  const qprops = ep.query?.properties || {};
  for (const k of q.claves || []) {
    if (qprops[k]) continue;
    out.push({ tipo: ep.query?.["x-modo"] === "strict" ? "CAMPO_RECHAZADO" : "QUERY_IGNORADO", campo: `?${k}`, detalle: ep.query ? "el backend no lee ese parámetro" : "el endpoint no lee query" });
  }
  // Headers obligatorios
  for (const h of ep.headersObligatorios || []) {
    if (!(l.headers || []).some((x) => x.toLowerCase() === h.toLowerCase())) out.push({ tipo: "FALTA_HEADER", campo: h, detalle: "el backend lo exige" });
  }
  compararRespuesta(l, ep, out);
  return out.map((d) => ({ ...d, l, ep }));
}

for (const l of inventario.llamadas) {
  for (const d of revisar(l)) {
    const ex = exceptuada(d);
    if (ex) exceptuadas.push({ ...d, motivo: ex.motivo });
    else if (ORDEN.includes(d.tipo)) diferencias.push(d);
    else avisos.push(d);
  }
}
for (const l of inventario.detrasDeFlag || []) for (const d of revisar(l)) detrasDeFlag.push(d);

const peso = (t) => (ORDEN.includes(t) ? ORDEN.indexOf(t) : 100 + AVISOS.indexOf(t));
const ordenar = (xs) =>
  xs.sort((a, b) => peso(a.tipo) - peso(b.tipo) || (a.l.path ?? "").localeCompare(b.l.path ?? "") || a.l.metodo.localeCompare(b.l.metodo) || a.l.ubicacion.localeCompare(b.l.ubicacion, "en", { numeric: true }) || a.campo.localeCompare(b.campo));
ordenar(diferencias);
ordenar(avisos);
ordenar(exceptuadas);
ordenar(detrasDeFlag);

/* ───────────── Salida ───────────── */

const contar = (xs) => {
  const c = {};
  for (const d of xs) c[d.tipo] = (c[d.tipo] || 0) + 1;
  return c;
};
const esc = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
const frontTxt = (d) => {
  const ultimo = d.l.origenes?.[0]?.split(" ← ").pop();
  const o = ultimo && ultimo !== d.l.ubicacion ? ` ← ${ultimo}${d.l.origenes.length > 1 ? ` (+${d.l.origenes.length - 1})` : ""}` : "";
  return `\`${llamadaTxt(d.l)}\` — ${d.l.ubicacion}${o}${d.en && d.en !== d.l.ubicacion ? ` (lee en ${d.en})` : ""}`;
};
const backCol = (d) => (d.tipo.startsWith("PATH_INEXISTENTE") ? (d.ep ? `no existe; lo equivalente: ${back(d.ep)}` : "no existe") : back(d.ep));
const fila = (d) => `| ${d.tipo} | ${esc(frontTxt(d))} | ${esc(backCol(d) + (d.ep && /CAMPO|OBLIG|TIPO/.test(d.tipo) ? esquemaTxt(d.ep, d.campo.startsWith("?") ? "query" : "body") : ""))} | **${esc(d.campo)}**: ${esc(d.detalle)}. ${esc(d.tipo === "LECTURA_DEFENSIVA" ? "" : sugerencia(d, d.l, d.ep))} |`;

const md = [];
md.push("# Diferencias frontend ↔ contrato del backend");
md.push("");
md.push("> Generado por `npm run contrato:verificar` (scripts/contrato/inventario.mjs + verificar.mjs). No editar a mano.");
md.push(`> Contrato: backend-preview rama \`${contrato.backend.rama}\`, commit \`${contrato.backend.commit.slice(0, 7)}\` (docs/revision/contrato-api.json).`);
md.push(`> Flags de producción leídos de .env.production: ${Object.entries(inventario.flagsProduccion).map(([k, v]) => `${k}=${v}`).join(", ")}.`);
md.push("");
md.push(`**${diferencias.length} diferencias** (hacen fallar la verificación) · ${avisos.length} avisos · ${detrasDeFlag.length} detrás de flag · ${exceptuadas.length} exceptuadas · ${inventario.llamadas.length} llamadas analizadas.`);
md.push("");
md.push("| Tipo | Cantidad |");
md.push("|---|---|");
for (const [t, n] of Object.entries(contar(diferencias)).sort((a, b) => peso(a[0]) - peso(b[0]))) md.push(`| ${t} | ${n} |`);
md.push("");
md.push("Orden: primero lo que rompe guardados o pierde datos (404, 400, campos descartados), después lecturas de respuesta.");
md.push("");
md.push("## Diferencias");
md.push("");
md.push("| Tipo | Llamada front (método path, archivo:línea ← origen) | Contrato backend (archivo:línea) | Qué cambiar |");
md.push("|---|---|---|---|");
for (const d of diferencias) md.push(fila(d));
if (!diferencias.length) md.push("| — | — | — | Sin diferencias. |");
md.push("");
md.push("## Detrás de flag (no cuentan como error)");
md.push("");
if (!detrasDeFlag.length) md.push("Ninguna: con las flags de `.env.production` todas las llamadas al backend están activas (por ejemplo `CONFERENCIAS_MOCKS=false` hace que `/public/conferences` y `/admin/conferences` se llamen de verdad).");
else {
  md.push("| Tipo | Llamada front | Contrato backend | Detalle |");
  md.push("|---|---|---|---|");
  for (const d of detrasDeFlag) md.push(`| ${d.tipo} | ${esc(frontTxt(d))} | ${esc(back(d.ep))} | ${esc(d.campo)}: ${esc(d.detalle)} (flag: ${esc(d.l.flag)}) |`);
}
md.push("");
md.push("## Avisos (no hacen fallar)");
md.push("");
md.push("| Tipo | Llamada front | Contrato backend | Detalle |");
md.push("|---|---|---|---|");
for (const d of avisos) md.push(`| ${d.tipo} | ${esc(frontTxt(d))} | ${esc(back(d.ep))} | **${esc(d.campo)}**: ${esc(d.detalle)} |`);
if (!avisos.length) md.push("| — | — | — | — |");
md.push("");
md.push("## Exceptuadas (scripts/contrato/excepciones.json)");
md.push("");
if (!exceptuadas.length) md.push("Ninguna.");
else for (const d of exceptuadas) md.push(`- ${d.tipo} ${llamadaTxt(d.l)} (${d.l.ubicacion}) ${d.campo}: ${esc(d.motivo)}`);
md.push("");
md.push("## Llamadas fuera del backend");
md.push("");
for (const e of inventario.externas || []) md.push(`- ${e.en}: fetch a \`${e.url}\` (no es el backend; no se compara).`);
md.push("");
md.push("## Limitaciones del extractor");
md.push("");
md.push(
  [
    "- Análisis estático: evalúa valores de forma abstracta. Lo que no puede resolver queda como `desconocido` (no se compara) o como body `abierto` (aviso BODY_ABIERTO: puede haber claves que no ve).",
    "- Sigue parámetros hacia quien llama (servicio → thunk de Redux → página) hasta 8 saltos y 400 variantes por llamada. Llamadas vía `dispatch` dinámico, props de componentes o callbacks guardados en estado no se siguen.",
    "- Las ramas `if`/`?:` se resuelven solo cuando la condición es una variable simple (`editingId`, `!editingId`) que también decide qué llamada se hace; en el resto los campos quedan como opcionales (aviso OBLIGATORIO_CONDICIONAL si el backend los exige).",
    "- No valida largos, rangos, formatos (uuid, fecha) ni regex: solo tipos, enums con valor literal, claves y obligatoriedad.",
    "- Las lecturas de la respuesta se siguen hasta 2 funciones locales; si la respuesta pasa por Redux y se lee en un componente, esas lecturas no se ven.",
    "- Un mismo `api()` con path armado en tiempo de ejecución (fuera de plantillas y constantes) queda como PATH_DINAMICO.",
    "- Los esquemas del contrato no dicen qué valida el servicio después de Zod (reglas de negocio): ver CONTRATO-API.md, sección \"Semántica que importa al frontend\".",
  ].join("\n"),
);
md.push("");
fs.writeFileSync(path.join(DOCS, "DIFERENCIAS-CONTRATO.md"), md.join("\n"));

// Consola
const c = contar(diferencias);
console.log(`[verificar] contrato ${contrato.backend.commit.slice(0, 7)} · ${inventario.llamadas.length} llamadas`);
for (const d of diferencias) console.log(`  ✗ ${d.tipo.padEnd(30)} ${llamadaTxt(d.l)}  ${d.campo}  (${d.l.ubicacion})`);
console.log(`[verificar] ${diferencias.length} diferencias ${JSON.stringify(c)} · ${avisos.length} avisos ${JSON.stringify(contar(avisos))} · ${detrasDeFlag.length} detrás de flag · ${exceptuadas.length} exceptuadas`);
console.log("[verificar] detalle → docs/revision/DIFERENCIAS-CONTRATO.md");
process.exitCode = diferencias.length ? 1 : 0;
