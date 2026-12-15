/**
 * Genera docs/revision/contrato-api.json a partir del backend del socio (rama preview).
 *
 * Uso (desde frontend/):
 *   node scripts/contrato/generar.mjs
 *   BACKEND_REF=../otra-copia node scripts/contrato/generar.mjs
 *
 * Qué saca AUTOMÁTICAMENTE de backend-preview (fuente de verdad, solo lectura):
 *   - src/app.ts: dónde se monta cada router (prefijos /api/v1/...).
 *   - src/modules/*\/*.routes.ts: método, path, middlewares (auth de admin o de comunidad,
 *     validate("params"|"query"|"body", esquema), multer .single/.array, rate limits),
 *     lecturas manuales de req.query.X y el sobre de la respuesta cuando se ve en el handler
 *     (res.json({ data }) → "data"; status(204) → "vacio").
 *   - src/modules/*\/*.schemas.ts (+ shared/http/schemas.ts): se importan de verdad con Zod 4
 *     y se pasan por z.toJSONSchema(io: "input"). Cada objeto lleva "x-modo":
 *     "strict" (campo desconocido → 400), "strip" (campo desconocido → se descarta en silencio)
 *     o "passthrough".
 *
 * Qué viene de un archivo MANTENIDO A MANO, scripts/contrato/respuestas.json (se fusiona):
 *   - La forma de la respuesta cuando el handler devuelve lo que arma un repositorio
 *     (ej. { data, pagination }), y los campos principales de "data".
 *   - Los códigos de error propios de cada camino (AppError que lanzan services/repositories).
 *   - Ajustes de auth cuando la sesión se valida dentro del servicio y no con un middleware.
 *   La clave de cada entrada es "MÉTODO /path" (path relativo a /api/v1, con {param}).
 *   El script avisa si falta una entrada o si sobra una que ya no existe.
 *
 * Salida determinista (orden estable, sin fechas): se commitea y el CI la usa sin backend-preview.
 * Necesita Node >= 22.13 (stripTypeScriptTypes y --experimental-strip-types).
 */
import { execSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as acorn from "acorn";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.resolve(HERE, "..", "..");
const REF = path.resolve(process.env.BACKEND_REF || path.resolve(FRONTEND, "..", "backend-preview"));
const DEPS = path.join(FRONTEND, "scripts", "e2e", ".deps"); // mismo zod que usa backend-falso
const SCHEMAS_DIR = path.join(DEPS, "contrato-schemas");
const OUT = path.join(FRONTEND, "docs", "revision", "contrato-api.json");
const RESPUESTAS = path.join(HERE, "respuestas.json");
const MD = path.join(FRONTEND, "docs", "revision", "CONTRATO-API.md");
const BASE = "/api/v1";

/* Los esquemas son .ts: si Node no arrancó con strip-types, se relanza con el flag. */
const hasStripTypes =
  Boolean(process.features?.typescript) || process.execArgv.some((a) => a.includes("strip-types"));
if (!hasStripTypes) {
  const r = spawnSync(
    process.execPath,
    ["--experimental-strip-types", "--disable-warning=ExperimentalWarning", fileURLToPath(import.meta.url), ...process.argv.slice(2)],
    { stdio: "inherit" },
  );
  process.exit(r.status ?? 1);
}

const { stripTypeScriptTypes } = await import("node:module");

/* ───────────── utilidades ───────────── */

const rel = (abs) => path.relative(REF, abs).split(path.sep).join("/");
const lineOf = (src, pos) => src.slice(0, pos).split("\n").length;
function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === "object") {
    const out = {};
    for (const k of Object.keys(v).sort()) out[k] = sortKeys(v[k]);
    return out;
  }
  return v;
}

function parseTs(file) {
  const src = fs.readFileSync(file, "utf8");
  const js = stripTypeScriptTypes(src, { mode: "strip" });
  const ast = acorn.parse(js, { ecmaVersion: "latest", sourceType: "module", locations: true });
  return { src: js, ast };
}

