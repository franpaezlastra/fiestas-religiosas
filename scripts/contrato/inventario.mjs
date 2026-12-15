/**
 * Inventario de TODAS las llamadas del frontend al backend (src/**), para compararlas con el
 * contrato (verificar.mjs). Escribe docs/revision/inventario-front.json (determinista).
 *
 * Cómo funciona (sin dependencias nuevas: acorn + acorn-jsx ya vienen con eslint):
 *  1. Parsea cada .js/.jsx de src (excepto *Mock.js y mockDb.js, que no hablan con el backend).
 *  2. Busca las llamadas a los transportes de src/services/apiClient.js: api(path, opciones) y
 *     uploadWithProgress(path, formData, ...). Los envoltorios (llamar, subir, json(...), qs(...),
 *     uploadImages, etc.) no se listan a mano: se "inlinean" evaluando su código.
 *  3. Evalúa de forma abstracta path, método, body, headers, query y { raw }. Cuando un valor sale de
 *     un parámetro (ej. el body de celebrationsService.update(id, body)), busca quién llama a esa
 *     función (servicio → thunk de Redux → página) y vuelve a evaluar con esos argumentos. Cada
 *     camino distinto es una "variante" con su origen (archivo:línea de la página).
 *  4. Mira qué lee el código de la respuesta (res.data, res.pagination, .items, .map…) siguiendo
 *     variables, desestructuración, Promise.all, .then/.catch y funciones locales (hasta 2 niveles).
 *  5. Marca "detrás de flag" las llamadas que solo corren con *_MOCKS=true (según .env.production)
 *     o con una capacidad (*_CAPS / capacidades) que en el adaptador real vale lo contrario.
 * Límites conocidos: ver la sección "Limitaciones" de DIFERENCIAS-CONTRATO.md.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as acorn from "acorn";
import jsx from "acorn-jsx";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.resolve(HERE, "..", "..");
const SRC = path.join(FRONTEND, "src");
const OUT = path.join(FRONTEND, "docs", "revision", "inventario-front.json");
const Parser = acorn.Parser.extend(jsx());
const MAX_VARIANTES = 400;
const MAX_PROF = 14;

/* ───────────── 1. Parseo ───────────── */

const files = new Map(); // ruta absoluta → registro
function listar(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listar(p));
    else if (/\.(js|jsx)$/.test(e.name) && !/Mock\.js$|^mockDb\.js$/.test(e.name)) out.push(p);
  }
  return out;
}
const relFront = (abs) => path.relative(FRONTEND, abs).split(path.sep).join("/");

for (const abs of listar(SRC)) {
  const src = fs.readFileSync(abs, "utf8");
  let ast;
  try {
    ast = Parser.parse(src, { ecmaVersion: "latest", sourceType: "module", locations: true });
  } catch (e) {
    console.warn(`[inventario] no pude parsear ${relFront(abs)}: ${e.message}`);
    continue;
  }
  const rec = { abs, rel: relFront(abs), ast, src };
  enlazar(ast, null, rec);
  files.set(abs, rec);
}

function hijos(node) {
  const out = [];
  for (const k of Object.keys(node)) {
    if (k === "_p" || k === "_f" || k === "loc") continue;
    const v = node[k];
    if (Array.isArray(v)) for (const c of v) c && typeof c.type === "string" && out.push(c);
    else if (v && typeof v.type === "string") out.push(v);
  }
  return out;
}
function enlazar(node, parent, rec) {
  node._p = parent;
  node._f = rec;
  for (const c of hijos(node)) enlazar(c, node, rec);
}
function recorrer(node, fn) {
  if (fn(node) === false) return;
  for (const c of hijos(node)) recorrer(c, fn);
}
const esFuncion = (n) => n && /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(n.type);
const loc = (n) => `${n._f.rel}:${n.loc.start.line}`;
function funcionDe(node) {
  for (let p = node._p; p; p = p._p) if (esFuncion(p)) return p;
  return null;
}

/* ───────────── 2. Resolución de nombres ───────────── */

function nombresDePatron(pat, acc = [], ruta = []) {
  if (!pat) return acc;
  if (pat.type === "Identifier") acc.push({ name: pat.name, ruta, node: pat });
  else if (pat.type === "AssignmentPattern") {
    // el valor por defecto es de ESE nombre solo si la izquierda es un Identifier ({ a, b } = {} no da default a b)
    nombresDePatron(pat.left, acc, ruta);
    if (pat.left.type === "Identifier") acc.at(-1).def = pat.right;
  }
  else if (pat.type === "ObjectPattern")
    for (const p of pat.properties) {
      if (p.type === "RestElement") nombresDePatron(p.argument, acc, [...ruta, "…"]);
      else nombresDePatron(p.value, acc, [...ruta, p.key.name ?? p.key.value]);
    }
  else if (pat.type === "ArrayPattern") pat.elements.forEach((e, i) => e && nombresDePatron(e, acc, [...ruta, `[${i}]`]));
  else if (pat.type === "RestElement") nombresDePatron(pat.argument, acc, [...ruta, "…"]);
  return acc;
}

function declsEnBloque(stmts, name) {
  for (const st0 of stmts) {
    const st = st0.type === "ExportNamedDeclaration" || st0.type === "ExportDefaultDeclaration" ? st0.declaration || st0 : st0;
    if (st.type === "VariableDeclaration")
      for (const d of st.declarations) {
        const n = nombresDePatron(d.id).find((x) => x.name === name);
        if (n) return { kind: "var", decl: d, ruta: n.ruta };
      }
    if (st.type === "FunctionDeclaration" && st.id?.name === name) return { kind: "func", fn: st };
    if (st.type === "ImportDeclaration")
      for (const s of st.specifiers)
        if (s.local.name === name)
          return { kind: "import", source: st.source.value, imported: s.imported?.name ?? (s.type === "ImportDefaultSpecifier" ? "default" : "*"), file: st._f };
  }
  return null;
}

/** Dónde está declarado el identificador `node` (respetando el alcance léxico). */
function resolver(node) {
  const name = node.name;
  for (let p = node._p, prev = node; p; prev = p, p = p._p) {
    if (esFuncion(p)) {
      for (let i = 0; i < p.params.length; i += 1) {
        const n = nombresDePatron(p.params[i]).find((x) => x.name === name);
        if (n) return { kind: "param", fn: p, idx: i, ruta: n.ruta, def: n.def };
      }
      if (p.type === "FunctionExpression" && p.id?.name === name) return { kind: "func", fn: p };
    }
    if (p.type === "BlockStatement" || p.type === "Program") {
      const d = declsEnBloque(p.body, name);
      if (d) return d;
    }
    if ((p.type === "ForOfStatement" || p.type === "ForInStatement") && p.left.type === "VariableDeclaration") {
      if (nombresDePatron(p.left.declarations[0].id).some((x) => x.name === name)) return { kind: "forof", of: p.right };
    }
    if (p.type === "CatchClause" && p.param?.name === name) return { kind: "catch" };
    void prev;
  }
  return null;
}

function resolverModulo(desde, spec) {
  if (!spec.startsWith(".")) return null;
  const base = path.resolve(path.dirname(desde.abs), spec);
  for (const c of [base, `${base}.js`, `${base}.jsx`, path.join(base, "index.js")]) if (files.has(c)) return files.get(c);
  return null;
}

/** Busca una exportación de nivel superior (función o const) en un archivo. */
function exportacion(rec, name) {
  for (const st of rec.ast.body) {
    const d = st.type === "ExportNamedDeclaration" ? st.declaration : null;
    if (!d) continue;
    if (d.type === "FunctionDeclaration" && d.id.name === name) return { kind: "func", fn: d };
    if (d.type === "VariableDeclaration") for (const v of d.declarations) if (v.id.name === name) return { kind: "var", decl: v, ruta: [] };
  }
  return null;
}

/** Declaración real siguiendo imports. */
function resolverHasta(node) {
  let r = resolver(node);
  let guard = 0;
  while (r?.kind === "import" && guard++ < 5) {
    const rec = resolverModulo(r.file, r.source);
    if (!rec || r.imported === "*" || r.imported === "default") return r;
    r = exportacion(rec, r.imported) || r;
    if (r.kind === "import") break;
  }
  return r;
}

