import { useCallback, useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  adjustVariantStock,
  archiveShopProduct,
  createShopCategory,
  createShopProduct,
  fetchAdminShopCategories,
  fetchAdminShopProducts,
  updateShopProduct,
} from "../../redux/slices/shopSlice";
import { SHOP_CAPS, adminShopService } from "../../services";
import { fetchAdminBooks } from "../../redux/slices/booksSlice";
import { useAdminPagination } from "../hooks/useAdminPagination";
import { AdminButton } from "../components/AdminButton";
import { useAdminConfirm } from "../components/AdminConfirm";
import { useAdminToast } from "../components/AdminToast";
import { AdminModal, AdminModalActions } from "../components/AdminModal";
import { enfocarPrimerError, erroresDeApi } from "../hooks/useAdminFormulario";
import {
  AdminBadge,
  AdminField,
  AdminIconButton,
  AdminInput,
  AdminPageHeader,
  AdminPagination,
  AdminResumenErrores,
  AdminSearch,
  AdminStatCard,
  AdminTable,
  AdminToolbar,
} from "../components/AdminForm";
import { ProductoForm, emptyForm, toBody, toForm } from "../components/shop/ProductoForm";
import { ConfiguracionTienda } from "../components/shop/ConfiguracionTienda";
import { useCargarAlAbrir } from "../hooks/useCargarAlAbrir";
import {
  ETIQUETAS_PRODUCTO,
  ProductoLibroForm,
  aBodyLibro,
  aFormularioLibro,
  vacioLibro,
  validarLibro,
} from "../components/shop/ProductoLibroForm";

/* Con el backend real de hoy, un producto es un libro del catálogo (ver ProductoLibroForm). */
const DE_LIBRO = SHOP_CAPS.productoDeLibro;
import {
  TIENDA_SOLO_LIBROS,
  TIPOS_PRODUCTO,
  esCombo,
  formatFecha,
  formatPrecio,
  stockTotal,
  tieneStockBajo,
} from "../../utils/tienda";

const FORM_ID = "shop-product-form";

const filterProducts = (list, q) =>
  !q
    ? list
    : list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.variants.some((v) => String(v.sku || "").toLowerCase().includes(q)),
      );

function StockCell({ product }) {
  const total = stockTotal(product);
  if (total == null) return <span className="text-[var(--admin-text-muted)]">Digital</span>;
  if (esCombo(product)) {
    return (
      <span className="flex flex-col">
        <span className={total === 0 ? "font-semibold text-[var(--admin-danger)]" : ""}>{total} combos</span>
        <span className="text-[11px] text-[var(--admin-text-muted)]">Según sus productos</span>
      </span>
    );
  }
  const bajo = tieneStockBajo(product);
  return (
    <span className="flex flex-col">
      <span className={total === 0 ? "font-semibold text-[var(--admin-danger)]" : bajo ? "font-semibold text-[var(--admin-warning)]" : ""}>
        {total} u.
      </span>
      {total === 0 ? (
        <span className="text-[11px] text-[var(--admin-danger)]">Sin stock</span>
      ) : bajo ? (
        <span className="text-[11px] text-[var(--admin-warning)]">Stock bajo</span>
      ) : null}
    </span>
  );
}

/* ---------- Modal de stock ---------- */

