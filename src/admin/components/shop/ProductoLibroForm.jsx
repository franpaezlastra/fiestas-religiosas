import { AdminAlert, AdminCheckbox, AdminField, AdminInput, AdminSection, AdminSelect } from "../AdminForm";
import { ANDREANI_MAX_KG, formatPrecio, volumenCm3 } from "../../../utils/tienda";

/*
 * Formulario de producto para el backend real (hoy): un producto es un libro del catálogo
 * con SKU, precio, stock y paquete. El nombre, la descripción y la tapa salen del libro
 * (Admin → Libros). Body: { bookId, sku, price, initialStock, isActive, weightGrams,
 * heightCm, widthCm, lengthCm }.
 * Cuando el backend tenga opciones, combos y categorías, se vuelve a usar ProductoForm.
 */

export const tituloLibro = (book) =>
  book?.translations?.find((t) => t.locale === "es")?.title || book?.translations?.[0]?.title || book?.isbn || "Sin título";

export const vacioLibro = () => ({
  bookId: "",
  sku: "",
  price: "",
  initialStock: "0",
  isActive: false,
  weightGrams: "",
  lengthCm: "",
  widthCm: "",
  heightCm: "",
});

export function aFormularioLibro(p) {
  const v = p.variants[0];
  return {
    bookId: p.bookId || "",
    sku: v.sku || "",
    price: v.price != null ? String(v.price) : "",
    initialStock: "0",
    isActive: Boolean(p.isActive),
    weightGrams: v.weightGrams != null ? String(v.weightGrams) : "",
    lengthCm: v.dimensions?.lengthCm != null ? String(v.dimensions.lengthCm) : "",
    widthCm: v.dimensions?.widthCm != null ? String(v.dimensions.widthCm) : "",
    heightCm: v.dimensions?.heightCm != null ? String(v.dimensions.heightCm) : "",
  };
}

/** Valida como el backend (y un poco más claro). Devuelve { campo: mensaje }. */
export function validarLibro(f, isNew) {
  const e = {};
  if (isNew && !f.bookId) e.bookId = "Elegí el libro que vas a vender.";
  if (!f.sku.trim()) e.sku = "Escribí un SKU (tu código interno).";
  if (!(Number(f.price) > 0)) e.price = "El precio tiene que ser mayor a 0.";
  else if (!/^\d+(\.\d{1,2})?$/.test(String(f.price).trim())) e.price = "Hasta 2 decimales, sin puntos de miles (ej. 45000 o 45000.50).";
  if (isNew && !(Number(f.initialStock) >= 0 && Number.isInteger(Number(f.initialStock)))) e.initialStock = "Un número entero.";
  if (!(Number.isInteger(Number(f.weightGrams)) && Number(f.weightGrams) > 0)) e.weightGrams = "Peso en gramos, mayor a 0.";
  else if (Number(f.weightGrams) > ANDREANI_MAX_KG * 1000) e.weightGrams = `Andreani lleva hasta ${ANDREANI_MAX_KG} kg por paquete.`;
  for (const k of ["lengthCm", "widthCm", "heightCm"]) if (!(Number(f[k]) > 0)) e[k] = "Mayor a 0.";
  return e;
}

export function aBodyLibro(f, isNew) {
  const body = {
    sku: f.sku.trim(),
    price: Number(f.price),
    isActive: f.isActive,
    weightGrams: Number(f.weightGrams),
    heightCm: String(Number(f.heightCm)),
    widthCm: String(Number(f.widthCm)),
    lengthCm: String(Number(f.lengthCm)),
  };
  return isNew ? { bookId: f.bookId, initialStock: Number(f.initialStock) || 0, currency: "ARS", ...body } : body;
}

