/**
 * El backend reemplaza TODAS las traducciones cuando un PATCH trae `translations`.
 * El panel solo edita castellano: si mandara solo "es", borraría el inglés en cada guardado.
 * `conOtrosIdiomas` agrega las traducciones de los otros idiomas tal como estaban.
 *
 *   translations: conOtrosIdiomas([{ locale: "es", … }], detalle.translations, ["name", "slug", "shortDescription"])
 */
export function conOtrosIdiomas(nuevas, originales, campos) {
  const otras = (originales || [])
    .filter((t) => t && t.locale && t.locale !== "es")
    .map((t) => {
      const out = { locale: t.locale };
      for (const c of campos) if (t[c] !== undefined) out[c] = t[c];
      return out;
    });
  return [...nuevas, ...otras];
}