/** Si el nodo es (o apunta a) una función, la devuelve. */
function comoFuncion(node) {
  if (!node) return null;
  if (esFuncion(node)) return node;
  if (node.type === "Identifier") {
    const r = resolverHasta(node);
    if (r?.kind === "func") return r.fn;
    if (r?.kind === "var" && r.ruta.length === 0 && esFuncion(r.decl.init)) return r.decl.init;
    // thunk de Redux: const T = createAsyncThunk("x", async (arg) => …)
    if (r?.kind === "var" && r.ruta.length === 0 && r.decl.init?.type === "CallExpression" && r.decl.init.callee.name === "createAsyncThunk")
      return esFuncion(r.decl.init.arguments[1]) ? r.decl.init.arguments[1] : null;
  }
  if (node.type === "MemberExpression" && node.object.type === "Identifier" && !node.computed) {
    const obj = propiedadDeObjeto(node.object, node.property.name);
    if (obj) return comoFuncion(obj);
  }
  return null;
}

/** `X.m` → el nodo valor de la propiedad m del objeto literal X (si X es un const objeto). */
function propiedadDeObjeto(idNode, prop) {
  const obj = objetoLiteral(resolverHasta(idNode));
  if (!obj) return null;
  const p = obj.properties.find((q) => q.type === "Property" && (q.key.name ?? q.key.value) === prop);
  return p ? p.value : null;
}
/** Sigue `export const X = mod.X` y `const mod = FLAG ? mock : api` (src/services/index.js) hasta el objeto literal real. */
function objetoLiteral(r, guard = 0) {
  if (!r || guard > 6 || r.kind !== "var" || r.ruta.length) return null;
  const init = r.decl.init;
  if (init?.type === "ObjectExpression") return init;
  if (init?.type === "MemberExpression" && !init.computed && init.object.type === "Identifier") {
    const base = resolver(init.object);
    let modulo = null;
    if (base?.kind === "import" && base.imported === "*") modulo = resolverModulo(base.file, base.source);
    if (base?.kind === "var" && base.decl.init?.type === "ConditionalExpression") {
      const alt = base.decl.init.alternate; // FLAG ? simulado : real
      const ra = alt.type === "Identifier" ? resolver(alt) : null;
      if (ra?.kind === "import" && ra.imported === "*") modulo = resolverModulo(ra.file, ra.source);
    }
    if (modulo) return objetoLiteral(exportacion(modulo, init.property.name), guard + 1);
  }
  return null;
}

/* ───────────── 3. Quién llama a cada función ───────────── */

const todasLasLlamadas = [];
for (const rec of files.values())
  recorrer(rec.ast, (n) => {
    if (n.type === "CallExpression") todasLasLlamadas.push(n);
  });

const cacheLlamadores = new Map();
/** Sitios de llamada de una función: por nombre (declaración, const, thunk) o como método X.m. */
function llamadores(fn) {
  if (cacheLlamadores.has(fn)) return cacheLlamadores.get(fn);
  const out = [];
  const p = fn._p;
  const nombres = [];
  if (fn.type === "FunctionDeclaration" && fn.id) nombres.push(fn.id.name);
  if (p?.type === "VariableDeclarator" && p.id.type === "Identifier") nombres.push(p.id.name);
  // thunk: const T = createAsyncThunk("x", fn)
  if (p?.type === "CallExpression" && p.callee.name === "createAsyncThunk" && p.arguments[1] === fn && p._p?.type === "VariableDeclarator")
    nombres.push(p._p.id.name);
  const metodos = []; // [objName, prop]
  if (p?.type === "Property" && p._p?.type === "ObjectExpression" && p._p._p?.type === "VariableDeclarator")
    metodos.push([p._p._p.id.name, p.key.name ?? p.key.value]);
  // métodos que apuntan a la función por nombre: { upload: uploadImages }
  for (const nombre of [...nombres]) {
    for (const rec of files.values())
      recorrer(rec.ast, (n) => {
        if (n.type === "Property" && n.value.type === "Identifier" && n.value.name === nombre && n._p?._p?.type === "VariableDeclarator")
          if (comoFuncion(n.value) === fn) metodos.push([n._p._p.id.name, n.key.name ?? n.key.value]);
      });
  }
  for (const c of todasLasLlamadas) {
    const cal = c.callee;
    if (cal.type === "Identifier" && nombres.includes(cal.name)) {
      if (comoFuncion(cal) === fn) out.push(c);
    } else if (cal.type === "MemberExpression" && !cal.computed && cal.object.type === "Identifier") {
      if (metodos.some(([o, m]) => o === cal.object.name && m === cal.property.name) && comoFuncion(cal) === fn) out.push(c);
    }
  }
  cacheLlamadores.set(fn, out);
  return out;
}

/* ───────────── 4. Evaluación abstracta ───────────── */

const UNK = (motivo, needs) => ({ k: "unk", motivo, needs });
const lit = (t, v) => ({ k: "lit", t, v });

function union(vals) {
  const flat = [];
  for (const v of vals) if (v) (v.k === "union" ? flat.push(...v.opts) : flat.push(v));
  if (flat.length === 1) return flat[0];
  return { k: "union", opts: flat };
}
function objDe(props, abierto = false, motivo) {
  return { k: "obj", props, abierto, motivo };
}
/** Combina variantes de objeto (de un condicional): las claves que no están en todas quedan opcionales. */
function unirObjetos(vals) {
  const objs = vals.filter((v) => v.k === "obj");
  const props = new Map();
  for (const o of objs)
    for (const [k, v] of o.props) {
      const prev = props.get(k);
      props.set(k, { val: prev ? union([prev.val, v.val]) : v.val, cond: (prev?.cond ?? false) || v.cond || objs.some((x) => !x.props.has(k)) });
    }
  const abierto = vals.some((v) => (v.k === "obj" ? v.abierto : !(v.k === "lit" && (v.t === "undefined" || v.t === "null"))));
  return objDe(props, abierto, abierto ? vals.find((v) => v.k !== "obj")?.motivo : undefined);
}

class Frame {
  constructor(fn, map, parent, sitio) {
    this.fn = fn;
    this.map = map; // nombre de param → { node, frame } | { val }
    this.parent = parent;
    this.sitio = sitio; // CallExpression que creó este frame (expansión o inline)
    this.exp = parent?.exp ?? null; // expansiones de la variante: función → frame con sus argumentos
  }
  buscar(fn) {
    for (let f = this; f; f = f.parent) if (f.fn === fn) return f;
    return this.exp?.get(fn) ?? null;
  }
  profundidad() {
    let d = 0;
    for (let f = this; f; f = f.parent) d += 1;
    return d;
  }
}

/** Ata los parámetros de `fn` a los argumentos de la llamada `call` (evaluados en `frameLlamador`). */
function atar(fn, call, frameLlamador, parent) {
  const map = new Map();
  fn.params.forEach((pat, i) => {
    for (const n of nombresDePatron(pat)) {
      const arg = call.arguments[i];
      if (arg && arg.type !== "SpreadElement") map.set(n.name, { node: arg, frame: frameLlamador, ruta: n.ruta, def: n.def });
      else if (n.def) map.set(n.name, { node: n.def, frame: null, ruta: [], esDefault: true });
      else map.set(n.name, { val: lit("undefined") });
    }
  });
  return new Frame(fn, map, parent, call);
}

function getRuta(val, ruta) {
  let v = val;
  for (const r of ruta) {
    if (r === "…") return UNK("resto");
    if (r.startsWith("[")) v = v.k === "arr" ? v.elem || UNK("elemento") : UNK("elemento");
    else v = prop(v, r);
  }
  return v;
}
function prop(v, k) {
  if (!v) return UNK("?");
  if (v.k === "obj") {
    const p = v.props.get(k);
    if (p) return p.cond ? union([p.val, lit("undefined")]) : p.val;
    return v.abierto ? UNK(`propiedad ${k} de objeto abierto`, v.needs) : lit("undefined");
  }
  if (v.k === "union") return union(v.opts.map((o) => prop(o, k)));
  if (v.k === "lit" && (v.t === "undefined" || v.t === "null")) return lit("undefined");
  return UNK(`propiedad ${k}`, v.needs);
}

