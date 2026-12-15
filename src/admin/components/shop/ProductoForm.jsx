import { useMemo } from "react";
import { AdminButton } from "../AdminButton";
import {
  AdminAlert,
  AdminField,
  AdminInput,
  AdminSection,
  AdminSelect,
  AdminTextarea,
} from "../AdminForm";
import {
  ANDREANI_MAX_KG,
  CATEGORIAS_MP,
  ENTREGAS,
  MAX_COMBINACIONES,
  MAX_OPCIONES,
  MP_MAX_TITULO,
  TIENDA_SOLO_LIBROS,
  TIPOS_FISICOS,
  TIPOS_PRODUCTO,
  combinaciones,
  formatPrecio,
  nombreCombinacion,
  volumenCm3,
} from "../../../utils/tienda";

/*
 * Formulario de producto, armado como los de Tiendanube / Shopify / WooCommerce:
 * datos → imágenes → opciones (generan las combinaciones) → precio, stock y paquete de cada
 * combinación → Mercado Pago. Un combo, en vez de opciones, elige qué productos incluye.
 */

const SUGERENCIAS_OPCIONES = ["Tapa", "Idioma", "Edición", "Tamaño", "Color", "Firma del autor"];

export const emptyVariant = (base = {}) => ({
  id: null,
  name: "Única",
  optionValues: {},
  sku: "",
  barcode: "",
  price: base.price ?? "",
  compareAtPrice: base.compareAtPrice ?? "",
  stock: "0",
  lowStockThreshold: base.lowStockThreshold ?? "3",
  weightGrams: base.weightGrams ?? "",
  lengthCm: base.lengthCm ?? "",
  widthCm: base.widthCm ?? "",
  heightCm: base.heightCm ?? "",
  resolution: "",
  license: "",
});

export const emptyForm = () => ({
  name: "",
  slug: "",
  type: "book",
  fulfillment: "physical",
  categoryId: "",
  status: "DRAFT",
  mpCategory: "learnings",
  shortDescription: "",
  description: "",
  images: "",
  options: [],
  bundle: [],
  variants: [emptyVariant()],
});

const str = (x) => (x == null ? "" : String(x));

export function toForm(p) {
  return {
    name: p.name,
    slug: p.slug,
    type: p.type,
    fulfillment: p.fulfillment,
    categoryId: p.categoryId || "",
    status: p.status,
    mpCategory: p.mpCategory || "others",
    shortDescription: p.shortDescription || "",
    description: p.description || "",
    images: (p.images || []).map((i) => i.url).join("\n"),
    options: (p.options || []).map((o) => ({ name: o.name, valuesText: o.values.join(", ") })),
    bundle: (p.bundle || []).map((b) => ({ variantId: b.variantId, quantity: str(b.quantity) })),
    variants: p.variants.map((v) => ({
      id: v.id,
      name: v.name,
      optionValues: v.optionValues || {},
      sku: v.sku || "",
      barcode: v.barcode || "",
      price: str(v.price),
      compareAtPrice: str(v.compareAtPrice),
      stock: str(v.stock ?? 0),
      lowStockThreshold: str(v.lowStockThreshold),
      weightGrams: str(v.weightGrams),
      lengthCm: str(v.dimensions?.lengthCm),
      widthCm: str(v.dimensions?.widthCm),
      heightCm: str(v.dimensions?.heightCm),
      resolution: v.digital?.resolution || "",
      license: v.digital?.license || "",
    })),
  };
}

/** Opciones del formulario ya limpias: [{ name, values: [] }]. */
export function parseOptions(options) {
  return options
    .map((o) => ({
      name: o.name.trim(),
      values: [...new Set(o.valuesText.split(",").map((v) => v.trim()).filter(Boolean))],
    }))
    .filter((o) => o.name && o.values.length);
}

const claveValores = (values) =>
  JSON.stringify(Object.keys(values).sort().map((k) => [k, values[k]]));

/**
 * Vuelve a armar las combinaciones a partir de las opciones. Conserva las que ya existían
 * (mismo id, stock e historial) y las nuevas copian precio y paquete de la más parecida.
 */
