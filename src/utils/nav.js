import { CONFERENCIAS_CAPS } from "../services";

export const NAV_PRINCIPAL = [
  {
    to: "/mapa",
    label: "Mapa y calendario",
    kicker: "95 fiestas",
    resumen: "Mapa interactivo de Argentina y el calendario mes a mes del libro.",
  },
  {
    to: "/galeria",
    label: "Galería",
    kicker: "Fotos del libro",
    resumen: "Álbumes por fiesta: las fotografías de las celebraciones, para consulta.",
  },
  {
    to: "/francisco",
    label: "Papa Francisco",
    kicker: "Homenaje",
    resumen: "Línea de tiempo de Bergoglio en Argentina y de los 12 años de papado.",
  },
  {
    to: "/leon-xiv",
    label: "Papa León XIV",
    kicker: "Sucesor de Francisco",
    resumen: "Línea de tiempo de Robert Prevost, de Chicago y el Perú a la sede de Pedro.",
  },
  {
    to: "/santos",
    label: "Santos y beatos",
    kicker: "Capítulo 6",
    resumen: "Ilustración de Alfredo Sabat y el mapa de santos argentinos.",
  },
  {
    to: "/autor",
    label: "Autor y editores",
    kicker: "Fel, Travnik, Tarchini",
    resumen: "Biografías de Federico Lanati y de quienes editaron el libro.",
  },
  {
    to: "/tienda",
    label: "Tienda",
    kicker: "El libro",
    resumen: "Comprá el libro con envío a todo el país por Andreani.",
  },
  {
    to: "/comunidad",
    label: "Comunidad",
    kicker: "Peregrinos",
    resumen: "Fotos y relatos de quienes vivieron las fiestas populares en todo el país.",
  },
];

const NAV_LIBRO_TODO = [
  {
    to: "/novedades",
    label: "Novedades",
    kicker: "Presentaciones",
    resumen: "Presentaciones, muestras y notas de prensa del libro.",
  },
  {
    to: "/conferencias",
    label: "Conferencias",
    kicker: "Recorridos",
    resumen: "Charlas, visitas a fiestas, muestras y entrevistas del autor por todo el país.",
  },
  {
    to: "/escritores",
    label: "Escritores",
    kicker: "Colaboraciones",
    resumen: "Quienes escribieron los textos del libro, con su cargo.",
  },
  {
    to: "/tres-argentinos",
    label: "Tres argentinos",
    kicker: "Folleto",
    resumen: "Maradona, Francisco y Messi, como en el folleto del libro.",
  },
  {
    to: "/video",
    label: "Video",
    kicker: "YouTube",
    resumen: "Resumen de las fiestas en el canal del autor.",
  },
  {
    to: "/creditos",
    label: "Créditos",
    kicker: "El equipo",
    resumen: "Créditos, agradecimientos y ficha catalográfica.",
  },
];

/** Conferencias se esconde mientras el backend no la tenga (CONFERENCIAS_CAPS.disponible). */
export const NAV_LIBRO = NAV_LIBRO_TODO.filter((l) => l.to !== "/conferencias" || CONFERENCIAS_CAPS.disponible);

export const NAV_TODAS = [...NAV_PRINCIPAL, ...NAV_LIBRO];
