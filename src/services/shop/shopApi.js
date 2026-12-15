import { ApiError, api } from "../apiClient";
import { cloudinaryUploadUrl } from "../../utils/cloudinary";

/**
 * Tienda contra el backend real (rama preview del backend, Swagger en /docs).
 * Traduce lo que devuelve el backend a la forma que ya usa el frontend, así las pantallas
 * son las mismas con la simulación (shopMock.js) y con el backend.
 *
 * Hoy el backend tiene: productos (uno por libro), checkout con Mercado Pago, estado del pedido,
 * stock con historial y pedidos del admin con cancelación y reintegros.
 * Lo que todavía no tiene queda apagado en `capacidades` y las pantallas lo esconden.
 */
export const capacidades = {
  /** Productos ligados a un libro del catálogo (bookId). */
  productoDeLibro: true,
  categorias: false,
  opcionesYCombos: false,
  configuracion: false,
  /** Envío: cotización Andreani, dirección y sucursales. */
  envio: false,
  dni: false,
  /** Página del pedido con artículos (hoy solo hay un resumen del estado). */
  detallePedidoPublico: false,
  cambioDeEstado: false,
  enviosAndreani: false,
  arrepentimiento: false,
  cancelarPendiente: true,
  reintegros: true,
};

const json = (method, body, headers) => ({ method, body: JSON.stringify(body), headers });
const num = (x) => (x == null || x === "" ? null : Number(x));
const precio = (x) => Number(x).toFixed(2);
const nuevaClave = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

/**
 * Idempotency-Key por INTENCIÓN (no por clic). Si se corta la conexión o el servidor falla y el
 * admin vuelve a tocar el botón, se reusa la misma clave: el backend reconoce el pedido repetido
 * y no hace un segundo reintegro o cancelación. La clave se guarda en sessionStorage para que
 * sobreviva a una recarga de la página. Se descarta cuando la operación sale bien o cuando el
 * backend la rechaza de forma definitiva (4xx): ahí no se creó nada y el próximo intento es otro.
 */
const PREFIJO_CLAVE = "fr-idem:";

function claveDeIntencion(intencion) {
  const k = PREFIJO_CLAVE + intencion;
  try {
    const guardada = sessionStorage.getItem(k);
    if (guardada) return guardada;
    const nueva = nuevaClave();
    sessionStorage.setItem(k, nueva);
    return nueva;
  } catch {
    return nuevaClave();
  }
}

function olvidarClave(intencion) {
  try {
    sessionStorage.removeItem(PREFIJO_CLAVE + intencion);
  } catch {
    /* sin sessionStorage no hay nada que borrar */
  }
}

async function conClaveDeIntencion(intencion, operacion) {
  const clave = claveDeIntencion(intencion);
  try {
    const res = await operacion(clave);
    olvidarClave(intencion);
    return res;
  } catch (err) {
    const definitivo = err?.status >= 400 && err?.status < 500 && err?.status !== 408 && err?.status !== 429;
    if (definitivo) olvidarClave(intencion);
    throw err;
  }
}

/* ---------- Errores: códigos del backend → los que entienden las pantallas ---------- */

const MENSAJES = {
  INVALID_REQUEST: "Revisá los datos: hay algo que no es válido.",
  IDEMPOTENCY_KEY_REQUIRED: "No pudimos iniciar el pago. Probá de nuevo.",
  PRODUCT_NOT_FOUND: "Algún producto ya no está disponible.",
  PRODUCT_NOT_ACTIVE: "Algún producto ya no está a la venta.",
  INSUFFICIENT_STOCK: "Algunos productos ya no tienen stock suficiente.",
  ORDER_NOT_FOUND: "No encontramos ese pedido.",
  CHECKOUT_EXPIRED: "El pago venció. Volvé a iniciar la compra.",
  CHECKOUT_NOT_ACTIVE: "Ese pago ya no está activo. Volvé a iniciar la compra.",
  BOOK_NOT_FOUND: "No encontramos ese libro.",
  INVALID_STOCK_ADJUSTMENT: "El stock no puede quedar negativo.",
  CHECKOUT_FRONTEND_NOT_CONFIGURED: "La tienda todavía no está configurada para cobrar.",
};

const SIN_STOCK = ["INSUFFICIENT_STOCK", "PRODUCT_NOT_ACTIVE", "PRODUCT_NOT_FOUND"];