export function regenerarVariantes(options, variants) {
  const opts = parseOptions(options);
  const base = variants[0] || emptyVariant();
  if (!opts.length) {
    const unica = variants.find((v) => !Object.keys(v.optionValues || {}).length) || base;
    return [{ ...unica, name: "Única", optionValues: {} }];
  }
  const existentes = new Map(variants.map((v) => [claveValores(v.optionValues || {}), v]));
  return combinaciones(opts)
    .slice(0, MAX_COMBINACIONES)
    .map((combo) => {
      const name = nombreCombinacion(combo, opts);
      const igual = existentes.get(claveValores(combo));
      if (igual) return { ...igual, name, optionValues: combo };
      const parecida =
        variants.find((v) =>
          Object.entries(v.optionValues || {}).every(([k, val]) => combo[k] === val),
        ) || base;
      return { ...emptyVariant(parecida), name, optionValues: combo };
    });
}

export function toBody(form, existing) {
  const fulfillment = TIENDA_SOLO_LIBROS ? "physical" : form.fulfillment;
  const digital = fulfillment === "digital";
  const bundle = form.type === "bundle";
  const prevImages = new Map((existing?.images || []).map((i) => [i.url, i]));
  const num = (x) => (x === "" || x == null ? null : Number(x));
  return {
    name: form.name.trim(),
    slug: form.slug.trim(),
    type: form.type,
    fulfillment,
    categoryId: form.categoryId || null,
    status: form.status,
    mpCategory: form.mpCategory,
    shortDescription: form.shortDescription.trim(),
    description: form.description.trim(),
    images: form.images
      .split("\n")
      .map((u) => u.trim())
      .filter(Boolean)
      .map((url) => prevImages.get(url) || { url, alt: form.name.trim() }),
    options: bundle ? [] : parseOptions(form.options),
    bundle: bundle
      ? form.bundle
          .filter((b) => b.variantId)
          .map((b) => ({ variantId: b.variantId, quantity: Number(b.quantity) || 1 }))
      : null,
    variants: (bundle ? form.variants.slice(0, 1) : form.variants).map((v) => ({
      id: v.id || undefined,
      name: v.name,
      optionValues: bundle ? {} : v.optionValues,
      sku: v.sku.trim(),
      barcode: v.barcode.trim(),
      price: Number(v.price),
      compareAtPrice: num(v.compareAtPrice),
      stock: digital || bundle ? null : Number(v.stock) || 0,
      lowStockThreshold: digital || bundle ? null : num(v.lowStockThreshold),
      weightGrams: digital ? null : num(v.weightGrams),
      dimensions: digital
        ? null
        : { lengthCm: num(v.lengthCm), widthCm: num(v.widthCm), heightCm: num(v.heightCm) },
      digital: digital ? { resolution: v.resolution.trim(), license: v.license.trim() } : null,
    })),
  };
}

/* ---------- Bloques ---------- */

function DatosDelPaquete({ v, onChange, digital }) {
  if (digital) {
    return (
      <>
        <AdminField label="Resolución">
          <AdminInput value={v.resolution} onChange={(e) => onChange("resolution", e.target.value)} placeholder="6000 × 4000 px" />
        </AdminField>
        <AdminField label="Licencia" span={2}>
          <AdminInput value={v.license} onChange={(e) => onChange("license", e.target.value)} placeholder="Uso personal, no comercial" />
        </AdminField>
      </>
    );
  }
  const vol = volumenCm3({ lengthCm: Number(v.lengthCm), widthCm: Number(v.widthCm), heightCm: Number(v.heightCm) });
  const kg = Number(v.weightGrams) / 1000;
  return (
    <div className="grid gap-3 sm:col-span-4 sm:grid-cols-4">
      <AdminField label="Peso (g)" hint="Con el embalaje propio del producto.">
        <AdminInput type="number" min="1" value={v.weightGrams} onChange={(e) => onChange("weightGrams", e.target.value)} />
      </AdminField>
      <AdminField label="Largo (cm)">
        <AdminInput type="number" min="1" step="0.1" value={v.lengthCm} onChange={(e) => onChange("lengthCm", e.target.value)} />
      </AdminField>
      <AdminField label="Ancho (cm)">
        <AdminInput type="number" min="1" step="0.1" value={v.widthCm} onChange={(e) => onChange("widthCm", e.target.value)} />
      </AdminField>
      <AdminField label="Alto (cm)">
        <AdminInput type="number" min="0.5" step="0.1" value={v.heightCm} onChange={(e) => onChange("heightCm", e.target.value)} />
      </AdminField>
      <p className="text-[11px] text-[var(--admin-text-muted)] sm:col-span-4">
        Andreani:{" "}
        {kg > 0 ? `${kg.toLocaleString("es-AR")} kg` : "falta el peso"} ·{" "}
        {vol ? `${vol.toLocaleString("es-AR")} cm³` : "faltan las medidas"}
        {kg > ANDREANI_MAX_KG ? ` · supera los ${ANDREANI_MAX_KG} kg por paquete` : ""}
      </p>
    </div>
  );
}

