/**
 * useSlugAutomatico: la dirección web (slug) sigue al nombre mientras nadie la toque.
 *
 * Uso (lo usa AdminSlugField; casi nunca hace falta llamarlo directo):
 *   const slug = useSlugAutomatico({ fuente: form.nombre, valor: form.slug, onChange, esNuevo });
 *   slug.manual            → true si la persona la editó a mano
 *   slug.escribir(texto)   → edición manual (deja de seguir al nombre)
 *   slug.volverAAutomatico() → vuelve a calcularla desde el nombre
 *
 * Al editar algo que ya existe (esNuevo=false) nunca cambia sola: cambiar la dirección
 * rompe los links compartidos.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { normalizarSlugAlEscribir, slugify } from "../utils/slug";

export function useSlugAutomatico({ fuente, valor, onChange, esNuevo }) {
  /* Si al abrir ya hay un slug que no sale del nombre (por ejemplo, un borrador), se respeta. */
  const [manual, setManual] = useState(() => Boolean(valor) && valor !== slugify(fuente));
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!esNuevo || manual) return;
    const calculado = slugify(fuente);
    if (calculado !== (valor || "")) onChangeRef.current?.(calculado);
  }, [fuente, valor, esNuevo, manual]);

  const escribir = useCallback((texto) => {
    setManual(true);
    onChangeRef.current?.(normalizarSlugAlEscribir(texto));
  }, []);

  const volverAAutomatico = useCallback(() => {
    setManual(false);
    onChangeRef.current?.(slugify(fuente));
  }, [fuente]);

  return { manual, escribir, volverAAutomatico };
}