async function llamar(path, options) {
  try {
    return await api(path, options);
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    const code = SIN_STOCK.includes(err.code) && path === "/public/checkout" ? "OUT_OF_STOCK" : err.code;
    const message = MENSAJES[err.code] || (err.status === 409 && err.code === "CONFLICT" ? "Ese dato ya existe." : err.message);
    throw new ApiError({ code, message, details: err.details }, err.status);
  }
}

function noDisponible(que) {
  return Promise.reject(
    new ApiError({ code: "NOT_IMPLEMENTED", message: `${que} todavía no está disponible en el backend.` }, 501),
  );
}

/* ---------- Productos ---------- */

function tituloDelLibro(book) {
  if (!book) return null;
  if (book.title) return book.title;
  const t = book.translations?.find((x) => x.locale === "es") || book.translations?.[0];
  return t?.title || null;
}

function tapaDelLibro(book) {
  if (book?.coverImage) return book.coverImage;
  const media = book?.images?.[0]?.media;
  return media ? media.url || cloudinaryUploadUrl(media.storageKey) : null;
}

function aProducto(p) {
  const nombre = tituloDelLibro(p.book) || p.sku;
  const tapa = tapaDelLibro(p.book);
  const disponible = p.isAvailable ?? (p.isActive && p.stock > 0);
  const variante = {
    id: p.id,
    name: "Única",
    optionValues: {},
    sku: p.sku,
    barcode: "",
    price: num(p.price),
    compareAtPrice: null,
    stock: p.stock,
    available: Boolean(disponible),
    lowStockThreshold: null,
    weightGrams: p.weightGrams ?? null,
    dimensions:
      p.lengthCm != null ? { lengthCm: num(p.lengthCm), widthCm: num(p.widthCm), heightCm: num(p.heightCm) } : null,
    digital: null,
  };
  return {
    id: p.id,
    slug: p.id,
    name: nombre,
    type: "book",
    fulfillment: "physical",
    category: null,
    categoryId: null,
    status: p.isActive === false ? "DRAFT" : "PUBLISHED",
    isActive: p.isActive ?? true,
    shortDescription: "",
    description: "",
    images: tapa ? [{ url: tapa, alt: `Tapa de ${nombre}` }] : [],
    options: [],
    bundle: null,
    variants: [variante],
    priceFrom: variante.price,
    available: variante.available,
    bookId: p.book?.id || p.bookId || null,
    currency: p.currency || "ARS",
  };
}

const listaPublica = async () => (await llamar("/public/products?locale=es")).map(aProducto);

export const shopService = {
  listCategories: async () => [],
  listProducts: async ({ q } = {}) => {
    const query = String(q || "").trim().toLowerCase();
    const lista = await listaPublica();
    return query ? lista.filter((p) => p.name.toLowerCase().includes(query)) : lista;
  },
  /** El backend no tiene ficha por slug: el slug del frontend es el id del producto. */
  getProduct: async (slug) => {
    const p = (await listaPublica()).find((x) => x.id === slug);
    if (!p) throw new ApiError({ code: "NOT_FOUND", message: "No encontramos ese producto." }, 404);
    return p;
  },
  /** Sin endpoint propio: se compara el carrito con el catálogo público. */
  validateCart: async (items = []) => {
    const lista = await listaPublica();
    return {
      items: items.map(({ variantId, quantity }) => {
        const p = lista.find((x) => x.id === variantId);
        if (!p) return { variantId, status: "unavailable", stock: 0, price: null };
        const stock = p.variants[0].stock;
        let status = "ok";
        if (!p.available || stock <= 0) status = "out_of_stock";
        else if (quantity > stock) status = "insufficient_stock";
        return { variantId, status, stock, price: p.priceFrom };
      }),
    };
  },
};

export const shippingService = {
  quote: () => noDisponible("La cotización de envíos"),
  branches: () => noDisponible("La lista de sucursales"),
};

/* ---------- Pedidos ---------- */

/**
 * Estado del backend (MAYÚSCULAS) → estado del frontend.
 * Un pago rechazado deja el pedido CANCELLED con el pago REJECTED (backend-preview
 * commerce.service.ts:265-270, mapProviderStatus "failed"): eso es "Pago rechazado".
 */
function aEstado(status, payment) {
  if ((status === "PENDING_PAYMENT" || status === "CANCELLED") && payment?.status === "REJECTED") return "payment_rejected";
  return String(status || "").toLowerCase();
}