function walk(node, fn, parent = null) {
  if (!node || typeof node.type !== "string") return;
  fn(node, parent);
  for (const key of Object.keys(node)) {
    if (key === "loc") continue;
    const v = node[key];
    if (Array.isArray(v)) v.forEach((c) => c && typeof c.type === "string" && walk(c, fn, node));
    else if (v && typeof v.type === "string") walk(v, fn, node);
  }
}

/* ───────────── 1. Esquemas reales (Zod 4) ───────────── */

function prepareSchemas() {
  if (!fs.existsSync(path.join(REF, "src", "app.ts")))
    throw new Error(`No encuentro el backend en ${REF} (definí BACKEND_REF).`);
  if (!fs.existsSync(path.join(DEPS, "node_modules", "zod"))) {
    const version = JSON.parse(fs.readFileSync(path.join(REF, "package.json"), "utf8"))
      .dependencies.zod.replace(/^[^\d]*/, "").split(".")[0];
    console.log(`[contrato] instalando zod@${version} en scripts/e2e/.deps …`);
    fs.mkdirSync(DEPS, { recursive: true });
    if (!fs.existsSync(path.join(DEPS, "package.json")))
      fs.writeFileSync(path.join(DEPS, "package.json"), '{"name":"e2e-deps","private":true}\n');
    execSync(`npm i --prefix "${DEPS}" zod@${version} --no-audit --no-fund`, { stdio: "inherit" });
  }
  fs.rmSync(SCHEMAS_DIR, { recursive: true, force: true });
  fs.mkdirSync(SCHEMAS_DIR, { recursive: true });
  fs.writeFileSync(path.join(SCHEMAS_DIR, "package.json"), '{"type":"module"}\n');
  const rewrite = (src) => src.replace(/(from\s+["'](?:\.{1,2}\/)[^"']*?)\.js(["'])/g, "$1.ts$2");
  const copy = (r) => {
    const dest = path.join(SCHEMAS_DIR, r);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, rewrite(fs.readFileSync(path.join(REF, "src", r), "utf8")));
  };
  const modulesDir = path.join(REF, "src", "modules");
  const files = [];
  for (const mod of fs.readdirSync(modulesDir).sort()) {
    const dir = path.join(modulesDir, mod);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const file of fs.readdirSync(dir).sort())
      if (file.endsWith(".schemas.ts")) {
        copy(path.join("modules", mod, file));
        files.push(path.join("modules", mod, file));
      }
  }
  copy(path.join("shared", "http", "schemas.ts"));
  files.push(path.join("shared", "http", "schemas.ts"));
  const prisma = fs.readFileSync(path.join(REF, "prisma", "schema.prisma"), "utf8");
  let enums = "// Generado por scripts/contrato/generar.mjs a partir de prisma/schema.prisma\n";
  for (const [, name, body] of prisma.matchAll(/^enum\s+(\w+)\s*\{([^}]*)\}/gm)) {
    const values = body.split("\n").map((l) => l.replace(/\/\/.*$/, "").trim()).filter(Boolean);
    enums += `export const ${name} = { ${values.map((v) => `${v}: "${v}"`).join(", ")} } as const;\n`;
  }
  const enumsFile = path.join(SCHEMAS_DIR, "generated", "prisma", "enums.ts");
  fs.mkdirSync(path.dirname(enumsFile), { recursive: true });
  fs.writeFileSync(enumsFile, enums);
  return files;
}

async function loadSchemas(files) {
  const byFile = {};
  for (const f of files) byFile[f.split(path.sep).join("/")] = await import(pathToFileURL(path.join(SCHEMAS_DIR, f)).href);
  // El mismo "zod" que resuelven los esquemas copiados (scripts/e2e/.deps/node_modules)
  fs.writeFileSync(path.join(SCHEMAS_DIR, "zod.ts"), 'export { z } from "zod";\n');
  const { z } = await import(pathToFileURL(path.join(SCHEMAS_DIR, "zod.ts")).href);
  return { byFile, z };
}

