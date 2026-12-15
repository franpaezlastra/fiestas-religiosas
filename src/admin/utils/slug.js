/**
 * Dirección web (slug) en el panel: mismas reglas que el backend
 * (`^[a-z0-9]+(?:-[a-z0-9]+)*$`, hasta 220 caracteres).
 */
import { slugify } from "../../utils/slugify";

export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SLUG_MAX = 220;

export { slugify };

/**
 * Corrige mientras se escribe: minúsculas, sin tildes, espacios a guiones.
 * Deja un guion al final para que se pueda seguir escribiendo ("fiesta-").
 */
export function normalizarSlugAlEscribir(valor) {
  return String(valor || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/^-+/, "")
    .slice(0, SLUG_MAX);
}

/** Al terminar de escribir: sin guiones sueltos en los bordes. */
export function limpiarSlug(valor) {
  return normalizarSlugAlEscribir(valor).replace(/-+$/g, "");
}

/** Mensaje de error en castellano, o null si está bien. */
export function validarSlug(valor) {
  const slug = String(valor || "");
  if (!slug) return "Falta la dirección web. Escribí el nombre y se completa sola.";
  if (slug.length > SLUG_MAX) return `La dirección web puede tener hasta ${SLUG_MAX} caracteres.`;
  if (!SLUG_REGEX.test(slug)) return "Usá solo letras, números y guiones (sin espacios ni tildes).";
  return null;
}

/** "fiesta" → "fiesta-2"; "fiesta-2" → "fiesta-3". */
export function siguienteSlug(valor) {
  const slug = limpiarSlug(valor);
  if (!slug) return "";
  const m = slug.match(/^(.*)-(\d+)$/);
  if (m) return `${m[1]}-${Number(m[2]) + 1}`;
  return `${slug}-2`;
}
