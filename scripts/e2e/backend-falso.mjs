#!/usr/bin/env node
/**
 * Backend FALSO del panel de contenidos, SOLO para pruebas locales.
 *
 * Imita al backend real del socio (../backend-preview, rama preview: Express 5 + Prisma + Zod 4):
 * mismas rutas admin/públicas de contenidos, mismos sobres `{ data }`, mismos códigos de
 * error y la validación con los esquemas Zod REALES (copiados a .deps/schemas al arrancar).
 * Todo vive en memoria; nada se guarda en disco ni se sube a Cloudinary.
 *
 * Uso:  node scripts/e2e/backend-falso.mjs        (PORT=8787 por defecto)
 *       SEED=offline node scripts/e2e/backend-falso.mjs   (no consulta la API pública de preview)
 * Extras: GET /__log (últimas 200 requests)  ·  POST /__reset (vuelve a sembrar)
 */
import { spawn, execSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import querystring from "node:querystring";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.resolve(HERE, "..", "..");
const REF = path.resolve(process.env.BACKEND_REF || path.resolve(FRONTEND, "..", "backend-preview"));
const DEPS = path.join(HERE, ".deps");
const SCHEMAS_DIR = path.join(DEPS, "schemas");
const PORT = Number(process.env.PORT || 8787);
const PREVIEW_PUBLIC = "https://api-preview.fiestasreligiosas.com/api/v1/public";
const PREVIEW_CLOUD = "duuwqmpmn";
const COOKIE = "fiestas_admin_session"; // SESSION_COOKIE_NAME por defecto
const ADMIN_EMAIL = "admin@prueba.com";
const JSON_LIMIT = 200 * 1024; // BODY_LIMIT "200kb"
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const ALLOWED_ORIGINS = ["http://localhost:5173"];

/* Los esquemas reales son .ts: hace falta --experimental-strip-types. Si no vino, se relanza. */
const hasStripTypes =
  Boolean(process.features?.typescript) ||
  process.execArgv.some((a) => a.includes("strip-types"));
if (!hasStripTypes) {
  const child = spawn(
    process.execPath,
    [
      "--experimental-strip-types",
      "--disable-warning=ExperimentalWarning",
      fileURLToPath(import.meta.url),
      ...process.argv.slice(2),
    ],
    { stdio: "inherit" },
  );
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
  child.on("exit", (code) => process.exit(code ?? 0));
} else {
  main().catch((error) => {
    console.error("[backend-falso] no pudo arrancar:", error);
    process.exit(1);
  });
}

/* ───────────────────────── 1. Esquemas reales ───────────────────────── */

function prepareSchemas() {
  if (!fs.existsSync(path.join(DEPS, "node_modules", "zod"))) {
    const version = JSON.parse(fs.readFileSync(path.join(REF, "package.json"), "utf8"))
      .dependencies.zod.replace(/^[^\d]*/, "").split(".")[0];
    console.log(`[backend-falso] instalando zod@${version} en .deps …`);
    fs.mkdirSync(DEPS, { recursive: true });
    if (!fs.existsSync(path.join(DEPS, "package.json")))
      fs.writeFileSync(path.join(DEPS, "package.json"), '{"name":"e2e-deps","private":true}\n');
    execSync(`npm i --prefix "${DEPS}" zod@${version} --no-audit --no-fund`, { stdio: "inherit" });
  }
  fs.rmSync(SCHEMAS_DIR, { recursive: true, force: true });
  fs.mkdirSync(SCHEMAS_DIR, { recursive: true });
  fs.writeFileSync(path.join(SCHEMAS_DIR, "package.json"), '{"type":"module"}\n');
  const rewrite = (src) => src.replace(/(from\s+["'](?:\.{1,2}\/)[^"']*?)\.js(["'])/g, "$1.ts$2");
  const copy = (rel) => {
    const dest = path.join(SCHEMAS_DIR, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, rewrite(fs.readFileSync(path.join(REF, "src", rel), "utf8")));
  };
  const modulesDir = path.join(REF, "src", "modules");
  for (const mod of fs.readdirSync(modulesDir)) {
    const dir = path.join(modulesDir, mod);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const file of fs.readdirSync(dir))
      if (file.endsWith(".schemas.ts")) copy(path.join("modules", mod, file));
  }
  copy(path.join("shared", "http", "schemas.ts"));
  // Stub de generated/prisma/enums con los enums del schema.prisma
  const prisma = fs.readFileSync(path.join(REF, "prisma", "schema.prisma"), "utf8");
  let enums = "// Generado por backend-falso a partir de prisma/schema.prisma\n";
  for (const [, name, body] of prisma.matchAll(/^enum\s+(\w+)\s*\{([^}]*)\}/gm)) {
    const values = body.split("\n").map((l) => l.replace(/\/\/.*$/, "").trim()).filter(Boolean);
    enums += `export const ${name} = { ${values.map((v) => `${v}: "${v}"`).join(", ")} } as const;\n`;
    enums += `export type ${name} = (typeof ${name})[keyof typeof ${name}];\n`;
  }
  const enumsFile = path.join(SCHEMAS_DIR, "generated", "prisma", "enums.ts");
  fs.mkdirSync(path.dirname(enumsFile), { recursive: true });
  fs.writeFileSync(enumsFile, enums);
}

async function loadSchemas() {
  prepareSchemas();
  const load = (rel) => import(pathToFileURL(path.join(SCHEMAS_DIR, rel)).href);
  const [shared, auth, celebrations, people, timelines, videos, books, social, media] =
    await Promise.all([
      load("shared/http/schemas.ts"),
      load("modules/auth/auth.schemas.ts"),
      load("modules/celebrations/celebration.schemas.ts"),
      load("modules/people/people.schemas.ts"),
      load("modules/timelines/timeline.schemas.ts"),
      load("modules/videos/video.schemas.ts"),
      load("modules/books/book.schemas.ts"),
      load("modules/social/social.schemas.ts"),
      load("modules/media/media.schemas.ts"),
    ]);
  return { shared, auth, celebrations, people, timelines, videos, books, social, media };
}

/* ───────────────────────── 2. Errores (= app-error.ts + error-handler.ts) ───────────────────────── */

