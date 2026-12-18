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
  /** Envío: cotización de Andreani a domicilio (vía Envia) antes de pagar. */
  envio: true,
  /**
   * El backend cotiza con el domicilio completo (no solo el código postal) y solo a domicilio:
   * no hay retiro en sucursal. La simulación cotiza por código postal y ofrece sucursales.
   */
  cotizaConDomicilio: true,
  dni: false,
  /** Página del pedido con artículos (hoy solo hay un resumen del estado). */
  detallePedidoPublico: false,
  cambioDeEstado: false,
  /** Etiqueta de Andreani desde el panel (vía Envia), seguimiento por email y "marcar enviado". */
  enviosAndreani: true,
  /** POST /admin/orders/:id/shipment/notification: reintentar el email con el seguimiento. */
  reenviarSeguimiento: true,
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
  SHIPPING_QUOTE_INVALID: "La cotización del envío venció o cambió. Calculá el envío de nuevo.",
  SHIPPING_QUOTE_REQUIRED: "Calculá el envío antes de pagar.",
  CHECKOUT_SHIPPING_MISMATCH: "El envío cambió desde el intento anterior. Calculá el envío de nuevo.",
  SHIPPING_RATE_UNAVAILABLE: "No pudimos calcular el envío en este momento. Probá de nuevo en un rato.",
  SHIPPING_NOT_CONFIGURED: "Los envíos todavía no están habilitados. Probá más tarde.",
  SHIPPING_DESTINATION_NUMBER_REQUIRED: "Falta la altura de la calle.",
  SHIPPING_ORIGIN_NUMBER_REQUIRED: "Falta la altura en la dirección del remitente (SHIPPING_ORIGIN del backend).",
  ORDER_SHIPPING_DETAILS_MISSING: "Este pedido no tiene una cotización de envío: hay que coordinar la entrega a mano.",
  ORDER_NOT_READY_TO_SHIP: "El pedido todavía no está listo para enviar (tiene que estar pago y sin reintegros en curso).",
  SHIPMENT_REVIEW_REQUIRED:
    "Envia no confirmó si creó la etiqueta. Revisá el pedido en el panel de Envia antes de intentar de nuevo, para no pagar dos etiquetas.",
  SHIPMENT_REJECTED: "Envia rechazó el envío. Revisá el domicilio del pedido.",
  SHIPMENT_EMAIL_UNAVAILABLE: "La etiqueta está lista, pero no pudimos mandar el email con el seguimiento. Probá reenviarlo en un rato.",
  SHIPMENT_NOT_CREATED: "Primero hay que generar la etiqueta.",
  SHIPMENT_LABEL_NOT_FOUND: "Todavía no hay etiqueta para este pedido.",
  ORDER_NOT_READY_TO_DISPATCH: "Para marcarlo como enviado, primero generá la etiqueta.",
  ORDER_REFUNDED: "El pedido fue reintegrado.",
};

/** Códigos del backend que obligan a volver al paso Envío y cotizar de nuevo. */
const RECOTIZAR = ["SHIPPING_QUOTE_INVALID", "SHIPPING_QUOTE_REQUIRED", "CHECKOUT_SHIPPING_MISMATCH"];

const SIN_STOCK = ["INSUFFICIENT_STOCK", "PRODUCT_NOT_ACTIVE", "PRODUCT_NOT_FOUND"];

