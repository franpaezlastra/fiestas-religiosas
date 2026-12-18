/** Helpers de la tienda: formato, validaciones y estados de pedido. */

const precioFmt = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" });
const fechaFmt = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatPrecio(value) {
  return precioFmt.format(Number(value) || 0);
}

export function formatFecha(iso) {
  if (!iso) return "";
  return fechaFmt.format(new Date(iso));
}

export const PROVINCIAS = [
  "Buenos Aires",
  "Ciudad Autónoma de Buenos Aires",
  "Catamarca",
  "Chaco",
  "Chubut",
  "Córdoba",
  "Corrientes",
  "Entre Ríos",
  "Formosa",
  "Jujuy",
  "La Pampa",
  "La Rioja",
  "Mendoza",
  "Misiones",
  "Neuquén",
  "Río Negro",
  "Salta",
  "San Juan",
  "San Luis",
  "Santa Cruz",
  "Santa Fe",
  "Santiago del Estero",
  "Tierra del Fuego",
  "Tucumán",
];

/* ---------- Validaciones (devuelven el mensaje de error o null) ---------- */

/** `label` con artículo ("La calle", "El nombre"): el mensaje queda "Completá la calle." */
export function validarRequerido(value, label = "Este campo") {
  return String(value ?? "").trim() ? null : `Completá ${label.charAt(0).toLowerCase()}${label.slice(1)}.`;
}

export function validarEmail(value) {
  const v = String(value || "").trim();
  if (!v) return "El email es obligatorio.";
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? null : "Revisá el email (ej. nombre@mail.com).";
}

export function validarDni(value) {
  const v = String(value || "").replace(/\./g, "").trim();
  if (!v) return "El DNI es obligatorio.";
  return /^\d{7,8}$/.test(v) ? null : "El DNI tiene que tener 7 u 8 números, sin puntos.";
}

export function validarTelefono(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (!digits) return "El teléfono es obligatorio.";
  return digits.length >= 8 && digits.length <= 15
    ? null
    : "Ingresá el teléfono con código de área (ej. 381 4123456).";
}

/** Letra de cada provincia (ISO 3166-2:AR), como la pide el backend en `state`. */
export const LETRA_PROVINCIA = {
  "Buenos Aires": "B",
  "Ciudad Autónoma de Buenos Aires": "C",
  Catamarca: "K",
  Chaco: "H",
  Chubut: "U",
  Córdoba: "X",
  Corrientes: "W",
  "Entre Ríos": "E",
  Formosa: "P",
  Jujuy: "Y",
  "La Pampa": "L",
  "La Rioja": "F",
  Mendoza: "M",
  Misiones: "N",
  Neuquén: "Q",
  "Río Negro": "R",
  Salta: "A",
  "San Juan": "J",
  "San Luis": "D",
  "Santa Cruz": "Z",
  "Santa Fe": "S",
  "Santiago del Estero": "G",
  "Tierra del Fuego": "V",
  Tucumán: "T",
};

/**
 * El CPA (ej. T4107ABC) empieza con la letra de la provincia. Si no coincide, el envío se cotiza igual
 * pero la etiqueta puede fallar después del pago. Con el CP de 4 números no se puede comprobar.
 */
export function validarCodigoPostalDeProvincia(cp, provincia) {
  const v = String(cp || "").trim().toUpperCase();
  const letra = LETRA_PROVINCIA[provincia];
  if (!letra || !/^[A-Z]\d{4}[A-Z]{3}$/.test(v)) return null;
  return v[0] === letra ? null : `Ese código postal es de otra provincia (empieza con ${v[0]}; ${provincia} usa ${letra}).`;
}

export function validarCodigoPostal(value) {
  const v = String(value || "").trim();
  if (!v) return "El código postal es obligatorio.";
  return /^(\d{4}|[A-Za-z]\d{4}[A-Za-z]{3})$/.test(v)
    ? null
    : "Ingresá 4 números (ej. 4000) o el CPA completo (ej. T4000ABC).";
}

/* ---------- Estados de pedido ---------- */

