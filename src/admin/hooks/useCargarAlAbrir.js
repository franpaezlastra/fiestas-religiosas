import { useEffect, useRef } from "react";

/**
 * Carga los datos que solo usa el formulario (fotos, libros, provincias…) la primera vez que se
 * abre, en vez de al entrar a la sección. Así cada listado pide solo lo suyo.
 */
export function useCargarAlAbrir(abierto, cargar) {
  const cargado = useRef(false);
  const cargarRef = useRef(cargar);
  cargarRef.current = cargar;

  useEffect(() => {
    if (!abierto || cargado.current) return;
    cargado.current = true;
    cargarRef.current();
  }, [abierto]);
}
