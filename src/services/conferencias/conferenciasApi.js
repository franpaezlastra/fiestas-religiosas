import { api, uploadWithProgress } from "../apiClient";
import { cloudinaryUploadUrl, normalizeCloudinaryUrl } from "../../utils/cloudinary";

/** Conferencias contra el backend real (docs/CONFERENCIAS_API_CONTRATO.md). Mismas firmas que conferenciasMock.js. */

const json = (method, body) => ({ method, body: JSON.stringify(body) });

export const conferenciasService = {
  list: () => api("/public/conferences?locale=es"),
  get: (slug) => api(`/public/conferences/${encodeURIComponent(slug)}?locale=es`),
};

export const adminConferenciasService = {
  list: () => api("/admin/conferences"),
  create: (body) => api("/admin/conferences", json("POST", body)),
  update: (id, body) => api(`/admin/conferences/${id}`, json("PATCH", body)),
  archive: (id) => api(`/admin/conferences/${id}`, { method: "DELETE" }),
  /** Usa la biblioteca de Imágenes que ya existe (POST /admin/media, campo "images"). */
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
export const conferenciasMockControls = null;