class Ctx {
  constructor(supuestos = new Map()) {
    this.needs = new Set();
    this.prof = 0;
    // Condiciones que valen en esta variante: si la página llama a update(...) dentro de
    // `editingId ? update(...) : create(...)`, en esa variante `editingId` es verdadero.
    this.supuestos = supuestos;
  }
}

/** Clave estable de la variable de un Identifier (para los supuestos). */
function claveVariable(id) {
  const r = resolver(id);
  if (r?.kind === "var") return `v:${r.decl._f.rel}:${r.decl.start}`;
  if (r?.kind === "param") return `p:${r.fn._f.rel}:${r.fn.start}:${id.name}`;
  return null;
}
/** `x` → { clave, valor: true }; `!x` → { clave, valor: false }. */
function testSimple(test, frame) {
  let valor = true;
  let t = test;
  while (t.type === "UnaryExpression" && t.operator === "!") {
    valor = !valor;
    t = t.argument;
  }
  if (t.type !== "Identifier") return null;
  // un parámetro atado a una variable del llamador hereda sus supuestos: aBody(form, isNew)
  for (let i = 0; frame && i < 8; i += 1) {
    const r = resolver(t);
    if (r?.kind !== "param") break;
    const f = frame.buscar(r.fn);
    const b = f?.map.get(t.name);
    if (!b?.node || b.esDefault || b.ruta?.length || b.node.type !== "Identifier") break;
    t = b.node;
    frame = b.frame;
  }
  const clave = claveVariable(t);
  return clave ? { clave, valor } : null;
}
/** Supuestos que implica estar en `sitio` (ramas de if / ?: dentro de su función). */
function supuestosDe(sitios) {
  const out = new Map();
  for (const sitio of sitios) {
    for (let c = sitio, p = sitio._p; p && !esFuncion(c); c = p, p = p._p) {
      if ((p.type === "ConditionalExpression" || p.type === "IfStatement") && c !== p.test) {
        const t = testSimple(p.test);
        if (t) out.set(t.clave, c === p.consequent ? t.valor : !t.valor);
      }
    }
  }
  return out;
}
/** Valor de una condición según los supuestos (true/false), o null si no se sabe. */
function porSupuesto(test, ctx, frame) {
  const t = testSimple(test, frame);
  if (t && ctx?.supuestos?.has(t.clave)) return ctx.supuestos.get(t.clave) === t.valor;
  // flags de producción y capacidades del adaptador real (ej. SHOP_CAPS.productoDeLibro)
  const f = valorFlag(test);
  return typeof f === "boolean" ? f : null;
}
/** false si alguna rama que encierra a `nodo` (hasta `ambito`) es imposible según los supuestos. */
function ramaPosible(nodo, ambito, ctx, frame) {
  for (let c = nodo, p = nodo._p; p && p !== ambito; c = p, p = p._p) {
    if ((p.type === "ConditionalExpression" || p.type === "IfStatement") && c !== p.test) {
      const v = porSupuesto(p.test, ctx, frame);
      if (v !== null && v !== (c === p.consequent)) return false;
    }
  }
  return true;
}

function ev(node, frame, ctx) {
  if (!node) return lit("undefined");
  if (ctx.prof > 60) return UNK("profundidad");
  ctx.prof += 1;
  try {
    const v = ev0(node, frame, ctx);
    if ((node.type === "Identifier" || node.type === "MemberExpression" || node.type === "ChainExpression") && tieneFalsos(v) && garantizado(node)) return sinFalsos(v);
    return v;
  } finally {
    ctx.prof -= 1;
  }
}

/* Estrechamiento: dentro de `if (x) …`, `x && …`, `c ? x : …` o después de `if (!x) return;`,
   x no es null/undefined/false. */
const esFalso = (x) => x.k === "lit" && (x.t === "null" || x.t === "undefined" || (x.t === "boolean" && x.v === false));
const tieneFalsos = (v) => (v.k === "union" ? v.opts.some(esFalso) : esFalso(v));
function sinFalsos(v) {
  const o = v.k === "union" ? v.opts.filter((x) => !esFalso(x)) : esFalso(v) ? [] : [v];
  return o.length ? union(o) : UNK("valor estrechado");
}
const textoNodo = (n) => n._f.src.slice(n.start, n.end).replace(/\s+/g, "").replace(/\?\./g, ".");
function implicaVerdadero(test, t) {
  if (textoNodo(test) === t) return true;
  if (test.type === "LogicalExpression" && test.operator === "&&") return implicaVerdadero(test.left, t) || implicaVerdadero(test.right, t);
  if (test.type === "CallExpression" && test.callee.type === "MemberExpression" && test.callee.property.name === "includes" && test.arguments[0] && textoNodo(test.arguments[0]) === t) return true;
  return false;
}
function implicaFalso(test, t) {
  if (test.type === "UnaryExpression" && test.operator === "!" && textoNodo(test.argument) === t) return true;
  if (test.type === "LogicalExpression" && test.operator === "||") return implicaFalso(test.left, t) || implicaFalso(test.right, t);
  return false;
}
const esSalida = (s) => {
  const b = s.type === "BlockStatement" ? s.body[s.body.length - 1] : s;
  return Boolean(b && (b.type === "ReturnStatement" || b.type === "ThrowStatement"));
};
function garantizado(node) {
  const t = textoNodo(node);
  for (let c = node, p = node._p; p; c = p, p = p._p) {
    if ((p.type === "IfStatement" || p.type === "ConditionalExpression") && c !== p.test) {
      if (c === p.consequent && implicaVerdadero(p.test, t)) return true;
      if (c === p.alternate && implicaFalso(p.test, t)) return true;
    }
    if (p.type === "LogicalExpression" && p.operator === "&&" && c === p.right && implicaVerdadero(p.left, t)) return true;
    if (p.type === "BlockStatement" || p.type === "Program") {
      for (const st of p.body) {
        if (st === c) break;
        if (st.type === "IfStatement" && !st.alternate && implicaFalso(st.test, t) && esSalida(st.consequent)) return true;
      }
    }
    if (esFuncion(p)) break;
  }
  return false;
}

const METODOS_STRING = new Set(["trim", "toLowerCase", "toUpperCase", "slice", "padStart", "replace", "toISOString", "toFixed", "join", "substring", "trimEnd", "trimStart"]);

