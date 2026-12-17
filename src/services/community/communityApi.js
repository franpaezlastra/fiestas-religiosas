import { api, ApiError, uploadWithProgress } from "../apiClient";
import { getCompartido } from "../compartidos";
import { MOTIVOS_DENUNCIA } from "../../utils/comunidad";

/**
 * Comunidad contra el backend real del socio (rama preview, guía "Comunidad" del frontend).
 * Mismas firmas y formas que communityMock.js: las pantallas no saben cuál de los dos usan.
 *
 * Diferencias del backend que se resuelven acá:
 * - La publicación se arma como borrador: se crea vacía, se le suben las fotos,
 *   se guardan los campos y la galería, y al final se envía (submit).
 * - Fiestas, provincias y santos van por id; la UI trabaja con slugs. Se traducen con el catálogo público.
 * - Las respuestas de error vienen en inglés: se pasan a castellano y a los códigos que ya usa la UI.
 */

/** Lo que el backend real todavía no tiene. Las pantallas lo esconden (ver COMMUNITY_CAPS). */
export const capacidades = {
  borrarComentario: false,
  exportarDatos: false,
  denunciarUsuarios: false,
  /** Editar solo funciona con las publicadas: las que están en revisión o rechazadas, no (lockEditablePost). */
  editarEnRevision: false,
  /** DELETE /community/posts/:id solo descarta borradores: una publicación enviada no se puede borrar. */
  borrarPublicaciones: false,
  /** El backend no manda email cuando se aprueba o rechaza una publicación. */
  avisoPorEmail: false,
  moderarTodosLosEstados: false,
  quitarYRestaurarPublicaciones: false,
  moderarComentariosSueltos: false,
  palabrasBloqueadas: false,
  suspenderDesdeDenuncia: false,
  /** El backend todavía no guarda el motivo de una suspensión (POST /suspend solo acepta `until`). */
  motivoSuspension: false,
  /** GET /admin/community/users no filtra por estado: el panel filtra la página actual. */
  filtrarUsuariosPorEstado: false,
  historialDenuncias: false,
  detalleCompletoUsuario: false,
  contadorComentarios: false,
  estadisticasPerfil: false,
  /** Reenviar el email de confirmación pide email + captcha (no hay sesión hasta confirmar). */
  reenvioConCaptcha: true,
  /** Al registrarse no queda la sesión abierta: primero hay que confirmar el email. */
  registroIniciaSesion: false,
};

const TERMS_VERSION = import.meta.env.VITE_COMMUNITY_TERMS_VERSION || "v1";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Los slugs de las publicaciones terminan con su id: `mi-titulo-<uuid>`. */
const UUID_FINAL = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

const json = (method, body) => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });

function qs(params = {}) {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v != null && v !== "") q.set(k, String(v));
  });
  const s = q.toString();
  return s ? `?${s}` : "";
}

function imageForm(file, field = "image") {
  const form = new FormData();
  form.append(field, file, file.name || "imagen");
  return form;
}

/* ---------- Errores: castellano y códigos de la UI ---------- */

