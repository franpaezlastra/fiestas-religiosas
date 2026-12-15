import { AdminAlert, AdminCheckbox, AdminField, AdminInput, AdminSection, AdminSelect, MSJ_FALTA } from "../AdminForm";
import { ANDREANI_MAX_KG, formatPrecio, volumenCm3 } from "../../../utils/tienda";
import { limpiarSlug } from "../../utils/slug";
import { numeroAR, parsearNumeroAR } from "../../utils/numeros";

/*
 * Formulario de producto para el backend real (hoy): un producto es un libro del catálogo
 * con SKU, precio, stock y paquete. El nombre, la descripción y la tapa salen del libro
 * (Admin → Libros). Body: { bookId, sku, price, initialStock, isActive, weightGrams,
 * heightCm, widthCm, lengthCm }.
 * Cuando el backend tenga opciones, combos y categorías, se vuelve a usar ProductoForm.
 */

export const tituloLibro = (book) =>
  book?.translations?.find((t) => t.locale === "es")?.title || book?.translations?.[0]?.title || book?.isbn || "Sin título";

/** SKU sugerido a partir del título: "LIBRO-PEREGRINOS-80-FIESTAS…" (el backend lo pasa a mayúsculas igual). */
export function skuDeLibro(book) {
  const base = limpiarSlug(tituloLibro(book)).toUpperCase();
  return `LIBRO-${base}`.slice(0, 100).replace(/-+$/, "");
}

export const ETIQUETAS_PRODUCTO = {
  bookId: "Libro",
  price: "Precio",
  sku: "Código",
  initialStock: "Stock inicial",
  weightGrams: "Peso",
  lengthCm: "Largo",
  widthCm: "Ancho",
  heightCm: "Alto",
};

export const vacioLibro = () => ({
  bookId: "",
  skuManual: false,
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
    skuManual: true,
    sku: v.sku || "",
    price: numeroAR(v.price),
    initialStock: "0",
    isActive: Boolean(p.isActive),
    weightGrams: v.weightGrams != null ? String(v.weightGrams) : "",
    lengthCm: numeroAR(v.dimensions?.lengthCm),
    widthCm: numeroAR(v.dimensions?.widthCm),
    heightCm: numeroAR(v.dimensions?.heightCm),
  };
}

/** Valida como el backend (y un poco más claro). Devuelve { campo: mensaje }. */
export function validarLibro(f, isNew) {
  const e = {};
  if (isNew && !f.bookId) e.bookId = "Elegí el libro que vas a vender.";
  if (!f.sku.trim()) e.sku = MSJ_FALTA;
  else if (f.sku.trim().length > 100) e.sku = "Puede tener hasta 100 caracteres.";
  const precio = parsearNumeroAR(f.price);
  if (precio == null) e.price = MSJ_FALTA;
  else if (Number.isNaN(precio)) e.price = "Escribilo como 15.000 o 15.000,50.";
  else if (!(Number(precio) > 0)) e.price = "Tiene que ser mayor a 0.";
  else if (precio.split(".")[0].length > 10) e.price = "Es demasiado alto.";
  if (isNew && !/^\d+$/.test(String(f.initialStock).trim())) e.initialStock = "Un número entero (0 si todavía no hay).";
  const peso = String(f.weightGrams).trim();
  if (!peso) e.weightGrams = MSJ_FALTA;
  else if (!/^\d+$/.test(peso) || Number(peso) <= 0) e.weightGrams = "En gramos, sin decimales. Ej.: 650";
  else if (Number(peso) > ANDREANI_MAX_KG * 1000) e.weightGrams = `Andreani lleva hasta ${ANDREANI_MAX_KG} kg por paquete.`;
  for (const k of ["lengthCm", "widthCm", "heightCm"]) {
    const m = parsearNumeroAR(f[k]);
    if (m == null) e[k] = MSJ_FALTA;
    else if (Number.isNaN(m) || !(Number(m) > 0)) e[k] = "En centímetros. Ej.: 21 o 21,5";
    else if (m.split(".")[0].length > 6) e[k] = "Es demasiado grande.";
  }
  return e;
}