function ev0(node, frame, ctx) {
  switch (node.type) {
    case "Literal":
      if (node.value === null) return lit("null");
      return lit(typeof node.value, node.value);
    case "TemplateLiteral":
      return node.expressions.length ? lit("string") : lit("string", node.quasis[0].value.cooked);
    case "ParenthesizedExpression":
    case "AwaitExpression":
    case "ChainExpression":
      return ev(node.expression ?? node.argument, frame, ctx);
    case "ObjectExpression": {
      const props = new Map();
      let abierto = false;
      let motivo;
      for (const p of node.properties) {
        if (p.type === "SpreadElement") {
          const v = ev(p.argument, frame, ctx);
          const vs = v.k === "union" ? unirObjetos(v.opts) : v;
          if (vs.k === "obj") {
            for (const [k, pv] of vs.props) props.set(k, { ...pv });
            if (vs.abierto) {
              abierto = true;
              motivo = vs.motivo;
            }
          } else if (!(vs.k === "lit" && (vs.t === "undefined" || vs.t === "null"))) {
            abierto = true;
            motivo = `spread de ${fuente(p.argument)}`;
          }
          continue;
        }
        const k = p.computed ? (p.key.type === "Literal" ? p.key.value : null) : p.key.name ?? p.key.value;
        if (k == null) {
          abierto = true;
          motivo = "clave calculada";
          continue;
        }
        props.set(String(k), { val: p.shorthand ? ev(p.value, frame, ctx) : ev(p.value, frame, ctx), cond: false, node: p });
      }
      return objDe(props, abierto, motivo);
    }
    case "ArrayExpression": {
      const elems = node.elements.filter(Boolean).map((e) => (e.type === "SpreadElement" ? arrElem(ev(e.argument, frame, ctx)) : ev(e, frame, ctx)));
      return { k: "arr", elem: elems.length ? unirSiObjetos(elems) : null };
    }
    case "Identifier":
      if (node.name === "undefined") return lit("undefined");
      return evIdent(node, frame, ctx);
    case "MemberExpression": {
      if (!node.computed && node.property.name === "length") return lit("number");
      const o = ev(node.object, frame, ctx);
      if (node.computed) {
        if (node.property.type === "Literal" && typeof node.property.value === "string") return prop(o, node.property.value);
        if (o.k === "arr") return o.elem || UNK("elemento");
        return UNK("acceso calculado", o.needs);
      }
      return prop(o, node.property.name);
    }
    case "LogicalExpression": {
      const l = ev(node.left, frame, ctx);
      const r = ev(node.right, frame, ctx);
      if (node.operator === "&&") return union([r, lit("boolean")].filter((x) => x.k !== "lit" || x.t !== "boolean" || r.k === "lit"));
      return union([l, r]);
    }
    case "ConditionalExpression": {
      const v = porSupuesto(node.test, ctx, frame);
      if (v !== null) return ev(v ? node.consequent : node.alternate, frame, ctx);
      return union([ev(node.consequent, frame, ctx), ev(node.alternate, frame, ctx)]);
    }
    case "UnaryExpression":
      if (node.operator === "!") return lit("boolean");
      if (node.operator === "typeof") return lit("string");
      if (node.operator === "-" || node.operator === "+") return lit("number");
      if (node.operator === "void") return lit("undefined");
      return UNK("unario");
    case "BinaryExpression":
      if (["===", "!==", "==", "!=", "<", ">", "<=", ">=", "in", "instanceof"].includes(node.operator)) return lit("boolean");
      if (node.operator === "+") {
        const l = ev(node.left, frame, ctx);
        const r = ev(node.right, frame, ctx);
        if ((l.k === "lit" && l.t === "string") || (r.k === "lit" && r.t === "string")) return lit("string");
        if (l.k === "lit" && l.t === "number" && r.k === "lit" && r.t === "number") return lit("number");
        return UNK("suma");
      }
      return lit("number");
    case "NewExpression":
      if (node.callee.name === "FormData") return { k: "form", campos: new Map(), abierto: false, decl: null };
      if (node.callee.name === "URLSearchParams") return { k: "usp", init: node.arguments[0] ? ev(node.arguments[0], frame, ctx) : objDe(new Map()) };
      if (node.callee.name === "Date") return { k: "date" };
      return UNK(`new ${node.callee.name}`);
    case "CallExpression":
      return evCall(node, frame, ctx);
    case "ArrowFunctionExpression":
    case "FunctionExpression":
      return { k: "fn", fn: node };
    case "AssignmentExpression":
      return ev(node.right, frame, ctx);
    case "SequenceExpression":
      return ev(node.expressions.at(-1), frame, ctx);
    default:
      return UNK(node.type);
  }
}

function arrElem(v) {
  if (v.k === "arr") return v.elem || UNK("elemento");
  return UNK("spread de lista");
}
function unirSiObjetos(vals) {
  if (vals.every((v) => v.k === "obj")) return unirObjetos(vals);
  return union(vals);
}
const fuente = (n) => n._f.src.slice(n.start, n.end).replace(/\s+/g, " ").slice(0, 60);

function evIdent(node, frame, ctx) {
  const r = resolver(node);
  if (!r) return UNK(`global ${node.name}`);
  if (r.kind === "param") {
    const f = frame?.buscar(r.fn);
    if (f) {
      const b = f.map.get(node.name);
      if (!b) return UNK("param");
      if (b.val) return b.val;
      const base = ev(b.node, b.esDefault ? f : b.frame, ctx);
      return getRuta(base, b.ruta);
    }
    if (r.def) return ev(r.def, frame, ctx);
    if (llamadores(r.fn).length && !esCallback(r.fn)) {
      ctx.needs.add(r.fn);
      return UNK(`parámetro ${node.name}`, r.fn);
    }
    return UNK(`parámetro ${node.name} sin llamadas`);
  }
  if (r.kind === "var") {
    if (!r.decl.init) return UNK("sin valor inicial");
    let base = ev(r.decl.init, frame, ctx);
    if (r.ruta.length) return getRuta(base, r.ruta);
    if (base.k === "obj") base = conAsignaciones(base, r.decl, node.name, frame, ctx);
    if (base.k === "form") base = conAppends(base, r.decl, node.name, frame, ctx);
    if (base.k === "usp") base = { ...base, sets: setsDe(r.decl, node.name) };
    return base;
  }
  if (r.kind === "func") return { k: "fn", fn: r.fn };
  if (r.kind === "import") {
    const rec = resolverModulo(r.file, r.source);
    const e = rec && r.imported !== "*" ? exportacion(rec, r.imported) : null;
    if (e?.kind === "func") return { k: "fn", fn: e.fn };
    if (e?.kind === "var" && e.decl.init) return ev(e.decl.init, frame, ctx);
    return UNK(`import ${node.name}`);
  }
  if (r.kind === "forof") return arrElem(ev(r.of, frame, ctx));
  return UNK(r.kind);
}

/** Una función pasada como callback (.map(x => …), onClick, etc.) no se expande hacia sus llamadores. */
function esCallback(fn) {
  const p = fn._p;
  return p?.type === "CallExpression" && p.arguments.includes(fn) && !(p.callee.name === "createAsyncThunk");
}

/** Ámbito donde vive una declaración (función o programa). */
function ambitoDe(decl) {
  return funcionDe(decl) || decl._f.ast;
}
function esIncondicional(stmtNode, ambito) {
  // la sentencia es hija directa del cuerpo del ámbito
  let s = stmtNode;
  while (s._p && s._p.type !== "BlockStatement" && s._p.type !== "Program") s = s._p;
  const bloque = s._p;
  return bloque && (bloque === ambito.body || bloque === ambito) && !esFuncion(funcionEntre(stmtNode, ambito));
}
/** true si todas las ramas que encierran a `node` (hasta `ambito`) se cumplen según los supuestos. */
function guardasCumplidas(node, ambito, ctx, frame) {
  let alguna = false;
  for (let c = node, p = node._p; p && p !== ambito; c = p, p = p._p) {
    if (p === ambito.body) break;
    if (p.type === "IfStatement" && c !== p.test) {
      const v = porSupuesto(p.test, ctx, frame);
      if (v === null || v !== (c === p.consequent)) return false;
      alguna = true;
    } else if (!["BlockStatement", "ExpressionStatement", "AssignmentExpression"].includes(p.type)) return false;
  }
  return alguna;
}
function funcionEntre(node, ambito) {
  for (let p = node._p; p && p !== ambito; p = p._p) if (esFuncion(p)) return p;
  return null;
}
function refsMismaVariable(nombre, decl, cb) {
  const amb = ambitoDe(decl);
  recorrer(amb, (n) => {
    if (n.type === "Identifier" && n.name === nombre && n !== decl.id) {
      const r = resolver(n);
      if (r?.kind === "var" && r.decl === decl) cb(n, amb);
    }
  });
}