function aPedidoResumen(o) {
  return {
    id: o.id,
    number: o.orderNumber,
    publicToken: o.id,
    status: aEstado(o.status, o.payment),
    total: num(o.total),
    currency: o.currency,
    expiresAt: o.expiresAt,
    updatedAt: o.updatedAt,
    payment: o.payment ? { ...o.payment, status: String(o.payment.status || "").toLowerCase() } : null,
    /* El estado público no trae artículos ni comprador. */
    items: null,
    buyer: null,
    resumen: true,
  };
}

function aPedidoAdmin(o) {
  return {
    id: o.id,
    number: o.orderNumber,
    publicToken: o.id,
    status: aEstado(o.status, o.payment),
    createdAt: o.createdAt,
    paidAt: o.payment?.approvedAt || null,
    expiresAt: o.expiresAt,
    buyer: {
      firstName: o.customerFirstName,
      lastName: o.customerLastName,
      email: o.customerEmail,
      phone: o.customerPhone,
      dni: null,
    },
    items: (o.items || []).map((i) => ({
      productId: i.productId,
      variantId: i.productId,
      productName: i.nameSnapshot,
      variantName: null,
      sku: i.skuSnapshot,
      fulfillment: "physical",
      unitPrice: num(i.unitPrice),
      quantity: i.quantity,
      total: num(i.lineTotal),
      components: null,
    })),
    shipping: null,
    subtotal: num(o.subtotal),
    discountTotal: num(o.discountTotal),
    shippingCost: num(o.shippingTotal),
    total: num(o.total),
    currency: o.currency,
    payment: o.payment
      ? {
          status: String(o.payment.status || "").toLowerCase(),
          providerStatus: o.payment.providerStatus,
          providerStatusDetail: o.payment.providerStatusDetail,
          amount: num(o.payment.amount),
          paidAmount: num(o.payment.paidAmount),
          refunds: (o.payment.refunds || []).map((r) => ({ ...r, amount: num(r.amount) })),
        }
      : null,
    history: [],
  };
}

export const ordersService = {
  /**
   * POST /public/checkout. Cada intento lleva su Idempotency-Key: si se corta la conexión,
   * reintentar con la misma clave no crea dos pedidos.
   */
  create: async (body) => {
    const clave = body.idempotencyKey || nuevaClave();
    const res = await llamar(
      "/public/checkout",
      json(
        "POST",
        {
          items: body.items.map((i) => ({ productId: i.variantId, quantity: i.quantity })),
          customer: {
            email: body.buyer.email.trim(),
            firstName: body.buyer.firstName.trim(),
            lastName: body.buyer.lastName.trim(),
            phone: body.buyer.phone.trim(),
          },
        },
        { "Idempotency-Key": clave },
      ),
    );
    return {
      orderId: res.orderId,
      number: res.orderNumber,
      publicToken: res.orderId,
      total: null,
      checkoutUrl: res.checkoutUrl,
      expiresAt: res.expiresAt,
    };
  },
  get: async (orderId) => aPedidoResumen(await llamar(`/public/orders/${encodeURIComponent(orderId)}/status`)),
  requestWithdrawal: () => noDisponible("El botón de arrepentimiento"),
};

/* ---------- Admin ---------- */

const MOTIVOS = {
  INITIAL_STOCK: "Stock inicial",
  RESTOCK: "Reposición",
  RESERVATION: "Reserva por compra",
  RELEASE: "Reserva liberada",
  MANUAL_ADJUSTMENT: "Ajuste manual",
  RETURN: "Devolución",
};

/* Los movimientos automáticos (reserva, liberación, stock inicial, devolución) traen un texto en
   inglés del backend: se muestra el tipo en castellano. En los cargados a mano va el motivo escrito. */
const AUTOMATICOS = ["INITIAL_STOCK", "RESERVATION", "RELEASE", "RETURN"];
function motivoDeMovimiento(m) {
  if (AUTOMATICOS.includes(m.type) || !m.reason) return MOTIVOS[m.type] || m.reason || m.type;
  return m.reason;
}