export function aBodyLibro(f, isNew) {
  const body = {
    sku: f.sku.trim(),
    price: parsearNumeroAR(f.price),
    isActive: f.isActive,
    weightGrams: Number(f.weightGrams),
    heightCm: parsearNumeroAR(f.heightCm),
    widthCm: parsearNumeroAR(f.widthCm),
    lengthCm: parsearNumeroAR(f.lengthCm),
  };
  return isNew ? { bookId: f.bookId, initialStock: Number(f.initialStock) || 0, currency: "ARS", ...body } : body;
}

export function ProductoLibroForm({ form, onChange, isNew, books, productos, errores = {}, error }) {
  const set = (key, value) =>
    onChange((f) => {
      const next = { ...f, [key]: value };
      if (key === "sku") next.skuManual = true;
      /* El código se arma solo con el título del libro, hasta que alguien lo escriba a mano */
      if (key === "bookId" && isNew && !f.skuManual) next.sku = value ? skuDeLibro(books.find((b) => b.id === value)) : "";
      return next;
    });
  const precio = parsearNumeroAR(form.price);
  const ocupados = new Set(productos.map((p) => p.bookId).filter(Boolean));
  const libro = books.find((b) => b.id === form.bookId);
  const vol = volumenCm3({
    lengthCm: Number(parsearNumeroAR(form.lengthCm)),
    widthCm: Number(parsearNumeroAR(form.widthCm)),
    heightCm: Number(parsearNumeroAR(form.heightCm)),
  });

  return (
    <>
      {error ? <AdminAlert type="error">{error}</AdminAlert> : null}

      <AdminSection
        title="1. Qué libro vendés"
        description="El nombre, la descripción y la tapa que se ven en la tienda salen del libro (Admin → Libros). Cada libro se vende como un solo producto."
      >
        <AdminField label="Libro" required span={2} campo="bookId" error={errores.bookId} hint={isNew ? null : "El libro no se cambia: si te equivocaste, sacá este producto de la venta y creá otro."}>
          <AdminSelect value={form.bookId} onChange={(e) => set("bookId", e.target.value)} disabled={!isNew}>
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
        <AdminField
          label="Precio"
          required
          campo="price"
          error={errores.price}
          hint={precio && Number(precio) > 0 ? `Se cobra ${formatPrecio(Number(precio))}.` : "En pesos. Ej.: 15.000 o 15.000,50"}
        >
          <AdminInput inputMode="decimal" placeholder="15.000" value={form.price} onChange={(e) => set("price", e.target.value)} />
        </AdminField>
        {isNew ? (
          <AdminField label="Stock inicial" campo="initialStock" error={errores.initialStock} hint="Cuántos tenés hoy. Después se ajusta con el botón Stock.">
            <AdminInput inputMode="numeric" value={form.initialStock} onChange={(e) => set("initialStock", e.target.value)} />
          </AdminField>
        ) : null}
        <AdminField
          label="Código del producto"
          required
          campo="sku"
          error={errores.sku}
          hint={isNew && !form.skuManual ? "Se arma solo con el título. Sirve para encontrarlo en los pedidos." : "Tu código interno. No se repite."}
        >
          <AdminInput value={form.sku} onChange={(e) => set("sku", e.target.value.toUpperCase())} />
        </AdminField>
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
        <AdminField label="Peso en gramos" required campo="weightGrams" error={errores.weightGrams} hint="Con el embalaje. Ej.: 650">
          <AdminInput inputMode="numeric" value={form.weightGrams} onChange={(e) => set("weightGrams", e.target.value)} />
        </AdminField>
        <AdminField label="Largo en cm" required campo="lengthCm" error={errores.lengthCm} hint="Ej.: 28">
          <AdminInput inputMode="decimal" value={form.lengthCm} onChange={(e) => set("lengthCm", e.target.value)} />
        </AdminField>
        <AdminField label="Ancho en cm" required campo="widthCm" error={errores.widthCm} hint="Ej.: 21,5">
          <AdminInput inputMode="decimal" value={form.widthCm} onChange={(e) => set("widthCm", e.target.value)} />
        </AdminField>
        <AdminField label="Alto en cm" required campo="heightCm" error={errores.heightCm} hint={vol ? `Volumen: ${vol.toLocaleString("es-AR")} cm³` : "El grosor del paquete. Ej.: 3"}>
          <AdminInput inputMode="decimal" value={form.heightCm} onChange={(e) => set("heightCm", e.target.value)} />
        </AdminField>
      </AdminSection>
    </>
  );
}