function StockModal({ product, onClose }) {
  const dispatch = useDispatch();
  const toast = useAdminToast();
  const [ajustes, setAjustes] = useState({});
  const [movimientos, setMovimientos] = useState([]);
  const [saving, setSaving] = useState(null);

  const cargarMovimientos = useCallback(async () => {
    try {
      setMovimientos(await adminShopService.stockMovements({ productId: product.id }));
    } catch (err) {
      toast.push({ type: "error", message: err.message });
    }
  }, [product.id, toast]);

  useEffect(() => {
    cargarMovimientos();
  }, [cargarMovimientos]);

  const setAjuste = (variantId, key, value) =>
    setAjustes((a) => ({ ...a, [variantId]: { ...a[variantId], [key]: value } }));

  async function aplicar(variant, signo) {
    const a = ajustes[variant.id] || {};
    const cantidad = Math.abs(parseInt(a.cantidad, 10));
    if (!cantidad) {
      toast.push({ type: "error", message: "Ingresá una cantidad." });
      return;
    }
    setSaving(variant.id);
    try {
      await dispatch(
        adjustVariantStock({
          variantId: variant.id,
          delta: signo * cantidad,
          reason: a.motivo || (signo > 0 ? "Reposición" : "Ajuste manual"),
        }),
      ).unwrap();
      toast.push({ type: "success", message: `Stock de "${variant.name}" actualizado.` });
      setAjustes((s) => ({ ...s, [variant.id]: {} }));
      cargarMovimientos();
    } catch (err) {
      toast.push({ type: "error", message: err.message });
    } finally {
      setSaving(null);
    }
  }

  const nombreVariante = (id) => product.variants.find((v) => v.id === id)?.name || "—";
  /* Con una sola variante (un libro) la columna no dice nada: se oculta. */
  const variasVariantes = product.variants.length > 1;

  return (
    <AdminModal
      open
      title={`Stock — ${product.name}`}
      subtitle="Cada cambio queda en el historial. Las ventas descuentan stock solas cuando se aprueba el pago."
      onClose={onClose}
      footer={
        <AdminButton variante="secondary" onClick={onClose}>
          Cerrar
        </AdminButton>
      }
    >
      <div className="flex flex-col gap-4">
        {product.variants.map((v) => {
          const a = ajustes[v.id] || {};
          const bajo = v.lowStockThreshold != null && (v.stock ?? 0) <= v.lowStockThreshold;
          return (
            <div
              key={v.id}
              className="border border-[var(--admin-border)] p-4"
              style={{ borderRadius: "var(--radius-md)" }}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-semibold">
                  {v.name} <span className="text-xs font-normal text-[var(--admin-text-muted)]">{v.sku}</span>
                </p>
                <p className={bajo ? "font-semibold text-[var(--admin-warning)]" : "font-semibold"}>
                  {v.stock ?? 0} u. {bajo ? `(alerta en ${v.lowStockThreshold})` : ""}
                </p>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-[7rem_1fr_auto]">
                <AdminField label="Cantidad">
                  <AdminInput
                    type="number"
                    min="1"
                    value={a.cantidad || ""}
                    onChange={(e) => setAjuste(v.id, "cantidad", e.target.value)}
                  />
                </AdminField>
                <AdminField label="Motivo">
                  <AdminInput
                    list="motivos-stock"
                    placeholder="Reposición, rotura, venta en feria…"
                    value={a.motivo || ""}
                    onChange={(e) => setAjuste(v.id, "motivo", e.target.value)}
                  />
                </AdminField>
                <div className="flex items-end gap-2">
                  <AdminButton onClick={() => aplicar(v, 1)} disabled={saving != null}>
                    + Sumar
                  </AdminButton>
                  <AdminButton variante="secondary" onClick={() => aplicar(v, -1)} disabled={saving != null}>
                    − Restar
                  </AdminButton>
                </div>
              </div>
            </div>
          );
        })}
        <datalist id="motivos-stock">
          <option value="Reposición" />
          <option value="Rotura o daño" />
          <option value="Venta en feria / presencial" />
          <option value="Regalo / prensa" />
          <option value="Corrección de inventario" />
        </datalist>

        <div>
          <h3 className="mb-2 text-sm font-semibold">Historial de movimientos</h3>
          {movimientos.length === 0 ? (
            <p className="text-sm text-[var(--admin-text-muted)]">Sin movimientos todavía.</p>
          ) : (
            <div className="admin-table-wrap">
              <div className="overflow-x-auto">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      {variasVariantes ? <th>Variante</th> : null}
                      <th>Cambio</th>
                      <th>Motivo</th>
                      <th>Queda</th>
                    </tr>
                  </thead>
                  <tbody>
                    {movimientos.map((m) => (
                      <tr key={m.id}>
                        <td className="whitespace-nowrap">{formatFecha(m.at)}</td>
                        {variasVariantes ? <td>{nombreVariante(m.variantId)}</td> : null}
                        <td className={m.delta > 0 ? "text-[var(--admin-success)]" : "text-[var(--admin-danger)]"}>
                          {m.delta > 0 ? `+${m.delta}` : m.delta}
                        </td>
                        <td>
                          {m.reason}
                          {m.orderNumber ? ` (${m.orderNumber})` : ""}
                        </td>
                        <td>{m.stockAfter}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </AdminModal>
  );
}

/* ---------- Página ---------- */

export function AdminShopProductsPage() {
  const dispatch = useDispatch();
  const items = useSelector((s) => s.shop.adminItems);
  const categories = useSelector((s) => s.shop.adminCategories);
  const status = useSelector((s) => s.shop.status);
  const toast = useAdminToast();
  const confirm = useAdminConfirm();

  const [editing, setEditing] = useState(null); // null | "new" | product
  const [form, setForm] = useState(emptyForm);
  /* emptyForm es una función: useState la llama para el valor inicial. */
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);
  const [stockProduct, setStockProduct] = useState(null);
  const [nuevaCategoria, setNuevaCategoria] = useState("");
  const [configAbierta, setConfigAbierta] = useState(false);
  const [erroresCampos, setErroresCampos] = useState({});
  const formRef = useRef(null);
  const libros = useSelector((s) => s.books.adminItems);

  useEffect(() => {
    dispatch(fetchAdminShopProducts());
    if (SHOP_CAPS.categorias) dispatch(fetchAdminShopCategories());
  }, [dispatch]);
  /* Los libros solo los usa el formulario: se piden la primera vez que se abre (P10). */
  useCargarAlAbrir(DE_LIBRO && Boolean(editing), () => dispatch(fetchAdminBooks()));

  const pagination = useAdminPagination(items, { filterFn: filterProducts });
  const stockActual = stockProduct ? items.find((p) => p.id === stockProduct) : null;
  const isNew = editing === "new";

  function abrirNuevo() {
    setErroresCampos({});
    setForm(DE_LIBRO ? vacioLibro() : { ...emptyForm(), categoryId: categories[0]?.id || "" });
    setEditing("new");
    setDirty(false);
    setFormError(null);
  }

  function abrirEditar(product) {
    setErroresCampos({});
    setForm(DE_LIBRO ? aFormularioLibro(product) : toForm(product));
    setEditing(product);
    setDirty(false);
    setFormError(null);
  }

  /** Recibe una función (form) => form nuevo. */
  function update(updater) {
    /* Cambios de a uno (lo que escribe la persona): alcanza con el form actual */
    const next = updater(form);
    setForm(next);
    setDirty(true);
    /* Al corregir un campo, su error se va */
    const tocados = Object.keys(erroresCampos).filter((k) => erroresCampos[k] && next[k] !== form[k]);
    if (tocados.length) {
      setErroresCampos((errs) => {
        const copia = { ...errs };
        for (const k of tocados) copia[k] = null;
        return copia;
      });
    }
  }

  function mostrarErrores(errs) {
    setErroresCampos(errs);
    window.setTimeout(() => enfocarPrimerError(formRef.current, errs), 0);
  }

  const set = (key, value) => update((f) => ({ ...f, [key]: value }));

  async function guardar(e) {
    e.preventDefault();
    setFormError(null);
    if (DE_LIBRO) {
      const errs = validarLibro(form, isNew);
      if (Object.keys(errs).length) {
        mostrarErrores(errs);
        return;
      }
      setErroresCampos({});
    }
    setSaving(true);
    try {
      const body = DE_LIBRO ? aBodyLibro(form, isNew) : toBody(form, isNew ? null : editing);
      if (isNew) await dispatch(createShopProduct(body)).unwrap();
      else await dispatch(updateShopProduct({ id: editing.id, body })).unwrap();
      const aLaVenta = DE_LIBRO ? form.isActive : form.status === "PUBLISHED";
      toast.push({
        type: "success",
        message: isNew ? "Producto creado." : "Producto guardado.",
        link: aLaVenta ? { href: "/tienda", label: "Ver en el sitio" } : null,
      });
      setEditing(null);
    } catch (err) {
      if (DE_LIBRO) {
        if (err?.code === "UNIQUE_CONSTRAINT") {
          mostrarErrores({ sku: "Ya hay otro producto con ese código." });
          return;
        }
        const { errores: delServidor, general } = erroresDeApi(
          err,
          (path) => (ETIQUETAS_PRODUCTO[path[0]] ? path[0] : null),
          { campoSlug: null },
        );
        if (Object.keys(delServidor).length) mostrarErrores(delServidor);
        setFormError(general);
      } else {
        setFormError(err.message);
      }
    } finally {
      setSaving(false);
    }
  }

  async function archivar(product) {
    const ok = await confirm.ask({
      title: DE_LIBRO ? "Sacar de la venta" : "Archivar producto",
      message: `"${product.name}" deja de verse en la tienda. Los pedidos existentes no cambian.${
        combosQueLoUsan(product).length
          ? ` Ojo: lo usa ${combosQueLoUsan(product).map((c) => `"${c.name}"`).join(", ")}, que va a quedar sin stock.`
          : ""
      }`,
      confirmLabel: DE_LIBRO ? "Sacar de la venta" : "Archivar",
    });
    if (!ok) return;
    try {
      await dispatch(archiveShopProduct(product.id)).unwrap();
      toast.push({ type: "success", message: DE_LIBRO ? "Producto sacado de la venta." : "Producto archivado." });
      if (DE_LIBRO) dispatch(fetchAdminShopProducts({ force: true }));
    } catch (err) {
      toast.push({ type: "error", message: err.message });
    }
  }

  async function agregarCategoria(e) {
    e.preventDefault();
    if (!nuevaCategoria.trim()) return;
    try {
      const cat = await dispatch(createShopCategory({ name: nuevaCategoria })).unwrap();
      set("categoryId", cat.id);
      setNuevaCategoria("");
      toast.push({ type: "success", message: `Categoría "${cat.name}" creada.` });
    } catch (err) {
      toast.push({ type: "error", message: err.message });
    }
  }

  const fisicos = items.filter((p) => p.fulfillment === "physical" && !esCombo(p));
  const combosQueLoUsan = (product) =>
    items.filter((p) => esCombo(p) && p.bundle?.some((b) => product.variants.some((v) => v.id === b.variantId)));
  const columns = [
    {
      key: "name",
      label: "Producto",
      render: (p) => (
        <span className="flex items-center gap-3">
          {p.images?.[0] ? (
            <img src={p.images[0].url} alt="" className="h-10 w-10 shrink-0 object-cover" style={{ borderRadius: "var(--radius-sm)" }} />
          ) : null}
          <span>
            <span className="block font-medium">{p.name}</span>
            <span className="text-xs text-[var(--admin-text-muted)]">
              {DE_LIBRO ? `Libro · ${p.variants[0]?.sku || ""}` : `${TIPOS_PRODUCTO[p.type] || p.type} · ${p.category?.name || "Sin categoría"}`}
              {esCombo(p)
                ? ` · ${p.bundle?.length || 0} productos`
                : p.options?.length
                  ? ` · ${p.variants.length} combinaciones`
                  : ""}
            </span>
          </span>
        </span>
      ),
    },
    {
      key: "price",
      label: "Precio",
      render: (p) => {
        const prices = p.variants.map((v) => v.price);
        const min = Math.min(...prices);
        const max = Math.max(...prices);
        return min === max ? formatPrecio(min) : `${formatPrecio(min)} – ${formatPrecio(max)}`;
      },
    },
    { key: "stock", label: "Stock", render: (p) => <StockCell product={p} /> },
    { key: "status", label: "Estado", render: (p) => <AdminBadge status={p.status} /> },
    {
      key: "acciones",
      label: "",
      render: (p) => (
        <span className="flex justify-end gap-1">
          {p.fulfillment === "physical" && !esCombo(p) ? (
            <AdminButton variante="secondary" tamano="sm" onClick={() => setStockProduct(p.id)}>
              Stock
            </AdminButton>
          ) : null}
          <AdminIconButton label={`Editar ${p.name}`} onClick={() => abrirEditar(p)}>
            ✎
          </AdminIconButton>
          {DE_LIBRO && p.status !== "PUBLISHED" ? null : (
            <AdminIconButton label={`${DE_LIBRO ? "Sacar de la venta" : "Archivar"} ${p.name}`} onClick={() => archivar(p)} danger>
              🗑
            </AdminIconButton>
          )}
        </span>
      ),
    },
  ];

  return (
    <div>
      {confirm.dialog}
      <AdminPageHeader
        title="Productos de la tienda"
        subtitle={
          DE_LIBRO
            ? "Cada producto es un libro del catálogo, con su precio, stock y paquete. El nombre y la tapa salen de Admin → Libros."
            : TIENDA_SOLO_LIBROS
            ? "Libros, combos y otros productos con envío. Cada combinación (tapa, idioma…) tiene su precio, stock y paquete."
            : "Libros, combos, fotografías y lo que se sume. Cada combinación tiene su precio y stock."
        }
        actions={
          <>
            {SHOP_CAPS.configuracion ? (
              <AdminButton variante="secondary" onClick={() => setConfigAbierta(true)}>
                Configuración de envíos y pagos
              </AdminButton>
            ) : null}
            <AdminButton onClick={abrirNuevo}>+ Nuevo producto</AdminButton>
          </>
        }
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <AdminStatCard label={DE_LIBRO ? "A la venta" : "Publicados"} value={items.filter((p) => p.status === "PUBLISHED").length} />
        <AdminStatCard label="Unidades en stock" value={fisicos.reduce((acc, p) => acc + stockTotal(p), 0)} hint="Productos físicos" />
        <AdminStatCard label="Stock bajo" value={fisicos.filter((p) => tieneStockBajo(p) && stockTotal(p) > 0).length} />
        <AdminStatCard label="Sin stock" value={fisicos.filter((p) => stockTotal(p) === 0).length} />
      </div>

      <AdminToolbar
        search={
          <AdminSearch value={pagination.query} onChange={pagination.setQuery} placeholder="Buscar por nombre o SKU…" />
        }
      />
      <AdminTable
        columns={columns}
        rows={pagination.pageItems}
        empty={status === "loading" ? "Cargando productos…" : "Todavía no hay productos."}
        emptyAction={status === "loading" ? null : <AdminButton onClick={abrirNuevo}>Crear el primero</AdminButton>}
      />
      <AdminPagination {...pagination} onPageChange={pagination.setPage} />

      {SHOP_CAPS.configuracion ? <ConfiguracionTienda open={configAbierta} onClose={() => setConfigAbierta(false)} /> : null}
      {stockActual ? <StockModal product={stockActual} onClose={() => setStockProduct(null)} /> : null}

      <AdminModal
        open={editing != null}
        title={isNew ? "Nuevo producto" : "Editar producto"}
        onClose={() => setEditing(null)}
        dirty={dirty}
        footer={
          <AdminModalActions
            formId={FORM_ID}
            saving={saving}
            dirty={dirty}
            submitLabel={isNew ? "Crear producto" : "Guardar cambios"}
            onCancel={() => setEditing(null)}
          />
        }
      >
        <form id={FORM_ID} ref={formRef} onSubmit={guardar} noValidate>
          {DE_LIBRO ? <AdminResumenErrores errores={erroresCampos} etiquetas={ETIQUETAS_PRODUCTO} /> : null}
          {DE_LIBRO ? (
            <ProductoLibroForm
              form={form}
              onChange={update}
              isNew={isNew}
              books={libros}
              productos={items}
              errores={erroresCampos}
              error={formError}
            />
          ) : (
          <ProductoForm
            form={form}
            onChange={update}
            isNew={isNew}
            editingId={isNew ? null : editing?.id}
            categories={categories}
            products={items}
            nuevaCategoria={nuevaCategoria}
            setNuevaCategoria={setNuevaCategoria}
            agregarCategoria={agregarCategoria}
            error={formError}
          />
          )}
        </form>
      </AdminModal>
    </div>
  );
}
