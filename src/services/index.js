import { api, uploadImages } from "./apiClient";
import * as shopApi from "./shop/shopApi";
import * as shopMock from "./shop/shopMock";
import * as communityApi from "./community/communityApi";
import * as communityMock from "./community/communityMock";
import * as novedadesApi from "./novedades/novedadesApi";
import * as novedadesMock from "./novedades/novedadesMock";
import * as conferenciasApi from "./conferencias/conferenciasApi";
import * as conferenciasMock from "./conferencias/conferenciasMock";

/** VITE_USE_MOCKS=true → tienda simulada (sin backend). El resto del sitio no cambia. */
export const USE_MOCKS = import.meta.env.VITE_USE_MOCKS === "true";
const shop = USE_MOCKS ? shopMock : shopApi;

export const shopService = shop.shopService;
export const shippingService = shop.shippingService;
export const ordersService = shop.ordersService;
export const adminShopService = shop.adminShopService;
export const adminOrdersService = shop.adminOrdersService;
export const paymentSimulator = shop.paymentSimulator;
export const mockControls = shop.mockControls;
/** Qué partes de la tienda existen en el backend que se está usando (la simulación las tiene todas). */
export const SHOP_CAPS = shop.capacidades;

/** VITE_COMMUNITY_MOCKS=true → Comunidad simulada, independiente de la tienda. */
export const COMMUNITY_MOCKS = import.meta.env.VITE_COMMUNITY_MOCKS === "true";
const community = COMMUNITY_MOCKS ? communityMock : communityApi;

export const userAuthService = community.userAuthService;
export const meService = community.meService;
export const communityService = community.communityService;
export const communityAdminService = community.communityAdminService;
export const communityMockControls = community.communityMockControls;
/** Qué partes de la Comunidad tiene el backend que se está usando. */
export const COMMUNITY_CAPS = community.capacidades;
export const emailDeRegistro = community.emailDeRegistro;

/** VITE_NOVEDADES_MOCKS=true → Novedades del libro simuladas (presentaciones, muestras, prensa). */
export const NOVEDADES_MOCKS = import.meta.env.VITE_NOVEDADES_MOCKS === "true";
const novedades = NOVEDADES_MOCKS ? novedadesMock : novedadesApi;

export const novedadesService = novedades.novedadesService;
export const adminNovedadesService = novedades.adminNovedadesService;
export const novedadesMockControls = novedades.novedadesMockControls;
/** Qué campos de Novedades guarda el backend que se está usando (la simulación los tiene todos). */
export const NOVEDADES_CAPS = novedades.capacidades;

/** VITE_CONFERENCIAS_MOCKS=true → Conferencias y recorridos simulados. */
export const CONFERENCIAS_MOCKS = import.meta.env.VITE_CONFERENCIAS_MOCKS === "true";
const conferencias = CONFERENCIAS_MOCKS ? conferenciasMock : conferenciasApi;

export const conferenciasService = conferencias.conferenciasService;
export const adminConferenciasService = conferencias.adminConferenciasService;
export const conferenciasMockControls = conferencias.conferenciasMockControls;