export const adminShopService = {
  listProducts: async () => (await llamar("/admin/products")).map(aProducto),
  /** Body del backend: { bookId, sku, price, initialStock, isActive, weightGrams, heightCm, widthCm, lengthCm }. */
  createProduct: async (body) =>
    aProducto(await llamar("/admin/products", json("POST", { ...body, price: precio(body.price) }))),
  updateProduct: async (id, body) =>
    aProducto(
      await llamar(`/admin/products/${id}`, json("PATCH", body.price != null ? { ...body, price: precio(body.price) } : body)),
    ),
  /** No se borran: se desactivan (dejan de venderse y los pedidos viejos los siguen usando). */
  archiveProduct: async (id) => {
    await llamar(`/admin/products/${id}`, json("PATCH", { isActive: false }));
    return null;
  },
  adjustStock: async (variantId, { delta, reason }) =>
    aProducto(
      await llamar(
        `/admin/products/${variantId}/inventory-adjustments`,
        json("POST", { quantityDelta: Number(delta), reason: String(reason || "").trim() || "Ajuste manual" }),
      ),
    ),
  stockMovements: async ({ productId } = {}) => {
    const rows = await llamar(`/admin/products/${productId}/inventory-movements?page=1&pageSize=100`);
    return (Array.isArray(rows) ? rows : rows?.data || []).map((m) => ({
      id: m.id,
      variantId: m.productId,
      delta: m.quantityDelta,
      reason: motivoDeMovimiento(m),
      orderNumber: String(m.reason || "").match(/FR-\d{4}-[A-Z0-9]+/)?.[0] || null,
      stockAfter: m.stockAfter,
      at: m.createdAt,
      admin: m.admin?.email || null,
    }));
  },
  listCategories: async () => [],
  createCategory: () => noDisponible("Las categorías"),
  getSettings: () => noDisponible("La configuración de la tienda"),
  updateSettings: () => noDisponible("La configuración de la tienda"),
};

const FILTRO_ESTADO = {
  pending_payment: "PENDING_PAYMENT",
  paid: "PAID",
  preparing: "PREPARING",
  shipped: "SHIPPED",
  delivered: "DELIVERED",
  cancelled: "CANCELLED",
  expired: "EXPIRED",
  refunded: "REFUNDED",
};

export const adminOrdersService = {
  /** Paginado en el servidor: página pedida + total (antes se cortaba en los primeros 100). */
  list: async ({ status, q, page = 1, pageSize = 20 } = {}) => {
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    /* "Pago rechazado" no es un estado del pedido: se filtra por el estado del pago. */
    if (status === "payment_rejected") params.set("paymentStatus", "REJECTED");
    else if (status && FILTRO_ESTADO[status]) params.set("status", FILTRO_ESTADO[status]);
    const busqueda = String(q || "").trim();
    if (busqueda) params.set(busqueda.includes("@") ? "customerEmail" : "orderNumber", busqueda);
    const res = await llamar(`/admin/orders?${params}`, { raw: true });
    const rows = Array.isArray(res) ? res : res?.data || [];
    return { items: rows.map(aPedidoAdmin), total: res?.pagination?.total ?? rows.length };
  },
  /** Cantidad de pedidos por estado, para las tarjetas de arriba (una consulta de 1 fila por estado). */
  counts: async (estados) => {
    const pares = await Promise.all(
      estados.map(async (st) => {
        const params = new URLSearchParams({ page: "1", pageSize: "1" });
        if (FILTRO_ESTADO[st]) params.set("status", FILTRO_ESTADO[st]);
        const res = await llamar(`/admin/orders?${params}`, { raw: true }).catch(() => null);
        return [st, res?.pagination?.total ?? null];
      }),
    );
    return Object.fromEntries(pares);
  },
  get: async (id) => aPedidoAdmin(await llamar(`/admin/orders/${id}`)),
  /** Solo pedidos esperando el pago: libera el stock reservado. */
  cancel: (id) =>
    conClaveDeIntencion(`cancelar:${id}`, async (clave) =>
      aPedidoAdmin(await llamar(`/admin/orders/${id}/cancel`, json("POST", {}, { "Idempotency-Key": clave }))),
    ),
  /** Reintegro total (sin monto) o parcial. Puede quedar en proceso hasta que Mercado Pago confirme. */
  refund: (id, { amount, reason } = {}) =>
    conClaveDeIntencion(`reintegro:${id}:${amount ? precio(amount) : "total"}`, (clave) =>
      llamar(
        `/admin/orders/${id}/refunds`,
        json(
          "POST",
          { ...(amount ? { amount: precio(amount) } : {}), ...(reason ? { reason } : {}) },
          { "Idempotency-Key": clave },
        ),
      ),
    ),
  updateStatus: () => noDisponible("El cambio de estado de pedidos"),
  createShipment: () => noDisponible("La generación de envíos"),
  labelUrl: () => noDisponible("La etiqueta de envío"),
  listWithdrawals: async () => [],
};

/* Solo existen en la simulación */
export const paymentSimulator = null;
export const mockControls = null;
