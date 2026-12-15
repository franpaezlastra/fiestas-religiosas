import { ApiError } from "../apiClient";
import { FIESTAS_REF, PROVINCIAS_REF } from "../../utils/comunidad";
import { LIMITES_CONFERENCIA, TIPOS_CONFERENCIA, numeroFiesta, youtubeId } from "../../utils/conferencias";
import { slugify } from "../../utils/slugify";
import { loadDb, removeImage, resetDb, resolveUrl, saveDb, saveImage } from "./mockDb";

/** Conferencias simuladas. Mismas firmas y respuestas que conferenciasApi.js (docs/CONFERENCIAS_API_CONTRATO.md). */

/** La simulación tiene la sección completa (en conferenciasApi.js depende del backend). */
export const capacidades = {
  disponible: true,
};

function delay(ms = 200 + Math.random() * 300) {
  return new Promise((r) => window.setTimeout(r, ms));
}

function fail(code, message, status = 400, details) {
  throw new ApiError({ code, message, details }, status);
}

async function run(fn) {
  await delay();
  const db = loadDb();
  const result = fn(db);
  saveDb(db);
  return JSON.parse(JSON.stringify(result ?? null));
}

function provinceOf(slug) {
  const p = PROVINCIAS_REF.find((x) => x.slug === slug);
  return p ? { slug: p.slug, name: p.name } : null;
}

function fiestasOf(slugs = []) {
  return slugs
    .map((slug) => FIESTAS_REF.find((f) => f.slug === slug))
    .filter(Boolean)
    .map((f) => ({ slug: f.slug, name: f.nombre, province: f.provincia, number: numeroFiesta(f.id) }));
}

function toConferencia(c, { admin = false } = {}) {
  const images = [...c.images]
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map((i) => ({ ...i, url: resolveUrl(i.url) }));
  const cover = images.find((i) => i.id === c.coverImageId) || images[0] || null;
  const out = {
    id: c.id,
    slug: c.slug,
    type: c.type,
    title: c.title,
    summary: c.summary,
    body: c.body,
    quote: c.quote || null,
    date: c.date,
    endDate: c.endDate || null,
    place: c.place,
    organizer: c.organizer || null,
    city: c.city,
    province: provinceOf(c.provinceSlug),
    audience: c.audience ?? null,
    videoUrl: c.videoUrl || null,
    links: c.links || [],
    fiestas: fiestasOf(c.fiestaSlugs),
    photoCredit: c.photoCredit || null,
    featured: Boolean(c.featured),
    images,
    cover: cover ? { url: cover.url, width: cover.width, height: cover.height, alt: cover.alt } : null,
    coverImageId: cover?.id || null,
    publishedAt: c.publishedAt,
  };
  if (admin) Object.assign(out, { status: c.status, createdAt: c.createdAt, updatedAt: c.updatedAt });
  return out;
}

const URL_RE = /^https?:\/\/\S+\.\S+/;