function TarjetaCombinacion({ v, index, conOpciones, isNew, digital, bundle, onChange, onCopiarATodas, total }) {
  const nueva = isNew || !v.id;
  return (
    <div className="grid gap-3 border border-[var(--admin-border)] p-3 sm:grid-cols-4" style={{ borderRadius: "var(--radius-md)" }}>
      <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-4">
        <p className="text-sm font-semibold">
          {conOpciones ? v.name : bundle ? "Precio y paquete del combo" : "Precio, stock y paquete"}
          {conOpciones && !v.id && !isNew ? (
            <span className="ml-2 text-[11px] font-normal text-[var(--admin-accent)]">nueva</span>
          ) : null}
        </p>
        {total > 1 && index === 0 ? (
          <AdminButton variante="secondary" tamano="sm" onClick={onCopiarATodas}>
            Copiar precio y paquete a todas
          </AdminButton>
        ) : null}
      </div>
      <AdminField label="Precio ($)" required>
        <AdminInput type="number" min="1" value={v.price} onChange={(e) => onChange("price", e.target.value)} required />
      </AdminField>
      <AdminField label="Precio anterior ($)" hint="Opcional. Se muestra tachado.">
        <AdminInput type="number" min="1" value={v.compareAtPrice} onChange={(e) => onChange("compareAtPrice", e.target.value)} />
      </AdminField>
      <AdminField label="Código del producto" hint="Tu código interno. No se repite.">
        <AdminInput value={v.sku} onChange={(e) => onChange("sku", e.target.value)} />
      </AdminField>
      <AdminField label={bundle ? "Código de barras" : "ISBN / código de barras"} hint="Opcional. 8 a 14 números.">
        <AdminInput inputMode="numeric" value={v.barcode} onChange={(e) => onChange("barcode", e.target.value)} />
      </AdminField>
      {!digital && !bundle ? (
        <>
          <AdminField label={nueva ? "Stock inicial" : "Stock actual"} hint={nueva ? null : "Se cambia con el botón Stock."}>
            <AdminInput type="number" min="0" value={v.stock} onChange={(e) => onChange("stock", e.target.value)} disabled={!nueva} />
          </AdminField>
          <AdminField label="Alerta de stock bajo" hint="Avisa con esta cantidad o menos.">
            <AdminInput type="number" min="0" value={v.lowStockThreshold} onChange={(e) => onChange("lowStockThreshold", e.target.value)} />
          </AdminField>
        </>
      ) : null}
      <DatosDelPaquete v={v} digital={digital} onChange={onChange} />
    </div>
  );
}