export const authService = {
  login: (email, password) =>
    api("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }),
  me: () => api("/auth/me"),
  logout: () => api("/auth/logout", { method: "POST" }),
};

/**
 * Reordenar con PATCH uno por uno cuando el backend no tiene /reorder (404).
 * Si el orden es UNIQUE en la base (cronologías, videos, fotos de una fiesta), poner 0, 1, 2…
 * directo choca con el que ya tiene ese número: primero se mueven todos a 10000+i y después a i.
 */
async function reordenarConPatch(ids, patch) {
  const base = 10000;
  for (let i = 0; i < ids.length; i += 1) await patch(ids[i], base + i);
  for (let i = 0; i < ids.length; i += 1) await patch(ids[i], i);
  return { ids };
}

export const celebrationsService = {
  publicList: (params = {}) => {
    const q = new URLSearchParams({ locale: "es", ...params });
    return api(`/public/celebrations?${q}`);
  },
  publicImages: (celebrationId) =>
    api(`/public/celebrations/${celebrationId}/images?locale=es`),
  adminList: () => api("/admin/celebrations"),
  adminGet: (id) => api(`/admin/celebrations/${id}`),
  create: (body) => api("/admin/celebrations", { method: "POST", body: JSON.stringify(body) }),
  update: (id, body) =>
    api(`/admin/celebrations/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  archive: (id) => api(`/admin/celebrations/${id}`, { method: "DELETE" }),
  /** Preferí /reorder; si el API no lo tiene (404), cae a PATCH displayOrder secuencial. */
  reorder: async (ids) => {
    try {
      return await api("/admin/celebrations/reorder", {
        method: "PUT",
        body: JSON.stringify({ ids }),
      });
    } catch (err) {
      if (err.status !== 404) throw err;
      for (let i = 0; i < ids.length; i += 1) {
        await api(`/admin/celebrations/${ids[i]}`, {
          method: "PATCH",
          body: JSON.stringify({ displayOrder: i }),
        });
      }
      return { ids };
    }
  },
  addImage: (id, body) =>
    api(`/admin/celebrations/${id}/images`, { method: "POST", body: JSON.stringify(body) }),
  updateImage: (celebrationId, imageId, body) =>
    api(`/admin/celebrations/${celebrationId}/images/${imageId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  reorderImages: async (celebrationId, ids) => {
    try {
      return await api(`/admin/celebrations/${celebrationId}/images/reorder`, {
        method: "PUT",
        body: JSON.stringify({ ids }),
      });
    } catch (err) {
      if (err.status !== 404) throw err;
      return reordenarConPatch(ids, (id, displayOrder) =>
        api(`/admin/celebrations/${celebrationId}/images/${id}`, {
          method: "PATCH",
          body: JSON.stringify({ displayOrder }),
        }),
      );
    }
  },
  removeImage: (celebrationId, imageId) =>
    api(`/admin/celebrations/${celebrationId}/images/${imageId}`, { method: "DELETE" }),
  addBook: (celebrationId, body) =>
    api(`/admin/celebrations/${celebrationId}/books`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  removeBook: (celebrationId, bookId) =>
    api(`/admin/celebrations/${celebrationId}/books/${bookId}`, { method: "DELETE" }),
};

export const peopleService = {
  // Sin ?locale=es en list: Vercel CDN cacheó un HIT vacío en esa URL exacta
  publicList: (params = {}) => {
    const q = new URLSearchParams(params);
    const qs = q.toString();
    return api(`/public/people${qs ? `?${qs}` : ""}`);
  },
  /** Solo santos / beatos / causas (canonization). Preferido para /santos. */
  publicHoliness: (params = {}) => {
    const q = new URLSearchParams({ locale: "es", ...params });
    return api(`/public/people/holiness?${q}`);
  },
  /** Destacados (isFeatured): Maradona, Francisco, Messi, etc. */
  publicFeatured: (params = {}) => {
    const q = new URLSearchParams({ locale: "es", ...params });
    return api(`/public/people/featured?${q}`);
  },
  adminList: () => api("/admin/people"),
  adminGet: (id) => api(`/admin/people/${id}`),
  create: (body) => api("/admin/people", { method: "POST", body: JSON.stringify(body) }),
  update: (id, body) =>
    api(`/admin/people/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  archive: (id) => api(`/admin/people/${id}`, { method: "DELETE" }),
};

export const timelinesService = {
  publicList: () => api("/public/timelines"),
  adminList: () => api("/admin/timelines"),
  adminGet: (id) => api(`/admin/timelines/${id}`),
  create: (body) => api("/admin/timelines", { method: "POST", body: JSON.stringify(body) }),
  update: (id, body) =>
    api(`/admin/timelines/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  archive: (id) => api(`/admin/timelines/${id}`, { method: "DELETE" }),
  reorder: async (ids) => {
    try {
      return await api("/admin/timelines/reorder", {
        method: "PUT",
        body: JSON.stringify({ ids }),
      });
    } catch (err) {
      if (err.status !== 404) throw err;
      return reordenarConPatch(ids, (id, displayOrder) =>
        api(`/admin/timelines/${id}`, { method: "PATCH", body: JSON.stringify({ displayOrder }) }),
      );
    }
  },
};

export const videosService = {
  publicList: () => api("/public/videos?locale=es"),
  adminList: () => api("/admin/videos"),
  create: (body) => api("/admin/videos", { method: "POST", body: JSON.stringify(body) }),
  update: (id, body) =>
    api(`/admin/videos/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  archive: (id) => api(`/admin/videos/${id}`, { method: "DELETE" }),
  /** Preferí /reorder; si falta (404), dos fases con órdenes altos para no chocar UNIQUE. */
  reorder: async (ids) => {
    try {
      return await api("/admin/videos/reorder", {
        method: "PUT",
        body: JSON.stringify({ ids }),
      });
    } catch (err) {
      if (err.status !== 404) throw err;
      const base = 10000;
      for (let i = 0; i < ids.length; i += 1) {
        await api(`/admin/videos/${ids[i]}`, {
          method: "PATCH",
          body: JSON.stringify({ displayOrder: base + i }),
        });
      }
      for (let i = 0; i < ids.length; i += 1) {
        await api(`/admin/videos/${ids[i]}`, {
          method: "PATCH",
          body: JSON.stringify({ displayOrder: i }),
        });
      }
      return { ids };
    }
  },
};

export const booksService = {
  publicList: () => api("/public/books?locale=es"),
  adminList: () => api("/admin/books"),
  adminGet: (id) => api(`/admin/books/${id}`),
  create: (body) => api("/admin/books", { method: "POST", body: JSON.stringify(body) }),
  update: (id, body) =>
    api(`/admin/books/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  archive: (id) => api(`/admin/books/${id}`, { method: "DELETE" }),
  addPerson: (bookId, body) =>
    api(`/admin/books/${bookId}/people`, { method: "POST", body: JSON.stringify(body) }),
  removePerson: (bookId, personId) =>
    api(`/admin/books/${bookId}/people/${personId}`, { method: "DELETE" }),
  /** Cambia número, capítulo o páginas sin desvincular (PATCH existe en el backend). */
  updatePerson: (bookId, personId, body) =>
    api(`/admin/books/${bookId}/people/${personId}`, { method: "PATCH", body: JSON.stringify(body) }),
};

export const socialService = {
  publicList: () => api("/public/social-links"),
  /** Admin y public comparten la misma tabla. Si admin 404, cae a public. */
  adminList: async () => {
    try {
      const rows = await api("/admin/social-links");
      return Array.isArray(rows) ? rows : [];
    } catch (err) {
      if (err.status !== 404) throw err;
      const rows = await api("/public/social-links");
      return Array.isArray(rows) ? rows : [];
    }
  },
  upsert: (body) =>
    api("/admin/social-links", { method: "POST", body: JSON.stringify(body) }),
  remove: (id) => api(`/admin/social-links/${id}`, { method: "DELETE" }),
  /** Preferí /reorder; si falta (404), dos fases vía upsert (displayOrder UNIQUE). */
  reorder: async (ids, items = []) => {
    try {
      return await api("/admin/social-links/reorder", {
        method: "PUT",
        body: JSON.stringify({ ids }),
      });
    } catch (err) {
      if (err.status !== 404) throw err;
      const byId = new Map((items || []).map((item) => [item.id, item]));
      const ordered = ids.map((id) => byId.get(id)).filter(Boolean);
      if (ordered.length !== ids.length) throw err;
      const base = 10000;
      for (let i = 0; i < ordered.length; i += 1) {
        await api("/admin/social-links", {
          method: "POST",
          body: JSON.stringify({
            platform: ordered[i].platform,
            url: ordered[i].url,
            displayOrder: base + i,
          }),
        });
      }
      for (let i = 0; i < ordered.length; i += 1) {
        await api("/admin/social-links", {
          method: "POST",
          body: JSON.stringify({
            platform: ordered[i].platform,
            url: ordered[i].url,
            displayOrder: i,
          }),
        });
      }
      return { ids };
    }
  },
};

export const provincesService = {
  list: () => api("/public/provinces"),
};

export const mediaService = {
  list: () => api("/admin/media"),
  upload: uploadImages,
  update: (id, body) =>
    api(`/admin/media/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  remove: (id) => api(`/admin/media/${id}`, { method: "DELETE" }),
};
