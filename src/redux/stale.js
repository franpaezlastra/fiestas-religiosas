import { getUltimaEscrituraAdmin } from "../services/apiClient";

/** TTL simple para caché Redux de recursos públicos (sin React Query). */
export const PUBLIC_STALE_MS = 5 * 60 * 1000;

export function isFresh(lastFetchedAt, staleMs = PUBLIC_STALE_MS) {
  return typeof lastFetchedAt === "number" && Date.now() - lastFetchedAt < staleMs;
}

/**
 * ¿Hay que despachar el thunk público?
 * - idle / failed → sí
 * - loading → no (evita doble fetch)
 * - succeeded pero stale → sí
 */
export function shouldFetchPublic(status, lastFetchedAt, staleMs = PUBLIC_STALE_MS) {
  if (status === "loading") return false;
  if (status === "idle" || status === "failed") return true;
  if (status === "succeeded") return !isFresh(lastFetchedAt, staleMs);
  return true;
}

/* ---------- Listados del panel ---------- */

/** Cuánto vale un listado del panel antes de volver a pedirlo al entrar a una sección. */
export const ADMIN_STALE_MS = 60 * 1000;

/**
 * `condition` para los fetchAdmin*: no pide si ya hay uno en curso o si el listado es de hace
 * menos de ADMIN_STALE_MS y no hubo escrituras en /admin desde entonces. `{ force: true }` pide
 * siempre (botón "Actualizar", después de reordenar, etc.).
 * `porcion(state)` devuelve el slice; la marca se guarda en `slice.adminCache`.
 */
export const condicionAdmin = (porcion) => (arg, { getState }) => {
  if (arg?.force) return true;
  const cache = porcion(getState())?.adminCache;
  if (!cache) return true;
  if (cache.cargando) return false;
  return !(isFresh(cache.at, ADMIN_STALE_MS) && cache.at >= getUltimaEscrituraAdmin());
};

/**
 * Lleva `adminCache` del slice para un fetchAdmin*. Va con addMatcher (después de los addCase),
 * así no choca con los reducers que ya tiene el thunk.
 * `at` es cuándo SALIÓ el pedido: si hubo una escritura mientras tanto, el listado ya es viejo.
 */
export function registrarCacheAdmin(builder, thunk) {
  builder
    .addMatcher(thunk.pending.match, (state) => {
      state.adminCache = { ...(state.adminCache || { at: null }), cargando: true, desde: Date.now() };
    })
    .addMatcher(thunk.fulfilled.match, (state) => {
      state.adminCache = { cargando: false, at: state.adminCache?.desde ?? Date.now() };
    })
    .addMatcher(thunk.rejected.match, (state, action) => {
      /* Un pedido que no salió por `condition` no cambia nada. */
      if (action.meta?.condition) return;
      state.adminCache = { cargando: false, at: null };
    });
}