function EditorOpciones({ form, onChange }) {
  const opts = form.options;
  const setOpt = (i, key, value) =>
    onChange((f) => ({ ...f, options: f.options.map((o, idx) => (idx === i ? { ...o, [key]: value } : o)) }));
  const regenerar = () => onChange((f) => ({ ...f, variants: regenerarVariantes(f.options, f.variants) }));
  const cantidad = combinaciones(parseOptions(opts)).length;
  const usadas = new Set(opts.map((o) => o.name.trim().toLowerCase()));

  return (
    <AdminSection
      title="3. Opciones"
      description="Si el producto viene en distintas versiones (por ejemplo tapa blanda o dura, español o inglés), agregá una opción por cada cosa que cambia. Las combinaciones se arman solas."
    >
      <div className="flex flex-col gap-3 sm:col-span-2">
        {opts.map((o, i) => (
          <div key={i} className="grid gap-3 sm:grid-cols-[12rem_1fr_auto]">
            <AdminField label={`Opción ${i + 1}`}>
              <AdminInput
                list="sugerencias-opciones"
                value={o.name}
                placeholder="Ej. Tapa"
                onChange={(e) => setOpt(i, "name", e.target.value)}
                onBlur={regenerar}
              />
            </AdminField>
            <AdminField label="Valores" hint="Separados por coma.">
              <AdminInput
                value={o.valuesText}
                placeholder="Ej. Blanda, Dura"
                onChange={(e) => setOpt(i, "valuesText", e.target.value)}
                onBlur={regenerar}
              />
            </AdminField>
            <div className="flex items-end">
              <AdminButton
                variante="danger"
                tamano="sm"
                onClick={() =>
                  onChange((f) => {
                    const options = f.options.filter((_, idx) => idx !== i);
                    return { ...f, options, variants: regenerarVariantes(options, f.variants) };
                  })
                }
              >
                Quitar
              </AdminButton>
            </div>
          </div>
        ))}
        <datalist id="sugerencias-opciones">
          {SUGERENCIAS_OPCIONES.filter((s) => !usadas.has(s.toLowerCase())).map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        <div className="flex flex-wrap items-center gap-3">
          {opts.length < MAX_OPCIONES ? (
            <AdminButton
              variante="secondary"
              tamano="sm"
              onClick={() => onChange((f) => ({ ...f, options: [...f.options, { name: "", valuesText: "" }] }))}
            >
              + Agregar opción
            </AdminButton>
          ) : null}
          {opts.length ? (
            <span className="text-xs text-[var(--admin-text-muted)]">
              {cantidad} {cantidad === 1 ? "combinación" : "combinaciones"}
              {cantidad > MAX_COMBINACIONES ? ` (se usan las primeras ${MAX_COMBINACIONES})` : ""}
            </span>
          ) : (
            <span className="text-xs text-[var(--admin-text-muted)]">Sin opciones: el producto tiene un solo precio y stock.</span>
          )}
        </div>
      </div>
    </AdminSection>
  );
}

function EditorCombo({ form, onChange, products, editingId }) {
  const opciones = useMemo(
    () =>
      products
        .filter((p) => p.id !== editingId && p.type !== "bundle" && p.fulfillment === "physical")
        .flatMap((p) =>
          p.variants.map((v) => ({
            id: v.id,
            label: p.options?.length ? `${p.name} — ${v.name}` : p.name,
            price: v.price,
            weightGrams: v.weightGrams,
            stock: v.stock ?? 0,
          })),
        ),
    [products, editingId],
  );
  const porId = new Map(opciones.map((o) => [o.id, o]));
  const setItem = (i, key, value) =>
    onChange((f) => ({ ...f, bundle: f.bundle.map((b, idx) => (idx === i ? { ...b, [key]: value } : b)) }));

  const partes = form.bundle.map((b) => ({ ...b, info: porId.get(b.variantId), qty: Number(b.quantity) || 0 }));
  const sumaPrecios = partes.reduce((acc, p) => acc + (p.info?.price || 0) * p.qty, 0);
  const sumaPeso = partes.reduce((acc, p) => acc + (Number(p.info?.weightGrams) || 0) * p.qty, 0);
  const alcanzaPara = partes.length
    ? Math.min(...partes.map((p) => (p.info && p.qty ? Math.floor(p.info.stock / p.qty) : 0)))
    : 0;
  const precio = Number(form.variants[0]?.price) || 0;

  return (
    <AdminSection
      title="3. Qué incluye el combo"
      description="Elegí los productos y cuántas unidades de cada uno. El combo no tiene stock propio: se vende mientras haya de todos sus productos, y cada venta los descuenta."
    >
      <div className="flex flex-col gap-3 sm:col-span-2">
        {form.bundle.map((b, i) => (
          <div key={i} className="grid gap-3 sm:grid-cols-[1fr_6rem_auto]">
            <AdminField label={`Producto ${i + 1}`}>
              <AdminSelect value={b.variantId} onChange={(e) => setItem(i, "variantId", e.target.value)}>
                <option value="">Elegí un producto…</option>
                {opciones.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label} · {formatPrecio(o.price)} · stock {o.stock}
                  </option>
                ))}
              </AdminSelect>
            </AdminField>
            <AdminField label="Cantidad">
              <AdminInput type="number" min="1" value={b.quantity} onChange={(e) => setItem(i, "quantity", e.target.value)} />
            </AdminField>
            <div className="flex items-end">
              <AdminButton
                variante="danger"
                tamano="sm"
                onClick={() => onChange((f) => ({ ...f, bundle: f.bundle.filter((_, idx) => idx !== i) }))}
              >
                Quitar
              </AdminButton>
            </div>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <AdminButton
            variante="secondary"
            tamano="sm"
            onClick={() => onChange((f) => ({ ...f, bundle: [...f.bundle, { variantId: "", quantity: "1" }] }))}
          >
            + Agregar producto
          </AdminButton>
          {sumaPeso > 0 ? (
            <AdminButton
              variante="secondary"
              tamano="sm"
              onClick={() =>
                onChange((f) => ({
                  ...f,
                  variants: [{ ...f.variants[0], weightGrams: String(sumaPeso), compareAtPrice: f.variants[0].compareAtPrice || String(sumaPrecios) }],
                }))
              }
            >
              Usar el peso sumado ({sumaPeso} g)
            </AdminButton>
          ) : null}
        </div>
        {partes.length ? (
          <AdminAlert type="info">
            Por separado cuestan {formatPrecio(sumaPrecios)}
            {precio > 0 && precio < sumaPrecios ? ` · con el combo se ahorra ${formatPrecio(sumaPrecios - precio)}` : ""}
            {" · "}con el stock de hoy alcanza para {alcanzaPara} {alcanzaPara === 1 ? "combo" : "combos"}.
          </AdminAlert>
        ) : null}
      </div>
    </AdminSection>
  );
}

/* ---------- Formulario ---------- */

export function ProductoForm({
  form,
  onChange,
  isNew,
  editingId,
  categories,
  products,
  nuevaCategoria,
  setNuevaCategoria,
  agregarCategoria,
  error,
}) {
  const set = (key, value) => onChange((f) => ({ ...f, [key]: value }));
  const digital = !TIENDA_SOLO_LIBROS && form.fulfillment === "digital";
  const bundle = form.type === "bundle";
  const conOpciones = !bundle && parseOptions(form.options).length > 0;
  const variantes = bundle ? form.variants.slice(0, 1) : form.variants;
  const tipos = TIENDA_SOLO_LIBROS ? TIPOS_FISICOS : Object.keys(TIPOS_PRODUCTO);

  const setVariant = (i, key, value) =>
    onChange((f) => ({ ...f, variants: f.variants.map((v, idx) => (idx === i ? { ...v, [key]: value } : v)) }));

  function copiarATodas() {
    onChange((f) => {
      const [first] = f.variants;
      const keys = ["price", "compareAtPrice", "lowStockThreshold", "weightGrams", "lengthCm", "widthCm", "heightCm"];
      return {
        ...f,
        variants: f.variants.map((v, i) => (i === 0 ? v : { ...v, ...Object.fromEntries(keys.map((k) => [k, first[k]])) })),
      };
    });
  }

  function cambiarTipo(type) {
    onChange((f) => ({
      ...f,
      type,
      mpCategory: type === "book" || type === "bundle" ? "learnings" : f.mpCategory,
      options: type === "bundle" ? [] : f.options,
      bundle: type === "bundle" && !f.bundle.length ? [{ variantId: "", quantity: "1" }] : f.bundle,
      variants: type === "bundle" ? [{ ...f.variants[0], name: "Única", optionValues: {} }] : f.variants,
    }));
  }

  const tituloLargo = form.name.length > MP_MAX_TITULO;

  return (
    <>
      {error ? <AdminAlert type="error">{error}</AdminAlert> : null}

      <AdminSection title="1. Datos del producto" description="Lo que ve el comprador en la tienda.">
        <AdminField label="Nombre" required span={2} hint={`También es el título en Mercado Pago (${form.name.length}/${MP_MAX_TITULO}).`}>
          <AdminInput value={form.name} onChange={(e) => set("name", e.target.value)} required maxLength={MP_MAX_TITULO} />
        </AdminField>
        <AdminField label="Tipo de producto">
          <AdminSelect value={form.type} onChange={(e) => cambiarTipo(e.target.value)} disabled={!isNew && bundle}>
            {tipos.map((k) => (
              <option key={k} value={k} disabled={!isNew && k === "bundle"}>
                {TIPOS_PRODUCTO[k]}
              </option>
            ))}
          </AdminSelect>
        </AdminField>
        <AdminField label="Estado" hint="En borrador no se ve en la tienda.">
          <AdminSelect value={form.status} onChange={(e) => set("status", e.target.value)}>
            <option value="DRAFT">Borrador</option>
            <option value="PUBLISHED">Publicado</option>
          </AdminSelect>
        </AdminField>
        {!TIENDA_SOLO_LIBROS ? (
          <AdminField label="Entrega" hint={isNew ? null : "Cambiarla afecta envío y stock."}>
            <AdminSelect value={form.fulfillment} onChange={(e) => set("fulfillment", e.target.value)}>
              {Object.entries(ENTREGAS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </AdminSelect>
          </AdminField>
        ) : null}
        <AdminField label="Categoría de la tienda">
          <AdminSelect value={form.categoryId} onChange={(e) => set("categoryId", e.target.value)}>
            <option value="">Sin categoría</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </AdminSelect>
        </AdminField>
        <AdminField label="Nueva categoría" hint="Escribila y tocá Agregar.">
          <div className="mt-1 flex gap-2">
            <AdminInput
              className="!mt-0"
              value={nuevaCategoria}
              onChange={(e) => setNuevaCategoria(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") agregarCategoria(e);
              }}
            />
            <AdminButton variante="secondary" onClick={agregarCategoria}>
              Agregar
            </AdminButton>
          </div>
        </AdminField>
        <AdminField label="Descripción corta" span={2} hint="Una línea. Se ve en la tarjeta del producto.">
          <AdminInput value={form.shortDescription} maxLength={160} onChange={(e) => set("shortDescription", e.target.value)} />
        </AdminField>
        <AdminField label="Descripción" span={2} hint="Autor, editorial, páginas, formato, qué incluye…">
          <AdminTextarea value={form.description} onChange={(e) => set("description", e.target.value)} />
        </AdminField>
        <AdminField label="URL del producto" hint="Vacío = se arma con el nombre." span={2}>
          <AdminInput value={form.slug} onChange={(e) => set("slug", e.target.value)} placeholder="peregrinos-edicion-bilingue" />
        </AdminField>
      </AdminSection>

      <AdminSection title="2. Fotos" description="La primera es la principal: es la que se ve en la tienda y en el checkout de Mercado Pago.">
        <AdminField label="Imágenes" span={2} hint="La dirección de cada foto, una por renglón. La primera es la principal.">
          <AdminTextarea rows={3} value={form.images} onChange={(e) => set("images", e.target.value)} />
        </AdminField>
      </AdminSection>

      {bundle ? (
        <EditorCombo form={form} onChange={onChange} products={products} editingId={editingId} />
      ) : (
        <EditorOpciones form={form} onChange={onChange} />
      )}

      <AdminSection
        title={`4. ${conOpciones ? "Precio, stock y paquete de cada combinación" : "Precio, stock y paquete"}`}
        description={
          digital
            ? "Cada licencia con su precio. Los digitales no manejan stock ni envío."
            : "Peso y medidas del paquete listo para despachar: Andreani los pide para cotizar el envío y para crear la etiqueta. El valor declarado del envío es el precio."
        }
      >
        <div className="flex flex-col gap-3 sm:col-span-2">
          {variantes.map((v, i) => (
            <TarjetaCombinacion
              key={v.id || `${v.name}-${i}`}
              v={v}
              index={i}
              total={variantes.length}
              conOpciones={conOpciones}
              isNew={isNew}
              digital={digital}
              bundle={bundle}
              onChange={(key, value) => setVariant(i, key, value)}
              onCopiarATodas={copiarATodas}
            />
          ))}
        </div>
      </AdminSection>

      <AdminSection
        title="5. Mercado Pago"
        description="Con estos datos se arma el pago en Mercado Pago. La categoría ayuda a que Mercado Pago apruebe más pagos."
      >
        <AdminField label="Categoría para Mercado Pago" hint="Elegí la que más se parezca al producto.">
          <AdminSelect value={form.mpCategory} onChange={(e) => set("mpCategory", e.target.value)}>
            {Object.entries(CATEGORIAS_MP).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </AdminSelect>
        </AdminField>
        <div className="text-xs leading-relaxed text-[var(--admin-text-muted)]">
          <p>
            <strong>Título:</strong> el nombre del producto{conOpciones ? " + la combinación" : ""}.
            {tituloLargo ? " Es demasiado largo." : ""}
          </p>
          <p>
            <strong>Precio:</strong> en pesos, el de cada combinación. El total se calcula solo.
          </p>
          <p>
            <strong>Foto:</strong> la primera de la lista.
          </p>
        </div>
      </AdminSection>
    </>
  );
}
