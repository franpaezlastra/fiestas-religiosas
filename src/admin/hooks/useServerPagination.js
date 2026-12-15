import { useCallback, useEffect, useState } from "react";

const PAGE_SIZE = 20;

/**
 * Paginación y búsqueda contra el servidor (para listados que pueden ser largos:
 * cola de Comunidad, usuarios, pedidos). La pantalla pide `{ page, pageSize, search }`
 * al backend y le pasa el total a `paginacion(total)` para dibujar <AdminPagination>.
 *
 * - `query` es lo que se ve en el buscador; `search` es el valor que se manda, con
 *   debounce, para no hacer una consulta por tecla.
 * - Cambiar la búsqueda o un filtro vuelve a la página 1.
 *
 * Los listados chicos (videos, redes, libros…) siguen con useAdminPagination, en memoria.
 */
export function useServerPagination({ pageSize = PAGE_SIZE, debounceMs = 300 } = {}) {
  const [page, setPage] = useState(1);
  const [query, setQueryState] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const t = window.setTimeout(() => setSearch(query.trim()), debounceMs);
    return () => window.clearTimeout(t);
  }, [query, debounceMs]);

  const setQuery = useCallback((value) => {
    setQueryState(value);
    setPage(1);
  }, []);

  const resetPage = useCallback(() => setPage(1), []);

  /** Props para <AdminPagination> con el total que devolvió el servidor. */
  const paginacion = useCallback(
    (total) => {
      const t = Number(total) || 0;
      const totalPages = Math.max(1, Math.ceil(t / pageSize));
      const actual = Math.min(page, totalPages);
      return {
        page: actual,
        totalPages,
        total: t,
        pageSize,
        from: t === 0 ? 0 : (actual - 1) * pageSize + 1,
        to: Math.min(actual * pageSize, t),
        onPageChange: setPage,
      };
    },
    [page, pageSize],
  );

  return { page, setPage, pageSize, query, setQuery, search, resetPage, paginacion };
}

export { PAGE_SIZE };