/** `body.x = v`, `delete body.x`, `Object.assign(body, …)` después de `const body = {…}`. */
function conAsignaciones(base, decl, nombre, frame, ctx) {
  const props = new Map([...base.props].map(([k, v]) => [k, { ...v }]));
  let abierto = base.abierto;
  let motivo = base.motivo;
  refsMismaVariable(nombre, decl, (ref, amb) => {
    if (!ramaPosible(ref, amb, ctx, frame)) return;
    const m = ref._p;
    if (m?.type === "MemberExpression" && m.object === ref && !m.computed) {
      const k = m.property.name;
      const a = m._p;
      if (a?.type === "AssignmentExpression" && a.left === m) {
        const cond = !esIncondicional(a, amb) && !guardasCumplidas(a, amb, ctx, frame);
        const prev = props.get(k);
        props.set(k, { val: prev && cond ? union([prev.val, ev(a.right, frame, ctx)]) : ev(a.right, frame, ctx), cond: cond && !(prev && !prev.cond), node: a });
      } else if (a?.type === "UnaryExpression" && a.operator === "delete" && props.has(k)) {
        props.get(k).cond = true;
      } else if (a?.type === "MemberExpression" && a.object === m && !a.computed && a._p?.type === "AssignmentExpression" && a._p.left === a) {
        // body.gallery.coverMediaId = …
        const sub = props.get(k);
        if (sub?.val.k === "obj") sub.val.props.set(a.property.name, { val: ev(a._p.right, frame, ctx), cond: true });
      }
    }
    if (ref._p?.type === "CallExpression" && ref._p.arguments[0] === ref && ref._p.callee.type === "MemberExpression" && ref._p.callee.object.name === "Object" && ref._p.callee.property.name === "assign") {
      for (const extra of ref._p.arguments.slice(1)) {
        const v = ev(extra, frame, ctx);
        if (v.k === "obj") for (const [k, pv] of v.props) props.set(k, { ...pv, cond: true });
        else {
          abierto = true;
          motivo = "Object.assign";
        }
      }
    }
  });
  return objDe(props, abierto, motivo);
}

/** form.append("campo", …) sobre un FormData. */
function conAppends(base, decl, nombre, frame, ctx) {
  const campos = new Map();
  let abierto = false;
  refsMismaVariable(nombre, decl, (ref) => {
    const m = ref._p;
    if (m?.type === "MemberExpression" && m.object === ref && m.property.name === "append" && m._p?.type === "CallExpression") {
      const call = m._p;
      const k = ev(call.arguments[0], frame, ctx);
      if (k.k === "lit" && k.t === "string" && k.v != null) campos.set(k.v, ev(call.arguments[1], frame, ctx));
      else {
        const claves = clavesDeEntries(call.arguments[0], frame, ctx);
        if (claves) for (const c of claves) campos.set(c, lit("string"));
        else abierto = true;
      }
    }
  });
  return { k: "form", campos, abierto };
}
/** `Object.entries(X).forEach(([k, v]) => fd.append(k, …))` → claves de X. */
function clavesDeEntries(idNode, frame, ctx) {
  if (idNode.type !== "Identifier") return null;
  const r = resolver(idNode);
  if (r?.kind !== "param" || r.ruta[0] !== "[0]") return null;
  const cb = r.fn;
  const call = cb._p;
  if (call?.type !== "CallExpression" || call.callee.type !== "MemberExpression" || call.callee.property.name !== "forEach") return null;
  const ent = call.callee.object;
  if (ent.type !== "CallExpression" || ent.callee.type !== "MemberExpression" || ent.callee.property.name !== "entries") return null;
  const v = ev(ent.arguments[0], frame, ctx);
  if (v.k === "obj" && !v.abierto) return [...v.props.keys()];
  if (v.k === "union") {
    const u = unirObjetos(v.opts);
    if (!u.abierto) return [...u.props.keys()];
  }
  return null;
}
function setsDe(decl, nombre) {
  const out = new Set();
  refsMismaVariable(nombre, decl, (ref) => {
    const m = ref._p;
    if (m?.type === "MemberExpression" && m.object === ref && ["set", "append"].includes(m.property.name) && m._p?.type === "CallExpression") {
      const a = m._p.arguments[0];
      if (a?.type === "Literal") out.add(a.value);
      else out.add("?");
    }
  });
  return out;
}

function evCall(node, frame, ctx) {
  const cal = node.callee;
  // Constructores conocidos
  if (cal.type === "Identifier") {
    if (cal.name === "Number" || cal.name === "parseInt" || cal.name === "parseFloat") return lit("number");
    if (cal.name === "String" || cal.name === "encodeURIComponent") return lit("string");
    if (cal.name === "Boolean") return lit("boolean");
  }
  if (cal.type === "MemberExpression" && !cal.computed) {
    const m = cal.property.name;
    if (cal.object.type === "Identifier" && cal.object.name === "JSON" && m === "stringify") return ev(node.arguments[0], frame, ctx);
    if (cal.object.type === "Identifier" && cal.object.name === "Math") return lit("number");
    if (cal.object.type === "Identifier" && cal.object.name === "Object" && m === "fromEntries") return objDe(new Map(), true, "Object.fromEntries");
    if (cal.object.type === "Identifier" && cal.object.name === "Array" && m === "isArray") return lit("boolean");
    if (METODOS_STRING.has(m)) return lit("string");
    if (m === "map" || m === "flatMap") {
      const cb = comoFuncion(node.arguments[0]) || (node.arguments[0] && esFuncion(node.arguments[0]) ? node.arguments[0] : null);
      return { k: "arr", elem: cb ? retornoDe(cb, new Frame(cb, new Map(), frame, null), ctx) : UNK("map") };
    }
    if (["filter", "slice", "sort", "concat", "reverse"].includes(m)) {
      const o = ev(cal.object, frame, ctx);
      return o.k === "arr" ? o : { k: "arr", elem: UNK("lista") };
    }
    if (m === "catch" || m === "finally") return ev(cal.object, frame, ctx);
    if (m === "includes" || m === "some" || m === "every" || m === "test" || m === "startsWith" || m === "endsWith") return lit("boolean");
    if (m === "find") {
      const o = ev(cal.object, frame, ctx);
      return union([o.k === "arr" ? o.elem || UNK("elemento") : UNK("find"), lit("undefined")]);
    }
  }
  // Funciones conocidas del proyecto: se inlinean (los transportes devuelven "la respuesta")
  if (esTransporte(cal)) return UNK("respuesta del backend");
  const fn = comoFuncion(cal);
  if (fn && fn._f.abs !== APICLIENT && !enCadena(frame, fn) && (frame?.profundidad() ?? 0) < MAX_PROF) {
    return retornoDe(fn, atar(fn, node, frame, frame), ctx);
  }
  return UNK(`llamada ${fuente(cal)}`);
}

function enCadena(frame, fn) {
  for (let f = frame; f; f = f.parent) if (f.fn === fn) return true;
  return false;
}
/** Valor que devuelve una función (unión de sus return). */
function retornoDe(fn, frame, ctx) {
  if (fn.type === "ArrowFunctionExpression" && fn.body.type !== "BlockStatement") return ev(fn.body, frame, ctx);
  const vals = [];
  recorrer(fn.body, (n) => {
    if (n !== fn.body && esFuncion(n)) return false;
    if (n.type === "ReturnStatement") vals.push(n.argument ? ev(n.argument, frame, ctx) : lit("undefined"));
  });
  if (!vals.length) return lit("undefined");
  if (vals.length > 1 && vals.every((v) => v.k === "obj")) return unirObjetos(vals);
  return union(vals);
}

/* ───────────── 5. Transportes ───────────── */

const APICLIENT = path.join(SRC, "services", "apiClient.js");
function esTransporte(callee) {
  if (callee.type !== "Identifier" || !["api", "uploadWithProgress"].includes(callee.name)) return null;
  const r = resolver(callee);
  if (r?.kind === "import" && /apiClient$/.test(r.source.replace(/\.js$/, ""))) return r.imported;
  if (r?.kind === "func" && r.fn._f.abs === APICLIENT) return callee.name;
  return null;
}