const MAX_SAFE = 9007199254740991;
function toSchema(z, schema) {
  const json = z.toJSONSchema(schema, {
    io: "input",
    unrepresentable: "any",
    override: (ctx) => {
      const def = ctx.zodSchema?._zod?.def;
      if (def?.type === "object") {
        const c = def.catchall?._zod?.def?.type;
        ctx.jsonSchema["x-modo"] = c === "never" ? "strict" : c === "unknown" || c === "any" ? "passthrough" : "strip";
      }
    },
  });
  delete json.$schema;
  // Limpieza: patrones larguísimos de uuid/fecha (queda "format") y límites de Number.MAX_SAFE_INTEGER.
  walkJson(json, (n) => {
    if (n.format && n.pattern) delete n.pattern;
    if (n.maximum === MAX_SAFE) delete n.maximum;
    if (n.minimum === -MAX_SAFE) delete n.minimum;
  });
  return json;
}
function walkJson(n, fn) {
  if (Array.isArray(n)) return n.forEach((x) => walkJson(x, fn));
  if (!n || typeof n !== "object") return;
  fn(n);
  for (const v of Object.values(n)) walkJson(v, fn);
}

/* ───────────── 2. Rutas ───────────── */

function strValue(node, consts) {
  if (!node) return null;
  if (node.type === "Literal" && typeof node.value === "string") return node.value;
  if (node.type === "Identifier" && consts.has(node.name)) return consts.get(node.name);
  if (node.type === "TemplateLiteral") {
    let s = "";
    for (let i = 0; i < node.quasis.length; i += 1) {
      s += node.quasis[i].value.cooked;
      if (node.expressions[i]) {
        const v = strValue(node.expressions[i], consts);
        if (v == null) return null;
        s += v;
      }
    }
    return s;
  }
  return null;
}

function joinPath(a, b) {
  const s = `${a}/${b}`.replace(/\/+/g, "/");
  return s.length > 1 ? s.replace(/\/$/, "") : s;
}
const toBraces = (p) => p.replace(/:(\w+)/g, "{$1}");

/** Lee un *.routes.ts: routers, middlewares a nivel router y rutas. */
function readRoutesFile(file) {
  const { src, ast } = parseTs(file);
  const consts = new Map();
  const imports = new Map(); // nombre local → { from, imported }
  for (const st of ast.body) {
    if (st.type === "ImportDeclaration")
      for (const s of st.specifiers)
        imports.set(s.local.name, { from: st.source.value, imported: s.imported?.name || s.local.name, ns: s.type === "ImportNamespaceSpecifier" });
    const decl = st.type === "ExportNamedDeclaration" ? st.declaration : st;
    if (decl?.type === "VariableDeclaration")
      for (const d of decl.declarations) {
        const v = strValue(d.init, consts);
        if (d.id.type === "Identifier" && v != null) consts.set(d.id.name, v);
      }
  }
  const events = []; // en orden: { router, kind: "use"|"route", ... }
  walk(ast, (node) => {
    if (node.type !== "ExpressionStatement" || node.expression.type !== "CallExpression") return;
    const call = node.expression;
    if (call.callee.type !== "MemberExpression" || call.callee.object.type !== "Identifier") return;
    const router = call.callee.object.name;
    const method = call.callee.property.name;
    if (!["get", "post", "put", "patch", "delete", "use"].includes(method)) return;
    if (method === "use") {
      let args = call.arguments;
      let paths = null;
      const first = args[0];
      if (first?.type === "ArrayExpression") {
        paths = first.elements.map((e) => strValue(e, consts));
        args = args.slice(1);
      } else if (strValue(first, consts) != null) {
        paths = [strValue(first, consts)];
        args = args.slice(1);
      }
      events.push({ router, kind: "use", paths, args: args.map((a) => describeArg(a, src, consts)), line: lineOf(src, call.start) });
      return;
    }
    const p = strValue(call.arguments[0], consts);
    if (p == null) return;
    const mws = call.arguments.slice(1, -1).map((a) => describeArg(a, src, consts));
    const handler = call.arguments.at(-1);
    events.push({
      router,
      kind: "route",
      method: method.toUpperCase(),
      path: p,
      mws,
      handler: analyzeHandler(handler, src),
      line: lineOf(src, call.start),
    });
  });
  return { file, src, events, imports, exported: exportedNames(ast) };
}

