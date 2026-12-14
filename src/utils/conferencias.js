/**
 * Conferencias y recorridos: lo que el autor fue haciendo (charlas, visitas, muestras, entrevistas…),
 * contado como un diario con fotos. Son cosas que ya pasaron: no es una agenda.
 */

export const TIPOS_CONFERENCIA = {
  CONFERENCE: "Conferencia",
  TALK: "Charla",
  EDUCATION: "Escuela o universidad",
  FESTIVAL: "Visita a una fiesta",
  BOOK: "Presentación del libro",
  EXHIBITION: "Muestra",
  INTERVIEW: "Entrevista",
  WORKSHOP: "Taller",
  AWARD: "Reconocimiento",
  OTHER: "Otra actividad",
};

/** Plurales para los filtros. */
export const TIPOS_CONFERENCIA_PLURAL = {
  CONFERENCE: "Conferencias",
  TALK: "Charlas",
  EDUCATION: "Escuelas y universidades",
  FESTIVAL: "Visitas a fiestas",
  BOOK: "Presentaciones",
  EXHIBITION: "Muestras",
  INTERVIEW: "Entrevistas",
  WORKSHOP: "Talleres",
  AWARD: "Reconocimientos",
  OTHER: "Otras",
};

export const LIMITES_CONFERENCIA = {
  titleMin: 5,
  titleMax: 120,
  summaryMax: 280,
  bodyMax: 15000,
  quoteMax: 300,
  imagenes: 20,
  links: 5,
  fiestas: 10,
};

export function ordenarConferencias(items = []) {
  return [...items].sort((a, b) => b.date.localeCompare(a.date));
}

const fechaLarga = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "long", year: "numeric" });
const diaMes = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "long" });

const aFecha = (iso) => {
  const [y, m, d] = String(iso).split("-").map(Number);
  return new Date(y, m - 1, d);
};

/** "12 de marzo de 2026" o "12 al 14 de marzo de 2026" si duró varios días. */
export function formatFechaConferencia(c) {
  if (!c?.date) return "";
  if (!c.endDate || c.endDate === c.date) return fechaLarga.format(aFecha(c.date));
  const ini = aFecha(c.date);
  const fin = aFecha(c.endDate);
  if (ini.getFullYear() === fin.getFullYear() && ini.getMonth() === fin.getMonth()) {
    return `${ini.getDate()} al ${fechaLarga.format(fin)}`;
  }
  if (ini.getFullYear() === fin.getFullYear()) return `${diaMes.format(ini)} al ${fechaLarga.format(fin)}`;
  return `${fechaLarga.format(ini)} al ${fechaLarga.format(fin)}`;
}

export function lugarConferencia(c) {
  const provincia = c?.province?.name;
  const repetida = provincia && c?.city && provincia.toLowerCase() === c.city.toLowerCase();
  return [c?.place, c?.city, repetida ? null : provincia].filter(Boolean).join(", ");
}

/** ID de un video de YouTube a partir de cualquier link (watch, youtu.be, shorts, embed). */
export function youtubeId(url) {
  if (!url) return null;
  const m = String(url).match(
    /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/,
  );
  return m ? m[1] : null;
}

/** Número de fiesta para /galeria?fiesta= a partir del id de referencia ("local-12" → "12"). */
export const numeroFiesta = (id) => String(id || "").replace(/^local-/, "");

export function hoyISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
