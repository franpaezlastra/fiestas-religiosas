import { ApiError, api, uploadWithProgress } from "../apiClient";
import { cloudinaryUploadUrl, normalizeCloudinaryUrl } from "../../utils/cloudinary";

/**
 * Novedades del libro contra el backend real (guía "Novedades del libro", backend b81eb7f).
 * Las novedades cuelgan de un libro: /public/books/{bookId}/news y /admin/books/{bookId}/news.
 * Traduce sus respuestas a la forma que ya usa el frontend (la misma que novedadesMock.js).
 *
 * El backend guarda título, texto, fotos con portada y borrador o publicada. Lo que no guarda
 * (tipo, fecha del evento, lugar, resumen, link y descripción de cada foto) queda apagado en
 * `capacidades` y el admin no lo muestra.
 */
export const capacidades = {
  tipo: false,
  fechaEvento: false,
  lugar: false,
  resumen: false,
  linkExterno: false,
  descripcionFotos: false,
  /** No se borran: se pasan a borrador ("retirar"). */
  archivar: false,
  maxFotos: 12,
};

const json = (method, body) => ({ method, body: JSON.stringify(body) });

/* ---------- El libro del que cuelgan las novedades ---------- */

let libroPromise = null;

/** VITE_NOVEDADES_BOOK_ID o, si no está, el primer libro publicado del catálogo. */
function libroId() {
  const fijo = import.meta.env.VITE_NOVEDADES_BOOK_ID;
  if (fijo) return Promise.resolve(fijo);
  if (!libroPromise) {
    libroPromise = api("/public/books?locale=es")
      .then((libros) => {
        const lista = Array.isArray(libros) ? libros : libros?.items || [];
        if (!lista.length) throw new ApiError({ code: "NOT_FOUND", message: "Todavía no hay un libro publicado." }, 404);
        return lista[0].id;
      })
      .catch((err) => {
        libroPromise = null;
        throw err;
      });
  }
  return libroPromise;
}

/* ---------- Traducción ---------- */

const MENSAJES = {
  BOOK_NEWS_BODY_REQUIRED: "Para publicar, la novedad necesita texto.",
  BOOK_NEWS_NOT_FOUND: "No encontramos esa novedad.",
  BOOK_NOT_FOUND: "No encontramos el libro.",
};

async function llamar(path, options) {
  try {
    return await api(path, options);
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    const code = err.status === 404 ? "NOT_FOUND" : err.code;
    const campos = err.code === "BOOK_NEWS_BODY_REQUIRED" ? [{ path: ["body"], message: MENSAJES.BOOK_NEWS_BODY_REQUIRED }] : err.details;
    throw new ApiError({ code: err.code === "BOOK_NEWS_BODY_REQUIRED" ? "INVALID_REQUEST" : code, message: MENSAJES[err.code] || err.message, details: campos }, err.status);
  }
}

const imagen = (i, titulo) => ({
  id: i.mediaId,
  url: i.url,
  width: null,
  height: null,
  alt: titulo || "",
  displayOrder: i.displayOrder,
  isCover: Boolean(i.isCover),
});

/** Lo común a las respuestas públicas y del panel. `extra` trae lo que solo da el panel. */
function aNovedadBase(n, extra) {
  const images = (n.images || []).map((i) => imagen(i, n.title)).sort((a, b) => a.displayOrder - b.displayOrder);
  const portada = n.coverImage ? imagen(n.coverImage, n.title) : images.find((i) => i.isCover) || images[0] || null;
  return {
    id: n.id,
    slug: n.slug,
    type: "OTHER",
    title: n.title,
    summary: "",
    body: n.body || "",
    date: (extra.fecha || "").slice(0, 10),
    place: null,
    city: null,
    province: null,
    externalUrl: null,
    images,
    cover: portada ? { url: portada.url, width: null, height: null, alt: n.title } : null,
    coverImageId: portada?.id || null,
    publishedAt: n.publishedAt || null,
    status: extra.status,
    ...(extra.admin ? { createdAt: extra.createdAt, updatedAt: extra.updatedAt } : {}),
    /* El listado del admin no trae texto ni fotos: hay que pedir el detalle para editar. */
    resumenSinDetalle: n.images === undefined && n.coverImage === undefined,
  };
}

/** Panel: /admin/books/{id}/news trae estado y fechas de creación y edición. */
function aNovedad(n) {
  return aNovedadBase(n, {
    admin: true,
    status: n.status,
    fecha: n.publishedAt || n.updatedAt || n.createdAt,
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
  });
}

/**
 * Sitio: /public/books/{id}/news(/{slug}) trae solo publicadas y sin status, createdAt ni
 * updatedAt (book-news.repository.ts, publicNewsSummary). La fecha es la de publicación.
 */
function aNovedadPublica(n) {
  return aNovedadBase(n, { status: "PUBLISHED", fecha: n.publishedAt });
}

/** Body del formulario del frontend → body del backend. */
function aBody(body) {
  const out = {};
  if (body.title !== undefined) out.title = body.title;
  if (body.body !== undefined) out.body = body.body || null;
  if (body.status) out.status = body.status === "PUBLISHED" ? "PUBLISHED" : "DRAFT";
  if (body.images) {
    out.gallery = { mediaIds: body.images.map((i) => i.imageId) };
    if (body.coverImageId && out.gallery.mediaIds.includes(body.coverImageId)) out.gallery.coverMediaId = body.coverImageId;
  }
  return out;
}

/* ---------- Servicios ---------- */

export const novedadesService = {
  list: async () => {
    const id = await libroId();
    return (await llamar(`/public/books/${id}/news`)).map(aNovedadPublica);
  },
  get: async (slug) => {
    const id = await libroId();
    return aNovedadPublica(await llamar(`/public/books/${id}/news/${encodeURIComponent(slug)}`));
  },
};

export const adminNovedadesService = {
  list: async () => {
    const id = await libroId();
    return (await llamar(`/admin/books/${id}/news`)).map(aNovedad);
  },
  get: async (newsId) => {
    const id = await libroId();
    return aNovedad(await llamar(`/admin/books/${id}/news/${newsId}`));
  },
  create: async (body) => {
    const id = await libroId();
    return aNovedad(await llamar(`/admin/books/${id}/news`, json("POST", aBody(body))));
  },
  update: async (newsId, body) => {
    const id = await libroId();
    return aNovedad(await llamar(`/admin/books/${id}/news/${newsId}`, json("PATCH", aBody(body))));
  },
  /** El backend no borra: "quitar" la pasa a borrador y deja de verse en el sitio. */
  archive: async (newsId) => {
    const id = await libroId();
    await llamar(`/admin/books/${id}/news/${newsId}`, json("PATCH", { status: "DRAFT" }));
    return null;
  },
  /** Usa la biblioteca de Imágenes (POST /admin/media, campo "images"). */
  uploadImage: async (file, onProgress) => {
    const form = new FormData();
    form.append("images", file, file.name || "imagen");
    const res = await uploadWithProgress("/admin/media", form, onProgress);
    const media = Array.isArray(res) ? res[0] : res;
    const url = media.url ? normalizeCloudinaryUrl(media.url) : cloudinaryUploadUrl(media.storageKey);
    return { imageId: media.id, url, width: media.width, height: media.height };
  },
};

/** Solo existe en la simulación. */
export const novedadesMockControls = null;
