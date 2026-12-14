/**
 * "Base de datos" de la simulación de tienda (solo con VITE_USE_MOCKS=true).
 * Vive en localStorage para que el flujo sobreviva a la redirección del pago
 * y para que los cambios del admin se vean en la tienda pública.
 */
/*
 * v3: opciones y combinaciones (Tapa × Idioma), combos de productos y configuración
 * de Andreani y Mercado Pago. La v2 tenía variantes sueltas sin opciones.
 */
const DB_KEY = "fr-mock-shop-v3";

/**
 * Forma de un producto (la misma que tiene que guardar el backend):
 * - options: [{ name, values: [] }] hasta 3; vacío = producto sin opciones (una sola variante).
 * - variants: una por combinación, con optionValues { [opción]: valor }, precio, precio anterior
 *   (compareAtPrice, tachado), SKU, código de barras (ISBN/EAN, Andreani lo acepta en bultos[].ean),
 *   stock, alerta, peso y medidas (Andreani: kilos, largoCm, anchoCm, altoCm, volumenCm).
 * - bundle (solo type "bundle"): [{ variantId, quantity }]. El combo no tiene stock propio:
 *   se calcula con el de sus componentes y la venta los descuenta a ellos.
 * - mpCategory: items.category_id de Mercado Pago.
 */
function seedProducts() {
  const BOOK_DIMENSIONS = { lengthCm: 30, widthCm: 24, heightCm: 3 };
  return [
    {
      id: "prod-peregrinos",
      slug: "peregrinos-80-fiestas-populares-argentinas",
      name: "Peregrinos. 80 fiestas populares argentinas",
      type: "book",
      fulfillment: "physical",
      categoryId: "cat-libros",
      status: "PUBLISHED",
      mpCategory: "learnings",
      shortDescription: "El libro de Federico Lanati. Edición bilingüe español / inglés.",
      description:
        "Un recorrido fotográfico por 80 fiestas religiosas y populares de la Argentina. Edición bilingüe (español / English), editada por Juan Travnik y Gustavo Tarchini. ISBN 978-631-01-7027-5.",
      images: [
        { url: "/images/slider-02-portada.webp", alt: "Tapa del libro Peregrinos" },
        { url: "/images/tapa-tipografica.jpg", alt: "Tapa tipográfica del libro" },
        { url: "/images/galeria/p020.jpg", alt: "Página interior del libro" },
        { url: "/images/galeria/p050.jpg", alt: "Página interior del libro" },
      ],
      options: [],
      bundle: null,
      variants: [
        {
          id: "var-peregrinos",
          name: "Única",
          optionValues: {},
          sku: "LIB-PER-001",
          barcode: "9786310170275",
          price: 45000,
          compareAtPrice: null,
          stock: 12,
          lowStockThreshold: 5,
          weightGrams: 1800,
          dimensions: BOOK_DIMENSIONS,
          digital: null,
        },
      ],
    },
    {
      id: "prod-fiestas-norte",
      slug: "fiestas-religiosas-del-norte-argentino-y-lujan",
      name: "Fiestas religiosas del norte argentino y Luján (ejemplo)",
      type: "book",
      fulfillment: "physical",
      categoryId: "cat-libros",
      status: "PUBLISHED",
      mpCategory: "learnings",
      shortDescription: "Producto de ejemplo con opciones: tapa e idioma.",
      description:
        "Producto de ejemplo de la simulación. Tiene dos opciones (Tapa e Idioma) que forman cuatro combinaciones, cada una con su precio y stock. Una está sin stock para ver cómo se muestra.",
      images: [{ url: "/images/slider-catamarca.jpg", alt: "Fiesta religiosa en Catamarca" }],
      options: [
        { name: "Tapa", values: ["Blanda", "Dura"] },
        { name: "Idioma", values: ["Español", "Inglés"] },
      ],
      bundle: null,
      variants: [
        ["Blanda", "Español", 30000, 8, 1400, "LIB-FRN-BES"],
        ["Blanda", "Inglés", 30000, 3, 1400, "LIB-FRN-BEN"],
        ["Dura", "Español", 38000, 5, 1700, "LIB-FRN-DES"],
        ["Dura", "Inglés", 38000, 0, 1700, "LIB-FRN-DEN"],
      ].map(([tapa, idioma, price, stock, weightGrams, sku]) => ({
        id: `var-frn-${sku.slice(-3).toLowerCase()}`,
        name: `${tapa} · ${idioma}`,
        optionValues: { Tapa: tapa, Idioma: idioma },
        sku,
        barcode: "",
        price,
        compareAtPrice: null,
        stock,
        lowStockThreshold: 2,
        weightGrams,
        dimensions: BOOK_DIMENSIONS,
        digital: null,
      })),
    },
    {
      id: "prod-combo-regalo",
      slug: "combo-regalo-peregrinos-y-fiestas-del-norte",
      name: "Combo regalo: Peregrinos + Fiestas del norte (ejemplo)",
      type: "bundle",
      fulfillment: "physical",
      categoryId: "cat-combos",
      status: "PUBLISHED",
      mpCategory: "learnings",
      shortDescription: "Los dos libros juntos, con descuento. Combo de ejemplo.",
      description:
        "Combo de ejemplo de la simulación: incluye un Peregrinos y un Fiestas del norte (tapa blanda, español). El stock depende del de cada libro y, al venderse, descuenta de los dos.",
      images: [{ url: "/images/slider-02-portada.webp", alt: "Tapa del libro Peregrinos" }],
      options: [],
      bundle: [
        { variantId: "var-peregrinos", quantity: 1 },
        { variantId: "var-frn-bes", quantity: 1 },
      ],
      variants: [
        {
          id: "var-combo-regalo",
          name: "Única",
          optionValues: {},
          sku: "CMB-REG-001",
          barcode: "",
          price: 68000,
          compareAtPrice: 75000,
          stock: null,
          lowStockThreshold: null,
          weightGrams: 3300,
          dimensions: { lengthCm: 32, widthCm: 26, heightCm: 7 },
          digital: null,
        },
      ],
    },
  ];
}

function seed() {
  return {
    categories: [
      { id: "cat-libros", slug: "libros", name: "Libros", displayOrder: 0 },
      { id: "cat-combos", slug: "combos", name: "Combos", displayOrder: 1 },
    ],
    products: seedProducts(),
    orders: [],
    stockMovements: [],
    withdrawals: [],
    settings: {
      pickupEnabled: false,
      pickupAddress: "Dirección a definir (placeholder)",
      freeShippingThreshold: null,
      /* Embalaje: se suma al peso de cada envío (sobre, caja, plástico burbuja). */
      packagingWeightGrams: 150,
      /* Andreani: remitente y origen de cada orden de envío (datos de ejemplo). */
      sender: {
        name: "Fiestas Religiosas (ejemplo)",
        documentType: "CUIT",
        documentNumber: "",
        email: "",
        phone: "",
        street: "",
        number: "",
        apartment: "",
        city: "",
        province: "Tucumán",
        postalCode: "",
        dispatch: "branch",
      },
      /* Mercado Pago: cómo se arma el checkout. */
      payments: {
        statementDescriptor: "PEREGRINOS",
        maxInstallments: 6,
        excludeCash: false,
        pendingExpirationHours: 48,
      },
    },
    seq: 1000,
  };
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function loadDb() {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    /* localStorage bloqueado: arranca de cero */
  }
  return clone(seed());
}

export function saveDb(db) {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  } catch {
    /* ignore */
  }
}

export function resetDb() {
  const db = clone(seed());
  saveDb(db);
  return db;
}