class AppError extends Error {
  constructor(message, status, code, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
const validationError = (message, code, details) => new AppError(message, 400, code, details);
const notFound = (message, code) => new AppError(message, 404, code);
const conflict = (message, code) => new AppError(message, 409, code);
const authError = (message = "Authentication required", code = "AUTHENTICATION_REQUIRED") =>
  new AppError(message, 401, code);
/** Prisma P2002 → error-handler: 409 UNIQUE_CONSTRAINT */
const uniqueViolation = () =>
  new AppError("A record with those values already exists", 409, "UNIQUE_CONSTRAINT");
/** Prisma P2003 (FK) → error-handler: 400 DATABASE_ERROR */
const fkViolation = () => new AppError("Database operation failed", 400, "DATABASE_ERROR");
/** multer.MulterError → error-handler */
const multerError = (tooLarge) =>
  Object.assign(new Error("multer"), {
    multer: true,
    body: {
      error: {
        code: tooLarge ? "MEDIA_UPLOAD_TOO_LARGE" : "MEDIA_UPLOAD_LIMIT",
        message: tooLarge
          ? "The complete image upload must be 4 MB or smaller"
          : "Up to 5 images can be uploaded at once",
      },
    },
    status: tooLarge ? 413 : 400,
  });

/* ───────────────────────── 3. "Base de datos" en memoria ───────────────────────── */

const F = {
  province: ["name", "slug"],
  media: ["storageProvider", "storageKey", "originalFilename", "mimeType", "sizeBytes", "width", "height", "photographer", "takenYear", "rightsHolder"],
  mediaTranslation: ["mediaId", "locale", "title", "altText"],
  celebration: ["provinceId", "locality", "placeName", "latitude", "longitude", "status", "isFeatured", "showOnMap", "showOnCalendar", "displayOrder", "publishedAt"],
  celebrationTranslation: ["celebrationId", "locale", "name", "slug", "shortDescription"],
  celebrationSchedule: ["celebrationId", "scheduleType", "startMonth", "startDay", "endMonth", "endDay", "startDate", "endDate", "displayOrder"],
  celebrationScheduleTranslation: ["celebrationScheduleId", "locale", "dateDescription"],
  celebrationImage: ["celebrationId", "mediaId", "isPrimary", "displayOrder"],
  celebrationImageTranslation: ["celebrationImageId", "locale", "caption", "altText"],
  person: ["firstName", "lastName", "birthDate", "deathDate", "nationalityCode", "status", "isFeatured", "featuredDisplayOrder", "canonizationStage", "publishedAt"],
  personTranslation: ["personId", "locale", "displayName", "slug", "shortBio", "biography", "birthPlace"],
  personImage: ["personId", "mediaId", "isPrimary", "displayOrder"],
  personImageTranslation: ["personImageId", "locale", "caption", "altText"],
  timeline: ["code", "displayOrder", "status", "publishedAt"],
  timelineTranslation: ["timelineId", "locale", "title", "slug", "description"],
  timelineEvent: ["timelineId", "startDate", "endDate", "displayOrder", "status", "publishedAt"],
  timelineEventTranslation: ["timelineEventId", "locale", "title", "description", "dateDescription"],
  timelineEventImage: ["timelineEventId", "mediaId", "isPrimary", "displayOrder"],
  timelineEventImageTranslation: ["timelineEventImageId", "locale", "caption", "altText"],
  video: ["provider", "externalId", "durationSeconds", "sourcePublishedAt", "displayOrder", "status", "publishedAt"],
  videoTranslation: ["videoId", "locale", "title", "description"],
  book: ["isbn", "publicationDate", "editionNumber", "pageCount", "publisher", "status", "publishedAt"],
  bookTranslation: ["bookId", "locale", "title", "subtitle", "description"],
  bookImage: ["bookId", "mediaId", "imageRole", "displayOrder"],
  bookImageTranslation: ["bookImageId", "locale", "caption", "altText"],
  bookContributor: ["bookId", "personId", "role", "displayOrder"],
  bookCelebration: ["bookId", "celebrationId", "mapNumber", "chapterNumber", "pageReference"],
  bookPerson: ["bookId", "personId", "displayNumber", "chapterNumber", "pageReference"],
  socialLink: ["platform", "url", "displayOrder"],
};
const NO_TIMESTAMPS = new Set(["province"]);
const DEFAULTS = {
  media: { storageProvider: "CLOUDINARY" },
  celebration: { status: "DRAFT", isFeatured: false, showOnMap: true, showOnCalendar: true },
  celebrationImage: { isPrimary: false },
  person: { status: "DRAFT", isFeatured: false },
  personImage: { isPrimary: false },
  timeline: { status: "DRAFT" },
  timelineEvent: { status: "DRAFT" },
  timelineEventImage: { isPrimary: false },
  video: { provider: "YOUTUBE", status: "DRAFT" },
  book: { status: "DRAFT" },
};
/** @@unique del schema.prisma (Postgres: un NULL nunca choca) */
const UNIQUES = {
  province: [["name"], ["slug"]],
  media: [["storageProvider", "storageKey"]],
  mediaTranslation: [["mediaId", "locale"]],
  celebrationTranslation: [["celebrationId", "locale"], ["locale", "slug"]],
  celebrationSchedule: [["celebrationId", "displayOrder"]],
  celebrationScheduleTranslation: [["celebrationScheduleId", "locale"]],
  celebrationImage: [["celebrationId", "mediaId"], ["celebrationId", "displayOrder"]],
  celebrationImageTranslation: [["celebrationImageId", "locale"]],
  person: [["featuredDisplayOrder"]],
  personTranslation: [["personId", "locale"], ["locale", "slug"]],
  personImage: [["personId", "mediaId"], ["personId", "displayOrder"]],
  personImageTranslation: [["personImageId", "locale"]],
  timeline: [["code"], ["displayOrder"]],
  timelineTranslation: [["timelineId", "locale"], ["locale", "slug"]],
  timelineEvent: [["timelineId", "displayOrder"]],
  timelineEventTranslation: [["timelineEventId", "locale"]],
  timelineEventImage: [["timelineEventId", "mediaId"], ["timelineEventId", "displayOrder"]],
  timelineEventImageTranslation: [["timelineEventImageId", "locale"]],
  video: [["displayOrder"], ["provider", "externalId"]],
  videoTranslation: [["videoId", "locale"]],
  book: [["isbn"]],
  bookTranslation: [["bookId", "locale"]],
  bookImage: [["bookId", "mediaId", "imageRole"], ["bookId", "imageRole", "displayOrder"]],
  bookImageTranslation: [["bookImageId", "locale"]],
  bookContributor: [["bookId", "personId", "role"], ["bookId", "role", "displayOrder"]],
  bookCelebration: [["bookId", "celebrationId"], ["bookId", "mapNumber"]],
  bookPerson: [["bookId", "personId"], ["bookId", "displayNumber"]],
  socialLink: [["platform"], ["displayOrder"]],
};
/** [modelo hijo, campo FK, modelo padre, onDelete] */
const FKS = [
  ["mediaTranslation", "mediaId", "media", "cascade"],
  ["celebration", "provinceId", "province", "restrict"],
  ["celebrationTranslation", "celebrationId", "celebration", "cascade"],
  ["celebrationSchedule", "celebrationId", "celebration", "cascade"],
  ["celebrationScheduleTranslation", "celebrationScheduleId", "celebrationSchedule", "cascade"],
  ["celebrationImage", "celebrationId", "celebration", "cascade"],
  ["celebrationImage", "mediaId", "media", "restrict"],
  ["celebrationImageTranslation", "celebrationImageId", "celebrationImage", "cascade"],
  ["personTranslation", "personId", "person", "cascade"],
  ["personImage", "personId", "person", "cascade"],
  ["personImage", "mediaId", "media", "restrict"],
  ["personImageTranslation", "personImageId", "personImage", "cascade"],
  ["timelineTranslation", "timelineId", "timeline", "cascade"],
  ["timelineEvent", "timelineId", "timeline", "restrict"],
  ["timelineEventTranslation", "timelineEventId", "timelineEvent", "cascade"],
  ["timelineEventImage", "timelineEventId", "timelineEvent", "cascade"],
  ["timelineEventImage", "mediaId", "media", "restrict"],
  ["timelineEventImageTranslation", "timelineEventImageId", "timelineEventImage", "cascade"],
  ["videoTranslation", "videoId", "video", "cascade"],
  ["bookTranslation", "bookId", "book", "cascade"],
  ["bookImage", "bookId", "book", "cascade"],
  ["bookImage", "mediaId", "media", "restrict"],
  ["bookImageTranslation", "bookImageId", "bookImage", "cascade"],
  ["bookContributor", "bookId", "book", "cascade"],
  ["bookContributor", "personId", "person", "restrict"],
  ["bookCelebration", "bookId", "book", "cascade"],
  ["bookCelebration", "celebrationId", "celebration", "restrict"],
  ["bookPerson", "bookId", "book", "cascade"],
  ["bookPerson", "personId", "person", "restrict"],
];

let db = emptyDb();
function emptyDb() {
  return Object.fromEntries(Object.keys(F).map((m) => [m, []]));
}
const now = () => new Date().toISOString();
const iso = (v) => (v instanceof Date ? v.toISOString() : v);
const byId = (model, id) => db[model].find((r) => r.id === id) ?? null;
const where = (model, field, value) => db[model].filter((r) => r[field] === value);

/** Crea una fila con el orden de columnas de Prisma (id, campos, createdAt, updatedAt). */
function mk(model, data) {
  const t = now();
  const row = { id: data.id ?? randomUUID() };
  for (const f of F[model])
    row[f] = data[f] === undefined ? (DEFAULTS[model]?.[f] ?? null) : iso(data[f]);
  if (!NO_TIMESTAMPS.has(model)) {
    row.createdAt = data.createdAt ?? t;
    row.updatedAt = data.updatedAt ?? t;
  }
  db[model].push(row);
  return row;
}
/** update de Prisma: undefined = no tocar, null = poner null. */
function patch(model, row, data) {
  for (const f of F[model]) if (data[f] !== undefined) row[f] = iso(data[f]);
  if (!NO_TIMESTAMPS.has(model)) row.updatedAt = now();
  return row;
}
/** deleteMany con los onDelete: Cascade del schema. */
function removeRows(model, pred) {
  const removed = db[model].filter(pred);
  if (!removed.length) return 0;
  db[model] = db[model].filter((r) => !removed.includes(r));
  const ids = new Set(removed.map((r) => r.id));
  for (const [child, field, parent, onDelete] of FKS)
    if (parent === model && onDelete === "cascade") removeRows(child, (r) => ids.has(r[field]));
  return removed.length;
}
function checkConstraints() {
  for (const [model, sets] of Object.entries(UNIQUES))
    for (const fields of sets) {
      const seen = new Set();
      for (const row of db[model]) {
        if (fields.some((f) => row[f] == null)) continue;
        const key = JSON.stringify(fields.map((f) => row[f]));
        if (seen.has(key)) throw uniqueViolation();
        seen.add(key);
      }
    }
  for (const [child, field, parent] of FKS) {
    const ids = new Set(db[parent].map((r) => r.id));
    if (db[child].some((r) => r[field] != null && !ids.has(r[field]))) throw fkViolation();
  }
}
/** Transacción: si algo falla (o rompe una restricción) se vuelve al estado anterior. */
function tx(fn) {
  const snapshot = structuredClone(db);
  try {
    const result = fn();
    checkConstraints();
    return result;
  } catch (error) {
    db = snapshot;
    throw error;
  }
}
/** orderBy de Postgres: ASC → NULLS LAST, DESC → NULLS FIRST. */
function sortBy(rows, order) {
  return [...rows].sort((a, b) => {
    for (const [field, dir] of order) {
      const x = a[field];
      const y = b[field];
      if (x === y) continue;
      if (x == null) return dir === "asc" ? 1 : -1;
      if (y == null) return dir === "asc" ? -1 : 1;
      const cmp = x < y ? -1 : 1;
      return dir === "asc" ? cmp : -cmp;
    }
    return 0;
  });
}
/** Prisma Decimal → string en JSON ("-34.6"). */
const decimal = (v) => (v == null ? null : String(Number(Number(v).toFixed(6))));

/* ── Salidas con la forma de los include de los repositorios ── */

const withTr = (model, fk) => (row) => ({ ...row, translations: where(model, fk, row.id) });
const mediaOut = (m) => (m ? withTr("mediaTranslation", "mediaId")(m) : null);
const imageOut = (trModel, trFk) => (img) => ({
  ...img,
  translations: where(trModel, trFk, img.id),
  media: mediaOut(byId("media", img.mediaId)),
});
const celebrationImageOut = imageOut("celebrationImageTranslation", "celebrationImageId");
const personImageOut = imageOut("personImageTranslation", "personImageId");
const eventImageOut = imageOut("timelineEventImageTranslation", "timelineEventImageId");
const bookImageOut = imageOut("bookImageTranslation", "bookImageId");
const celebrationRow = (c) => ({ ...c, latitude: decimal(c.latitude), longitude: decimal(c.longitude) });

function celebrationOut(c) {
  return {
    ...celebrationRow(c),
    province: c.provinceId ? byId("province", c.provinceId) : null,
    translations: where("celebrationTranslation", "celebrationId", c.id),
    schedules: sortBy(where("celebrationSchedule", "celebrationId", c.id), [["displayOrder", "asc"]]).map(
      withTr("celebrationScheduleTranslation", "celebrationScheduleId"),
    ),
    images: sortBy(where("celebrationImage", "celebrationId", c.id), [["displayOrder", "asc"]]).map(celebrationImageOut),
    books: where("bookCelebration", "celebrationId", c.id),
  };
}
const bookWithTr = withTr("bookTranslation", "bookId");
const personWithTr = withTr("personTranslation", "personId");
function personOut(p) {
  return {
    ...p,
    translations: where("personTranslation", "personId", p.id),
    images: sortBy(where("personImage", "personId", p.id), [["displayOrder", "asc"]]).map(personImageOut),
    contributions: where("bookContributor", "personId", p.id).map((bc) => ({
      ...bc,
      book: bookWithTr(byId("book", bc.bookId)),
    })),
    bookAppearances: where("bookPerson", "personId", p.id),
  };
}
function timelineOut(t, eventFilter = () => true) {
  return {
    ...t,
    translations: where("timelineTranslation", "timelineId", t.id),
    events: sortBy(where("timelineEvent", "timelineId", t.id).filter(eventFilter), [["displayOrder", "asc"]]).map(
      (e) => ({
        ...e,
        translations: where("timelineEventTranslation", "timelineEventId", e.id),
        images: sortBy(where("timelineEventImage", "timelineEventId", e.id), [["displayOrder", "asc"]]).map(eventImageOut),
      }),
    ),
  };
}
const videoOut = withTr("videoTranslation", "videoId");
function bookOut(b) {
  return {
    ...b,
    translations: where("bookTranslation", "bookId", b.id),
    images: sortBy(where("bookImage", "bookId", b.id), [["displayOrder", "asc"]]).map(bookImageOut),
    contributors: sortBy(where("bookContributor", "bookId", b.id), [["displayOrder", "asc"]]).map((bc) => ({
      ...bc,
      person: personWithTr(byId("person", bc.personId)),
    })),
    celebrations: sortBy(where("bookCelebration", "bookId", b.id), [["mapNumber", "asc"]]).map((bc) => {
      const c = byId("celebration", bc.celebrationId);
      return { ...bc, celebration: { ...celebrationRow(c), translations: where("celebrationTranslation", "celebrationId", c.id) } };
    }),
    people: sortBy(where("bookPerson", "bookId", b.id), [["displayNumber", "asc"]]).map((bp) => ({
      ...bp,
      person: personWithTr(byId("person", bp.personId)),
    })),
  };
}
/** media.service serialize(): sizeBytes number + url (cloudinary.url en el real). */
function mediaUrl(m) {
  if (m.storageKey.includes("/falso-")) return `https://picsum.photos/seed/${m.id}/800/600`;
  return `https://res.cloudinary.com/${PREVIEW_CLOUD}/image/upload/v1/${m.storageKey}`;
}
const mediaSerialize = (m) => ({ ...mediaOut(m), sizeBytes: Number(m.sizeBytes), url: mediaUrl(m) });

/** localize() de los services públicos. */
function localize(item, locale) {
  const translation =
    item.translations.find((t) => t.locale === locale) ?? item.translations.find((t) => t.locale === "es");
  return Object.assign({}, item, { translation, translations: undefined });
}
const localizeImage = (image, locale) =>
  Object.assign({}, localize(image, locale), { media: localize(image.media, locale) });

/* ───────────────────────── 4. Servicios (= *.service.ts) ───────────────────────── */

const PUBLISHED = "PUBLISHED";
const hasEs = (translations) => translations?.some((t) => t.locale === "es");
const publishedAtFor = (status) => (status === PUBLISHED ? new Date() : undefined);
const pick = (input, fields) => Object.fromEntries(fields.map((f) => [f, input[f]]));
const addTranslations = (model, fk, parentId, rows) => {
  for (const t of rows ?? []) mk(model, { ...t, [fk]: parentId });
};

/* Celebraciones */
const CEL_SCALARS = ["provinceId", "locality", "placeName", "latitude", "longitude", "status", "isFeatured", "showOnMap", "showOnCalendar", "displayOrder"];
function assertCoordinatePair({ latitude, longitude }) {
  if ((latitude != null) !== (longitude != null))
    throw validationError("Latitude and longitude must be provided together", "COORDINATES_INCOMPLETE");
}
function assertCelebrationPublishable(input) {
  if (input.status !== PUBLISHED) return;
  if (!hasEs(input.translations)) throw validationError("Spanish translation is required", "SPANISH_TRANSLATION_REQUIRED");
  if (!input.schedules?.length) throw validationError("At least one schedule is required", "SCHEDULE_REQUIRED");
  if (!input.images?.some((i) => i.isPrimary)) throw validationError("A primary image is required", "PRIMARY_IMAGE_REQUIRED");
  if (input.showOnMap && (input.latitude == null || input.longitude == null))
    throw validationError("Coordinates are required for the map", "MAP_COORDINATES_REQUIRED");
}
function assertCelebrationBooks(associations) {
  if (!associations.length) return;
  const ids = associations.map((a) => a.bookId);
  if (new Set(ids).size !== ids.length)
    throw validationError("A book can only be associated once", "BOOK_ASSOCIATION_DUPLICATED");
  if (ids.some((id) => !byId("book", id))) throw notFound("Book not found", "BOOK_NOT_FOUND");
  if (associations.some((a) => a.mapNumber != null && db.bookCelebration.some((r) => r.bookId === a.bookId && r.mapNumber === a.mapNumber)))
    throw conflict("That map number is already assigned in the book", "BOOK_MAP_NUMBER_IN_USE");
}
function addCelebrationImage(celebrationId, img) {
  const row = mk("celebrationImage", { ...img, celebrationId });
  addTranslations("celebrationImageTranslation", "celebrationImageId", row.id, img.translations);
  return row;
}
function celebrationNested(id, input) {
  addTranslations("celebrationTranslation", "celebrationId", id, input.translations);
  for (const s of input.schedules ?? []) {
    const row = mk("celebrationSchedule", { ...s, celebrationId: id });
    addTranslations("celebrationScheduleTranslation", "celebrationScheduleId", row.id, s.translations);
  }
  for (const img of input.images ?? []) addCelebrationImage(id, img);
  for (const { bookId, ...a } of input.bookAssociations ?? []) mk("bookCelebration", { ...a, bookId, celebrationId: id });
}
const celebrations = {
  adminList: () => sortBy(db.celebration, [["createdAt", "desc"]]).map(celebrationOut),
  adminGet(id) {
    const c = byId("celebration", id);
    if (!c) throw notFound("Celebration not found", "CELEBRATION_NOT_FOUND");
    return celebrationOut(c);
  },
  create(input) {
    assertCoordinatePair(input);
    assertCelebrationPublishable(input);
    assertCelebrationBooks(input.bookAssociations);
    return tx(() => {
      const c = mk("celebration", { ...pick(input, CEL_SCALARS), publishedAt: publishedAtFor(input.status) });
      celebrationNested(c.id, input);
      return celebrationOut(c);
    });
  },
  update(id, input) {
    const current = byId("celebration", id);
    if (!current) throw notFound("Celebration not found", "CELEBRATION_NOT_FOUND");
    const candidate = { ...celebrationOut(current), ...input };
    assertCoordinatePair(candidate);
    assertCelebrationPublishable(candidate);
    return tx(() => {
      if (input.translations) removeRows("celebrationTranslation", (r) => r.celebrationId === id);
      if (input.schedules) removeRows("celebrationSchedule", (r) => r.celebrationId === id);
      patch("celebration", current, {
        ...pick(input, CEL_SCALARS),
        publishedAt: input.status === PUBLISHED ? (current.publishedAt ?? new Date()) : undefined,
      });
      celebrationNested(id, { translations: input.translations, schedules: input.schedules });
      return celebrationOut(current);
    });
  },
  archive(id) {
    const c = byId("celebration", id);
    if (!c) throw notFound("Celebration not found", "CELEBRATION_NOT_FOUND");
    patch("celebration", c, { status: "ARCHIVED" });
  },
  addBook(celebrationId, input) {
    const celebration = byId("celebration", celebrationId);
    if (!celebration) throw notFound("Celebration not found", "CELEBRATION_NOT_FOUND");
    if (!byId("book", input.bookId)) throw notFound("Book not found", "BOOK_NOT_FOUND");
    if (db.bookCelebration.some((r) => r.celebrationId === celebrationId && r.bookId === input.bookId))
      throw conflict("The celebration is already associated with that book", "BOOK_ASSOCIATION_EXISTS");
    if (input.mapNumber != null && db.bookCelebration.some((r) => r.bookId === input.bookId && r.mapNumber === input.mapNumber))
      throw conflict("That map number is already assigned in the book", "BOOK_MAP_NUMBER_IN_USE");
    return tx(() => ({ ...mk("bookCelebration", { ...input, celebrationId }) }));
  },
  removeBook(celebrationId, bookId) {
    if (!tx(() => removeRows("bookCelebration", (r) => r.celebrationId === celebrationId && r.bookId === bookId)))
      throw notFound("Book association not found", "BOOK_ASSOCIATION_NOT_FOUND");
  },
  addImage(celebrationId, input) {
    if (!byId("celebration", celebrationId)) throw notFound("Celebration not found", "CELEBRATION_NOT_FOUND");
    return tx(() => {
      if (input.isPrimary)
        for (const r of where("celebrationImage", "celebrationId", celebrationId))
          if (r.isPrimary) patch("celebrationImage", r, { isPrimary: false });
      return celebrationImageOut(addCelebrationImage(celebrationId, input));
    });
  },
  updateImage(celebrationId, imageId, input) {
    const celebration = byId("celebration", celebrationId);
    const image = db.celebrationImage.find((r) => r.id === imageId && r.celebrationId === celebrationId);
    if (!celebration) throw notFound("Celebration not found", "CELEBRATION_NOT_FOUND");
    if (!image) throw notFound("Celebration image not found", "CELEBRATION_IMAGE_NOT_FOUND");
    if (celebration.status === PUBLISHED && image.isPrimary && input.isPrimary === false)
      throw validationError("A published celebration must keep a primary image", "PRIMARY_IMAGE_REQUIRED");
    return tx(() => {
      if (input.isPrimary)
        for (const r of where("celebrationImage", "celebrationId", celebrationId))
          if (r.isPrimary && r.id !== imageId) patch("celebrationImage", r, { isPrimary: false });
      if (input.translations) removeRows("celebrationImageTranslation", (r) => r.celebrationImageId === imageId);
      patch("celebrationImage", image, pick(input, ["isPrimary", "displayOrder"]));
      addTranslations("celebrationImageTranslation", "celebrationImageId", imageId, input.translations);
      return celebrationImageOut(image);
    });
  },
  removeImage(celebrationId, imageId) {
    const celebration = byId("celebration", celebrationId);
    const image = db.celebrationImage.find((r) => r.id === imageId && r.celebrationId === celebrationId);
    if (!celebration) throw notFound("Celebration not found", "CELEBRATION_NOT_FOUND");
    if (!image) throw notFound("Celebration image not found", "CELEBRATION_IMAGE_NOT_FOUND");
    if (celebration.status === PUBLISHED && image.isPrimary)
      throw validationError("A published celebration must keep a primary image", "PRIMARY_IMAGE_REQUIRED");
    tx(() => removeRows("celebrationImage", (r) => r.id === imageId));
  },
  publicList({ locale, provinceId, month, featured }) {
    const year = new Date().getUTCFullYear();
    const from = month ? new Date(Date.UTC(year, month - 1, 1)).toISOString() : null;
    const to = month ? new Date(Date.UTC(year, month, 1)).toISOString() : null;
    const rows = db.celebration.filter(
      (c) =>
        c.status === PUBLISHED &&
        (provinceId === undefined || c.provinceId === provinceId) &&
        (featured === undefined || c.isFeatured === featured) &&
        (!month ||
          where("celebrationSchedule", "celebrationId", c.id).some(
            (s) => s.startMonth === month || (s.startDate && s.startDate >= from && s.startDate < to),
          )),
    );
    return sortBy(rows, [["displayOrder", "asc"], ["createdAt", "asc"]]).map((c) => {
      const row = celebrationOut(c);
      const primary = row.images.find((i) => i.isPrimary);
      return Object.assign({}, localize(row, locale), {
        schedules: row.schedules.map((s) => localize(s, locale)),
        primaryImage: primary ? localizeImage(primary, locale) : null,
        images: undefined,
      });
    });
  },
  publicImages(celebrationId, locale) {
    const c = byId("celebration", celebrationId);
    if (!c || c.status !== PUBLISHED) throw notFound("Celebration not found", "CELEBRATION_NOT_FOUND");
    return celebrationOut(c).images.map((i) => localizeImage(i, locale));
  },
};

/* Personas */
const PERSON_SCALARS = ["firstName", "lastName", "birthDate", "deathDate", "nationalityCode", "status", "isFeatured", "featuredDisplayOrder", "canonizationStage"];
function assertFeaturedPair({ isFeatured, featuredDisplayOrder }) {
  if (isFeatured !== (featuredDisplayOrder != null))
    throw validationError("featuredDisplayOrder is required only when isFeatured is true", "FEATURED_ORDER_INVALID");
}
const assertSpanishIfPublished = (input) => {
  if (input.status === PUBLISHED && !hasEs(input.translations))
    throw validationError("Spanish translation is required", "SPANISH_TRANSLATION_REQUIRED");
};
function personNested(id, input) {
  addTranslations("personTranslation", "personId", id, input.translations);
  for (const img of input.images ?? []) {
    const row = mk("personImage", { ...img, personId: id });
    addTranslations("personImageTranslation", "personImageId", row.id, img.translations);
  }
  for (const { bookId, ...a } of input.bookAssociations ?? []) mk("bookPerson", { ...a, bookId, personId: id });
}
const people = {
  adminList: () => sortBy(db.person, [["createdAt", "desc"]]).map(personOut),
  adminGet(id) {
    const p = byId("person", id);
    if (!p) throw notFound("Person not found", "PERSON_NOT_FOUND");
    return personOut(p);
  },
  create(input) {
    assertFeaturedPair(input);
    assertSpanishIfPublished(input);
    const assoc = input.bookAssociations;
    if (assoc.length) {
      const ids = assoc.map((a) => a.bookId);
      if (new Set(ids).size !== ids.length)
        throw validationError("A book can only be associated once", "BOOK_ASSOCIATION_DUPLICATED");
      if (ids.some((id) => !byId("book", id))) throw notFound("Book not found", "BOOK_NOT_FOUND");
      if (assoc.some((a) => db.bookPerson.some((r) => r.bookId === a.bookId && r.displayNumber === a.displayNumber)))
        throw conflict("That display number is already assigned in the book", "BOOK_DISPLAY_NUMBER_IN_USE");
    }
    return tx(() => {
      const p = mk("person", { ...pick(input, PERSON_SCALARS), publishedAt: publishedAtFor(input.status) });
      personNested(p.id, input);
      return personOut(p);
    });
  },
  update(id, input) {
    const current = byId("person", id);
    if (!current) throw notFound("Person not found", "PERSON_NOT_FOUND");
    assertFeaturedPair({
      isFeatured: input.isFeatured ?? current.isFeatured,
      featuredDisplayOrder: input.featuredDisplayOrder === undefined ? current.featuredDisplayOrder : input.featuredDisplayOrder,
    });
    assertSpanishIfPublished({
      ...current,
      ...input,
      translations: input.translations ?? where("personTranslation", "personId", id),
    });
    return tx(() => {
      if (input.translations) removeRows("personTranslation", (r) => r.personId === id);
      if (input.images) removeRows("personImage", (r) => r.personId === id);
      patch("person", current, {
        ...pick(input, PERSON_SCALARS),
        publishedAt: input.status === PUBLISHED ? (current.publishedAt ?? new Date()) : undefined,
      });
      personNested(id, { translations: input.translations, images: input.images });
      return personOut(current);
    });
  },
  archive(id) {
    const p = byId("person", id);
    if (!p) throw notFound("Person not found", "PERSON_NOT_FOUND");
    patch("person", p, { status: "ARCHIVED" });
  },
  publicList(locale, filter = {}) {
    let rows = db.person.filter((p) => p.status === PUBLISHED);
    if (filter.featured) rows = rows.filter((p) => p.isFeatured);
    if (filter.holiness) rows = rows.filter((p) => p.canonizationStage != null);
    const order = filter.featured ? [["featuredDisplayOrder", "asc"], ["createdAt", "asc"]] : [["createdAt", "asc"]];
    return sortBy(rows, order).map((p) => localize(personOut(p), locale));
  },
  publicGet(slug, locale) {
    const ref = db.personTranslation.find((t) => t.locale === locale && t.slug === slug);
    const p = ref && byId("person", ref.personId);
    if (!p || p.status !== PUBLISHED) throw notFound("Person not found", "PERSON_NOT_FOUND");
    return localize(personOut(p), locale);
  },
};

/* Líneas de tiempo */
function addEvents(timelineId, events) {
  for (const e of events ?? []) {
    const row = mk("timelineEvent", { ...pick(e, ["startDate", "endDate", "displayOrder", "status"]), timelineId, publishedAt: publishedAtFor(e.status) });
    addTranslations("timelineEventTranslation", "timelineEventId", row.id, e.translations);
    for (const img of e.images ?? []) {
      const ir = mk("timelineEventImage", { ...img, timelineEventId: row.id });
      addTranslations("timelineEventImageTranslation", "timelineEventImageId", ir.id, img.translations);
    }
  }
}
const timelines = {
  adminList: () => sortBy(db.timeline, [["displayOrder", "asc"]]).map((t) => timelineOut(t)),
  adminGet(id) {
    const t = byId("timeline", id);
    if (!t) throw notFound("Timeline not found", "TIMELINE_NOT_FOUND");
    return timelineOut(t);
  },
  create(input) {
    assertSpanishIfPublished(input);
    return tx(() => {
      const t = mk("timeline", { ...pick(input, ["code", "displayOrder", "status"]), publishedAt: publishedAtFor(input.status) });
      addTranslations("timelineTranslation", "timelineId", t.id, input.translations);
      addEvents(t.id, input.events);
      return timelineOut(t);
    });
  },
  update(id, input) {
    const current = byId("timeline", id);
    if (!current) throw notFound("Timeline not found", "TIMELINE_NOT_FOUND");
    assertSpanishIfPublished({ ...current, ...input, translations: input.translations ?? where("timelineTranslation", "timelineId", id) });
    return tx(() => {
      if (input.translations) removeRows("timelineTranslation", (r) => r.timelineId === id);
      if (input.events) removeRows("timelineEvent", (r) => r.timelineId === id);
      patch("timeline", current, {
        ...pick(input, ["code", "displayOrder", "status"]),
        publishedAt: input.status === PUBLISHED ? (current.publishedAt ?? new Date()) : undefined,
      });
      addTranslations("timelineTranslation", "timelineId", id, input.translations);
      addEvents(id, input.events);
      return timelineOut(current);
    });
  },
  archive(id) {
    const t = byId("timeline", id);
    if (!t) throw notFound("Timeline not found", "TIMELINE_NOT_FOUND");
    patch("timeline", t, { status: "ARCHIVED" });
  },
  removePermanently(id) {
    const count = tx(() => {
      removeRows("timelineEvent", (r) => r.timelineId === id);
      return removeRows("timeline", (r) => r.id === id);
    });
    if (!count) throw notFound("Timeline not found", "TIMELINE_NOT_FOUND");
  },
  publicList(locale) {
    return sortBy(db.timeline.filter((t) => t.status === PUBLISHED), [["displayOrder", "asc"]]).map((t) => {
      const row = timelineOut(t, (e) => e.status === PUBLISHED);
      return Object.assign({}, localize(row, locale), { events: row.events.map((e) => localize(e, locale)) });
    });
  },
};

/* Videos */
const VIDEO_SCALARS = ["provider", "externalId", "durationSeconds", "sourcePublishedAt", "displayOrder", "status"];
const videos = {
  adminList: () => sortBy(db.video, [["displayOrder", "asc"]]).map(videoOut),
  create(input) {
    assertSpanishIfPublished(input);
    return tx(() => {
      const v = mk("video", { ...pick(input, VIDEO_SCALARS), publishedAt: publishedAtFor(input.status) });
      addTranslations("videoTranslation", "videoId", v.id, input.translations);
      return videoOut(v);
    });
  },
  update(id, input) {
    const current = byId("video", id);
    if (!current) throw notFound("Video not found", "VIDEO_NOT_FOUND");
    assertSpanishIfPublished({ ...current, ...input, translations: input.translations ?? where("videoTranslation", "videoId", id) });
    return tx(() => {
      if (input.translations) removeRows("videoTranslation", (r) => r.videoId === id);
      patch("video", current, {
        ...pick(input, VIDEO_SCALARS),
        publishedAt: input.status === PUBLISHED ? (current.publishedAt ?? new Date()) : undefined,
      });
      addTranslations("videoTranslation", "videoId", id, input.translations);
      return videoOut(current);
    });
  },
  archive(id) {
    const v = byId("video", id);
    if (!v) throw notFound("Video not found", "VIDEO_NOT_FOUND");
    patch("video", v, { status: "ARCHIVED" });
  },
  publicList: (locale) =>
    sortBy(db.video.filter((v) => v.status === PUBLISHED), [["displayOrder", "asc"]]).map((v) => {
      const row = videoOut(v);
      return {
        ...row,
        translation: row.translations.find((t) => t.locale === locale) ?? row.translations.find((t) => t.locale === "es"),
        translations: undefined,
        watchUrl: `https://www.youtube.com/watch?v=${row.externalId}`,
        embedUrl: `https://www.youtube.com/embed/${row.externalId}`,
      };
    }),
};

/* Libros */
const BOOK_SCALARS = ["isbn", "publicationDate", "editionNumber", "pageCount", "publisher", "status"];
function assertBookPublishable(input) {
  if (input.status !== PUBLISHED) return;
  if (!hasEs(input.translations)) throw validationError("Spanish translation is required", "SPANISH_TRANSLATION_REQUIRED");
  if (!input.images?.some((i) => i.imageRole === "COVER") || !input.images?.some((i) => i.imageRole === "BACK_COVER"))
    throw validationError("Cover and back cover are required", "BOOK_COVERS_REQUIRED");
}
function bookNested(id, input) {
  addTranslations("bookTranslation", "bookId", id, input.translations);
  for (const img of input.images ?? []) {
    const row = mk("bookImage", { ...img, bookId: id });
    addTranslations("bookImageTranslation", "bookImageId", row.id, img.translations);
  }
  for (const c of input.contributors ?? []) mk("bookContributor", { ...c, bookId: id });
  for (const c of input.celebrations ?? []) mk("bookCelebration", { ...c, bookId: id });
  for (const p of input.people ?? []) mk("bookPerson", { ...p, bookId: id });
}
function assertBook(id) {
  const b = byId("book", id);
  if (!b) throw notFound("Book not found", "BOOK_NOT_FOUND");
  return b;
}
const books = {
  adminList: () => sortBy(db.book, [["publicationDate", "desc"]]).map(bookOut),
  create(input) {
    assertBookPublishable(input);
    const ids = input.people.map((p) => p.personId);
    const numbers = input.people.map((p) => p.displayNumber);
    if (new Set(ids).size !== ids.length || new Set(numbers).size !== numbers.length)
      throw validationError("Book associations and their display numbers must be unique", "BOOK_ASSOCIATIONS_DUPLICATED");
    if (ids.some((id) => !byId("person", id))) throw notFound("Person not found", "PERSON_NOT_FOUND");
    return tx(() => {
      const b = mk("book", { ...pick(input, BOOK_SCALARS), publishedAt: publishedAtFor(input.status) });
      bookNested(b.id, input);
      return bookOut(b);
    });
  },
  update(id, input) {
    const current = assertBook(id);
    const out = bookOut(current);
    assertBookPublishable({ ...out, ...input, translations: input.translations ?? out.translations, images: input.images ?? out.images });
    return tx(() => {
      if (input.translations) removeRows("bookTranslation", (r) => r.bookId === id);
      if (input.images) removeRows("bookImage", (r) => r.bookId === id);
      if (input.contributors) removeRows("bookContributor", (r) => r.bookId === id);
      if (input.celebrations) removeRows("bookCelebration", (r) => r.bookId === id);
      patch("book", current, {
        ...pick(input, BOOK_SCALARS),
        publishedAt: input.status === PUBLISHED ? (current.publishedAt ?? new Date()) : undefined,
      });
      bookNested(id, pick(input, ["translations", "images", "contributors", "celebrations"]));
      return bookOut(current);
    });
  },
  archive(id) {
    const b = byId("book", id);
    if (!b) throw notFound("Book not found", "BOOK_NOT_FOUND");
    patch("book", b, { status: "ARCHIVED" });
  },
  addPerson(bookId, input) {
    const book = byId("book", bookId);
    const person = byId("person", input.personId);
    if (!book) throw notFound("Book not found", "BOOK_NOT_FOUND");
    if (!person) throw notFound("Person not found", "PERSON_NOT_FOUND");
    if (db.bookPerson.some((r) => r.bookId === bookId && r.personId === input.personId))
      throw conflict("The person is already associated with that book", "BOOK_PERSON_EXISTS");
    if (db.bookPerson.some((r) => r.bookId === bookId && r.displayNumber === input.displayNumber))
      throw conflict("That display number is already assigned in the book", "BOOK_DISPLAY_NUMBER_IN_USE");
    return tx(() => ({ ...mk("bookPerson", { ...input, bookId }) }));
  },
  updatePerson(bookId, personId, input) {
    assertBook(bookId);
    const current = db.bookPerson.find((r) => r.bookId === bookId && r.personId === personId);
    if (!current) throw notFound("Book person association not found", "BOOK_PERSON_NOT_FOUND");
    if (input.displayNumber != null && input.displayNumber !== current.displayNumber &&
        db.bookPerson.some((r) => r.bookId === bookId && r.displayNumber === input.displayNumber))
      throw conflict("That display number is already assigned in the book", "BOOK_DISPLAY_NUMBER_IN_USE");
    return tx(() => ({ ...patch("bookPerson", current, input) }));
  },
  removePerson(bookId, personId) {
    assertBook(bookId);
    if (!tx(() => removeRows("bookPerson", (r) => r.bookId === bookId && r.personId === personId)))
      throw notFound("Book person association not found", "BOOK_PERSON_NOT_FOUND");
  },
  publicList: (locale) =>
    sortBy(db.book.filter((b) => b.status === PUBLISHED), [["publicationDate", "desc"]]).map((b) => {
      const row = bookOut(b);
      return {
        ...row,
        translation: row.translations.find((t) => t.locale === locale) ?? row.translations.find((t) => t.locale === "es"),
        translations: undefined,
      };
    }),
};

/* Redes */
const socialLinks = {
  list: () => sortBy(db.socialLink, [["displayOrder", "asc"]]),
  upsert(input) {
    return tx(() => {
      const current = db.socialLink.find((r) => r.platform === input.platform);
      return { ...(current ? patch("socialLink", current, { url: input.url, displayOrder: input.displayOrder }) : mk("socialLink", input)) };
    });
  },
  remove(id) {
    if (!tx(() => removeRows("socialLink", (r) => r.id === id)))
      throw notFound("Social link not found", "SOCIAL_LINK_NOT_FOUND");
  },
};

/* Media */
const MEDIA_USES = [["celebrationImage"], ["personImage"], ["timelineEventImage"], ["bookImage"]];
/** Lo que Cloudinary detectaría del contenido (formato real + tamaño en píxeles). */
function imageInfo(buf) {
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47)
    return { format: "png", width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i += 1; continue; }
      const marker = buf[i + 1];
      if (marker === 0xd8 || marker === 0x01 || marker === 0xff || (marker >= 0xd0 && marker <= 0xd7)) { i += marker === 0xff ? 1 : 2; continue; }
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
        return { format: "jpeg", height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
      i += 2 + buf.readUInt16BE(i + 2);
    }
    return null;
  }
  if (buf.length > 30 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
    const chunk = buf.toString("ascii", 12, 16);
    if (chunk === "VP8 ") return { format: "webp", width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
    if (chunk === "VP8L") {
      const bits = buf.readUInt32LE(21);
      return { format: "webp", width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (chunk === "VP8X") return { format: "webp", width: buf.readUIntLE(24, 3) + 1, height: buf.readUIntLE(27, 3) + 1 };
  }
  return null;
}
const media = {
  list: () => sortBy(db.media, [["createdAt", "desc"]]).map(mediaSerialize),
  uploadMany(files, input) {
    if (!files.length) throw validationError("At least one image is required", "MEDIA_FILES_REQUIRED");
    return tx(() =>
      files.map((file) => {
        const info = imageInfo(file.buffer);
        if (!info) throw new AppError("Image upload failed", 502, "MEDIA_UPLOAD_FAILED");
        const m = mk("media", {
          storageKey: `fiestas-marianas/falso-${randomBytes(10).toString("hex")}`,
          mimeType: `image/${info.format}`,
          sizeBytes: file.size,
          width: info.width,
          height: info.height,
          originalFilename: file.originalname,
          photographer: input.photographer,
          takenYear: input.takenYear,
          rightsHolder: input.rightsHolder,
        });
        if (input.title || input.altText)
          mk("mediaTranslation", { mediaId: m.id, locale: "es", title: input.title, altText: input.altText });
        return mediaSerialize(m);
      }),
    );
  },
  update(id, input) {
    const m = byId("media", id);
    if (!m) throw notFound("Media not found", "MEDIA_NOT_FOUND");
    return tx(() => {
      patch("media", m, pick(input, ["photographer", "takenYear", "rightsHolder"]));
      if (input.title !== undefined || input.altText !== undefined) {
        const t = db.mediaTranslation.find((r) => r.mediaId === id && r.locale === "es");
        if (t) patch("mediaTranslation", t, { title: input.title, altText: input.altText });
        else mk("mediaTranslation", { mediaId: id, locale: "es", title: input.title, altText: input.altText });
      }
      return mediaSerialize(m);
    });
  },
  remove(id) {
    const m = byId("media", id);
    if (!m) throw notFound("Media not found", "MEDIA_NOT_FOUND");
    if (MEDIA_USES.some(([model]) => db[model].some((r) => r.mediaId === id)))
      throw conflict("Media is still in use", "MEDIA_IN_USE");
    tx(() => removeRows("media", (r) => r.id === id));
  },
};

/* ───────────────────────── 5. Auth (cookie de sesión) ───────────────────────── */

const ADMIN = { id: randomUUID(), email: ADMIN_EMAIL, lastLoginAt: null };
const sessions = new Map(); // token → expiresAt (ms)
function readCookie(header, name) {
  return header
    ?.split(";")
    .map((part) => part.trim().split("="))
    .find(([key]) => key === name)?.[1];
}
function authenticate(req) {
  const token = readCookie(req.headers.cookie, COOKIE);
  const expires = token && sessions.get(token);
  if (!expires || expires < Date.now()) throw authError();
  req.admin = { id: ADMIN.id };
}

/* ───────────────────────── 6. Rutas (mismo orden de montaje que app.ts) ───────────────────────── */

function buildRoutes(S) {
  const { uuidParams, localeQuery } = S.shared;
  const C = S.celebrations;
  const ok = (data, status = 200) => ({ status, body: { data } });
  const noContent = () => ({ status: 204 });
  const localeOf = (req) => (req.query.locale === "en" ? "en" : "es");
  const v = (source, schema) => ({ source, schema });

  /* Cada entrada: [prefijo de montaje, ¿router.use(authenticate)?, [[método, ruta, validaciones, handler]]] */
  return [
    ["/api/v1", false, [
      ["POST", "/auth/login", [v("body", S.auth.loginSchema)], (req) => {
        if (req.body.email !== ADMIN_EMAIL) throw authError("Invalid email or password", "INVALID_CREDENTIALS");
        const token = randomBytes(32).toString("base64url");
        const expiresAt = new Date(Date.now() + 30 * 86_400_000);
        sessions.set(token, expiresAt.getTime());
        ADMIN.lastLoginAt = now();
        return {
          status: 200,
          headers: { "Set-Cookie": `${COOKIE}=${token}; Path=/; Expires=${expiresAt.toUTCString()}; HttpOnly; SameSite=Lax` },
          body: { data: { admin: { id: ADMIN.id, email: ADMIN.email } } },
        };
      }],
      ["GET", "/auth/me", [], (req) => { authenticate(req); return ok({ ...ADMIN }); }],
      ["POST", "/auth/logout", [], (req) => {
        authenticate(req);
        sessions.delete(readCookie(req.headers.cookie, COOKIE));
        return { status: 204, headers: { "Set-Cookie": `${COOKIE}=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT` } };
      }],
    ]],
    ["/api/v1/public/provinces", false, [
      ["GET", "/", [], () => ok(sortBy(db.province, [["name", "asc"]]))],
    ]],
    ["/api/v1/public/celebrations", false, [
      ["GET", "/", [v("query", C.listCelebrationsSchema)], (req) => ok(celebrations.publicList(req.query))],
      ["GET", "/:celebrationId/images", [v("params", C.celebrationImageParamsSchema), v("query", localeQuery)],
        (req) => ok(celebrations.publicImages(req.params.celebrationId, req.query.locale))],
    ]],
    ["/api/v1/public/people", false, [
      ["GET", "/", [v("query", S.people.listPeopleSchema)], (req) => ok(people.publicList(req.query.locale))],
      ["GET", "/featured", [v("query", S.people.listPeopleSchema)], (req) => ok(people.publicList(req.query.locale, { featured: true }))],
      ["GET", "/holiness", [v("query", S.people.listPeopleSchema)], (req) => ok(people.publicList(req.query.locale, { holiness: true }))],
      ["GET", "/:slug", [], (req) => ok(people.publicGet(req.params.slug, localeOf(req)))],
    ]],
    ["/api/v1/public/timelines", false, [["GET", "/", [], (req) => ok(timelines.publicList(localeOf(req)))]]],
    ["/api/v1/public/videos", false, [["GET", "/", [], (req) => ok(videos.publicList(localeOf(req)))]]],
    ["/api/v1/public/books", false, [["GET", "/", [], (req) => ok(books.publicList(localeOf(req)))]]],
    ["/api/v1/public/social-links", false, [["GET", "/", [], () => ok(socialLinks.list())]]],
    ["/api/v1/admin/celebrations", true, [
      ["GET", "/", [], () => ok(celebrations.adminList())],
      ["GET", "/:id", [v("params", uuidParams)], (req) => ok(celebrations.adminGet(req.params.id))],
      ["POST", "/", [v("body", C.createCelebrationSchema)], (req) => ok(celebrations.create(req.body), 201)],
      ["PATCH", "/:id", [v("params", uuidParams), v("body", C.updateCelebrationSchema)], (req) => ok(celebrations.update(req.params.id, req.body))],
      ["DELETE", "/:id", [v("params", uuidParams)], (req) => { celebrations.archive(req.params.id); return noContent(); }],
      ["POST", "/:celebrationId/books", [v("params", C.celebrationBookParamsSchema), v("body", C.celebrationBookAssociationSchema)],
        (req) => ok(celebrations.addBook(req.params.celebrationId, req.body), 201)],
      ["DELETE", "/:celebrationId/books/:bookId", [v("params", C.celebrationBookParamsSchema)],
        (req) => { celebrations.removeBook(req.params.celebrationId, req.params.bookId); return noContent(); }],
      ["POST", "/:celebrationId/images", [v("params", C.celebrationImageParamsSchema), v("body", C.createCelebrationImageSchema)],
        (req) => ok(celebrations.addImage(req.params.celebrationId, req.body), 201)],
      ["PATCH", "/:celebrationId/images/:imageId", [v("params", C.celebrationImageParamsSchema), v("body", C.updateCelebrationImageSchema)],
        (req) => ok(celebrations.updateImage(req.params.celebrationId, req.params.imageId, req.body))],
      ["DELETE", "/:celebrationId/images/:imageId", [v("params", C.celebrationImageParamsSchema)],
        (req) => { celebrations.removeImage(req.params.celebrationId, req.params.imageId); return noContent(); }],
    ]],
    ["/api/v1/admin/people", true, [
      ["GET", "/", [], () => ok(people.adminList())],
      ["GET", "/:id", [v("params", uuidParams)], (req) => ok(people.adminGet(req.params.id))],
      ["POST", "/", [v("body", S.people.createPersonSchema)], (req) => ok(people.create(req.body), 201)],
      ["PATCH", "/:id", [v("params", uuidParams), v("body", S.people.updatePersonSchema)], (req) => ok(people.update(req.params.id, req.body))],
      ["DELETE", "/:id", [v("params", uuidParams)], (req) => { people.archive(req.params.id); return noContent(); }],
    ]],
    ["/api/v1/admin/timelines", true, [
      ["GET", "/", [], () => ok(timelines.adminList())],
      ["GET", "/:id", [v("params", uuidParams)], (req) => ok(timelines.adminGet(req.params.id))],
      ["POST", "/", [v("body", S.timelines.createTimelineSchema)], (req) => ok(timelines.create(req.body), 201)],
      ["PATCH", "/:id", [v("params", uuidParams), v("body", S.timelines.updateTimelineSchema)], (req) => ok(timelines.update(req.params.id, req.body))],
      ["DELETE", "/:id/permanent", [v("params", uuidParams)], (req) => { timelines.removePermanently(req.params.id); return noContent(); }],
      ["DELETE", "/:id", [v("params", uuidParams)], (req) => { timelines.archive(req.params.id); return noContent(); }],
    ]],
    ["/api/v1/admin/videos", true, [
      ["GET", "/", [], () => ok(videos.adminList())],
      ["POST", "/", [v("body", S.videos.createVideoSchema)], (req) => ok(videos.create(req.body), 201)],
      ["PATCH", "/:id", [v("params", uuidParams), v("body", S.videos.updateVideoSchema)], (req) => ok(videos.update(req.params.id, req.body))],
      ["DELETE", "/:id", [v("params", uuidParams)], (req) => { videos.archive(req.params.id); return noContent(); }],
    ]],
    ["/api/v1/admin/books", true, [
      ["GET", "/", [], () => ok(books.adminList())],
      ["POST", "/", [v("body", S.books.createBookSchema)], (req) => ok(books.create(req.body), 201)],
      ["PATCH", "/:id", [v("params", uuidParams), v("body", S.books.updateBookSchema)], (req) => ok(books.update(req.params.id, req.body))],
      ["DELETE", "/:id", [v("params", uuidParams)], (req) => { books.archive(req.params.id); return noContent(); }],
      ["POST", "/:bookId/people", [v("params", S.books.bookAssociationParamsSchema), v("body", S.books.bookPersonAssociationSchema)],
        (req) => ok(books.addPerson(req.params.bookId, req.body), 201)],
      ["PATCH", "/:bookId/people/:personId", [v("params", S.books.bookAssociationParamsSchema), v("body", S.books.updateBookPersonAssociationSchema)],
        (req) => ok(books.updatePerson(req.params.bookId, req.params.personId, req.body))],
      ["DELETE", "/:bookId/people/:personId", [v("params", S.books.bookAssociationParamsSchema)],
        (req) => { books.removePerson(req.params.bookId, req.params.personId); return noContent(); }],
    ]],
    ["/api/v1/admin/social-links", true, [
      ["POST", "/", [v("body", S.social.upsertSocialSchema)], (req) => ok(socialLinks.upsert(req.body), 201)],
      ["DELETE", "/:id", [v("params", uuidParams)], (req) => { socialLinks.remove(req.params.id); return noContent(); }],
    ]],
    ["/api/v1/admin/media", true, [
      ["GET", "/", [], () => ok(media.list())],
      ["POST", "/", [{ multer: true }, v("body", S.media.uploadMetadataSchema)], (req) => ok(media.uploadMany(req.files, req.body), 201)],
      ["PATCH", "/:id", [v("params", S.media.mediaIdSchema), v("body", S.media.updateMediaSchema)], (req) => ok(media.update(req.params.id, req.body))],
      ["DELETE", "/:id", [v("params", S.media.mediaIdSchema)], (req) => { media.remove(req.params.id); return noContent(); }],
    ]],
  ];
}

function matchPath(pattern, rest) {
  const p = pattern.split("/").filter(Boolean);
  const r = rest.split("/").filter(Boolean);
  if (p.length !== r.length) return null;
  const params = {};
  for (let i = 0; i < p.length; i += 1) {
    if (p[i].startsWith(":")) {
      try { params[p[i].slice(1)] = decodeURIComponent(r[i]); } catch { return null; }
    } else if (p[i].toLowerCase() !== r[i].toLowerCase()) return null;
  }
  return params;
}

/* ── multer (memoryStorage, limits: 5 archivos de 4 MB, campo "images", filtro de tipo) ── */
function parseMultipart(req) {
  const type = req.headers["content-type"] || "";
  if (!/^multipart\/form-data/i.test(type)) return; // multer no toca el body
  const boundary = type.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
  if (!boundary) throw new Error("Multipart: Boundary not found");
  const delimiter = Buffer.from(`--${boundary[1] || boundary[2]}`);
  const buf = req.rawBody;
  const body = Object.create(null);
  const files = [];
  let fileCount = 0;
  let pos = buf.indexOf(delimiter);
  while (pos !== -1) {
    const start = pos + delimiter.length;
    if (buf.slice(start, start + 2).toString() === "--") break;
    const next = buf.indexOf(delimiter, start);
    if (next === -1) break;
    const part = buf.slice(start + 2, next - 2); // sin \r\n inicial y final
    const headerEnd = part.indexOf("\r\n\r\n");
    const headers = part.slice(0, headerEnd).toString("utf8");
    const content = part.slice(headerEnd + 4);
    const name = headers.match(/name="([^"]*)"/i)?.[1];
    const filename = headers.match(/filename="([^"]*)"/i)?.[1];
    const mimetype = (headers.match(/content-type:\s*([^\r\n;]+)/i)?.[1] || "text/plain").trim().toLowerCase();
    if (filename !== undefined) {
      fileCount += 1;
      if (fileCount > 5 || name !== "images") throw multerError(false); // LIMIT_FILE_COUNT / LIMIT_UNEXPECTED_FILE
      if (content.length > MAX_UPLOAD_BYTES) throw multerError(true); // LIMIT_FILE_SIZE
      if (["image/jpeg", "image/png", "image/webp"].includes(mimetype))
        files.push({ fieldname: name, originalname: filename, mimetype, size: content.length, buffer: content });
    } else if (name !== undefined) {
      body[name] = content.toString("utf8");
    }
    pos = next;
  }
  req.body = body;
  req.sent = { fields: { ...body }, files: files.map(({ fieldname, originalname, mimetype, size }) => ({ fieldname, originalname, mimetype, size })) };
  req.files = files;
}

/* ───────────────────────── 7. Servidor HTTP ───────────────────────── */

const requestLog = [];
function logRequest(entry) {
  requestLog.push(entry);
  if (requestLog.length > 200) requestLog.shift();
  console.log(`${entry.method} ${entry.path} ${entry.status}${entry.code ? ` ${entry.code}` : ""}`);
}

async function main() {
  const schemas = await loadSchemas();
  console.log(`[backend-falso] esquemas Zod reales cargados desde ${path.relative(FRONTEND, SCHEMAS_DIR)}`);
  const mounts = buildRoutes(schemas);
  let snapshot = await fetchSeedSnapshot();
  const reseed = () => seed(snapshot, schemas);
  reseed();

  function dispatch(req) {
    const method = req.method === "HEAD" ? "GET" : req.method;
    if (req.url.pathname === "/health" && method === "GET") return { status: 200, body: { data: { status: "ok" } } };
    // express.json({ limit: "200kb" }): sólo application/json; errores de body-parser → 500 en el error handler real
    if (/^application\/json/i.test(req.headers["content-type"] || "") && req.rawBody.length) {
      if (req.rawBody.length > JSON_LIMIT) throw new Error("request entity too large");
      const parsed = JSON.parse(req.rawBody.toString("utf8"));
      if (parsed === null || typeof parsed !== "object") throw new Error("strict JSON");
      req.body = parsed;
      req.sent = parsed;
    }
    const pathname = req.url.pathname.length > 1 ? req.url.pathname.replace(/\/+$/, "") : req.url.pathname;
    for (const [prefix, needsAuth, routes] of mounts) {
      if (pathname !== prefix && !pathname.toLowerCase().startsWith(`${prefix.toLowerCase()}/`)) continue;
      if (needsAuth) authenticate(req); // router.use(authenticate): antes de buscar la ruta
      const rest = pathname.slice(prefix.length) || "/";
      for (const [routeMethod, pattern, steps, handler] of routes) {
        if (routeMethod !== method) continue;
        const params = matchPath(pattern, rest);
        if (!params) continue;
        req.params = params;
        for (const step of steps) {
          if (step.multer) {
            const contentLength = Number(req.headers["content-length"]);
            if (Number.isFinite(contentLength) && contentLength > MAX_UPLOAD_BYTES)
              throw new AppError("The complete image upload must be 4 MB or smaller", 413, "MEDIA_UPLOAD_TOO_LARGE");
            parseMultipart(req);
            const total = (req.files ?? []).reduce((sum, f) => sum + f.size, 0);
            if (total > MAX_UPLOAD_BYTES)
              throw new AppError("The complete image upload must be 4 MB or smaller", 413, "MEDIA_UPLOAD_TOO_LARGE");
            req.files ??= [];
            continue;
          }
          const result = step.schema.safeParse(req[step.source]);
          if (!result.success) throw validationError("Invalid request", "INVALID_REQUEST", result.error.issues);
          req[step.source] = result.data;
        }
        return handler(req);
      }
    }
    throw new AppError("Route not found", 404, "ROUTE_NOT_FOUND");
  }

  const server = http.createServer((nodeReq, res) => {
    const chunks = [];
    nodeReq.on("data", (c) => chunks.push(c));
    nodeReq.on("end", () => {
      const url = new URL(nodeReq.url, "http://localhost");
      const req = {
        method: nodeReq.method,
        url,
        headers: nodeReq.headers,
        rawBody: Buffer.concat(chunks),
        query: querystring.parse(url.search.slice(1)),
        params: {},
        body: undefined,
      };
      const origin = nodeReq.headers.origin;
      const headers = {};
      if (origin && ALLOWED_ORIGINS.includes(origin)) {
        Object.assign(headers, {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Credentials": "true",
          "Access-Control-Expose-Headers": "Retry-After",
          Vary: "Origin",
        });
      }
      const send = (status, body, extra = {}) => {
        const payload = body === undefined || status === 204 ? "" : JSON.stringify(body);
        res.writeHead(status, {
          ...headers,
          ...extra,
          ...(payload ? { "Content-Type": "application/json; charset=utf-8", "Content-Length": Buffer.byteLength(payload) } : {}),
        });
        res.end(nodeReq.method === "HEAD" ? undefined : payload);
      };

      if (nodeReq.method === "OPTIONS") {
        return send(204, undefined, {
          "Access-Control-Allow-Methods": "GET,HEAD,PUT,PATCH,POST,DELETE",
          "Access-Control-Allow-Headers": nodeReq.headers["access-control-request-headers"] || "",
        });
      }
      // Rutas de servicio del backend falso (no se registran en el log)
      if (url.pathname === "/__log" && nodeReq.method === "GET") return send(200, requestLog);
      if (url.pathname === "/__log" && nodeReq.method === "DELETE") { requestLog.length = 0; return send(204); }
      if (url.pathname === "/__reset" && nodeReq.method === "POST") {
        reseed();
        requestLog.length = 0;
        return send(200, { data: { reset: true } });
      }

      let status;
      let body;
      let extra = {};
      try {
        const result = dispatch(req);
        status = result.status;
        body = result.body;
        extra = result.headers ?? {};
      } catch (error) {
        if (error instanceof AppError) {
          status = error.status;
          body = { error: { code: error.code, message: error.message, details: error.details } };
        } else if (error.multer) {
          status = error.status;
          body = error.body;
        } else {
          console.error("[backend-falso] error no manejado (el real responde 500):", error.message);
          status = 500;
          body = { error: { code: "INTERNAL_ERROR", message: "Internal server error" } };
        }
        extra["Cache-Control"] = "private, no-store";
      }
      if (url.pathname.startsWith("/api/v1/admin") || url.pathname.startsWith("/api/v1/auth"))
        extra["Cache-Control"] = "private, no-store";
      send(status, body, extra);
      logRequest({
        at: new Date().toISOString(),
        method: nodeReq.method,
        path: url.pathname + url.search,
        status,
        ...(status >= 400 ? { code: body?.error?.code, details: body?.error?.details } : {}),
        body: req.sent ?? (req.rawBody.length ? req.rawBody.toString("utf8").slice(0, 2000) : undefined),
      });
    });
  });
  server.listen(PORT, () => {
    console.log(`[backend-falso] escuchando en http://localhost:${PORT}  (admin: ${ADMIN_EMAIL} / cualquier contraseña)`);
    console.log(`[backend-falso] GET /__log · POST /__reset`);
  });
}

/* ───────────────────────── 8. Semilla ───────────────────────── */

async function fetchSeedSnapshot() {
  if (process.env.SEED === "offline") return null;
  const get = async (p) => {
    const res = await fetch(`${PREVIEW_PUBLIC}${p}`, {
      headers: { "User-Agent": "backend-falso-dev" },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`${p} → ${res.status}`);
    return (await res.json()).data;
  };
  try {
    const [provinces, celEs, celEn, peopleEs, peopleEn, tlEs, tlEn, vidEs, vidEn, booksEs, booksEn, social] =
      await Promise.all([
        get("/provinces"),
        get("/celebrations?locale=es"), get("/celebrations?locale=en"),
        get("/people?locale=es"), get("/people?locale=en"),
        get("/timelines?locale=es"), get("/timelines?locale=en"),
        get("/videos?locale=es"), get("/videos?locale=en"),
        get("/books?locale=es"), get("/books?locale=en"),
        get("/social-links"),
      ]);
    const chosen = celEs.filter((c) => c.primaryImage).slice(0, 6);
    const images = Object.fromEntries(
      await Promise.all(chosen.map(async (c) => [c.id, await get(`/celebrations/${c.id}/images?locale=es`)])),
    );
    console.log("[backend-falso] semilla tomada de la API pública de preview (sólo GET públicos)");
    return { provinces, celEs: chosen, celEn, images, peopleEs, peopleEn, tlEs, tlEn, vidEs, vidEn, booksEs, booksEn, social };
  } catch (error) {
    console.warn(`[backend-falso] sin acceso a preview (${error.message}): uso la semilla escrita a mano`);
    return null;
  }
}

function seed(snapshot, schemas) {
  db = emptyDb();
  if (snapshot) seedFromPreview(snapshot);
  else seedOffline(schemas);
  seedExtras(schemas);
  checkConstraints();
  const counts = Object.entries(db).filter(([m]) => !/Translation$/.test(m)).map(([m, rows]) => `${m}=${rows.length}`);
  console.log(`[backend-falso] datos: ${counts.join(" ")}`);
}

function seedFromPreview(s) {
  const put = (model, row) => (byId(model, row.id) ? byId(model, row.id) : mk(model, row));
  const translationsOf = (es, en) => {
    const list = [es?.translation, ...(es?.translations ?? []), en?.translation, ...(en?.translations ?? [])].filter(Boolean);
    return list.filter((t, i) => list.findIndex((x) => x.id === t.id) === i);
  };
  const enById = (rows) => new Map((rows ?? []).map((r) => [r.id, r]));
  const putMedia = (m) => {
    if (!m || byId("media", m.id)) return;
    put("media", m);
    for (const t of translationsOf(m)) put("mediaTranslation", t);
  };
  const putImage = (model, trModel, img) => {
    putMedia(img.media);
    put(model, img);
    for (const t of translationsOf(img)) put(trModel, t);
  };
  for (const p of s.provinces) put("province", p);

  const celEn = enById(s.celEn);
  for (const c of s.celEs) {
    const en = celEn.get(c.id);
    put("celebration", { ...c, latitude: c.latitude == null ? null : Number(c.latitude), longitude: c.longitude == null ? null : Number(c.longitude) });
    for (const t of translationsOf(c, en)) put("celebrationTranslation", t);
    const enSchedules = enById(en?.schedules);
    for (const sc of c.schedules) {
      put("celebrationSchedule", sc);
      for (const t of translationsOf(sc, enSchedules.get(sc.id))) put("celebrationScheduleTranslation", t);
    }
    for (const img of s.images[c.id] ?? []) putImage("celebrationImage", "celebrationImageTranslation", img);
  }

  const peopleEn = enById(s.peopleEn);
  const chosenPeople = [
    ...s.peopleEs.filter((p) => p.canonizationStage).slice(0, 4),
    ...s.peopleEs.filter((p) => p.isFeatured).slice(0, 2),
  ];
  const putPerson = (p, en) => {
    put("person", p);
    for (const t of translationsOf(p, en)) put("personTranslation", t);
    for (const img of p.images ?? []) putImage("personImage", "personImageTranslation", img);
  };
  for (const p of chosenPeople) putPerson(p, peopleEn.get(p.id));

  const booksEn = enById(s.booksEn);
  for (const b of s.booksEs) {
    put("book", b);
    for (const t of translationsOf(b, booksEn.get(b.id))) put("bookTranslation", t);
    for (const img of b.images ?? []) putImage("bookImage", "bookImageTranslation", img);
    for (const c of b.contributors ?? []) {
      if (!byId("person", c.personId)) putPerson(c.person);
      put("bookContributor", c);
    }
  }
  // Relaciones libro ↔ celebración / persona: sólo entre lo que quedó sembrado
  const joins = [
    ["bookCelebration", "celebrationId", "celebration", [...s.celEs.flatMap((c) => c.books ?? []), ...s.booksEs.flatMap((b) => b.celebrations ?? [])]],
    ["bookPerson", "personId", "person", [...chosenPeople.flatMap((p) => p.bookAppearances ?? []), ...s.booksEs.flatMap((b) => b.people ?? [])]],
  ];
  for (const [model, fk, target, rows] of joins)
    for (const r of rows) if (byId("book", r.bookId) && byId(target, r[fk])) put(model, r);

  const tlEn = enById(s.tlEn);
  for (const t of s.tlEs) {
    const en = tlEn.get(t.id);
    put("timeline", t);
    for (const tr of translationsOf(t, en)) put("timelineTranslation", tr);
    const enEvents = enById(en?.events);
    for (const e of t.events.slice(0, 5)) {
      put("timelineEvent", e);
      for (const tr of translationsOf(e, enEvents.get(e.id))) put("timelineEventTranslation", tr);
      for (const img of e.images ?? []) putImage("timelineEventImage", "timelineEventImageTranslation", img);
    }
  }
  const vidEn = enById(s.vidEn);
  for (const v of s.vidEs.slice(0, 6)) {
    put("video", v);
    for (const t of translationsOf(v, vidEn.get(v.id))) put("videoTranslation", t);
  }
  for (const l of s.social) put("socialLink", l);
}

/** Semilla sin red: se arma con los mismos servicios (y los esquemas reales para defaults). */
function seedOffline(S) {
  const provinces = [
    ["Buenos Aires", "buenos-aires"], ["Catamarca", "catamarca"], ["Córdoba", "cordoba"],
    ["Jujuy", "jujuy"], ["Salta", "salta"], ["Santa Fe", "santa-fe"], ["Tucumán", "tucuman"],
  ].map(([name, slug]) => mk("province", { name, slug }));
  const prov = (slug) => provinces.find((p) => p.slug === slug).id;
  const fakeMedia = (name, w = 1600, h = 1067) =>
    mk("media", {
      storageKey: `fiestas-marianas/falso-${randomBytes(10).toString("hex")}`,
      originalFilename: name, mimeType: "image/webp", sizeBytes: 350_000 + name.length * 1000, width: w, height: h,
      photographer: "Federico Lanati",
    });
  const fiestas = [
    ["Virgen del Valle", "virgen-del-valle", "catamarca", "San Fernando del Valle de Catamarca", -28.4696, -65.7852, 12, 8, "8 de diciembre"],
    ["Señor y Virgen del Milagro", "senor-y-virgen-del-milagro", "salta", "Salta", -24.7883, -65.4106, 9, 15, "15 de septiembre"],
    ["Virgen de Luján", "virgen-de-lujan", "buenos-aires", "Luján", -34.5633, -59.1208, 5, 8, "8 de mayo"],
    ["Virgen de Río Blanco", "virgen-de-rio-blanco", "jujuy", "Río Blanco", -24.2167, -65.2833, 10, 7, "7 de octubre"],
  ];
  fiestas.forEach(([name, slug, p, locality, lat, lng, month, day, desc], i) => {
    const m = fakeMedia(`${slug}.webp`);
    celebrations.create(S.celebrations.createCelebrationSchema.parse({
      provinceId: prov(p), locality, placeName: locality, latitude: lat, longitude: lng, status: "PUBLISHED", displayOrder: i + 1,
      translations: [{ locale: "es", name, slug, shortDescription: null }],
      schedules: [{ scheduleType: "FIXED_ANNUAL", startMonth: month, startDay: day, displayOrder: 0, translations: [{ locale: "es", dateDescription: desc }] }],
      images: [{ mediaId: m.id, isPrimary: true, displayOrder: 0, translations: [{ locale: "es", caption: name, altText: `Procesión de ${name}` }] }],
    }));
  });
  const santos = [
    ["Santa Nazaria Ignacia March", "santa-nazaria-ignacia-march-1", "SAINT", "1889-01-10", "1943-07-06", "Buenos Aires, CABA"],
    ["Santo Cura Brochero", "santo-cura-brochero-2", "SAINT", "1840-03-16", "1914-01-26", "Santa Rosa de Río Primero, Córdoba"],
    ["Beata Mama Antula", "beata-mama-antula-3", "BLESSED", "1730-01-01", "1799-03-07", "Villa Silípica, Santiago del Estero"],
  ];
  for (const [displayName, slug, stage, birth, death, birthPlace] of santos)
    people.create(S.people.createPersonSchema.parse({
      status: "PUBLISHED", canonizationStage: stage, birthDate: birth, deathDate: death, nationalityCode: "AR",
      translations: [{ locale: "es", displayName, slug, birthPlace, biography: `Biografía de ${displayName}.` }],
    }));
  const francisco = people.create(S.people.createPersonSchema.parse({
    status: "PUBLISHED", isFeatured: true, featuredDisplayOrder: 0, birthDate: "1936-12-17", deathDate: "2025-04-21", nationalityCode: "AR",
    translations: [{ locale: "es", displayName: "Papa Francisco", slug: "papa-francisco", shortBio: "Jorge Mario Bergoglio" }],
    images: [{ mediaId: fakeMedia("francisco.webp", 800, 1000).id, isPrimary: true, displayOrder: 0 }],
  }));
  const tapa = fakeMedia("tapa.webp", 1200, 1600);
  const contratapa = fakeMedia("contratapa.webp", 1200, 1600);
  const lanati = people.create(S.people.createPersonSchema.parse({
    translations: [{ locale: "es", displayName: "Federico Lanati", slug: "federico-lanati" }],
  }));
  books.create(S.books.createBookSchema.parse({
    isbn: "978-987-00-0000-1", publicationDate: "2025-11-01", editionNumber: 1, pageCount: 320, publisher: "Edición de autor", status: "PUBLISHED",
    translations: [{ locale: "es", title: "Peregrinos", subtitle: "Fiestas religiosas de la Argentina" }],
    images: [{ mediaId: tapa.id, imageRole: "COVER", displayOrder: 0 }, { mediaId: contratapa.id, imageRole: "BACK_COVER", displayOrder: 0 }],
    contributors: [{ personId: lanati.id, role: "AUTHOR", displayOrder: 0 }],
    celebrations: db.celebration.slice(0, 3).map((c, i) => ({ celebrationId: c.id, mapNumber: i + 1 })),
    people: db.person.filter((p) => p.canonizationStage).map((p, i) => ({ personId: p.id, displayNumber: i + 1 })),
  }));
  const events = (rows) => rows.map(([date, title, dateDescription], i) => ({
    startDate: date, displayOrder: i, status: "PUBLISHED",
    translations: [{ locale: "es", title, dateDescription, description: `${title}.` }],
  }));
  timelines.create(S.timelines.createTimelineSchema.parse({
    code: "FRANCISCO_ARGENTINA", displayOrder: 0, status: "PUBLISHED",
    translations: [{ locale: "es", title: "Francisco en la Argentina", slug: "francisco-en-la-argentina" }],
    events: events([["1936-12-17", "Nace en Flores", "1936"], ["1969-12-13", "Ordenación sacerdotal", "1969"], ["1998-02-28", "Arzobispo de Buenos Aires", "1998"]]),
  }));
  timelines.create(S.timelines.createTimelineSchema.parse({
    code: "FRANCISCO_PAPADO", displayOrder: 1, status: "PUBLISHED",
    translations: [{ locale: "es", title: "El papado", slug: "el-papado" }],
    events: events([["2013-03-13", "Elección", "2013"], ["2015-05-24", "Laudato si'", "2015"], ["2025-04-21", "Partida", "2025"]]),
  }));
  [["Ihx8pD1WFuk", "Fiesta Virgen del Carmen, Tafí del Valle"], ["aqz-KE-bpKQ", "Procesión de la Virgen del Valle"], ["M7lc1UVf-VE", "Peregrinación a Luján"]]
    .forEach(([externalId, title], i) =>
      videos.create(S.videos.createVideoSchema.parse({ externalId, displayOrder: i, status: "PUBLISHED", translations: [{ locale: "es", title }] })));
  socialLinks.upsert({ platform: "INSTAGRAM", url: "https://www.instagram.com/federicolanatifotografias/", displayOrder: 0 });
  socialLinks.upsert({ platform: "FACEBOOK", url: "https://m.facebook.com/federico.lanati.9/", displayOrder: 1 });
  void francisco;
}

/** Lo que la API pública no muestra (borradores, media sin usar), para probar el panel. */
function seedExtras(S) {
  for (const [name, w, h] of [["sin-usar-1.jpg", 1600, 1200], ["sin-usar-2.png", 1024, 768]])
    mk("media", {
      storageKey: `fiestas-marianas/falso-${randomBytes(10).toString("hex")}`,
      originalFilename: name, mimeType: name.endsWith("png") ? "image/png" : "image/jpeg",
      sizeBytes: 420_000, width: w, height: h, rightsHolder: "Federico Lanati",
    });
  const province = db.province.find((p) => p.slug === "cordoba") ?? db.province[0];
  celebrations.create(S.celebrations.createCelebrationSchema.parse({
    provinceId: province?.id ?? null, locality: "Villa Cura Brochero", status: "DRAFT", showOnMap: false,
    translations: [{ locale: "es", name: "Fiesta del Cura Brochero (borrador)", slug: "fiesta-del-cura-brochero-borrador" }],
    schedules: [{ scheduleType: "FIXED_ANNUAL", startMonth: 3, startDay: 16, displayOrder: 0, translations: [{ locale: "es", dateDescription: "16 de marzo" }] }],
  }));
  if (!db.socialLink.some((l) => l.platform === "YOUTUBE"))
    socialLinks.upsert({ platform: "YOUTUBE", url: "https://www.youtube.com/@fiestasreligiosas", displayOrder: Math.max(-1, ...db.socialLink.map((l) => l.displayOrder)) + 1 });
  if (db.video.length < 3)
    videos.create(S.videos.createVideoSchema.parse({
      externalId: "aqz-KE-bpKQ", displayOrder: Math.max(-1, ...db.video.map((x) => x.displayOrder)) + 1,
      sourcePublishedAt: "2025-08-15T12:00:00.000Z",
      translations: [{ locale: "es", title: "Borrador: Procesión de la Asunción" }],
    }));
}