const CODIGOS = {
  AUTHENTICATION_REQUIRED: ["UNAUTHENTICATED", "Tu sesión se cerró. Ingresá de nuevo para seguir."],
  INVALID_CREDENTIALS: ["INVALID_CREDENTIALS", "El email o la contraseña no son correctos."],
  EMAIL_NOT_VERIFIED: ["EMAIL_NOT_VERIFIED", "Confirmá tu email antes de ingresar. Revisá tu casilla (y la carpeta de spam)."],
  ACCOUNT_SUSPENDED: ["ACCOUNT_SUSPENDED", "Tu cuenta está suspendida."],
  RATE_LIMIT_EXCEEDED: ["RATE_LIMITED", "Esperá un momento antes de volver a intentarlo."],
  USERNAME_TAKEN: ["USERNAME_TAKEN", "Ese nombre de usuario ya está en uso."],
  ANTI_BOT_INVALID: ["CAPTCHA_FAILED", "La verificación falló. Probá de nuevo."],
  ANTI_BOT_UNAVAILABLE: ["SERVICE_UNAVAILABLE", "La verificación no responde. Probá de nuevo en un rato."],
  REGISTRATION_UNAVAILABLE: ["SERVICE_UNAVAILABLE", "El registro todavía no está habilitado. Probá más tarde."],
  VERIFICATION_EMAIL_UNAVAILABLE: ["EMAIL_NOT_SENT", "No pudimos mandar el email. Probá de nuevo en un rato."],
  PASSWORD_RESET_EMAIL_UNAVAILABLE: ["SERVICE_UNAVAILABLE", "No pudimos mandar el email. Probá de nuevo en un rato."],
  COMMUNITY_TERMS_INVALID: ["INVALID_REQUEST", "Hay que aceptar las normas vigentes de la comunidad. Recargá la página."],
  EMAIL_TOKEN_INVALID: ["INVALID_TOKEN", "El link venció o ya se usó."],
  PASSWORD_RESET_TOKEN_INVALID: ["INVALID_TOKEN", "El link venció o ya se usó. Pedí uno nuevo."],
  COMMUNITY_POST_NOT_FOUND: ["NOT_FOUND", "No encontramos esa publicación."],
  COMMUNITY_PROFILE_NOT_FOUND: ["NOT_FOUND", "No encontramos ese perfil."],
  COMMUNITY_POST_INCOMPLETE: ["INVALID_REQUEST", "Falta el título o el texto."],
  COMMUNITY_POST_NOT_DRAFT: ["CONFLICT", "Esta publicación ya se envió."],
  COMMUNITY_POST_IMAGE_LIMIT: ["MEDIA_UPLOAD_LIMIT", "Llegaste al máximo de 6 fotos."],
  COMMUNITY_POST_GALLERY_CHANGED: ["CONFLICT", "Las fotos cambiaron mientras guardabas. Probá de nuevo."],
  COMMUNITY_POST_IMAGE_NOT_FOUND: ["NOT_FOUND", "Una de las fotos ya no existe. Subila de nuevo."],
  COMMUNITY_CELEBRATION_INVALID: ["INVALID_REQUEST", "Esa fiesta no está disponible. Elegí otra."],
  COMMUNITY_PROVINCE_MISMATCH: ["INVALID_REQUEST", "La provincia no coincide con la de la fiesta."],
  COMMUNITY_PEOPLE_INVALID: ["INVALID_REQUEST", "Alguno de los santos elegidos no está disponible."],
  PROVINCE_NOT_FOUND: ["INVALID_REQUEST", "Esa provincia no existe."],
  COMMUNITY_REPORT_ALREADY_EXISTS: ["ALREADY_REPORTED", "Ya denunciaste este contenido."],
  COMMUNITY_POST_NOT_PENDING: ["CONFLICT", "Esta publicación ya fue moderada."],
  COMMUNITY_REPORT_GROUP_NOT_PENDING: ["CONFLICT", "Estas denuncias ya se resolvieron."],
  MEDIA_UPLOAD_TOO_LARGE: ["MEDIA_UPLOAD_LIMIT", "La imagen supera los 4 MB."],
  MEDIA_UPLOAD_LIMIT: ["MEDIA_UPLOAD_LIMIT", "La imagen no es válida (JPG, PNG o WebP de hasta 4 MB)."],
  PASSWORD_CHANGE_CONFLICT: ["CONFLICT", "Tu cuenta cambió mientras guardabas. Probá de nuevo."],
  ACCOUNT_DELETE_CONFLICT: ["CONFLICT", "Tu cuenta cambió mientras la borrabas. Probá de nuevo."],
};

/** Mensaje por campo para los errores de validación (zod manda los textos en inglés). */
const CAMPOS = {
  username: "Entre 3 y 30 caracteres: minúsculas, números y guion bajo.",
  password: "Mínimo 12 caracteres.",
  newPassword: "Mínimo 12 caracteres.",
  email: "Email inválido.",
  displayName: "Escribí tu nombre (hasta 100 caracteres).",
  bio: "Máximo 300 caracteres.",
  title: "El título puede tener hasta 120 caracteres.",
  body: "Revisá el texto.",
  yearAttended: `Ingresá un año entre 1900 y ${new Date().getFullYear()}.`,
  reason: "Contanos el motivo (hasta 500 caracteres).",
  note: "Escribí el motivo (hasta 500 caracteres).",
};

function traducir(err) {
  if (!(err instanceof ApiError)) return err;
  const [code, message] = CODIGOS[err.code] || [];
  if (err.code === "INVALID_REQUEST" || err.code === "VALIDATION_ERROR") {
    const details = (Array.isArray(err.details) ? err.details : []).map((issue) => {
      const campo = Array.isArray(issue.path) ? issue.path[0] : null;
      return { ...issue, message: CAMPOS[campo] || "Revisá este dato." };
    });
    const out = new ApiError({ code: "INVALID_REQUEST", message: "Revisá los datos marcados.", details }, err.status);
    return out;
  }
  if (code) return new ApiError({ code, message, details: err.details }, err.status);
  if (err.status >= 500) return new ApiError({ code: err.code, message: "El servidor no respondió bien. Probá de nuevo en un rato." }, err.status);
  if (err.status === 404) return new ApiError({ code: "NOT_FOUND", message: "No encontramos lo que buscabas." }, 404);
  return err;
}

async function llamar(path, options) {
  try {
    return await api(path, options);
  } catch (err) {
    throw traducir(err);
  }
}

async function subir(path, file, onProgress) {
  try {
    return await uploadWithProgress(path, imageForm(file), onProgress);
  } catch (err) {
    throw traducir(err);
  }
}

function noDisponible(que) {
  return Promise.reject(new ApiError({ code: "NOT_AVAILABLE", message: `${que} todavía no está disponible.` }, 501));
}

/* ---------- Catálogo: slugs de la UI ↔ ids del backend ---------- */

const lista = (x) => (Array.isArray(x) ? x : x?.items || x?.data || []);
const traduccion = (x) => x?.translation || x?.translations?.find((t) => t.locale === "es") || x?.translations?.[0];

let catalogoPromesa = null;

