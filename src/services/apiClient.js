/**
 * API por entorno:
 * - localhost → VITE_API_URL (proxy Vite → api.fiestasreligiosas.com)
 * - preview.fiestasreligiosas.com → api-preview (mismo build DonWeb que prod)
 * - fiestasreligiosas.com → VITE_API_URL de producción
 */
import { mensajeDeError } from "./errores";

const ENV_API_URL = import.meta.env.VITE_API_URL || "/api/v1";
const PREVIEW_API_URL =
  import.meta.env.VITE_API_URL_PREVIEW || "https://api-preview.fiestasreligiosas.com/api/v1";

function resolveApiUrl() {
  if (typeof window === "undefined") return ENV_API_URL;
  const host = window.location.hostname;
  if (host === "preview.fiestasreligiosas.com") return PREVIEW_API_URL;
  return ENV_API_URL;
}

const API_URL = resolveApiUrl();

export class ApiError extends Error {
  constructor(error, status) {
    super(error?.message || "Error de API");
    this.name = "ApiError";
    this.code = error?.code || "UNKNOWN";
    this.details = error?.details;
    this.status = status;
    /* Mensaje del backend tal cual (en inglés), útil para depurar; la UI usa `message`. */
    this.originalMessage = error?.originalMessage;
  }
}

/**
 * Arma el ApiError de una respuesta con error, con el mensaje ya en castellano.
 * No todas las respuestas traen `{ error: { code, message } }`: el 429 del login de admin llega
 * como texto plano de express-rate-limit (auth.routes.ts, adminLoginLimiter). Sin código, un 429
 * queda como RATE_LIMIT_EXCEEDED para que las pantallas lo distingan de un error de credenciales.
 */
function errorDeRespuesta(bodyError, status, statusText) {
  const error = bodyError && typeof bodyError === "object" ? bodyError : { message: typeof bodyError === "string" ? bodyError : "" };
  const code = error.code || (status === 429 ? "RATE_LIMIT_EXCEEDED" : undefined);
  const original = error.message || statusText || "";
  return new ApiError(
    {
      ...error,
      code,
      message: mensajeDeError(code, status, original),
      originalMessage: original,
    },
    status,
  );
}

/**
 * Sesión del panel vencida: cualquier 401 en una ruta /admin avisa con un evento global.
 * AdminLayout lo escucha, limpia la sesión y manda a /ingresar volviendo a la misma pantalla.
 */
export const EVENTO_SESION_ADMIN_VENCIDA = "fr:sesion-admin-vencida";

function avisarSiSesionAdminVencio(path, status) {
  if (status !== 401 || typeof window === "undefined") return;
  if (!String(path).startsWith("/admin")) return;
  window.dispatchEvent(new CustomEvent(EVENTO_SESION_ADMIN_VENCIDA));
}

/**
 * Momento de la última escritura (POST/PATCH/PUT/DELETE) que terminó bien contra /admin.
 * La caché de listados del panel (redux/stale.js) descarta lo que se pidió antes: así un cambio
 * en una sección (por ejemplo, los vínculos de un libro) se ve al volver a otra.
 */
let ultimaEscrituraAdmin = 0;
export const getUltimaEscrituraAdmin = () => ultimaEscrituraAdmin;
function registrarEscritura(path, method) {
  if (String(path).startsWith("/admin") && method && method.toUpperCase() !== "GET") ultimaEscrituraAdmin = Date.now();
}

/** `raw: true` devuelve el body entero (por ejemplo `{ data, pagination }`). */
export async function api(path, { raw = false, ...options } = {}) {
  const headers = { ...options.headers };
  const isForm = typeof FormData !== "undefined" && options.body instanceof FormData;
  if (!isForm && options.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      credentials: "include",
      headers,
    });
  } catch (err) {
    /* Sin conexión o CORS: antes llegaba a la pantalla como "Failed to fetch" */
    if (err?.name === "AbortError") throw err;
    throw new ApiError({ code: "NETWORK_ERROR", message: mensajeDeError("NETWORK_ERROR", 0) }, 0);
  }

  if (response.ok) registrarEscritura(path, options.method);
  if (response.status === 204) return null;

  let body = null;
  const text = await response.text();
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = { error: { message: text } };
    }
  }

  if (!response.ok) {
    avisarSiSesionAdminVencio(path, response.status);
    throw errorDeRespuesta(body?.error, response.status, response.statusText);
  }

  return raw ? body : body?.data ?? body;
}

/**
 * Subida con progreso (fetch no informa el avance del upload).
 * Mismo base URL, cookies y formato de error que api().
 */
export function uploadWithProgress(path, formData, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_URL}${path}`);
    xhr.withCredentials = true;
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(e.loaded / e.total);
    };
    xhr.onload = () => {
      let body = null;
      try {
        body = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        body = { error: { message: xhr.responseText } };
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        registrarEscritura(path, "POST");
        resolve(body?.data ?? body);
      }
      else {
        avisarSiSesionAdminVencio(path, xhr.status);
        reject(errorDeRespuesta(body?.error, xhr.status, xhr.statusText));
      }
    };
    xhr.onerror = () =>
      reject(new ApiError({ code: "NETWORK_ERROR", message: mensajeDeError("NETWORK_ERROR", 0) }, 0));
    xhr.send(formData);
  });
}

export async function uploadImages(files, metadata = {}) {
  const formData = new FormData();
  [...files].forEach((file) => formData.append("images", file));
  Object.entries(metadata).forEach(([key, value]) => {
    if (value != null) formData.append(key, String(value));
  });
  return api("/admin/media", { method: "POST", body: formData });
}

export { API_URL };
