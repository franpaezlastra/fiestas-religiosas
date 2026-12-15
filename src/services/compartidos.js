import { api } from "./apiClient";

/**
 * GET públicos que piden a la vez Redux (fiestas, santos, provincias) y el catálogo de la
 * Comunidad (communityApi.js, para traducir slugs ↔ ids): con la misma URL sale un solo pedido.
 * Se guarda la promesa 5 minutos, como la caché de Redux (redux/stale.js); si falla, se olvida.
 */
const TTL_MS = 5 * 60 * 1000;
const enMemoria = new Map();

export function getCompartido(path) {
  const guardado = enMemoria.get(path);
  if (guardado && Date.now() - guardado.at < TTL_MS) return guardado.promesa;
  const promesa = api(path).catch((err) => {
    if (enMemoria.get(path)?.promesa === promesa) enMemoria.delete(path);
    throw err;
  });
  enMemoria.set(path, { promesa, at: Date.now() });
  return promesa;
}