export const ESTADOS_PEDIDO = {
  pending_payment: { label: "Esperando el pago", tono: "pendiente" },
  payment_rejected: { label: "Pago rechazado", tono: "error" },
  paid: { label: "Pago aprobado", tono: "ok" },
  preparing: { label: "En preparación", tono: "info" },
  shipped: { label: "Enviado", tono: "info" },
  delivered: { label: "Entregado", tono: "ok" },
  cancelled: { label: "Cancelado", tono: "error" },
  expired: { label: "Vencido sin pagar", tono: "error" },
  refunded: { label: "Reintegrado", tono: "info" },
};

export function estadoPedido(status) {
  return ESTADOS_PEDIDO[status] || { label: status, tono: "info" };
}

/** Transiciones que el admin puede hacer a mano (la validación real es del backend). */
export const TRANSICIONES_PEDIDO = {
  pending_payment: ["cancelled"],
  payment_rejected: ["cancelled"],
  paid: ["preparing", "delivered", "cancelled"],
  preparing: ["shipped", "cancelled"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
  expired: [],
  refunded: [],
};

/**
 * Por ahora la tienda vende solo productos físicos con envío (libros, combos y otros).
 * Para sumar fotografías digitales, poner en false: el carrito, el checkout
 * y el admin ya soportan productos digitales.
 */
export const TIENDA_SOLO_LIBROS = true;

export const TIPOS_PRODUCTO = {
  book: "Libro",
  bundle: "Combo",
  other: "Otro producto",
  photo: "Fotografía",
};

/** Tipos que se pueden elegir en el admin mientras la tienda vende solo físicos. */
export const TIPOS_FISICOS = ["book", "bundle", "other"];

export const ENTREGAS = {
  physical: "Físico (con envío)",
  digital: "Digital (descarga)",
};

/** Como Tiendanube/Shopify: hasta 3 opciones por producto (ej. Tapa, Idioma, Edición). */
export const MAX_OPCIONES = 3;
export const MAX_COMBINACIONES = 100;

/**
 * Categorías de ítem de Mercado Pago (campo items.category_id). Ayudan a que se aprueben más pagos.
 * Lista de la documentación de Checkout Pro; el backend la manda tal cual.
 */
export const CATEGORIAS_MP = {
  learnings: "Educación y libros",
  art: "Arte",
  entertainment: "Entretenimiento",
  fashion: "Ropa y accesorios",
  home: "Hogar",
  others: "Otros",
};

/** Lo que permite Mercado Pago para el título de un ítem. */
export const MP_MAX_TITULO = 256;
/** Nombre que aparece en el resumen de la tarjeta (statement_descriptor). */
export const MP_MAX_DESCRIPTOR = 22;

/** Límites de Andreani para un envío B2C de un bulto. */
export const ANDREANI_MAX_KG = 50;

export const esCombo = (product) => product?.type === "bundle";

/** Nombre de una combinación a partir de sus valores: "Tapa dura · Español". */
export function nombreCombinacion(optionValues = {}, options = []) {
  return options.map((o) => optionValues[o.name]).filter(Boolean).join(" · ");
}

/** Producto cartesiano de las opciones: [{Tapa: "Dura", Idioma: "Español"}, …]. */
export function combinaciones(options = []) {
  const validas = options.filter((o) => o.name && o.values?.length);
  return validas.reduce(
    (acc, o) => acc.flatMap((combo) => o.values.map((v) => ({ ...combo, [o.name]: v }))),
    [{}],
  );
}

/** Cuántas unidades hay en total de un producto físico (null si es digital). */
export function stockTotal(product) {
  if (product.fulfillment === "digital") return null;
  return product.variants.reduce((acc, v) => acc + (v.stock ?? 0), 0);
}

export function tieneStockBajo(product) {
  if (product.fulfillment === "digital" || esCombo(product)) return false;
  return product.variants.some(
    (v) => v.lowStockThreshold != null && (v.stock ?? 0) <= v.lowStockThreshold,
  );
}

/** Volumen en cm³ que pide Andreani (largo × ancho × alto). */
export function volumenCm3(dimensions) {
  if (!dimensions) return null;
  const { lengthCm, widthCm, heightCm } = dimensions;
  if (!(lengthCm > 0 && widthCm > 0 && heightCm > 0)) return null;
  return Math.round(lengthCm * widthCm * heightCm);
}

export const ULTIMO_PEDIDO_KEY = "fr-ultimo-pedido";