function exportedNames(ast) {
  const s = new Set();
  for (const st of ast.body)
    if (st.type === "ExportNamedDeclaration" && st.declaration?.type === "VariableDeclaration")
      for (const d of st.declaration.declarations) s.add(d.id.name);
  return s;
}

function describeArg(a, src, consts) {
  if (a.type === "Identifier") return { kind: "id", name: a.name };
  if (a.type === "CallExpression") {
    const c = a.callee;
    if (c.type === "Identifier" && c.name === "validate")
      return { kind: "validate", source: strValue(a.arguments[0], consts), schema: a.arguments[1]?.name };
    if (c.type === "MemberExpression" && c.object.name === "uploadImages")
      return {
        kind: "multer",
        mode: c.property.name,
        field: strValue(a.arguments[0], consts),
        maxFiles: a.arguments[1]?.value ?? (c.property.name === "single" ? 1 : null),
      };
    if (c.type === "Identifier" && c.name === "byIp")
      return { kind: "ratelimit", limit: a.arguments[0]?.value, text: src.slice(a.start, a.end) };
    return { kind: "call", text: src.slice(a.start, a.end) };
  }
  return { kind: "other", text: src.slice(a.start, a.end) };
}

/** Del handler: sobre de la respuesta, status, lecturas manuales de req.query y headers leídos. */
function analyzeHandler(node, src) {
  const text = src.slice(node.start, node.end);
  const queryReads = new Set();
  const headers = new Set();
  let envelope = null;
  let status = 200;
  walk(node, (n) => {
    if (
      n.type === "MemberExpression" &&
      n.object.type === "MemberExpression" &&
      n.object.object.name === "req" &&
      n.object.property.name === "query"
    )
      queryReads.add(n.computed ? n.property.value : n.property.name);
    if (n.type === "CallExpression" && n.callee.type === "MemberExpression" && n.callee.object.name === "req" && ["get", "header"].includes(n.callee.property.name)) {
      const h = n.arguments[0]?.value;
      if (h && h.toLowerCase() !== "cookie") headers.add(h);
    }
  });
  if (/\.status\(201\)/.test(text)) status = 201;
  if (/\.status\(204\)|sendStatus\(204\)/.test(text)) {
    status = 204;
    envelope = "vacio";
  } else if (/res(?:\s*\.status\([^)]*\))?\s*\.json\(\s*\{\s*data\b/.test(text)) envelope = "data";
  else if (/res\.status\(created \? 201 : 200\)\.json\(\{ data \}\)/.test(text)) {
    envelope = "data";
    status = "200|201";
  } else if (/res(?:\s*\.status\([^)]*\))?\s*\.json\(/.test(text)) envelope = "crudo";
  return { envelope, status, queryReads: [...queryReads].sort(), headers: [...headers].sort() };
}

/** Lee app.ts: qué router se monta en qué prefijo. */
function readApp() {
  const file = path.join(REF, "src", "app.ts");
  const { src, ast } = parseTs(file);
  const importsFrom = new Map();
  for (const st of ast.body)
    if (st.type === "ImportDeclaration") for (const s of st.specifiers) importsFrom.set(s.local.name, st.source.value);
  const mounts = [];
  walk(ast, (node) => {
    if (node.type !== "CallExpression" || node.callee.type !== "MemberExpression") return;
    if (node.callee.object.name !== "app" || node.callee.property.name !== "use") return;
    const p = strValue(node.arguments[0], new Map());
    const last = node.arguments.at(-1);
    if (p == null || last?.type !== "Identifier") return;
    const from = importsFrom.get(last.name);
    if (!from || !from.includes("/modules/")) return;
    mounts.push({ prefix: p, router: last.name, from, line: lineOf(src, node.start) });
  });
  return mounts;
}

/* ───────────── 3. Armado ───────────── */

function resolveModuleFile(fromFile, spec) {
  return path.resolve(path.dirname(fromFile), spec.replace(/\.js$/, ".ts"));
}

async function main() {
  const schemaFiles = prepareSchemas();
  const { byFile, z } = await loadSchemas(schemaFiles);
  const routeFiles = [];
  const modulesDir = path.join(REF, "src", "modules");
  for (const mod of fs.readdirSync(modulesDir).sort())
    for (const f of fs.readdirSync(path.join(modulesDir, mod)).sort())
      if (f.endsWith(".routes.ts")) routeFiles.push(readRoutesFile(path.join(modulesDir, mod, f)));

  const routerHome = new Map(); // nombre de router exportado → archivo leído
  for (const rf of routeFiles) for (const name of rf.exported) routerHome.set(name, rf);

  /** Resuelve un esquema importado en un routes.ts a { schema zod, fuente }. */
  function schemaFor(rf, name) {
    const imp = rf.imports.get(name);
    if (!imp) return null;
    const abs = resolveModuleFile(rf.file, imp.from);
    const key = path.relative(path.join(REF, "src"), abs).split(path.sep).join("/");
    const mod = byFile[key];
    if (!mod || !mod[imp.imported]) return null;
    return { zod: mod[imp.imported], fuente: `src/${key}`, nombre: imp.imported };
  }

  const endpoints = [];
  const visit = (rf, routerName, prefix, inheritedAuth, mountLine) => {
    let auth = inheritedAuth;
    const communityPaths = [];
    for (const ev of rf.events.filter((e) => e.router === routerName)) {
      if (ev.kind === "use") {
        for (const a of ev.args) {
          if (a.kind === "id" && a.name === "authenticate") auth = "admin";
          else if (a.kind === "id" && a.name === "authenticateCommunity") {
            if (ev.paths) communityPaths.push(...ev.paths);
            else auth = "usuario";
          } else if (a.kind === "id" && routerHome.has(a.name)) {
            const child = routerHome.get(a.name);
            visit(child, a.name, joinPath(prefix, ev.paths?.[0] || ""), auth, mountLine);
          }
        }
        continue;
      }
      let routeAuth = auth;
      if (communityPaths.some((p) => ev.path === p || ev.path.startsWith(`${p}/`))) routeAuth = "usuario";
      const ep = {
        method: ev.method,
        path: toBraces(joinPath(prefix, ev.path)).replace(/^\/api\/v1/, "") || "/",
        auth: routeAuth,
        params: null,
        query: null,
        body: null,
        multipart: null,
        rateLimit: null,
        headersLeidos: ev.handler.headers,
        response: { envelope: ev.handler.envelope, status: ev.handler.status },
        errores: [],
        esquemas: {},
        fuente: `${rel(rf.file)}:${ev.line}`,
      };
      for (const mw of ev.mws) {
        if (mw.kind === "id" && mw.name === "authenticate") ep.auth = "admin";
        if (mw.kind === "id" && mw.name === "authenticateCommunity") ep.auth = "usuario";
        if (mw.kind === "validate") {
          const s = schemaFor(rf, mw.schema);
          if (!s) throw new Error(`No pude cargar el esquema ${mw.schema} (${ep.fuente})`);
          ep[mw.source] = toSchema(z, s.zod);
          ep.esquemas[mw.source] = `${s.nombre} (${s.fuente})`;
        }
        if (mw.kind === "multer") ep.multipart = { campo: mw.field, maxArchivos: mw.maxFiles, tipos: ["image/jpeg", "image/png", "image/webp"], maxBytes: 4194304 };
        if (mw.kind === "ratelimit") ep.rateLimit = `${mw.limit} pedidos / 15 min por IP`;
        if (mw.kind === "id" && /Limiter$/.test(mw.name)) ep.rateLimit = mw.name;
      }
      if (!ep.query && ev.handler.queryReads.length) {
        ep.query = {
          type: "object",
          properties: Object.fromEntries(ev.handler.queryReads.map((k) => [k, k === "locale" ? { type: "string", enum: ["es", "en"] } : {}])),
          "x-modo": "manual",
        };
      }
      // Errores genéricos que se deducen de los middlewares
      if (ep.params || ep.query || ep.body) ep.errores.push("INVALID_REQUEST");
      if (ep.auth === "admin" || ep.auth === "usuario") ep.errores.push("AUTHENTICATION_REQUIRED");
      if (ep.rateLimit) ep.errores.push("RATE_LIMIT_EXCEEDED");
      if (ep.multipart) ep.errores.push("MEDIA_UPLOAD_TOO_LARGE", "MEDIA_UPLOAD_LIMIT");
      endpoints.push(ep);
    }
  };

  const mounts = readApp();
  for (const m of mounts) {
    const rf = routerHome.get(m.router);
    if (!rf) throw new Error(`Router ${m.router} no encontrado`);
    visit(rf, m.router, m.prefix, "publico", m.line);
  }

  /* Fusión con respuestas.json (mantenido a mano) */
  const manual = JSON.parse(fs.readFileSync(RESPUESTAS, "utf8"));
  const avisos = [];
  const keys = new Set();
  for (const ep of endpoints) {
    const key = `${ep.method} ${ep.path}`;
    if (keys.has(key)) avisos.push(`ruta duplicada: ${key}`);
    keys.add(key);
    const m = manual.endpoints[key];
    if (!m) {
      avisos.push(`falta en respuestas.json: ${key}`);
      continue;
    }
    if (m.auth) ep.auth = m.auth;
    if (m.envelope) {
      if (ep.response.envelope && ep.response.envelope !== "crudo" && ep.response.envelope !== m.envelope)
        avisos.push(`${key}: respuestas.json dice "${m.envelope}" pero el handler parece "${ep.response.envelope}"`);
      ep.response.envelope = m.envelope;
    }
    if (ep.response.envelope === "crudo") avisos.push(`${key}: el handler devuelve un objeto armado afuera; definí "envelope" en respuestas.json`);
    if (m.status) ep.response.status = m.status;
    if (m.data) ep.response.data = m.data;
    if (m.campos) ep.response.campos = m.campos;
    if (m.camposCompletos) ep.response.camposCompletos = true;
    if (m.pagination) ep.response.pagination = m.pagination;
    if (m.headersObligatorios) ep.headersObligatorios = m.headersObligatorios;
    if (m.notas) ep.notas = m.notas;
    ep.errores = [...new Set([...ep.errores, ...(m.errores || [])])].sort();
  }
  for (const key of Object.keys(manual.endpoints)) if (!keys.has(key)) avisos.push(`respuestas.json tiene una entrada que ya no existe: ${key}`);

  endpoints.sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
  const commit = (() => {
    try {
      return execSync("git rev-parse HEAD", { cwd: REF }).toString().trim();
    } catch {
      return "desconocido";
    }
  })();
  const out = {
    $comentario: "Generado por scripts/contrato/generar.mjs desde backend-preview + scripts/contrato/respuestas.json. No editar a mano.",
    backend: { rama: "preview", commit },
    base: BASE,
    erroresGlobales: manual.erroresGlobales,
    sinEndpoint: manual.sinEndpoint,
    endpoints: endpoints.map((ep) => sortKeys(ep)),
  };
  fs.writeFileSync(OUT, `${JSON.stringify(out, null, 2)}\n`);
  console.log(`[contrato] ${endpoints.length} endpoints → ${path.relative(FRONTEND, OUT)} (backend ${commit.slice(0, 7)})`);
  escribirTablaMd(out);
  for (const a of avisos) console.warn(`[contrato] AVISO: ${a}`);
  if (avisos.some((a) => a.startsWith("falta") || a.includes("ya no existe") || a.includes("definí"))) process.exitCode = 1;
}

/* ───────────── 4. Tabla del CONTRATO-API.md (entre marcadores) ───────────── */

function tipo(s) {
  if (!s) return "?";
  if (s.anyOf) return s.anyOf.map(tipo).join(" \\| ");
  if (s.enum) return s.enum.map((v) => JSON.stringify(v)).join("/");
  if (s.const !== undefined) return JSON.stringify(s.const);
  if (s.type === "array") return `${tipo(s.items)}[]${s.minItems ? ` min ${s.minItems}` : ""}${s.maxItems ? ` max ${s.maxItems}` : ""}`;
  if (s.type === "object") return `{${Object.keys(s.properties || {}).join(", ")}}${s["x-modo"] === "strict" ? " estricto" : ""}`;
  let t = s.type || (s.format ? "string" : "any");
  if (s.format) t += `(${s.format})`;
  const lim = [];
  if (s.minLength != null) lim.push(`min ${s.minLength}`);
  if (s.maxLength != null) lim.push(`max ${s.maxLength}`);
  if (s.minimum != null) lim.push(`≥${s.minimum}`);
  if (s.maximum != null) lim.push(`≤${s.maximum}`);
  if (s.pattern) lim.push("regex");
  if (s.default !== undefined) lim.push(`def ${JSON.stringify(s.default)}`);
  return lim.length ? `${t} ${lim.join(" ")}` : t;
}
function resumenObjeto(s) {
  if (!s) return "—";
  const req = new Set(s.required || []);
  const campos = Object.entries(s.properties || {}).map(([k, v]) => `\`${k}${req.has(k) ? "*" : ""}\`: ${tipo(v)}`);
  const modo = s["x-modo"] === "strict" ? "**estricto** (campo extra → 400)" : s["x-modo"] === "manual" ? "leído a mano" : "campos extra se descartan";
  return `${campos.join("; ")} — ${modo}`.replace(/\|/g, "\\|").replace(/\\\\\|/g, "\\|");
}

function escribirTablaMd(contrato) {
  if (!fs.existsSync(MD)) return;
  const md = fs.readFileSync(MD, "utf8");
  const ini = "<!-- tabla:inicio -->";
  const fin = "<!-- tabla:fin -->";
  if (!md.includes(ini) || !md.includes(fin)) return;
  const modulo = (ep) => ep.fuente.split("/")[2];
  const grupos = new Map();
  for (const ep of contrato.endpoints) {
    if (!grupos.has(modulo(ep))) grupos.set(modulo(ep), []);
    grupos.get(modulo(ep)).push(ep);
  }
  let t = "";
  for (const [mod, eps] of [...grupos].sort((a, b) => a[0].localeCompare(b[0]))) {
    t += `\n### Módulo \`${mod}\`\n\n| Método | Path | Auth | Params | Query | Body | Respuesta | Errores propios | Fuente |\n|---|---|---|---|---|---|---|---|---|\n`;
    for (const ep of eps) {
      const r = ep.response;
      let resp = r.envelope === "vacio" ? "204 sin cuerpo" : r.envelope === "data+pagination" ? `${r.status} \`{data, pagination}\`` : `${r.status} \`{data}\``;
      if (r.data) resp += ` · data: ${r.data}`;
      if (r.pagination) resp += ` · pagination: \`{${r.pagination.join(", ")}}\``;
      if (r.campos) resp += ` · campos: ${r.campos.map((c) => `\`${c}\``).join(", ")}`;
      let body = ep.multipart ? `multipart, archivo \`${ep.multipart.campo}\` (máx ${ep.multipart.maxArchivos}, 4 MB en total, jpg/png/webp)` : "";
      if (ep.body) body += `${body ? "; texto: " : ""}${resumenObjeto(ep.body)}`;
      if (ep.headersObligatorios) body += `; header obligatorio ${ep.headersObligatorios.map((h) => `\`${h}\``).join(", ")}`;
      const propios = ep.errores.filter((e) => !["INVALID_REQUEST", "AUTHENTICATION_REQUIRED"].includes(e));
      t += `| ${ep.method} | \`${ep.path}\` | ${ep.auth} | ${ep.params ? resumenObjeto(ep.params).replace(/ — .*$/, "") : "—"} | ${ep.query ? resumenObjeto(ep.query) : "—"} | ${body || "—"} | ${resp} | ${propios.join(", ") || "—"} | \`${ep.fuente}\` |\n`;
    }
  }
  const nuevo = md.slice(0, md.indexOf(ini) + ini.length) + "\n" + t + "\n" + md.slice(md.indexOf(fin));
  fs.writeFileSync(MD, nuevo);
  console.log(`[contrato] tabla actualizada en ${path.relative(FRONTEND, MD)}`);
}

main().catch((e) => {
  console.error("[contrato] error:", e);
  process.exit(1);
});
