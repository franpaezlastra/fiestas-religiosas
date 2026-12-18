import { api, uploadImages } from "./apiClient";
import { getCompartido } from "./compartidos";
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
/** Si el backend que se está usando tiene Conferencias. Sin esto la sección no aparece ni pide nada. */
export const CONFERENCIAS_CAPS = conferencias.capacidades;

export const authService = {
  login: (email, password) =>
    api("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }),
  me: () => api("/auth/me"),
  logout: () => api("/auth/logout", { method: "POST" }),
};

/**
 * El backend no tiene ningún `PUT …/reorder` (backend-preview: ningún .put salvo los likes):
 * se reordena con PATCH de displayOrder uno por uno.
 *
 * Los números se REUSAN: la lista reordenada toma, de menor a mayor, los números que ya tenían esos
 * mismos ítems. Así solo se mandan los que cambiaron de lugar, los números de lo que no está en la
 * lista (con un filtro puesto) no se pisan y, si se vuelve a dejar como estaba, cada uno recupera su
 * número exacto. Solo si entre ellos había números repetidos o vacíos se numera 0, 1, 2…
 *
 * Si el orden es UNIQUE en la base (cronologías, videos, fotos de una fiesta, redes), poner el número
 * nuevo directo choca con el que lo tiene: primero los que cambian van a base+i y después al suyo.
 * La base queda por encima del mayor orden actual: si un reordenamiento anterior se cortó a mitad
 * y dejó filas en 10000+i, el próximo no choca con ellas.
 */
function baseProvisoria(actuales = []) {
  const ordenes = (actuales || []).map((x) => Number(x?.displayOrder)).filter(Number.isFinite);
  return Math.max(10000, ...ordenes.map((o) => o + 1));
}

/** Los números que ya tenían los ítems de `ids`, de menor a mayor; null si hay repetidos o vacíos. */
export function ordenesReusados(ids, actuales = []) {
  const porId = new Map((actuales || []).map((x) => [x?.id, x?.displayOrder]));
  const numeros = ids.map((id) => porId.get(id));
  if (numeros.some((o) => o == null || !Number.isInteger(Number(o)) || Number(o) < 0)) return null;
  const ordenados = numeros.map(Number).sort((a, b) => a - b);
  if (new Set(ordenados).size !== ordenados.length) return null;
  return ordenados;
}

/** [{ id, displayOrder }] solo de los que cambian de número. */
export function cambiosDeOrden(ids, actuales = []) {
  const destino = ordenesReusados(ids, actuales) || ids.map((_, i) => i);
  const porId = new Map((actuales || []).map((x) => [x?.id, x?.displayOrder]));
  return ids
    .map((id, i) => ({ id, displayOrder: destino[i] }))
    .filter(({ id, displayOrder }) => porId.get(id) == null || Number(porId.get(id)) !== displayOrder);
}

async function reordenarConPatch(ids, patch, actuales = []) {
  const cambios = cambiosDeOrden(ids, actuales);
  const base = baseProvisoria(actuales);
  for (let i = 0; i < cambios.length; i += 1) await patch(cambios[i].id, base + i);
  for (const c of cambios) await patch(c.id, c.displayOrder);
  return { ids };
}

const porOrden = (a, b) => (a.displayOrder ?? 9999) - (b.displayOrder ?? 9999);

export const celebrationsService = {
  publicList: (params = {}) => {
    const q = new URLSearchParams({ locale: "es", ...params });
    return getCompartido(`/public/celebrations?${q}`);
  },
  publicImages: (celebrationId) =>
    api(`/public/celebrations/${celebrationId}/images?locale=es`),
  adminList: () => api("/admin/celebrations"),
  adminGet: (id) => api(`/admin/celebrations/${id}`),
  create: (body) => api("/admin/celebrations", { method: "POST", body: JSON.stringify(body) }),
  update: (id, body) =>
    api(`/admin/celebrations/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  archive: (id) => api(`/admin/celebrations/${id}`, { method: "DELETE" }),
  /**
   * Celebration.displayOrder NO es único (prisma/schema.prisma:175): sin números provisorios.
   * `actuales`: las que se ven al reordenar (con un filtro, solo esas); `todas`: el listado entero.
   * Con un filtro, las filtradas se reparten los números que ya tenían: las demás no se tocan
   * (antes se les ponía 0, 1, 2… y chocaban con las que no estaban en el filtro).
   * Si entre las filtradas había números repetidos, se numera el listado entero 0, 1, 2… dejando
   * las filtradas en el lugar que ocupaban, y se mandan solo las que cambian.
   */
  reorder: async (ids, actuales = [], todas = actuales) => {
    const patch = (id, displayOrder) =>
      api(`/admin/celebrations/${id}`, { method: "PATCH", body: JSON.stringify({ displayOrder }) });
    if (ordenesReusados(ids, actuales)) {
      for (const c of cambiosDeOrden(ids, actuales)) await patch(c.id, c.displayOrder);
      return { ids };
    }
    const enLista = new Set(ids);
    const cola = [...ids];
    const completa = [...(todas || [])].sort(porOrden).map((c) => (enLista.has(c.id) ? cola.shift() : c.id));
    const antes = new Map((todas || []).map((c) => [c.id, c.displayOrder]));
    for (let i = 0; i < completa.length; i += 1) {
      if (antes.get(completa[i]) !== i) await patch(completa[i], i);
    }
    return { ids: completa };
  },
  addImage: (id, body) =>
    api(`/admin/celebrations/${id}/images`, { method: "POST", body: JSON.stringify(body) }),
  updateImage: (celebrationId, imageId, body) =>
    api(`/admin/celebrations/${celebrationId}/images/${imageId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  /** El orden de las fotos es único por fiesta: dos pasadas. `actuales`: las fotos con su displayOrder. */
  reorderImages: (celebrationId, ids, actuales) =>
    reordenarConPatch(
      ids,
      (id, displayOrder) =>
        api(`/admin/celebrations/${celebrationId}/images/${id}`, {
          method: "PATCH",
          body: JSON.stringify({ displayOrder }),
        }),
      actuales,
    ),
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

/**
 * Totales del inicio del panel en una sola llamada:
 * { celebrations: { total, published }, media, people, timelines, videos, books, socialLinks,
 *   community: { pendingPosts, openReports } }.
 */
export const dashboardService = {
  summary: () => api("/admin/dashboard"),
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
    return getCompartido(`/public/people/holiness?${q}`);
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
  /** Timeline.displayOrder es único global: dos pasadas. `actuales`: todas, con su displayOrder. */
  reorder: (ids, actuales) =>
    reordenarConPatch(
      ids,
      (id, displayOrder) =>
        api(`/admin/timelines/${id}`, { method: "PATCH", body: JSON.stringify({ displayOrder }) }),
      actuales,
    ),
};

export const videosService = {
  publicList: () => api("/public/videos?locale=es"),
  adminList: () => api("/admin/videos"),
  create: (body) => api("/admin/videos", { method: "POST", body: JSON.stringify(body) }),
  update: (id, body) =>
    api(`/admin/videos/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  archive: (id) => api(`/admin/videos/${id}`, { method: "DELETE" }),
  /** Video.displayOrder es único global: dos pasadas. `actuales`: todos, con su displayOrder. */
  reorder: (ids, actuales) =>
    reordenarConPatch(
      ids,
      (id, displayOrder) =>
        api(`/admin/videos/${id}`, { method: "PATCH", body: JSON.stringify({ displayOrder }) }),
      actuales,
    ),
};

export const booksService = {
  publicList: () => api("/public/books?locale=es"),
  adminList: () => api("/admin/books"),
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
  /** El backend no tiene GET /admin/social-links: el panel lee la misma tabla por la ruta pública. */
  adminList: async () => {
    const rows = await api("/public/social-links");
    return Array.isArray(rows) ? rows : [];
  },
  upsert: (body) =>
    api("/admin/social-links", { method: "POST", body: JSON.stringify(body) }),
  remove: (id) => api(`/admin/social-links/${id}`, { method: "DELETE" }),
  /** El backend no tiene /reorder: se reordena con el upsert (displayOrder es UNIQUE), en dos fases
   *  y solo las redes que cambian de número (ver reordenarConPatch). */
  reorder: async (ids, items = []) => {
    const byId = new Map((items || []).map((item) => [item.id, item]));
    if (ids.some((id) => !byId.has(id))) throw new Error("Faltan redes para reordenar.");
    await reordenarConPatch(
      ids,
      (id, displayOrder) =>
        api("/admin/social-links", {
          method: "POST",
          body: JSON.stringify({ platform: byId.get(id).platform, url: byId.get(id).url, displayOrder }),
        }),
      items,
    );
    return { ids };
  },
};

export const provincesService = {
  list: () => getCompartido("/public/provinces"),
};

export const mediaService = {
  list: () => api("/admin/media"),
  upload: uploadImages,
  update: (id, body) =>
    api(`/admin/media/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  remove: (id) => api(`/admin/media/${id}`, { method: "DELETE" }),
};