/** Path: texto con {} para los segmentos dinámicos + claves de query + nodo donde nace el texto. */
function renderPath(node, frame, ctx, out = { texto: "", query: { claves: new Set(), abierta: false }, sitio: null, dinamico: false }) {
  if (!node) {
    out.dinamico = true;
    return out;
  }
  const ponerSitio = () => {
    if (!out.sitio) out.sitio = node;
  };
  if (node.type === "Literal" && typeof node.value === "string") {
    ponerSitio();
    agregarTexto(out, node.value);
  } else if (node.type === "TemplateLiteral") {
    ponerSitio();
    node.quasis.forEach((q, i) => {
      agregarTexto(out, q.value.cooked);
      const e = node.expressions[i];
      if (!e) return;
      if (out.texto.includes("?") || esQuery(e)) agregarQuery(out, e, frame, new Ctx());
      else {
        const c = constante(e);
        agregarTexto(out, c ?? "{}");
      }
    });
  } else if (node.type === "BinaryExpression" && node.operator === "+") {
    renderPath(node.left, frame, ctx, out);
    renderPath(node.right, frame, ctx, out);
  } else if (node.type === "Identifier") {
    const r = resolver(node);
    if (r?.kind === "param") {
      const f = frame?.buscar(r.fn);
      const b = f?.map.get(node.name);
      if (b?.node) return renderPath(b.node, b.esDefault ? f : b.frame, ctx, out);
      if (!f && llamadores(r.fn).length) ctx.needs.add(r.fn);
      out.dinamico = true;
    } else if (r?.kind === "var" && r.decl.init && !r.ruta.length) renderPath(r.decl.init, frame, ctx, out);
    else out.dinamico = true;
  } else out.dinamico = true;
  return out;
}
function agregarTexto(out, s) {
  const i = s.indexOf("?");
  if (out.texto.includes("?") || i >= 0) {
    if (!out.texto.includes("?")) {
      out.texto += s.slice(0, i + 1);
      s = s.slice(i + 1);
    }
    for (const par of s.split("&")) {
      const k = par.split("=")[0];
      if (k) out.query.claves.add(k);
    }
    return;
  }
  out.texto += s;
}
function constante(e) {
  if (e.type !== "Identifier") return null;
  const r = resolver(e);
  if (r?.kind === "var" && r.decl.init?.type === "Literal" && typeof r.decl.init.value === "string" && r.decl._p.kind === "const") return r.decl.init.value;
  return null;
}
function esQuery(e) {
  if (e.type === "CallExpression") {
    const fn = comoFuncion(e.callee);
    if (fn && fuenteFn(fn).includes("URLSearchParams")) return true;
  }
  if (e.type === "ConditionalExpression") return fuente(e).includes("?");
  if (e.type === "Identifier") {
    const r = resolver(e);
    if (r?.kind !== "var" || r.ruta.length || !r.decl.init) return false;
    if (r.decl.init.type === "NewExpression" && r.decl.init.callee.name === "URLSearchParams") return true;
    if (r.decl.init.type === "CallExpression") return esQuery(r.decl.init);
  }
  return false;
}
const fuenteFn = (fn) => fn._f.src.slice(fn.start, fn.end);
function agregarQuery(out, e, frame, ctx) {
  if (!out.texto.includes("?")) out.texto += "?";
  let v;
  if (e.type === "Identifier") {
    const r = resolver(e);
    if (r?.kind === "var" && r.decl.init?.type === "CallExpression" && comoFuncion(r.decl.init.callee)) e = r.decl.init;
  }
  if (e.type === "CallExpression" && comoFuncion(e.callee)) v = ev(e.arguments[0], frame, ctx);
  else if (e.type === "ConditionalExpression") {
    const t = [e.consequent, e.alternate].find((x) => x.type === "TemplateLiteral" && x.expressions.length);
    v = t ? ev(t.expressions[0], frame, ctx) : UNK("query");
  } else v = ev(e, frame, ctx);
  if (v.k === "usp") {
    const init = v.init.k === "union" ? unirObjetos(v.init.opts) : v.init;
    if (init.k === "obj") {
      for (const k of init.props.keys()) out.query.claves.add(k);
      if (init.abierto) out.query.abierta = true;
    } else out.query.abierta = true;
    for (const s of v.sets || []) s === "?" ? (out.query.abierta = true) : out.query.claves.add(s);
    return;
  }
  const o = v.k === "union" ? unirObjetos(v.opts) : v;
  if (o.k === "obj") {
    for (const k of o.props.keys()) out.query.claves.add(k);
    if (o.abierto) out.query.abierta = true;
  } else out.query.abierta = true;
}

/* ───────────── 6. Serialización de formas ───────────── */

function forma(v, prof = 0) {
  if (!v || prof > 8) return { tipo: "desconocido" };
  switch (v.k) {
    case "lit":
      return v.v !== undefined && v.t === "string" ? { tipo: "string", valor: v.v } : v.v !== undefined && v.t === "boolean" ? { tipo: "boolean", valor: v.v } : { tipo: v.t };
    case "obj": {
      const campos = {};
      for (const k of [...v.props.keys()].sort()) {
        const p = v.props.get(k);
        const f = forma(p.val, prof + 1);
        campos[k] = { ...f, ...(p.cond ? { opcional: true } : {}) };
        if (f.tipo === "union" && f.opciones.some((o) => o.tipo === "undefined")) {
          campos[k].opcional = true;
          campos[k].opciones = f.opciones.filter((o) => o.tipo !== "undefined");
          if (campos[k].opciones.length === 1) campos[k] = { ...campos[k].opciones[0], opcional: true };
        }
      }
      return { tipo: "objeto", campos, ...(v.abierto ? { abierto: true, motivo: v.motivo || "valor no resuelto" } : {}) };
    }
    case "arr":
      return { tipo: "lista", elemento: v.elem ? forma(v.elem, prof + 1) : null };
    case "union": {
      const ops = [];
      const vistos = new Set();
      for (const o of v.opts) {
        const f = forma(o, prof + 1);
        const s = JSON.stringify(f);
        if (!vistos.has(s)) {
          vistos.add(s);
          ops.push(f);
        }
      }
      if (ops.length === 1) return ops[0];
      if (ops.filter((o) => o.tipo === "objeto").length > 1) {
        const u = forma(unirObjetos(v.opts.filter((o) => o.k === "obj")), prof + 1);
        const resto = ops.filter((o) => o.tipo !== "objeto");
        return resto.length ? { tipo: "union", opciones: [u, ...resto] } : u;
      }
      return { tipo: "union", opciones: ops.sort((a, b) => a.tipo.localeCompare(b.tipo)) };
    }
    case "form":
      return { tipo: "formdata", campos: [...v.campos.keys()].sort(), ...(v.abierto ? { abierto: true } : {}) };
    case "date":
      return { tipo: "Date" };
    case "fn":
      return { tipo: "funcion" };
    default:
      return { tipo: "desconocido", motivo: v.motivo };
  }
}

/* ───────────── 7. Flags (MOCKS / CAPS) ───────────── */