function validar(body) {
  const L = LIMITES_CONFERENCIA;
  const issues = [];
  const add = (field, message) => issues.push({ path: [field], message });
  const title = String(body.title || "").trim();
  if (title.length < L.titleMin || title.length > L.titleMax) add("title", `Entre ${L.titleMin} y ${L.titleMax} caracteres.`);
  if (!TIPOS_CONFERENCIA[body.type]) add("type", "Tipo inválido.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body.date || ""))) add("date", "Elegí una fecha.");
  if (body.endDate && (!/^\d{4}-\d{2}-\d{2}$/.test(body.endDate) || body.endDate < body.date)) {
    add("endDate", "Tiene que ser el mismo día o después de la fecha de inicio.");
  }
  if (String(body.summary || "").length > L.summaryMax) add("summary", `Máximo ${L.summaryMax} caracteres.`);
  if (String(body.body || "").length > L.bodyMax) add("body", "Texto demasiado largo.");
  if (String(body.quote || "").length > L.quoteMax) add("quote", `Máximo ${L.quoteMax} caracteres.`);
  if (body.audience != null && !(Number.isInteger(body.audience) && body.audience > 0)) add("audience", "Un número mayor a 0.");
  if (body.videoUrl && !youtubeId(body.videoUrl)) add("videoUrl", "Pegá un link de YouTube (youtube.com o youtu.be).");
  const links = body.links || [];
  if (links.length > L.links) add("links", `Máximo ${L.links} links.`);
  if (links.some((l) => !String(l.label || "").trim() || !URL_RE.test(String(l.url || "")))) {
    add("links", "Cada link necesita un texto y una dirección que empiece con http:// o https://");
  }
  const fiestas = body.fiestaSlugs || [];
  if (fiestas.length > L.fiestas) add("fiestaSlugs", `Máximo ${L.fiestas} fiestas.`);
  if (fiestas.some((s) => !FIESTAS_REF.some((f) => f.slug === s))) add("fiestaSlugs", "Alguna fiesta no existe.");
  if ((body.images || []).length > L.imagenes) add("images", `Máximo ${L.imagenes} fotos.`);
  if (issues.length) fail("INVALID_REQUEST", "Invalid request", 400, issues);
}

const textoONull = (v) => String(v ?? "").trim() || null;

function aplicar(db, c, body) {
  const prev = new Map(c.images.map((i) => [i.id, i]));
  const uploads = db.uploads || [];
  c.type = body.type;
  c.status = ["DRAFT", "PUBLISHED"].includes(body.status) ? body.status : c.status || "DRAFT";
  c.title = body.title.trim();
  c.summary = String(body.summary || "").trim();
  c.body = String(body.body || "").trim();
  c.quote = textoONull(body.quote);
  c.date = body.date;
  c.endDate = body.endDate && body.endDate !== body.date ? body.endDate : null;
  c.place = textoONull(body.place);
  c.organizer = textoONull(body.organizer);
  c.city = textoONull(body.city);
  c.provinceSlug = body.provinceSlug || null;
  c.audience = body.audience ?? null;
  c.videoUrl = textoONull(body.videoUrl);
  c.links = (body.links || []).map((l) => ({ label: l.label.trim(), url: l.url.trim() }));
  c.fiestaSlugs = [...new Set(body.fiestaSlugs || [])];
  c.photoCredit = textoONull(body.photoCredit);
  c.featured = Boolean(body.featured);
  c.images = (body.images || []).map((img, i) => {
    const anterior = prev.get(img.imageId);
    const subida = uploads.find((u) => u.id === img.imageId);
    if (!anterior && !subida) fail("INVALID_REQUEST", "Alguna foto no es válida. Subila de nuevo.", 400);
    return {
      id: img.imageId,
      url: anterior?.url || `mock-img:${img.imageId}`,
      width: anterior?.width || subida.width,
      height: anterior?.height || subida.height,
      alt: String(img.alt || "").trim(),
      displayOrder: i,
    };
  });
  for (const id of prev.keys()) {
    if (!c.images.some((i) => i.id === id)) removeImage(id);
  }
  db.uploads = uploads.filter((u) => !c.images.some((i) => i.id === u.id));
  c.coverImageId = c.images.some((i) => i.id === body.coverImageId) ? body.coverImageId : c.images[0]?.id || null;
  c.updatedAt = new Date().toISOString();
  if (c.status === "PUBLISHED" && !c.publishedAt) c.publishedAt = c.updatedAt;
  /* Una sola destacada: la última que se marcó. */
  if (c.featured) db.conferencias.forEach((x) => x.id !== c.id && (x.featured = false));
}

function slugUnico(db, title, id) {
  const base = slugify(title).slice(0, 80) || "conferencia";
  let slug = base;
  let i = 2;
  while (db.conferencias.some((c) => c.slug === slug && c.id !== id)) slug = `${base}-${i++}`;
  return slug;
}

const porFecha = (a, b) => b.date.localeCompare(a.date);

export const conferenciasService = {
  list: () =>
    run((db) =>
      db.conferencias
        .filter((c) => c.status === "PUBLISHED")
        .sort(porFecha)
        .map((c) => toConferencia(c)),
    ),
  get: (slug) =>
    run((db) => {
      const c = db.conferencias.find((x) => x.slug === slug && x.status === "PUBLISHED");
      if (!c) fail("NOT_FOUND", "No encontramos esa publicación.", 404);
      return toConferencia(c);
    }),
};

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

async function medidas(file) {
  try {
    const bmp = await createImageBitmap(file);
    const out = { width: bmp.width, height: bmp.height };
    bmp.close?.();
    return out;
  } catch {
    return { width: 1600, height: 1067 };
  }
}

export const adminConferenciasService = {
  list: () =>
    run((db) =>
      db.conferencias
        .filter((c) => c.status !== "ARCHIVED")
        .sort(porFecha)
        .map((c) => toConferencia(c, { admin: true })),
    ),

  create: (body) =>
    run((db) => {
      validar(body);
      db.seq += 1;
      const c = {
        id: `conf-${db.seq}-${Math.random().toString(36).slice(2, 7)}`,
        slug: slugUnico(db, body.title),
        images: [],
        createdAt: new Date().toISOString(),
        publishedAt: null,
      };
      db.conferencias.unshift(c);
      aplicar(db, c, body);
      return toConferencia(c, { admin: true });
    }),

  update: (id, body) =>
    run((db) => {
      const c = db.conferencias.find((x) => x.id === id);
      if (!c) fail("NOT_FOUND", "Publicación no encontrada.", 404);
      validar(body);
      aplicar(db, c, body);
      return toConferencia(c, { admin: true });
    }),

  archive: (id) =>
    run((db) => {
      const c = db.conferencias.find((x) => x.id === id);
      if (!c) fail("NOT_FOUND", "Publicación no encontrada.", 404);
      c.status = "ARCHIVED";
      c.featured = false;
      return null;
    }),

  /** Simula el progreso y guarda la foto en el navegador. Devuelve { imageId, url }. */
  uploadImage: async (file, onProgress) => {
    if (file.size > 4 * 1024 * 1024) {
      await delay(150);
      fail("MEDIA_UPLOAD_LIMIT", "La imagen supera los 4 MB.", 400);
    }
    for (const p of [0.2, 0.5, 0.8]) {
      onProgress?.(p);
      await delay(150);
    }
    const [dataUrl, size] = await Promise.all([fileToDataUrl(file), medidas(file)]);
    onProgress?.(1);
    return run((db) => {
      db.seq += 1;
      const id = `cimg-${db.seq}-${Math.random().toString(36).slice(2, 7)}`;
      if (!saveImage(id, dataUrl)) {
        fail("MEDIA_UPLOAD_LIMIT", "El navegador no tiene más espacio para la simulación. Reiniciá los datos.", 400);
      }
      db.uploads = [...(db.uploads || []), { id, ...size }];
      return { imageId: id, url: dataUrl, ...size };
    });
  },
};

export const conferenciasMockControls = {
  reset: () => resetDb(),
};