export function ProductoLibroForm({ form, onChange, isNew, books, productos, errores = {}, error }) {
  const set = (key, value) => onChange((f) => ({ ...f, [key]: value }));
  const ocupados = new Set(productos.map((p) => p.bookId).filter(Boolean));
  const libro = books.find((b) => b.id === form.bookId);
  const vol = volumenCm3({ lengthCm: Number(form.lengthCm), widthCm: Number(form.widthCm), heightCm: Number(form.heightCm) });

  return (
    <>
      {error ? <AdminAlert type="error">{error}</AdminAlert> : null}

      <AdminSection
        title="1. Qué libro vendés"
        description="El nombre, la descripción y la tapa que se ven en la tienda salen del libro (Admin → Libros). Cada libro se vende como un solo producto."
      >
        <AdminField label="Libro" required span={2} hint={errores.bookId || (isNew ? null : "El libro no se cambia: si te equivocaste, desactivá este producto y creá otro.")}>
          <AdminSelect value={form.bookId} onChange={(e) => set("bookId", e.target.value)} disabled={!isNew} aria-invalid={errores.bookId ? "true" : undefined}>
            <option value="">Elegí un libro…</option>
            {books.map((b) => (
              <option key={b.id} value={b.id} disabled={isNew && ocupados.has(b.id)}>
                {tituloLibro(b)}
                {isNew && ocupados.has(b.id) ? " (ya está en la tienda)" : ""}
              </option>
            ))}
          </AdminSelect>
        </AdminField>
        {libro && !libro.images?.length && isNew ? (
          <div className="sm:col-span-2">
            <AdminAlert>Este libro no tiene tapa cargada: en la tienda se va a ver sin foto. Cargala en Admin → Libros.</AdminAlert>
          </div>
        ) : null}
      </AdminSection>

      <AdminSection title="2. Precio y stock">
        <AdminField label="Precio ($)" required hint={errores.price || (Number(form.price) > 0 ? formatPrecio(form.price) : "Sin puntos de miles.")}>
          <AdminInput inputMode="decimal" value={form.price} onChange={(e) => set("price", e.target.value)} aria-invalid={errores.price ? "true" : undefined} />
        </AdminField>
        <AdminField label="SKU" required hint={errores.sku || "Tu código interno, único."}>
          <AdminInput value={form.sku} onChange={(e) => set("sku", e.target.value)} aria-invalid={errores.sku ? "true" : undefined} />
        </AdminField>
        {isNew ? (
          <AdminField label="Stock inicial" hint={errores.initialStock || "Después se ajusta con el botón Stock (queda en el historial)."}>
            <AdminInput type="number" min="0" value={form.initialStock} onChange={(e) => set("initialStock", e.target.value)} />
          </AdminField>
        ) : null}
        <div className="sm:col-span-2">
          <AdminCheckbox
            label="A la venta"
            hint="Apagado, no se ve en la tienda. Prendelo cuando esté todo listo."
            checked={form.isActive}
            onChange={(e) => set("isActive", e.target.checked)}
          />
        </div>
      </AdminSection>

      <AdminSection title="3. Paquete" description="El libro listo para despachar. Andreani usa el peso y las medidas para cotizar y para la etiqueta.">
        <AdminField label="Peso (g)" required hint={errores.weightGrams}>
          <AdminInput type="number" min="1" value={form.weightGrams} onChange={(e) => set("weightGrams", e.target.value)} />
        </AdminField>
        <AdminField label="Largo (cm)" required hint={errores.lengthCm}>
          <AdminInput type="number" min="0.1" step="0.1" value={form.lengthCm} onChange={(e) => set("lengthCm", e.target.value)} />
        </AdminField>
        <AdminField label="Ancho (cm)" required hint={errores.widthCm}>
          <AdminInput type="number" min="0.1" step="0.1" value={form.widthCm} onChange={(e) => set("widthCm", e.target.value)} />
        </AdminField>
        <AdminField label="Alto (cm)" required hint={errores.heightCm || (vol ? `${vol.toLocaleString("es-AR")} cm³` : null)}>
          <AdminInput type="number" min="0.1" step="0.1" value={form.heightCm} onChange={(e) => set("heightCm", e.target.value)} />
        </AdminField>
      </AdminSection>
    </>
  );
}
