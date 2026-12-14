import { FIESTAS_REF } from "../../utils/comunidad";

/**
 * "Base de datos" de Conferencias simuladas (solo con VITE_CONFERENCIAS_MOCKS=true).
 * Los datos se arman recién al usarse (funciones), así no entran al build de producción.
 */
const DB_KEY = "fr-mock-conferencias-v1";
const IMG_PREFIX = "fr-mock-conferencias-img-";

function haceDias(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function imagenes(id, fotos) {
  return fotos.map(([url, alt], i) => ({ id: `${id}-img-${i}`, url, width: 1600, height: 1067, alt, displayOrder: i }));
}

const fiesta = (numero) => FIESTAS_REF.find((f) => f.id === `local-${numero}`)?.slug || null;

const seedConferencias = () => {
  const lista = [
    {
      id: "conf-unt",
      type: "EDUCATION",
      title: "Charla en la Universidad Nacional de Tucumán (ejemplo)",
      summary:
        "Federico Lanati habló con estudiantes de Artes y Ciencias Sociales sobre cómo se fotografía una fiesta popular sin invadirla.",
      body:
        "Publicación de ejemplo para la demostración.\n\nLa charla empezó con una pregunta simple: ¿cómo se entra a una fiesta que no es propia? A partir de ahí, Federico recorrió con fotografías del libro los años de viaje, los permisos, las esperas y las amistades que dejó cada celebración.\n\nAl final, los estudiantes compartieron fotos de las fiestas de sus pueblos. Algunas ya están en la Comunidad.",
      quote: "Una fiesta no se fotografía desde afuera: primero hay que quedarse.",
      date: haceDias(9),
      endDate: null,
      place: "Facultad de Artes",
      organizer: "Universidad Nacional de Tucumán",
      city: "San Miguel de Tucumán",
      provinceSlug: "tucuman",
      audience: 120,
      videoUrl: null,
      links: [{ label: "Programa de la jornada", url: "https://example.com/programa" }],
      fiestaSlugs: [fiesta(55), fiesta(13)].filter(Boolean),
      photoCredit: "Prensa UNT (ejemplo)",
      featured: true,
      images: imagenes("conf-unt", [
        ["/images/galeria/p144.jpg", "Fotografía de la cabalgata del Cura Brochero proyectada en la charla"],
        ["/images/galeria/p056.jpg", "Fotografía de la fiesta del Señor y la Virgen del Milagro"],
        ["/images/galeria/p110.jpg", "Fotografía del libro proyectada en el aula"],
      ]),
      status: "PUBLISHED",
    },
    {
      id: "conf-tilcara",
      type: "FESTIVAL",
      title: "De vuelta en las Ermitas de Tilcara (ejemplo)",
      summary: "Volvió a Tilcara para la Semana Santa y recorrió las ermitas con las familias que las arman cada año.",
      body:
        "Publicación de ejemplo para la demostración.\n\nCinco años después de las fotos del libro, Federico volvió a subir con los peregrinos. Las ermitas de flores siguen armándose con la misma paciencia.",
      quote: null,
      date: haceDias(25),
      endDate: haceDias(22),
      place: null,
      organizer: null,
      city: "Tilcara",
      provinceSlug: "jujuy",
      audience: null,
      videoUrl: "https://www.youtube.com/watch?v=ysz5S6PUM-U",
      links: [],
      fiestaSlugs: [fiesta(25)].filter(Boolean),
      photoCredit: "Federico Lanati",
      featured: false,
      images: imagenes("conf-tilcara", [
        ["/images/galeria/p088.jpg", "Peregrinos subiendo hacia las ermitas"],
        ["/images/galeria/p100.jpg", "Detalle de una ermita de flores"],
      ]),
      status: "PUBLISHED",
    },
    {
      id: "conf-congreso",
      type: "CONFERENCE",
      title: "Conferencia en el Congreso de Patrimonio Inmaterial (ejemplo)",
      summary: "Presentó el libro como registro de las fiestas populares en una mesa sobre patrimonio cultural inmaterial.",
      body:
        "Publicación de ejemplo para la demostración.\n\nLa mesa reunió a investigadores y gestores culturales. Se habló de cómo documentar sin congelar: las fiestas cambian y eso también es patrimonio.",
      quote: "Las fiestas cambian, y que cambien también es parte del patrimonio.",
      date: haceDias(48),
      endDate: null,
      place: "Centro Cultural Kirchner",
      organizer: "Congreso Nacional de Patrimonio (ejemplo)",
      city: "Ciudad Autónoma de Buenos Aires",
      provinceSlug: "caba",
      audience: 300,
      videoUrl: null,
      links: [
        { label: "Grabación de la mesa", url: "https://example.com/grabacion" },
        { label: "Presentación (PDF)", url: "https://example.com/presentacion.pdf" },
      ],
      fiestaSlugs: [],
      photoCredit: null,
      featured: false,
      images: imagenes("conf-congreso", [["/images/slider-02-portada.webp", "Tapa del libro Peregrinos en la pantalla del auditorio"]]),
      status: "PUBLISHED",
    },
    {
      id: "conf-radio",
      type: "INTERVIEW",
      title: "Entrevista en la radio de Salta (ejemplo)",
      summary: "Una charla al aire sobre la fiesta del Milagro y lo que significa para los salteños.",
      body: "Publicación de ejemplo para la demostración.",
      quote: null,
      date: haceDias(70),
      endDate: null,
      place: "Radio Nacional Salta",
      organizer: null,
      city: "Salta",
      provinceSlug: "salta",
      audience: null,
      videoUrl: null,
      links: [{ label: "Escuchar la entrevista", url: "https://example.com/audio" }],
      fiestaSlugs: [fiesta(55)].filter(Boolean),
      photoCredit: null,
      featured: false,
      images: [],
      status: "PUBLISHED",
    },
    {
      id: "conf-borrador",
      type: "WORKSHOP",
      title: "Taller de fotografía documental (borrador de ejemplo)",
      summary: "Este borrador no se ve en el sitio hasta que se publique desde el admin.",
      body: "",
      quote: null,
      date: haceDias(3),
      endDate: null,
      place: null,
      organizer: null,
      city: "Córdoba",
      provinceSlug: "cordoba",
      audience: null,
      videoUrl: null,
      links: [],
      fiestaSlugs: [],
      photoCredit: null,
      featured: false,
      images: [],
      status: "DRAFT",
    },
  ];
  const ahora = new Date().toISOString();
  return lista.map((c) => ({
    ...c,
    slug: c.id.replace("conf-", "") + "-ejemplo",
    coverImageId: c.images[0]?.id || null,
    createdAt: ahora,
    updatedAt: ahora,
    publishedAt: c.status === "PUBLISHED" ? ahora : null,
  }));
};

function seed() {
  return { conferencias: seedConferencias(), seq: 100 };
}

export function loadDb() {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    /* localStorage bloqueado: arranca de cero */
  }
  return seed();
}

export function saveDb(db) {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  } catch {
    /* ignore */
  }
}

export function resetDb() {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(IMG_PREFIX))
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    /* ignore */
  }
  saveDb(seed());
}

export function saveImage(id, dataUrl) {
  try {
    localStorage.setItem(IMG_PREFIX + id, dataUrl);
    return true;
  } catch {
    return false;
  }
}

export function removeImage(id) {
  try {
    localStorage.removeItem(IMG_PREFIX + id);
  } catch {
    /* ignore */
  }
}

/** "mock-img:<id>" → data URL guardada; las rutas normales quedan igual. */
export function resolveUrl(url) {
  if (typeof url === "string" && url.startsWith("mock-img:")) {
    try {
      return localStorage.getItem(IMG_PREFIX + url.slice(9)) || "";
    } catch {
      return "";
    }
  }
  return url;
}