function catalogo() {
  if (!catalogoPromesa) {
    catalogoPromesa = Promise.all([
      /* Mismas URLs que los thunks de Redux: getCompartido evita pedirlas dos veces (P1). */
      getCompartido("/public/celebrations?locale=es").catch(() => null),
      getCompartido("/public/provinces").catch(() => null),
      getCompartido("/public/people/holiness?locale=es").catch(() => null),
    ]).then(([cels, provs, people]) => {
      if (!cels && !provs && !people) catalogoPromesa = null; // se reintenta la próxima vez
      const provincias = new Map(lista(provs).map((p) => [p.id, { id: p.id, slug: p.slug, name: p.name }]));
      const fiestas = new Map();
      for (const c of lista(cels)) {
        const tr = traduccion(c);
        if (c.province?.id && !provincias.has(c.province.id)) provincias.set(c.province.id, c.province);
        fiestas.set(c.id, { id: c.id, slug: tr?.slug, name: tr?.name, provinceId: c.provinceId || c.province?.id || null });
      }
      const santos = new Map();
      for (const p of lista(people)) {
        const tr = traduccion(p);
        santos.set(p.id, { id: p.id, slug: tr?.slug, displayName: tr?.displayName });
      }
      const porSlug = (m) => new Map([...m.values()].filter((x) => x.slug).map((x) => [x.slug, x]));
      return { fiestas, provincias, santos, fiestaPorSlug: porSlug(fiestas), provinciaPorSlug: porSlug(provincias), santoPorSlug: porSlug(santos) };
    });
  }
  return catalogoPromesa;
}

/* ---------- Estado del navegador ---------- */

/** Id del usuario con sesión (para `isMine`). */
let yo = null;
/** slug → id de mis publicaciones: las que están en revisión no tienen página pública. */
const misSlugs = new Map();
/** id de comentario → id de publicación (las rutas de respuestas, edición y denuncias lo piden). */
const comentarioPost = new Map();
/** Último email usado para registrarse (para el botón "mandarme otro email"). */
const EMAIL_KEY = "fr-comunidad-email-registro";

/* ---------- Formas de la simulación ---------- */

