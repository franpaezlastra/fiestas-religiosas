/*
 * Pestañas de Admin › Comunidad. Cada una vive en su archivo:
 * - TabCola.jsx: cola de moderación (paginada en el servidor).
 * - TabDenuncias.jsx: denuncias agrupadas por contenido; el detalle se pide al expandir.
 * - TabUsuarios.jsx: usuarios (búsqueda y paginación en el servidor), suspensión, confianza.
 * - TabPalabras.jsx: palabras bloqueadas (solo en simulación por ahora).
 * - compartido.jsx: piezas comunes (ModalNota, LinkSitio, textos).
 */
export { ModerationQueueTab } from "./TabCola";
export { ReportsTab } from "./TabDenuncias";
export { CommunityUsersTab } from "./TabUsuarios";
export { BlockedWordsTab } from "./TabPalabras";