async function llamar(path, options) {
  try {
    return await api(path, options);
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    const code =
      SIN_STOCK.includes(err.code) && path === "/public/checkout"
        ? "OUT_OF_STOCK"
        : RECOTIZAR.includes(err.code)
          ? "SHIPPING_UNAVAILABLE"
          : err.code;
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

/** Letra de cada provincia (ISO 3166-2:AR), como la pide el backend en `state`. */
const LETRA_PROVINCIA = {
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

const PROVINCIA_DE_LETRA = Object.fromEntries(Object.entries(LETRA_PROVINCIA).map(([nombre, letra]) => [letra, nombre]));

/** Envío del pedido en el panel: domicilio cotizado (shippingDetails) + etiqueta y seguimiento (shipment). */
function aEnvioAdmin(o) {
  const d = o.shippingDetails;
  if (!d?.destination) return null;
  const sh = o.shipment || null;
  return {
    type: "home",
    optionName: d.serviceName || [d.carrier === "andreani" ? "Andreani" : d.carrier, d.service].filter(Boolean).join(" · "),
    postalCode: d.destination.postalCode,
    address: {
      street: d.destination.street,
      number: d.destination.number || "",
      apartment: "",
      city: d.destination.city,
      province: PROVINCIA_DE_LETRA[d.destination.state] || d.destination.state,
    },
    /** CREATING | CREATED | FAILED | REVIEW_REQUIRED, o null si nunca se intentó. */
    shipmentStatus: sh?.status || null,
    trackingNumber: sh?.status === "CREATED" ? sh.trackingNumber : null,
    trackingUrl: sh?.trackingUrl || null,
    labelAvailable: Boolean(sh?.labelUrl),
    labelUrl: sh?.labelUrl || null,
    trackingEmailSentAt: sh?.trackingEmailSentAt || null,
  };
}

export const shippingService = {
  /**
   * POST /public/checkout/shipping-quotes. Cada opción es una cotización guardada (`quoteId`) que
   * vence a los 15 minutos; al pagar se manda la elegida. Una lista vacía: no hay envío a ese domicilio.
   */
  quote: async ({ items, buyer, postalCode, address }) => {
    const letra = LETRA_PROVINCIA[address?.province];
    if (!letra) {
      return Promise.reject(new ApiError({ code: "INVALID_REQUEST", message: "Elegí la provincia." }, 400));
    }
    /* El backend todavía no tiene campo para piso/depto: va junto a la calle para que llegue a la etiqueta. */
    const calle = [address.street.trim(), address.apartment?.trim() ? `(${address.apartment.trim()})` : ""].filter(Boolean).join(" ");
    const res = await llamar(
      "/public/checkout/shipping-quotes",
      json("POST", {
        items: items.map((i) => ({ productId: i.variantId, quantity: i.quantity })),
        customer: {
          email: buyer.email.trim(),
          firstName: buyer.firstName.trim(),
          lastName: buyer.lastName.trim(),
          phone: buyer.phone.trim(),
        },
        destination: {
          street: calle,
          number: String(address.number).trim(),
          city: address.city.trim(),
          state: letra,
          postalCode: postalCode.trim().toUpperCase(),
        },
      }),
    );
    const lista = Array.isArray(res) ? res : [];
    if (!lista.length) {
      return Promise.reject(
        new ApiError({ code: "SHIPPING_UNAVAILABLE", message: "No hay envío a domicilio para esa dirección." }, 422),
      );
    }
    return {
      subtotal: num(lista[0].subtotal),
      freeShippingThreshold: null,
      options: lista.map((q) => ({
        id: q.quoteId,
        type: "home",
        name: q.serviceName || "Envío a domicilio",
        carrier: q.carrier === "andreani" ? "Andreani" : q.carrier,
        price: num(q.amount),
        total: num(q.total),
        etaTexto: q.deliveryEstimate || null,
        expiresAt: q.expiresAt,
      })),
    };
  },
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
    shipping: aEnvioAdmin(o),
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
          ...(body.shipping?.optionId ? { shippingQuoteId: body.shipping.optionId } : {}),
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
  /** Compra la etiqueta de Andreani en Envia. Si ya existe, el backend devuelve la guardada (no cobra dos veces). */
  createShipment: async (id) => {
    await llamar(`/admin/orders/${id}/shipment`, json("POST", {}));
    return aPedidoAdmin(await llamar(`/admin/orders/${id}`));
  },
  labelUrl: async (id) => {
    const o = await llamar(`/admin/orders/${id}`);
    if (!o.shipment?.labelUrl) throw new ApiError({ code: "SHIPMENT_LABEL_NOT_FOUND", message: MENSAJES.SHIPMENT_LABEL_NOT_FOUND }, 404);
    return o.shipment.labelUrl;
  },
  resendTracking: async (id) => {
    await llamar(`/admin/orders/${id}/shipment/notification`, json("POST", {}));
    return aPedidoAdmin(await llamar(`/admin/orders/${id}`));
  },
  /** Después de entregar el paquete en Andreani: el pedido pasa a "Enviado". */
  dispatch: async (id) => aPedidoAdmin(await llamar(`/admin/orders/${id}/dispatch`, json("POST", {}))),
  listWithdrawals: async () => [],
};

/* Solo existen en la simulación */
export const paymentSimulator = null;
export const mockControls = null;