function extracto(texto, max = 180) {
  const t = String(texto || "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

function aAutor(a) {
  return a ? { id: a.id, username: a.username, displayName: a.displayName, avatarUrl: a.avatarUrl || null } : null;
}

function aMe(p) {
  if (!p || !p.username) return null;
  yo = p.id;
  return {
    id: p.id,
    username: p.username,
    displayName: p.displayName,
    avatarUrl: p.avatarUrl || null,
    province: p.province ? { slug: p.province.slug, name: p.province.name } : null,
    bio: p.bio || "",
    createdAt: null,
    stats: null,
    email: p.email,
    emailVerified: Boolean(p.emailVerifiedAt),
    role: "USER",
    status: "ACTIVE",
    suspendedUntil: null,
    canPublishDirectly: null,
    hasPassword: p.hasPassword ?? true,
  };
}

function etiquetas(item, cat) {
  const fiesta = item.celebrationId ? cat.fiestas.get(item.celebrationId) : null;
  const prov = cat.provincias.get(item.provinceId) || (fiesta ? cat.provincias.get(fiesta.provinceId) : null);
  return {
    celebration: fiesta ? { id: fiesta.id, slug: fiesta.slug, name: fiesta.name } : null,
    province: prov ? { slug: prov.slug, name: prov.name } : null,
    people: (item.personIds || [])
      .map((id) => cat.santos.get(id))
      .filter(Boolean)
      .map((s) => ({ slug: s.slug, displayName: s.displayName })),
  };
}

function aImagen(img) {
  return { id: img.id, url: img.url, alt: img.caption || "", displayOrder: img.displayOrder ?? 0, width: null, height: null };
}

/** Resumen (tarjeta) a partir de cualquier forma del backend: pública, propia o de moderación. */
function aResumen(item, cat, { autor } = {}) {
  const imagenes = item.images || [];
  const tapa = item.coverImage || imagenes.find((i) => i.isCover) || imagenes[0] || null;
  const author = aAutor(item.author) || autor || null;
  if (item.slug && author?.id && author.id === yo) misSlugs.set(item.slug, item.id);
  return {
    id: item.id,
    slug: item.slug,
    title: item.title || "",
    excerpt: extracto(item.body),
    cover: tapa ? { url: tapa.url, width: null, height: null, alt: tapa.caption || "" } : null,
    imageCount: item.images ? imagenes.length : null,
    ...etiquetas(item, cat),
    yearAttended: item.yearAttended ?? null,
    author,
    likeCount: item.likesCount ?? 0,
    commentCount: null,
    likedByMe: false,
    isMine: Boolean(yo && author?.id === yo),
    status: item.status || "PUBLISHED",
    publishedAt: item.publishedAt || null,
  };
}

function aPost(item, cat, opciones) {
  const imagenes = [...(item.images || [])].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
  return {
    ...aResumen(item, cat, opciones),
    body: item.body || "",
    images: imagenes.map(aImagen),
    coverUploadId: (imagenes.find((i) => i.isCover) || imagenes[0])?.id || null,
    createdAt: item.createdAt || item.publishedAt || null,
    editedAt: item.updatedAt && item.publishedAt && item.updatedAt > item.publishedAt ? item.updatedAt : null,
    moderationNote: item.moderationNote || null,
  };
}

function aComentario(c, replies = []) {
  comentarioPost.set(c.id, c.postId);
  const deleted = Boolean(c.removedAt);
  return {
    id: c.id,
    postId: c.postId,
    parentId: c.parentId || null,
    body: deleted ? null : c.body,
    author: deleted ? null : aAutor(c.author),
    createdAt: c.createdAt,
    editedAt: c.updatedAt && c.updatedAt !== c.createdAt ? c.updatedAt : null,
    isMine: Boolean(yo && !deleted && c.author?.id === yo),
    deleted,
    replies,
    replyCount: c.repliesCount ?? 0,
    likeCount: c.likesCount ?? 0,
  };
}

/** El yo actual como autor (las publicaciones propias no traen autor). */
let yoComoAutor = null;

/* ---------- Usuarios: sesión ---------- */

export const userAuthService = {
  me: async () => {
    const res = await llamar("/users/auth/me");
    const me = aMe(res?.username ? res : res?.data);
    if (!me) yo = null;
    yoComoAutor = me ? aAutor(me) : null;
    return me;
  },

  /** No hay endpoint propio: si el perfil público existe, está tomado. */
  checkUsername: async (username) => {
    const v = String(username || "").trim().toLowerCase();
    if (!/^[a-z0-9_]{3,30}$/.test(v)) return { available: false };
    try {
      await api(`/public/community/users/${encodeURIComponent(v)}`);
      return { available: false };
    } catch (err) {
      if (err.status === 404) return { available: true };
      throw traducir(err);
    }
  },

  /** No abre sesión: el backend pide confirmar el email antes del primer ingreso. */
  register: async (body) => {
    await llamar(
      "/users/auth/register",
      json("POST", {
        email: String(body.email || "").trim(),
        username: String(body.username || "").trim().toLowerCase(),
        displayName: String(body.displayName || "").trim(),
        password: body.password,
        termsVersion: TERMS_VERSION,
        ageConfirmed: Boolean(body.ageConfirmed),
        antiBotToken: body.captchaToken || "",
      }),
    );
    try {
      sessionStorage.setItem(EMAIL_KEY, String(body.email || "").trim());
    } catch {
      /* ignore */
    }
    return null;
  },

  login: async (body) => {
    const res = await llamar("/users/auth/login", json("POST", { email: String(body.email || "").trim(), password: body.password }));
    const me = aMe(res?.user || res);
    yoComoAutor = aAutor(me);
    return me;
  },

  logout: async () => {
    await llamar("/users/auth/logout", { method: "POST" });
    yo = null;
    yoComoAutor = null;
    misSlugs.clear();
    return null;
  },

  verifyEmail: async (token) => {
    await llamar("/users/auth/verify-email", json("POST", { token }));
    return userAuthService.me().catch(() => null);
  },

  /** `{ email, captchaToken }`: sin sesión no hay otra forma de saber a quién reenviarle. */
  resendVerification: async (body = {}) => {
    let email = body.email;
    if (!email) {
      try {
        email = sessionStorage.getItem(EMAIL_KEY);
      } catch {
        /* ignore */
      }
    }
    if (!email) return noDisponible("Reenviar el email sin indicar la dirección");
    await llamar("/users/auth/resend-verification", json("POST", { email, antiBotToken: body.captchaToken || "" }));
    return null;
  },

  forgotPassword: async (body) => {
    await llamar("/users/auth/forgot-password", json("POST", { email: String(body.email || "").trim(), antiBotToken: body.captchaToken || "" }));
    return null;
  },

  resetPassword: async (body) => {
    await llamar("/users/auth/reset-password", json("POST", { token: body.token, password: body.password }));
    return null;
  },
};

/** El email que se usó para registrarse en esta pestaña (para la pantalla de confirmación). */
export function emailDeRegistro() {
  try {
    return sessionStorage.getItem(EMAIL_KEY) || "";
  } catch {
    return "";
  }
}

/* ---------- Mi cuenta ---------- */

export const meService = {
  update: async (body) => {
    const out = {};
    if (body.displayName != null) out.displayName = String(body.displayName).trim();
    if (body.username != null) out.username = String(body.username).trim().toLowerCase();
    if (body.bio !== undefined) out.bio = body.bio ? String(body.bio).trim() : null;
    if (body.provinceSlug !== undefined) out.provinceSlug = body.provinceSlug || null;
    return aMe(await llamar("/me", json("PATCH", out)));
  },

  uploadAvatar: async (file, onProgress) => {
    const res = await subir("/me/avatar", file, onProgress);
    return res?.username ? aMe(res) : userAuthService.me();
  },

  deleteAvatar: async () => {
    const res = await llamar("/me/avatar", { method: "DELETE" });
    return res?.username ? aMe(res) : userAuthService.me();
  },

  changePassword: async (body) => {
    await llamar("/me/password", json("POST", { currentPassword: body.currentPassword || "", newPassword: body.newPassword }));
    return null;
  },

  /** Los borradores (fotos subidas sin enviar) no se muestran: no son publicaciones todavía. */
  myPosts: async ({ status, cursor } = {}) => {
    const [res, cat] = await Promise.all([llamar(`/me/posts${qs({ status, cursor, limit: 30 })}`), catalogo()]);
    return {
      items: (res?.items || [])
        .filter((p) => p.status !== "DRAFT")
        .map((p) => {
          if (p.slug) misSlugs.set(p.slug, p.id);
          return aResumen(p, cat, { autor: yoComoAutor });
        }),
      nextCursor: res?.nextCursor || null,
    };
  },

  exportData: () => noDisponible("Descargar tus datos"),

  deleteAccount: async (body = {}) => {
    await llamar("/me/delete-account", json("POST", { currentPassword: body.password || body.currentPassword || "" }));
    yo = null;
    yoComoAutor = null;
    return null;
  },
};

/* ---------- Borrador de la publicación (fotos) ---------- */

/** Id del borrador donde se suben las fotos. `prepararPublicacion` lo fija al abrir el formulario. */
let borradorId = null;
let borradorPromesa = null;

function borrador() {
  if (borradorId) return Promise.resolve(borradorId);
  if (!borradorPromesa) {
    borradorPromesa = (async () => {
      /* Se reusa el último borrador: así las fotos del borrador local siguen siendo válidas */
      const previos = await llamar(`/me/posts${qs({ status: "DRAFT", limit: 1 })}`).catch(() => null);
      const id = previos?.items?.[0]?.id || (await llamar("/community/posts", json("POST", {})))?.id;
      borradorId = id;
      return id;
    })().finally(() => {
      borradorPromesa = null;
    });
  }
  return borradorPromesa;
}

async function guardarCampos(id, body, cat) {
  const fiesta = UUID.test(body.celebrationId || "") ? cat.fiestas.get(body.celebrationId) || { id: body.celebrationId } : null;
  const provincia = body.provinceSlug ? cat.provinciaPorSlug.get(body.provinceSlug) : null;
  const campos = {
    title: String(body.title || "").trim(),
    body: String(body.body || "").trim(),
    celebrationId: fiesta?.id || null,
    /* Con fiesta, la provincia tiene que ser la de la fiesta (si no, el backend la rechaza) */
    provinceId: fiesta ? fiesta.provinceId || null : provincia?.id || null,
    personIds: (body.personSlugs || []).map((s) => cat.santoPorSlug.get(s)?.id).filter(Boolean),
    yearAttended: body.yearAttended ? Number(body.yearAttended) : null,
  };
  if (fiesta && !fiesta.provinceId) delete campos.provinceId;
  await llamar(`/community/posts/${id}`, json("PATCH", campos));
}

/** Deja en la publicación exactamente las fotos del formulario, con su descripción y portada. */
async function guardarGaleria(id, body) {
  const actual = await llamar(`/community/posts/${id}`);
  const quiero = (body.images || []).map((i) => i.uploadId);
  for (const img of actual?.images || []) {
    if (!quiero.includes(img.id)) await llamar(`/community/posts/${id}/images/${img.id}`, { method: "DELETE" });
  }
  if (!quiero.length) return;
  const portada = quiero.includes(body.coverUploadId) ? body.coverUploadId : quiero[0];
  await llamar(
    `/community/posts/${id}/images`,
    json("PATCH", {
      images: body.images.map((i) => ({ id: i.uploadId, caption: String(i.alt || "").trim() || null })),
      coverImageId: portada,
    }),
  );
}

async function guardarYEnviar(id, body) {
  const cat = await catalogo();
  await guardarCampos(id, body, cat);
  await guardarGaleria(id, body);
  const enviado = await llamar(`/community/posts/${id}/submit`, { method: "POST" });
  const propio = await llamar(`/community/posts/${id}`).catch(() => enviado);
  if (propio?.slug) misSlugs.set(propio.slug, id);
  return aPost(propio, cat, { autor: yoComoAutor });
}

/* ---------- Comunidad pública ---------- */

export const communityService = {
  /**
   * Fija el borrador antes de subir fotos: `postId` al editar, `null` para una publicación nueva
   * (se reusa el último borrador o se crea uno con la primera foto).
   */
  prepararPublicacion: (postId = null) => {
    borradorId = postId;
    borradorPromesa = null;
  },

  listPosts: async (params = {}) => {
    const cat = await catalogo();
    const filtros = {
      sort: params.sort === "popular" ? "popular" : "recent",
      search: String(params.q || "").trim() || undefined,
      author: params.author || undefined,
      celebrationId: params.celebration ? cat.fiestaPorSlug.get(params.celebration)?.id : undefined,
      provinceId: params.province ? cat.provinciaPorSlug.get(params.province)?.id : undefined,
      personId: params.person ? cat.santoPorSlug.get(params.person)?.id : undefined,
      cursor: params.cursor,
      limit: Math.min(Number(params.limit) || 12, 50),
    };
    /* Un filtro que no existe en el catálogo (o un usuario con formato viejo) no tiene publicaciones */
    const filtroInvalido =
      (params.celebration && !filtros.celebrationId) ||
      (params.province && !filtros.provinceId) ||
      (params.person && !filtros.personId) ||
      (params.author && !/^[a-z0-9_]{3,30}$/.test(params.author));
    if (filtroInvalido) return { items: [], nextCursor: null };
    const res = await llamar(`/public/community/posts${qs(filtros)}`);
    return { items: (res?.items || []).map((p) => aResumen(p, cat)), nextCursor: res?.nextCursor || null };
  },

  getPost: async (slug) => {
    const cat = await catalogo();
    try {
      const d = await api(`/public/community/posts/${encodeURIComponent(slug)}`);
      const post = aPost(d, cat);
      if (yo) {
        const like = await api(`/community/posts/${d.id}/like`).catch(() => null);
        if (like) Object.assign(post, { likedByMe: Boolean(like.likedByMe), likeCount: like.likesCount ?? post.likeCount });
      }
      return post;
    } catch (err) {
      /* Mis publicaciones en revisión no tienen página pública: se piden por id. El slug termina con el id,
         así que también funciona al entrar por link o después de recargar (cuando misSlugs está vacío). */
      const propia = misSlugs.get(slug) || String(slug).match(UUID_FINAL)?.[1];
      if (err.status === 404 && propia) {
        try {
          if (!yo) await userAuthService.me();
          if (yo) return aPost(await llamar(`/community/posts/${propia}`), cat, { autor: yoComoAutor });
        } catch {
          /* no es mía o no hay sesión: queda el 404 de la página pública */
        }
      }
      throw traducir(err);
    }
  },

  getUser: async (username) => {
    const p = await llamar(`/public/community/users/${encodeURIComponent(username)}`);
    return {
      id: p.id || null,
      username: p.username,
      displayName: p.displayName,
      avatarUrl: p.avatarUrl || null,
      province: p.province ? { slug: p.province.slug, name: p.province.name } : null,
      bio: p.bio || "",
      createdAt: p.createdAt || null,
      stats: null,
    };
  },

  celebrationSummary: async (slug) => {
    const res = await communityService.listPosts({ celebration: slug, limit: 3 });
    return { postCount: res.items.length, hayMas: Boolean(res.nextCursor), latest: res.items };
  },

  uploadImage: async (file, onProgress) => {
    const id = await borrador();
    const img = await subir(`/community/posts/${id}/images`, file, onProgress);
    return { uploadId: img.id, url: img.url, width: null, height: null };
  },

  createPost: async (body) => {
    const id = await borrador();
    const post = await guardarYEnviar(id, body);
    borradorId = null;
    return post;
  },

  /** Solo se pueden editar las publicadas (y los borradores): las que están en revisión o rechazadas, no. */
  updatePost: async (id, body) => guardarYEnviar(id, body),

  deletePost: async (id) => {
    await llamar(`/community/posts/${id}`, { method: "DELETE" });
    return null;
  },

  like: async (id) => {
    const r = await llamar(`/community/posts/${id}/like`, { method: "PUT" });
    return { liked: Boolean(r?.likedByMe ?? true), likeCount: r?.likesCount ?? 0 };
  },

  unlike: async (id) => {
    const r = await llamar(`/community/posts/${id}/like`, { method: "DELETE" });
    return { liked: Boolean(r?.likedByMe ?? false), likeCount: r?.likesCount ?? 0 };
  },

  /* ---------- Comentarios ---------- */

  /** Trae los comentarios principales y las primeras 3 respuestas de cada uno (como la simulación). */
  listComments: async (postId, { cursor, limit = 20 } = {}) => {
    const res = await llamar(`/public/community/posts/${postId}/comments${qs({ cursor, limit })}`);
    const items = await Promise.all(
      (res?.items || []).map(async (c) => {
        if (!c.repliesCount) return aComentario(c);
        const r = await api(`/public/community/posts/${postId}/comments${qs({ parentId: c.id, limit: 3 })}`).catch(() => null);
        return aComentario(c, (r?.items || []).map((x) => aComentario(x)));
      }),
    );
    return { items, nextCursor: res?.nextCursor || null };
  },

  listReplies: async (commentId, { cursor } = {}) => {
    const postId = comentarioPost.get(commentId);
    if (!postId) return { items: [], nextCursor: null };
    const res = await llamar(`/public/community/posts/${postId}/comments${qs({ parentId: commentId, cursor, limit: 50 })}`);
    return { items: (res?.items || []).map((c) => aComentario(c)), nextCursor: res?.nextCursor || null };
  },

  createComment: async (postId, body) => {
    const c = await llamar(`/community/posts/${postId}/comments`, json("POST", { body: String(body.body || "").trim(), parentId: body.parentId || undefined }));
    return aComentario({ ...c, postId: c.postId || postId });
  },

  editComment: async (id, body) => {
    const postId = comentarioPost.get(id);
    if (!postId) return noDisponible("Editar este comentario");
    const c = await llamar(`/community/posts/${postId}/comments/${id}`, json("PATCH", { body: String(body.body || "").trim() }));
    return aComentario({ ...c, postId: c.postId || postId });
  },

  deleteComment: () => noDisponible("Borrar comentarios"),

  /* ---------- Denuncias ---------- */

  /** El backend guarda un texto libre: se arma con el motivo elegido y el detalle. */
  report: async ({ targetType, targetId, reason, details } = {}) => {
    const texto = [MOTIVOS_DENUNCIA[reason] || reason, String(details || "").trim()].filter(Boolean).join(": ").slice(0, 500);
    if (targetType === "POST") {
      await llamar(`/community/posts/${targetId}/reports`, json("POST", { reason: texto }));
    } else if (targetType === "COMMENT") {
      const postId = comentarioPost.get(targetId);
      if (!postId) return noDisponible("Denunciar este comentario");
      await llamar(`/community/posts/${postId}/comments/${targetId}/reports`, json("POST", { reason: texto }));
    } else {
      return noDisponible("Denunciar perfiles");
    }
    return { id: null };
  },
};

/* ---------- Admin (cookie del panel) ---------- */

const usuariosAdmin = new Map();

function aUsuarioAdmin(u) {
  const out = {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    avatarUrl: null,
    province: null,
    bio: "",
    createdAt: u.createdAt,
    stats: { posts: null, likesReceived: null },
    email: u.email,
    emailVerified: Boolean(u.emailVerifiedAt),
    status: u.status === "SUSPENDED" ? "SUSPENDED" : "ACTIVE",
    suspendedUntil: u.suspendedUntil || null,
    suspensionReason: null,
    canPublishDirectly: Boolean(u.canPublishDirectly),
    approvedPostsCount: null,
    reportsReceived: null,
  };
  usuariosAdmin.set(out.id, out);
  return out;
}

const ACCION_LOG = { APPROVE_POST: "APPROVE_POST", REJECT_POST: "REJECT_POST" };

/**
 * Estadísticas y la pestaña Denuncias piden la misma página de denuncias al entrar: si ya hay un
 * pedido en curso, se usa ese (solo mientras está en curso, así después de moderar se pide de nuevo).
 */
let denunciasEnCurso = null;
function paginaDeDenuncias() {
  if (!denunciasEnCurso) {
    denunciasEnCurso = llamar(`/admin/community/reports${qs({ page: 1, pageSize: 100 })}`, { raw: true }).finally(() => {
      denunciasEnCurso = null;
    });
  }
  return denunciasEnCurso;
}

export const communityAdminService = {
  /** No hay endpoint de estadísticas: se cuentan con los listados. */
  stats: async () => {
    const [posts, reports, users] = await Promise.all([
      llamar(`/admin/community/posts${qs({ page: 1, pageSize: 1 })}`, { raw: true }).catch(() => null),
      paginaDeDenuncias().catch(() => null),
      llamar(`/admin/community/users${qs({ page: 1, pageSize: 100 })}`, { raw: true }).catch(() => null),
    ]);
    const semana = Date.now() - 7 * 86400000;
    return {
      pendingPosts: posts?.pagination?.total ?? null,
      openReports: reports ? lista(reports).length : null,
      newUsersThisWeek: users ? lista(users).filter((u) => new Date(u.createdAt).getTime() > semana).length : null,
    };
  },

  /**
   * El backend solo lista la cola de revisión (PENDING). Paginada en el servidor:
   * devuelve la página pedida y el total, así se ve todo aunque haya más de 100.
   */
  listPosts: async ({ status = "PENDING", page = 1, pageSize = 20 } = {}) => {
    if (status && status !== "PENDING") return { items: [], total: 0, nextCursor: null };
    const [res, cat] = await Promise.all([llamar(`/admin/community/posts${qs({ page, pageSize })}`, { raw: true }), catalogo()]);
    const items = lista(res).map((p) => ({ ...aResumen(p, cat), createdAt: p.updatedAt || p.createdAt, reportCount: 0, hidden: false }));
    return { items, total: res?.pagination?.total ?? items.length, nextCursor: null };
  },

  getPost: async (id) => {
    const [p, cat] = await Promise.all([llamar(`/admin/community/posts/${id}`), catalogo()]);
    const author = usuariosAdmin.get(p.author?.id) || aAutor(p.author);
    const rechazo = (p.moderationActions || []).find((a) => a.action === "REJECT_POST");
    return {
      ...aPost(p, cat),
      createdAt: p.createdAt,
      moderationNote: p.status === "REJECTED" ? rechazo?.reason || null : null,
      hidden: false,
      author,
      reports: [],
      history: [
        ...(p.moderationActions || []).map((a) => ({ action: ACCION_LOG[a.action] || a.action, note: a.reason || null, at: a.createdAt })),
        { action: "CREATED", note: null, at: p.createdAt },
      ],
    };
  },

  approve: async (id) => {
    await llamar(`/admin/community/posts/${id}/approve`, { method: "POST" });
    return { id, status: "PUBLISHED" };
  },

  reject: async (id, { note } = {}) => {
    await llamar(`/admin/community/posts/${id}/reject`, json("POST", { note: String(note || "").trim() }));
    return { id, status: "REJECTED" };
  },

  remove: () => noDisponible("Dar de baja publicaciones desde acá"),
  restore: () => noDisponible("Restaurar publicaciones"),
  deleteComment: () => noDisponible("Eliminar comentarios desde acá"),
  restoreComment: () => noDisponible("Restaurar comentarios"),

  /**
   * Grupos por contenido. El id del grupo es `postId|commentId` (así lo resuelve el backend).
   * Antes se pedía el detalle de cada grupo en paralelo (hasta 100 requests por carga). Ahora la
   * lista trae solo los grupos (`reports: null`) y el detalle se pide al expandir uno (getReportGroup).
   */
  listReports: async ({ status = "OPEN", targetType } = {}) => {
    if (status && status !== "OPEN") return { items: [], total: 0, nextCursor: null };
    const res = await paginaDeDenuncias();
    const items = lista(res)
      .filter((g) => !targetType || (targetType === "COMMENT" ? g.commentId : !g.commentId))
      .map((g) => ({
        id: `${g.postId}|${g.commentId || ""}`,
        targetType: g.commentId ? "COMMENT" : "POST",
        targetId: g.commentId || g.postId,
        target: g.commentId ? { body: g.commentExcerpt, postTitle: g.postTitle } : { title: g.postTitle || "(sin título)" },
        count: g.reportCount,
        reasons: null,
        reports: null,
        firstReportedAt: g.latestReportAt,
        lastReportedAt: g.latestReportAt,
      }));
    return { items, total: items.length, hasMore: Boolean(res?.pagination?.hasMore), nextCursor: null };
  },

  /** Detalle de un grupo de denuncias: motivos y denunciantes. Se pide al expandirlo. */
  getReportGroup: async (id) => {
    const [postId, commentId] = String(id).split("|");
    const detalle = await llamar(`/admin/community/reports/${postId}${qs({ commentId: commentId || undefined, pageSize: 100 })}`, { raw: true });
    const reports = lista(detalle).map((r) => ({
      id: r.id,
      reason: r.reason,
      details: null,
      status: "OPEN",
      createdAt: r.createdAt,
      reporter: r.reporter ? { username: r.reporter.username, displayName: r.reporter.displayName } : null,
    }));
    const reasons = {};
    reports.forEach((r) => {
      reasons[r.reason] = (reasons[r.reason] || 0) + 1;
    });
    const fechas = reports.map((r) => r.createdAt).sort();
    return { id, reports, reasons, firstReportedAt: fechas[0] || null };
  },

  resolveReport: async (id, { action } = {}) => {
    const [postId, commentId] = String(id).split("|");
    const q = qs({ commentId: commentId || undefined });
    if (action === "DISMISS") await llamar(`/admin/community/reports/${postId}/dismiss${q}`, { method: "POST" });
    else if (action === "REMOVE_CONTENT") await llamar(`/admin/community/reports/${postId}/remove-content${q}`, { method: "POST" });
    else return noDisponible("Suspender desde una denuncia");
    return null;
  },

  /** Búsqueda y paginación en el servidor. El backend no filtra por estado: eso se hace sobre la página. */
  listUsers: async ({ q, page = 1, pageSize = 20 } = {}) => {
    const res = await llamar(`/admin/community/users${qs({ search: String(q || "").trim() || undefined, page, pageSize })}`, { raw: true });
    const items = lista(res).map(aUsuarioAdmin);
    return { items, total: res?.pagination?.total ?? items.length, nextCursor: null };
  },

  /** No hay detalle de usuario: se arma con el listado y sus publicaciones públicas. */
  getUser: async (id) => {
    let u = usuariosAdmin.get(id);
    if (!u) {
      await communityAdminService.listUsers({ pageSize: 100 });
      u = usuariosAdmin.get(id);
    }
    if (!u) throw new ApiError({ code: "NOT_FOUND", message: "Usuario no encontrado." }, 404);
    const posts = await communityService.listPosts({ author: u.username, limit: 30 }).catch(() => ({ items: [] }));
    return { ...u, posts: posts.items, comments: null, reportsReceived: null };
  },

  /** `days: null` = sin fecha de fin. El motivo no se guarda en el backend todavía. */
  suspend: async (id, { days } = {}) => {
    const until = days ? new Date(Date.now() + days * 86400000).toISOString() : null;
    return aUsuarioAdmin(await llamar(`/admin/community/users/${id}/suspend`, json("POST", { until })));
  },

  reactivate: async (id) => aUsuarioAdmin(await llamar(`/admin/community/users/${id}/reactivate`, { method: "POST" })),

  updateUser: async (id, { canPublishDirectly } = {}) =>
    aUsuarioAdmin(await llamar(`/admin/community/users/${id}`, json("PATCH", { canPublishDirectly: Boolean(canPublishDirectly) }))),

  getBlockedWords: async () => ({ words: [] }),
  setBlockedWords: () => noDisponible("La lista de palabras bloqueadas"),
};

/** Solo existe en la simulación. */
export const communityMockControls = null;