const envProd = {};
for (const l of fs.readFileSync(path.join(FRONTEND, ".env.production"), "utf8").split("\n")) {
  const m = l.match(/^\s*(VITE_\w+)\s*=\s*(.*)\s*$/);
  if (m) envProd[m[1]] = m[2];
}
const capsPorModulo = new Map(); // ruta del adaptador → { cap: bool }
for (const rec of files.values()) {
  const e = exportacion(rec, "capacidades");
  if (e?.kind === "var" && e.decl.init?.type === "ObjectExpression") {
    const caps = {};
    for (const p of e.decl.init.properties) if (p.value?.type === "Literal") caps[p.key.name] = p.value.value;
    capsPorModulo.set(rec.abs, caps);
  }
}
/** Lee src/services/index.js: X_CAPS → adaptador real, y el valor de cada *_MOCKS en producción. */
const INDEX = files.get(path.join(SRC, "services", "index.js"));
const capsExport = new Map();
const mocksExport = new Map();
if (INDEX) {
  for (const st of INDEX.ast.body) {
    const d = st.type === "ExportNamedDeclaration" ? st.declaration : st;
    if (d?.type !== "VariableDeclaration") continue;
    for (const v of d.declarations) {
      const t = fuente(v.init || v.id);
      const env = t.match(/import\.meta\.env\.(VITE_\w+)\s*===\s*"true"/);
      if (env) mocksExport.set(v.id.name, envProd[env[1]] === "true");
      if (v.init?.type === "MemberExpression" && v.init.property.name === "capacidades") {
        const sel = resolver(v.init.object);
        const cond = sel?.decl?.init;
        if (cond?.type === "ConditionalExpression") {
          const real = cond.alternate; // FLAG ? mock : api
          const r = resolver(real);
          if (r?.kind === "import") capsExport.set(v.id.name, resolverModulo(INDEX, r.source)?.abs);
        }
      }
    }
  }
}
function valorFlag(node) {
  if (!node) return undefined;
  if (node.type === "UnaryExpression" && node.operator === "!") {
    const v = valorFlag(node.argument);
    return v === undefined ? undefined : !v;
  }
  if (node.type === "LogicalExpression") {
    const l = valorFlag(node.left);
    const r = valorFlag(node.right);
    if (node.operator === "&&") return l === false || r === false ? false : l === true && r === true ? true : undefined;
    if (node.operator === "||") return l === true || r === true ? true : l === false && r === false ? false : undefined;
  }
  if (node.type === "ParenthesizedExpression") return valorFlag(node.expression);
  if (node.type === "Identifier") {
    const r = resolver(node);
    const nombre = r?.kind === "import" ? r.imported : node.name;
    if (r?.kind === "import" && mocksExport.has(nombre)) return mocksExport.get(nombre);
    if (r?.kind === "var" && r.decl.init && !r.ruta.length && r.decl._p.kind === "const") return valorFlag(r.decl.init);
    return undefined;
  }
  if (node.type === "MemberExpression" && !node.computed && node.object.type === "Identifier") {
    const r = resolver(node.object);
    let caps;
    if (r?.kind === "import" && capsExport.has(r.imported)) caps = capsPorModulo.get(capsExport.get(r.imported));
    if (r?.kind === "var" && r.decl.id.name === "capacidades") caps = capsPorModulo.get(node._f.abs);
    if (caps && node.property.name in caps) {
      const v = caps[node.property.name];
      return typeof v === "boolean" ? v : Boolean(v);
    }
  }
  return undefined;
}
/** ¿El nodo está en una rama que, con el backend real, nunca se ejecuta? Devuelve el motivo. */
function bloqueadoPorFlag(node) {
  for (let c = node, p = node._p; p; c = p, p = p._p) {
    if ((p.type === "IfStatement" || p.type === "ConditionalExpression") && c !== p.test) {
      const v = valorFlag(p.test);
      if (v === false && c === p.consequent) return fuente(p.test);
      if (v === true && c === p.alternate) return `!(${fuente(p.test)})`;
    }
    if (p.type === "LogicalExpression" && c === p.right) {
      const v = valorFlag(p.left);
      if ((p.operator === "&&" && v === false) || (p.operator === "||" && v === true)) return fuente(p.left);
    }
    // if (FLAG) return …; antes de la llamada
    if (p.type === "BlockStatement") {
      for (const st of p.body) {
        if (st === c) break;
        if (st.type === "IfStatement" && !st.alternate && /^(ReturnStatement|ThrowStatement)$/.test((st.consequent.body?.[0] || st.consequent).type)) {
          if (valorFlag(st.test) === true) return `return si ${fuente(st.test)}`;
        }
      }
    }
  }
  return null;
}

/* ───────────── 8. Lecturas de la respuesta ───────────── */

function lecturas(valorNode, prof = 0, acc = [], vistos = new Set()) {
  if (prof > 2 || vistos.has(valorNode)) return acc;
  vistos.add(valorNode);
  let n = valorNode;
  while (n._p && (n._p.type === "AwaitExpression" || n._p.type === "ParenthesizedExpression" || n._p.type === "ChainExpression")) n = n._p;
  const p = n._p;
  if (!p) return acc;
  const registrar = (nodoLectura, nombre, sub) => {
    const defensiva = esDefensiva(nodoLectura);
    acc.push({ campo: nombre, sub, defensiva, ...(!defensiva && conRespaldo(nodoLectura) ? { conRespaldo: true } : {}), en: loc(nodoLectura) });
  };
  if (p.type === "MemberExpression" && p.object === n) {
    const nombre = p.computed ? (p.property.type === "Literal" ? (typeof p.property.value === "number" ? "[i]" : p.property.value) : "[i]") : p.property.name;
    let sub;
    let q = p;
    while (q._p?.type === "ChainExpression") q = q._p;
    if (q._p?.type === "MemberExpression" && q._p.object === q && !q._p.computed) sub = q._p.property.name;
    if ((nombre === "catch" || nombre === "finally") && p._p?.type === "CallExpression") return lecturas(p._p, prof, acc, vistos);
    if (nombre === "then" && p._p?.type === "CallExpression") {
      const cb = p._p.arguments[0];
      if (esFuncion(cb) && cb.params[0]?.type === "Identifier") refsParam(cb, cb.params[0].name, (r) => lecturas(r, prof, acc, vistos));
      return acc;
    }
    registrar(p, nombre, sub);
    return acc;
  }
  if (p.type === "VariableDeclarator" && p.init === n) {
    if (p.id.type === "Identifier") refsMismaVariable(p.id.name, p, (r) => lecturas(r, prof, acc, vistos));
    else if (p.id.type === "ObjectPattern") for (const pr of p.id.properties) pr.key && registrar(pr, pr.key.name ?? pr.key.value);
    return acc;
  }
  if (p.type === "ArrayExpression" && p._p?.type === "CallExpression" && fuente(p._p.callee) === "Promise.all") {
    const idx = p.elements.indexOf(n);
    let q = p._p;
    while (q._p?.type === "AwaitExpression") q = q._p;
    if (q._p?.type === "VariableDeclarator" && q._p.id.type === "ArrayPattern") {
      const el = q._p.id.elements[idx];
      if (el?.type === "Identifier") refsMismaVariable(el.name, q._p, (r) => lecturas(r, prof, acc, vistos));
    }
    return acc;
  }
  if ((p.type === "LogicalExpression" || p.type === "ConditionalExpression") && p.test !== n) return lecturas(p, prof, acc, vistos);
  if (p.type === "CallExpression" && p.arguments.includes(n)) {
    if (fuente(p.callee) === "Array.isArray") {
      acc.push({ campo: "Array.isArray", defensiva: true, en: loc(p) });
      return acc;
    }
    const fn = comoFuncion(p.callee);
    const i = p.arguments.indexOf(n);
    if (fn && fn.params[i]?.type === "Identifier" && fn._f.abs !== APICLIENT) refsParam(fn, fn.params[i].name, (r) => lecturas(r, prof + 1, acc, vistos));
    return acc;
  }
  if (p.type === "ReturnStatement" || (p.type === "ArrowFunctionExpression" && p.body === n)) {
    const fn = p.type === "ReturnStatement" ? funcionDe(p) : p;
    if (fn && !esCallback(fn)) for (const c of llamadores(fn)) lecturas(c, prof + 1, acc, vistos);
    return acc;
  }
  return acc;
}
function refsParam(fn, nombre, cb) {
  recorrer(fn.body, (x) => {
    if (x.type === "Identifier" && x.name === nombre) {
      const r = resolver(x);
      if (r?.kind === "param" && r.fn === fn && !(x._p?.type === "Property" && x._p.key === x && !x._p.shorthand) && !(x._p?.type === "MemberExpression" && x._p.property === x && !x._p.computed)) cb(x);
    }
  });
}
/** La lectura está en un `a || b`, `a ?? b` o `c ? a : b` que también mira otra forma de la misma variable. */
/** `x.campo || valor`, `x.campo ?? valor`, `x.campo ? … : …`: si el campo falta, hay un valor de respaldo. */
function conRespaldo(nodo) {
  let c = nodo;
  while (c._p?.type === "MemberExpression" && c._p.object === c) c = c._p;
  if (c._p?.type === "ChainExpression") c = c._p;
  // aAutor(item.author) || autor: el respaldo está sobre la llamada que recibe el campo
  if (c._p?.type === "CallExpression" && c._p.arguments.includes(c) && c._p._p?.type === "LogicalExpression" && c._p._p.left === c._p) c = c._p;
  const p = c._p;
  if (p?.type === "LogicalExpression" && p.left === c && (p.operator === "||" || p.operator === "??")) return true;
  if (p?.type === "ConditionalExpression" && p.test === c) return true;
  if (p?.type === "LogicalExpression" && p.operator === "&&" && p.left === c) return true;
  return false;
}
function esDefensiva(nodo) {
  let base = nodo;
  while (base.type === "MemberExpression") base = base.object;
  const nombre = base.type === "Identifier" ? base.name : null;
  for (let c = nodo, p = nodo._p, i = 0; p && i < 5; c = p, p = p._p, i += 1) {
    if (p.type === "LogicalExpression" || p.type === "ConditionalExpression") {
      let otra = false;
      recorrer(p, (x) => {
        if (x === c) return false;
        if (nombre && x.type === "Identifier" && x.name === nombre) otra = true;
        if (x.type === "CallExpression" && fuente(x.callee) === "Array.isArray") otra = true;
        return undefined;
      });
      if (otra) return true;
    }
    if (/Statement|Declarator/.test(p.type)) break;
  }
  return false;
}

