/**
 * Fechas de una fiesta en el panel: el texto que se ve en el sitio ("3 de mayo",
 * "Del 3 al 8 de mayo") se arma solo con el día y el mes. La persona lo puede cambiar
 * (por ejemplo "Primer domingo de octubre").
 */

export const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

/** Tipos de fecha del backend, explicados sin jerga. */
export const TIPOS_DE_FECHA = [
  { value: "FIXED_ANNUAL", label: "Todos los años el mismo día", ejemplo: "Ej.: 3 de mayo" },
  { value: "ANNUAL_RANGE", label: "Todos los años, varios días seguidos", ejemplo: "Ej.: del 3 al 8 de mayo" },
  { value: "VARIABLE_ANNUAL", label: "Cambia de fecha cada año", ejemplo: "Ej.: Semana Santa. Cargá la de este año" },
  { value: "ONE_TIME", label: "Una sola vez", ejemplo: "Ej.: un aniversario puntual" },
  { value: "YEAR_ROUND", label: "Todo el año", ejemplo: "Se puede visitar cualquier día" },
];

/** Días que tiene un mes (febrero, 29: la fiesta puede caer en año bisiesto). */
export function diasDelMes(mes) {
  const m = Number(mes);
  if (!m) return 31;
  if (m === 2) return 29;
  return [4, 6, 9, 11].includes(m) ? 30 : 31;
}

function diaMes(dia, mes) {
  return `${Number(dia)} de ${MESES[Number(mes) - 1]}`;
}

function partesISO(iso) {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return { anio: Number(m[1]), mes: Number(m[2]), dia: Number(m[3]) };
}

/** Texto automático para la fecha. Devuelve "" si todavía faltan datos. */
export function textoDeFecha(f) {
  const tipo = f.scheduleType;
  if (tipo === "YEAR_ROUND") return "Todo el año";
  if (tipo === "FIXED_ANNUAL") {
    if (!f.startDay || !f.startMonth) return "";
    return diaMes(f.startDay, f.startMonth);
  }
  if (tipo === "ANNUAL_RANGE") {
    if (!f.startDay || !f.startMonth || !f.endDay || !f.endMonth) return "";
    if (Number(f.startMonth) === Number(f.endMonth)) {
      if (Number(f.startDay) === Number(f.endDay)) return diaMes(f.startDay, f.startMonth);
      return `Del ${Number(f.startDay)} al ${diaMes(f.endDay, f.endMonth)}`;
    }
    return `Del ${diaMes(f.startDay, f.startMonth)} al ${diaMes(f.endDay, f.endMonth)}`;
  }
  if (tipo === "VARIABLE_ANNUAL" || tipo === "ONE_TIME") {
    const a = partesISO(f.startDate);
    if (!a) return "";
    const b = partesISO(f.endDate);
    const unDia = !b || (a.anio === b.anio && a.mes === b.mes && a.dia === b.dia);
    if (unDia) return `${diaMes(a.dia, a.mes)} de ${a.anio}`;
    if (a.anio === b.anio && a.mes === b.mes) return `Del ${a.dia} al ${diaMes(b.dia, b.mes)} de ${b.anio}`;
    if (a.anio === b.anio) return `Del ${diaMes(a.dia, a.mes)} al ${diaMes(b.dia, b.mes)} de ${b.anio}`;
    return `Del ${diaMes(a.dia, a.mes)} de ${a.anio} al ${diaMes(b.dia, b.mes)} de ${b.anio}`;
  }
  return "";
}
