/* Números escritos como en Argentina (punto de miles, coma decimal). */

/**
 * Número escrito como en Argentina → texto con punto decimal ("15.000" → "15000",
 * "15.000,50" → "15000.50", "21,5" → "21.5"). Vacío → null. Inválido → NaN.
 */
export function parsearNumeroAR(texto, maxDecimales = 2) {
  let t = String(texto ?? "").replace(/[$\s]/g, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const m = t.match(/^(\d+)(?:\.(\d+))?$/);
  if (!m || (m[2] && m[2].length > maxDecimales)) return NaN;
  return m[2] ? `${Number(m[1])}.${m[2]}` : String(Number(m[1]));
}

/** Para mostrar un número guardado como se escribe acá: 15000 → "15.000", 21.5 → "21,5". */
export function numeroAR(valor) {
  if (valor == null || valor === "") return "";
  const n = Number(valor);
  return Number.isFinite(n) ? n.toLocaleString("es-AR", { maximumFractionDigits: 2 }) : String(valor);
}