/* ───────────── 9. Recorrido principal ───────────── */

function enTryCon404(node) {
  for (let p = node._p; p; p = p._p) {
    if (p.type === "TryStatement" && p.handler && /404/.test(fuente(p.handler.body) + p.handler._f.src.slice(p.handler.start, p.handler.end))) return true;
    if (esFuncion(p) && p._p?.type !== "CallExpression") break;
  }
  return false;
}

const llamadas = [];
const externas = [];
for (const c of todasLasLlamadas) {
  if (c.callee.type === "Identifier" && c.callee.name === "fetch" && c._f.abs !== APICLIENT && !resolver(c.callee)) {
    externas.push({ en: loc(c), url: fuente(c.arguments[0]) });
    continue;
  }
  const t = esTransporte(c.callee);
  if (!t) continue;
  if (c._f.abs === APICLIENT && funcionDe(c)?.id?.name !== "uploadImages") continue;
  procesarTransporte(c, t);
}

/** Raíz de una variante: `sitios` es función → llamada elegida; los frames se rearman todos sobre la misma raíz. */
function raizCon(sitios) {
  const r = new Frame(null, new Map(), null, null);
  r.exp = new Map();
  for (const [fn, s] of sitios) r.exp.set(fn, atar(fn, s, r, r));
  return r;
}
function procesarTransporte(call, transporte) {
  // Variantes de contexto: se expanden los parámetros de los que depende el resultado
  const inicial = new Map();
  inicial.orden = [];
  const pendientes = [inicial];
  const hechas = [];
  let guard = 0;
  while (pendientes.length && guard++ < 3000) {
    const exp = pendientes.shift();
    const raiz = raizCon(exp);
    const ctx = new Ctx(supuestosDe(exp.orden));
    const res = evaluarTransporte(call, transporte, raiz, ctx);
    const libres = [...ctx.needs].filter((fn) => !exp.has(fn));
    if (libres.length && exp.orden.length < 8 && hechas.length + pendientes.length < MAX_VARIANTES) {
      const fn = libres[0];
      const sitios = llamadores(fn);
      for (const s of sitios) {
        const exp2 = new Map(exp);
        exp2.orden = [...exp.orden, s];
        exp2.set(fn, s);
        pendientes.push(exp2);
      }
      if (sitios.length) continue;
    }
    res.cadena = exp.orden.map(loc);
    res.flag = [call, ...exp.orden].map(bloqueadoPorFlag).find(Boolean) || null;
    hechas.push(res);
  }
  // Agrupa variantes iguales
  const porFirma = new Map();
  for (const r of hechas) {
    const firma = JSON.stringify([r.metodo, r.path, r.ubicacion, r.query, r.body, r.headers, r.raw, r.multipart, r.flag ? "flag" : ""]);
    if (!porFirma.has(firma)) porFirma.set(firma, { ...r, origenes: [] });
    const g = porFirma.get(firma);
    if (r.cadena.length) g.origenes.push(r.cadena.join(" ← "));
    if (r.flag && !g.flag) g.flag = r.flag;
  }
  for (const g of porFirma.values()) {
    delete g.cadena;
    g.origenes = [...new Set(g.origenes)].sort();
    llamadas.push(g);
  }
}
function marcosSitios(frame) {
  const out = [];
  for (let f = frame; f; f = f.parent) if (f.sitio) out.push(f.sitio);
  return out;
}

function evaluarTransporte(call, transporte, frame, ctx) {
  const p = renderPath(call.arguments[0], frame, ctx);
  let metodo = "GET";
  let metodoImplicito = true;
  let body = null;
  let headers = [];
  let raw = false;
  let multipart = null;
  if (transporte === "uploadWithProgress") {
    metodo = "POST";
    metodoImplicito = false;
    const f = ev(call.arguments[1], frame, ctx);
    multipart = f.k === "form" ? { campos: [...f.campos.keys()].sort(), abierto: f.abierto || undefined } : { campos: [], abierto: true };
  } else {
    const opts = call.arguments[1] ? ev(call.arguments[1], frame, ctx) : null;
    const o = opts?.k === "union" ? unirObjetos(opts.opts) : opts;
    if (o?.k === "obj") {
      const m = o.props.get("method");
      if (m) {
        const mv = m.val;
        metodoImplicito = false;
        metodo = mv.k === "lit" && mv.v ? String(mv.v).toUpperCase() : "?";
      }
      raw = o.props.get("raw")?.val?.v === true;
      const h = o.props.get("headers")?.val;
      const hu = h?.k === "union" ? unirObjetos(h.opts) : h;
      if (hu?.k === "obj") headers = [...hu.props.keys()].sort();
      const b = o.props.get("body");
      if (b) {
        const bv = b.val.k === "union" ? union(b.val.opts.filter((x) => !(x.k === "lit" && x.t === "undefined"))) : b.val;
        if (bv.k === "form") multipart = { campos: [...bv.campos.keys()].sort(), abierto: bv.abierto || undefined };
        else if (!(bv.k === "lit" && bv.t === "undefined")) body = forma(bv);
      }
    } else if (o && o.k !== "lit") metodo = "?";
  }
  const sitio = p.sitio || call;
  let consumidor = sitio;
  while (consumidor && consumidor.type !== "CallExpression") consumidor = consumidor._p;
  if (consumidor?.arguments && !consumidor.arguments.includes(sitio) && sitio !== call) consumidor = call;
  return {
    metodo,
    ...(metodoImplicito ? { metodoImplicito: true } : {}),
    path: p.dinamico && !p.texto ? null : p.texto.replace(/\?$/, "").split("?")[0] || null,
    ...(p.dinamico ? { pathDinamico: true } : {}),
    query: { claves: [...p.query.claves].sort(), ...(p.query.abierta ? { abierta: true } : {}) },
    body,
    multipart,
    headers,
    raw,
    ubicacion: loc(sitio),
    transporte: loc(call),
    ...(enTryCon404(consumidor || call) ? { respaldo404: true } : {}),
    _consumidor: consumidor || call,
  };
}

/* Lecturas de la respuesta: una vez por nodo consumidor */
const cacheLect = new Map();
for (const l of llamadas) {
  const c = l._consumidor;
  delete l._consumidor;
  if (!cacheLect.has(c)) {
    const vistas = new Map();
    for (const x of lecturas(c)) vistas.set(`${x.campo}|${x.sub || ""}|${x.en}|${x.defensiva}|${x.conRespaldo || ""}`, x);
    cacheLect.set(c, [...vistas.values()].sort((a, b) => a.en.localeCompare(b.en, "en", { numeric: true }) || a.campo.localeCompare(b.campo)));
  }
  l.lecturas = cacheLect.get(c);
}

llamadas.sort(
  (a, b) =>
    (a.path || "").localeCompare(b.path || "") ||
    a.metodo.localeCompare(b.metodo) ||
    a.ubicacion.localeCompare(b.ubicacion, "en", { numeric: true }) ||
    JSON.stringify(a.body).localeCompare(JSON.stringify(b.body)),
);
const reales = llamadas.filter((l) => !l.flag);
const detras = llamadas.filter((l) => l.flag);
externas.sort((a, b) => a.en.localeCompare(b.en));

const salida = {
  $comentario: "Generado por scripts/contrato/inventario.mjs a partir de src/. No editar a mano.",
  flagsProduccion: Object.fromEntries([...mocksExport].sort()),
  llamadas: reales,
  detrasDeFlag: detras,
  externas,
};
fs.writeFileSync(OUT, `${JSON.stringify(salida, null, 2)}\n`);
console.log(
  `[inventario] ${reales.length} llamadas (+${detras.length} detrás de flag, ${externas.length} externas) en ${files.size} archivos → ${path.relative(FRONTEND, OUT)}`,
);
