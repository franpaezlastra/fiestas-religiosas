import { ApiError, api, uploadWithProgress } from "../apiClient";
import { cloudinaryUploadUrl, normalizeCloudinaryUrl } from "../../utils/cloudinary";

/** Conferencias contra el backend real (docs/CONFERENCIAS_API_CONTRATO.md). Mismas firmas que conferenciasMock.js. */

/**
 * backend-preview (d08cc28) no tiene ningún endpoint de conferencias: /public/conferences y
 * /admin/conferences dan 404. Mientras el socio no lo agregue (docs/revision/FALTA-EN-BACKEND.md),
 * la sección se esconde del sitio y del panel (CONFERENCIAS_CAPS.disponible) y ninguna llamada sale.
 * Cuando exista, poner `disponible: true`.
 */
export const capacidades = {
  disponible: false,
};

const json = (method, body) => ({ method, body: JSON.stringify(body) });
const noDisponible = () =>
  Promise.reject(new ApiError({ code: "NOT_AVAILABLE", message: "Conferencias todavía no está disponible." }, 404));

export const conferenciasService = {
  list: () => (capacidades.disponible ? api("/public/conferences?locale=es") : noDisponible()),
  get: (slug) =>
    capacidades.disponible ? api(`/public/conferences/${encodeURIComponent(slug)}?locale=es`) : noDisponible(),
};

export const adminConferenciasService = {
  list: () => (capacidades.disponible ? api("/admin/conferences") : noDisponible()),
  create: (body) => (capacidades.disponible ? api("/admin/conferences", json("POST", body)) : noDisponible()),
  update: (id, body) => (capacidades.disponible ? api(`/admin/conferences/${id}`, json("PATCH", body)) : noDisponible()),
  archive: (id) => (capacidades.disponible ? api(`/admin/conferences/${id}`, { method: "DELETE" }) : noDisponible()),
  /** Usa la biblioteca de Imágenes que ya existe (POST /admin/media, campo "images"). */
  uploadImage: async (file, onProgress) => {
    if (!capacidades.disponible) return noDisponible();
    const form = new FormData();
    form.append("images", file, file.name || "imagen");
    const res = await uploadWithProgress("/admin/media", form, onProgress);
    const media = Array.isArray(res) ? res[0] : res;
    const url = media.url ? normalizeCloudinaryUrl(media.url) : cloudinaryUploadUrl(media.storageKey);
    return { imageId: media.id, url, width: media.width, height: media.height };
  },
};

/** Solo existe en la simulación. */
export const conferenciasMockControls = null;
