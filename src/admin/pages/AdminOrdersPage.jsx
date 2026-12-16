import { useCallback, useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useSearchParams } from "react-router-dom";
import {
  createOrderShipment,
  fetchAdminOrders,
  fetchOrderCounts,
  updateOrderStatus,
} from "../../redux/slices/ordersSlice";
import { SHOP_CAPS, USE_MOCKS, adminOrdersService, mockControls } from "../../services";
import { useServerPagination } from "../hooks/useServerPagination";
import { AdminButton } from "../components/AdminButton";
import { useAdminConfirm } from "../components/AdminConfirm";
import { useAdminToast } from "../components/AdminToast";
import { AdminModal } from "../components/AdminModal";
import {
  AdminAlert,
  AdminField,
  AdminPageHeader,
  AdminPagination,
  AdminSearch,
  AdminSelect,
  AdminStatCard,
  AdminTable,
  AdminToolbar,
} from "../components/AdminForm";
import {
  ESTADOS_PEDIDO,
  TRANSICIONES_PEDIDO,
  estadoPedido,
  formatFecha,
  formatPrecio,
} from "../../utils/tienda";

const TONO_COLOR = {
  ok: "var(--admin-success)",
  error: "var(--admin-danger)",
  pendiente: "var(--admin-warning)",
  info: "var(--admin-accent)",
};

function OrderBadge({ status }) {
  const { label, tono } = estadoPedido(status);
  const color = TONO_COLOR[tono];
  return (
    <span
      className="inline-flex items-center whitespace-nowrap px-2 py-0.5 text-xs font-medium"
      style={{
        color,
        background: `color-mix(in srgb, ${color} 10%, white)`,
        border: `1px solid color-mix(in srgb, ${color} 35%, transparent)`,
        borderRadius: "var(--radius-sm)",
      }}
    >
      {label}
    </span>
  );
}

const ESTADOS_PAGO = {
  created: "sin iniciar",
  pending: "pendiente",
  in_process: "en proceso",
  approved: "aprobado",
  rejected: "rechazado",
  cancelled: "cancelado",
  expired: "vencido",
  partially_refunded: "reintegro parcial",
  refunded: "reintegrado",
  error: "error al crear el pago",
};

const ESTADOS_REINTEGRO = { pending: "pendiente", processing: "en proceso", processed: "hecho", failed: "falló" };

/** Pedidos que se pueden reintegrar desde el panel (backend real). */
const REINTEGRABLES = ["paid", "preparing", "shipped", "delivered"];

function envioResumen(order) {
  if (!order.shipping) return SHOP_CAPS.envio ? "Digital" : "A coordinar";
  if (order.shipping.type === "pickup") return "Retiro";
  return order.shipping.type === "branch" ? "Sucursal" : "Domicilio";
}

/* Estados que el backend nunca asigna si no hay cambio de estado (backend-preview: PREPARING,
   SHIPPED y DELIVERED existen en el enum pero nada los pone). Sin esa capacidad no se ofrecen. */
const SOLO_CON_CAMBIO_DE_ESTADO = ["preparing", "shipped", "delivered"];
const estadoVisible = (st) => SHOP_CAPS.cambioDeEstado || !SOLO_CON_CAMBIO_DE_ESTADO.includes(st);

/* Estados que se muestran en las tarjetas de arriba */
const TARJETAS = [
  { estado: "pending_payment", label: "Esperando pago" },
  { estado: "paid", label: "Para preparar", hint: "Pagos aprobados" },
  { estado: "preparing", label: "En preparación" },
  { estado: "shipped", label: "Enviados" },
].filter((t) => estadoVisible(t.estado));
const ESTADOS_TARJETAS = TARJETAS.map((t) => t.estado);

export function AdminOrdersPage() {
  const dispatch = useDispatch();
  const items = useSelector((s) => s.orders.adminItems);
  const total = useSelector((s) => s.orders.adminTotal);
  const counts = useSelector((s) => s.orders.counts);
  const status = useSelector((s) => s.orders.status);
  const error = useSelector((s) => s.orders.error);
  const toast = useAdminToast();
  const confirm = useAdminConfirm();

  /* El inicio enlaza con ?estado=paid ("Pedidos para preparar") */
  const [params] = useSearchParams();
  const [filtroEstado, setFiltroEstado] = useState(() => params.get("estado") || "");
  const [selectedId, setSelectedId] = useState(null);
  const [nuevoEstado, setNuevoEstado] = useState("");
  const [busy, setBusy] = useState(null);

  /* Paginación, búsqueda (número o email) y filtro por estado en el servidor */
  const servidor = useServerPagination();
  const { page, pageSize, search, resetPage } = servidor;

  const cargarLista = useCallback(() => {
    dispatch(fetchAdminOrders({ status: filtroEstado || undefined, q: search, page, pageSize }));
  }, [dispatch, filtroEstado, search, page, pageSize]);

  /* Después de una acción o con "Actualizar": la página y las tarjetas (el pedido puede cambiar de estado). */
  const cargar = useCallback(() => {
    cargarLista();
    dispatch(fetchOrderCounts(ESTADOS_TARJETAS));
  }, [dispatch, cargarLista]);

  /* Cambiar de página, filtro o búsqueda pide solo la lista; los conteos, una vez al entrar. */
  useEffect(() => {
    cargarLista();
  }, [cargarLista]);

  useEffect(() => {
    dispatch(fetchOrderCounts(ESTADOS_TARJETAS));
  }, [dispatch]);
  const selected = items.find((o) => o.id === selectedId) || null;
  const transiciones =
    selected && SHOP_CAPS.cambioDeEstado ? TRANSICIONES_PEDIDO[selected.status] || [] : [];
  const puedeCancelar = SHOP_CAPS.cancelarPendiente && selected?.status === "pending_payment";
  /* Mientras Mercado Pago no confirma un reintegro, no se ofrece otro: evita devolver dos veces. */
  const reintegroEnCurso = (selected?.payment?.refunds || []).some((r) =>
    ["pending", "processing"].includes(String(r.status).toLowerCase()),
  );
  const puedeReintegrar =
    SHOP_CAPS.reintegros &&
    REINTEGRABLES.includes(selected?.status) &&
    selected?.payment?.status !== "refunded" &&
    !reintegroEnCurso;

  const count = (st) => counts[st] ?? "—";

  function abrir(order) {
    setSelectedId(order.id);
    setNuevoEstado("");
  }

  async function guardarEstado() {
    if (!nuevoEstado) return;
    if (nuevoEstado === "cancelled") {
      const ok = await confirm.ask({
        title: "Cancelar pedido",
        message: `¿Cancelar el pedido ${selected.number}? Si estaba pago, el stock vuelve al inventario. El reintegro del dinero se hace desde Mercado Pago.`,
        confirmLabel: "Cancelar pedido",
      });
      if (!ok) return;
    }
    setBusy("estado");
    try {
      await dispatch(updateOrderStatus({ id: selected.id, status: nuevoEstado })).unwrap();
      toast.push({ type: "success", message: `Pedido ${selected.number}: ${estadoPedido(nuevoEstado).label}` });
      setNuevoEstado("");
      cargar(); /* actualiza tarjetas y la página (el pedido puede salir del filtro) */
    } catch (err) {
      toast.push({ type: "error", message: err.message });
    } finally {
      setBusy(null);
    }
  }

  async function generarEnvio() {
    setBusy("envio");
    try {
      const order = await dispatch(createOrderShipment(selected.id)).unwrap();
      toast.push({
        type: "success",
        message: `Envío generado. Seguimiento: ${order.shipping.trackingNumber}`,
      });
    } catch (err) {
      toast.push({ type: "error", message: err.message });
    } finally {
      setBusy(null);
    }
  }

  async function descargarEtiqueta() {
    setBusy("etiqueta");
    try {
      const url = await adminOrdersService.labelUrl(selected.id);
      const a = document.createElement("a");
      a.href = url;
      a.download = `etiqueta-${selected.number}${USE_MOCKS ? ".txt" : ".pdf"}`;
      a.target = "_blank";
      a.rel = "noopener";
      a.click();
    } catch (err) {
      toast.push({ type: "error", message: err.message });
    } finally {
      setBusy(null);
    }
  }

  /* Backend real: cancela un pedido que espera el pago y libera el stock reservado. */
  async function cancelarPendiente() {
    const ok = await confirm.ask({
      title: "Cancelar pedido",
      message: `¿Cancelar el pedido ${selected.number}? Todavía no se pagó: el stock reservado vuelve a estar disponible.`,
      confirmLabel: "Cancelar pedido",
    });
    if (!ok) return;
    setBusy("cancelar");
    try {
      await adminOrdersService.cancel(selected.id);
      toast.push({ type: "success", message: `Pedido ${selected.number} cancelado.` });
      cargar();
    } catch (err) {
      toast.push({ type: "error", message: err.message });
    } finally {
      setBusy(null);
    }
  }

  /* Backend real: reintegro total por Mercado Pago. */
  async function reintegrar() {
    const ok = await confirm.ask({
      title: "Reintegrar el pago",
      message: `¿Devolver ${formatPrecio(selected.total)} del pedido ${selected.number}? El dinero vuelve al comprador por Mercado Pago. Puede quedar "en proceso" unos minutos.`,
      confirmLabel: "Reintegrar",
    });
    if (!ok) return;
    setBusy("reintegro");
    try {
      const r = await adminOrdersService.refund(selected.id, { reason: "Reintegro desde el panel" });
      /* Con la misma Idempotency-Key, el backend devuelve el reintegro ya guardado con 201, aunque
         haya quedado FAILED (commerce.service.ts:366-368 y recordUnconfirmedRefund): mirar su estado. */
      const estado = String(r?.status || "").toUpperCase();
      toast.push(
        estado === "FAILED"
          ? { type: "error", message: "Mercado Pago no hizo el reintegro. Probá de nuevo en unos minutos." }
          : {
              type: "success",
              message: estado === "PROCESSED" ? "Reintegro hecho." : "Reintegro pedido a Mercado Pago: queda en proceso.",
            },
      );
      cargar();
    } catch (err) {
      toast.push({ type: "error", message: err.message });
    } finally {
      setBusy(null);
    }
  }

  async function reiniciarSimulacion() {
    const ok = await confirm.ask({
      title: "Reiniciar simulación",
      message: "Se borran los pedidos simulados y el stock vuelve a los valores iniciales.",
      confirmLabel: "Reiniciar",
    });
    if (!ok) return;
    mockControls.reset();
    cargar();
    toast.push({ type: "success", message: "Datos de simulación reiniciados." });
  }

  const columns = [
    {
      key: "number",
      label: "Pedido",
      render: (o) => (
        <button type="button" className="font-medium text-[var(--admin-accent)] hover:underline" onClick={() => abrir(o)}>
          {o.number}
        </button>
      ),
    },
    { key: "createdAt", label: "Fecha", render: (o) => <span className="whitespace-nowrap">{formatFecha(o.createdAt)}</span> },
    {
      key: "buyer",
      label: "Comprador",
      render: (o) => (
        <span>
          {o.buyer.firstName} {o.buyer.lastName}
          <span className="block text-xs text-[var(--admin-text-muted)]">{o.buyer.email}</span>
        </span>
      ),
    },
    { key: "total", label: "Total", render: (o) => formatPrecio(o.total) },
    { key: "envio", label: "Entrega", render: envioResumen },
    { key: "status", label: "Estado", render: (o) => <OrderBadge status={o.status} /> },
    {
      key: "acciones",
      label: "",
      render: (o) => (
        <AdminButton variante="secondary" tamano="sm" onClick={() => abrir(o)}>
          Ver
        </AdminButton>
      ),
    },
  ];

  const tieneEnvioAndreani = selected?.shipping && selected.shipping.type !== "pickup";

  return (
    <div>
      {confirm.dialog}
      <AdminPageHeader
        title="Pedidos"
        subtitle={
          SHOP_CAPS.envio
            ? "Compras de la tienda: estado del pago, preparación y envío por Andreani."
            : "Compras de la tienda: estado del pago. La entrega se coordina con el comprador."
        }
        actions={
          <>
            <AdminButton variante="secondary" onClick={cargar} disabled={status === "loading"}>
              {status === "loading" ? "Actualizando…" : "Actualizar"}
            </AdminButton>
            {USE_MOCKS ? (
              <AdminButton variante="ghost" onClick={reiniciarSimulacion}>
                Reiniciar simulación
              </AdminButton>
            ) : null}
          </>
        }
      />

      {USE_MOCKS ? (
        <div className="mb-4">
          <AdminAlert>
            Modo simulación: los pedidos salen de compras hechas en la tienda de este navegador.
          </AdminAlert>
        </div>
      ) : null}

      <div className={`mb-6 grid gap-3 sm:grid-cols-2 ${TARJETAS.length > 2 ? "lg:grid-cols-4" : ""}`}>
        {TARJETAS.map((t) => (
          <AdminStatCard key={t.estado} label={t.label} value={count(t.estado)} hint={t.hint} />
        ))}
      </div>

      {error && status === "failed" ? (
        <div className="mb-4">
          <AdminAlert type="error">{error}</AdminAlert>
        </div>
      ) : null}

      <AdminToolbar
        search={
          <AdminSearch
            value={servidor.query}
            onChange={servidor.setQuery}
            placeholder="Buscar por número de pedido o email…"
          />
        }
      >
        <AdminSelect
          value={filtroEstado}
          onChange={(e) => {
            setFiltroEstado(e.target.value);
            resetPage();
          }}
          aria-label="Filtrar por estado"
          className="!w-auto"
        >
          <option value="">Todos los estados</option>
          {Object.entries(ESTADOS_PEDIDO)
            .filter(([key]) => estadoVisible(key))
            .map(([key, { label }]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
        </AdminSelect>
      </AdminToolbar>

      <AdminTable
        columns={columns}
        rows={items}
        empty={
          status === "loading"
            ? "Cargando pedidos…"
            : servidor.query || filtroEstado
              ? "No hay pedidos con esos filtros."
              : "Todavía no hay pedidos."
        }
      />
      <AdminPagination {...servidor.paginacion(total)} />

      <AdminModal
        open={Boolean(selected)}
        title={selected ? `Pedido ${selected.number}` : ""}
        subtitle={selected ? formatFecha(selected.createdAt) : ""}
        onClose={() => setSelectedId(null)}
        footer={
          <AdminButton variante="secondary" onClick={() => setSelectedId(null)}>
            Cerrar
          </AdminButton>
        }
      >
        {selected ? (
          <div className="flex flex-col gap-6 text-sm">
            <div className="flex flex-wrap items-center gap-3">
              <OrderBadge status={selected.status} />
              <span className="text-[var(--admin-text-muted)]">
                Pago en Mercado Pago: {ESTADOS_PAGO[selected.payment?.status] || selected.payment?.status || "—"}
              </span>
            </div>

            <section>
              <h3 className="mb-2 font-semibold">Comprador</h3>
              <p>
                {selected.buyer.firstName} {selected.buyer.lastName}
                {selected.buyer.dni ? ` · DNI ${selected.buyer.dni}` : ""}
              </p>
              <p>
                {selected.buyer.email} · {selected.buyer.phone}
              </p>
            </section>

            <section>
              <h3 className="mb-2 font-semibold">Productos</h3>
              <ul className="flex flex-col gap-1">
                {selected.items.map((i) => (
                  <li key={i.variantId} className="flex justify-between gap-3">
                    <span>
                      {i.quantity} × {i.productName}
                      {i.variantName ? ` (${i.variantName})` : ""}
                      {i.fulfillment === "digital" ? " · digital" : ""}
                      {i.sku ? <span className="text-xs text-[var(--admin-text-muted)]"> · {i.sku}</span> : null}
                      {i.components?.length ? (
                        <span className="mt-0.5 block text-xs text-[var(--admin-text-muted)]">
                          Armar con:{" "}
                          {i.components
                            .map((c) => `${c.quantity} × ${c.productName}${c.variantName ? ` (${c.variantName})` : ""}`)
                            .join(", ")}
                        </span>
                      ) : null}
                    </span>
                    <span>{formatPrecio(i.total)}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-2 border-t border-[var(--admin-border)] pt-2">
                <p className="flex justify-between">
                  <span>Envío</span>
                  <span>{formatPrecio(selected.shippingCost)}</span>
                </p>
                <p className="flex justify-between font-semibold">
                  <span>Total cobrado</span>
                  <span>{formatPrecio(selected.total)}</span>
                </p>
              </div>
            </section>

            {selected.shipping ? (
              <section>
                <h3 className="mb-2 font-semibold">Envío</h3>
                <p>{selected.shipping.optionName}</p>
                <p className="text-[var(--admin-text-muted)]">
                  {selected.shipping.type === "home" && selected.shipping.address
                    ? `${selected.shipping.address.street} ${selected.shipping.address.number} ${selected.shipping.address.apartment || ""}, ${selected.shipping.address.city}, ${selected.shipping.address.province} (CP ${selected.shipping.postalCode})`
                    : selected.shipping.type === "branch"
                      ? `${selected.shipping.branch?.name} — ${selected.shipping.branch?.address}`
                      : selected.shipping.pickupAddress}
                </p>
                {selected.shipping.trackingNumber ? (
                  <p className="mt-1">
                    Seguimiento Andreani: <strong>{selected.shipping.trackingNumber}</strong>
                  </p>
                ) : null}
                {tieneEnvioAndreani ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {!selected.shipping.trackingNumber ? (
                      <AdminButton
                        onClick={generarEnvio}
                        disabled={busy != null || !["paid", "preparing"].includes(selected.status)}
                        title={
                          ["paid", "preparing"].includes(selected.status)
                            ? undefined
                            : "Solo para pedidos pagos"
                        }
                      >
                        {busy === "envio" ? "Generando…" : "Generar envío Andreani"}
                      </AdminButton>
                    ) : null}
                    {selected.shipping.labelAvailable ? (
                      <AdminButton variante="secondary" onClick={descargarEtiqueta} disabled={busy != null}>
                        {busy === "etiqueta" ? "Descargando…" : "Descargar etiqueta"}
                      </AdminButton>
                    ) : null}
                  </div>
                ) : null}
              </section>
            ) : null}

            {transiciones.length ? (
              <section>
                <h3 className="mb-2 font-semibold">Cambiar estado</h3>
                <div className="flex flex-wrap items-end gap-2">
                  <AdminField label="Nuevo estado" className="min-w-[12rem] flex-1">
                    <AdminSelect value={nuevoEstado} onChange={(e) => setNuevoEstado(e.target.value)}>
                      <option value="">Elegí…</option>
                      {transiciones.map((st) => (
                        <option key={st} value={st}>
                          {estadoPedido(st).label}
                        </option>
                      ))}
                    </AdminSelect>
                  </AdminField>
                  <AdminButton onClick={guardarEstado} disabled={!nuevoEstado || busy != null}>
                    {busy === "estado" ? "Guardando…" : "Guardar"}
                  </AdminButton>
                </div>
              </section>
            ) : null}

            {!selected.shipping && !SHOP_CAPS.envio ? (
              <section>
                <h3 className="mb-2 font-semibold">Envío</h3>
                <p className="text-[var(--admin-text-muted)]">
                  A coordinar con el comprador por email o teléfono: el checkout todavía no pide dirección.
                </p>
              </section>
            ) : null}

            {selected.payment?.refunds?.length ? (
              <section>
                <h3 className="mb-2 font-semibold">Reintegros</h3>
                <ul className="flex flex-col gap-1">
                  {selected.payment.refunds.map((r) => (
                    <li key={r.id} className="flex justify-between gap-3">
                      <span>
                        {formatFecha(r.createdAt)} · {ESTADOS_REINTEGRO[String(r.status).toLowerCase()] || r.status}
                      </span>
                      <span>{formatPrecio(r.amount)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {reintegroEnCurso ? (
              <p className="text-sm text-[var(--admin-text-muted)]" role="status">
                Hay un reintegro en proceso. Cuando Mercado Pago lo confirme vas a poder hacer otro si hace falta.
              </p>
            ) : null}

            {puedeCancelar || puedeReintegrar ? (
              <section>
                <h3 className="mb-2 font-semibold">Acciones</h3>
                <div className="flex flex-wrap gap-2">
                  {puedeCancelar ? (
                    <AdminButton variante="danger" onClick={cancelarPendiente} disabled={busy != null}>
                      {busy === "cancelar" ? "Cancelando…" : "Cancelar pedido"}
                    </AdminButton>
                  ) : null}
                  {puedeReintegrar ? (
                    <AdminButton variante="secondary" onClick={reintegrar} disabled={busy != null}>
                      {busy === "reintegro" ? "Pidiendo reintegro…" : "Reintegrar el pago"}
                    </AdminButton>
                  ) : null}
                </div>
              </section>
            ) : null}

            {selected.history?.length ? (
            <section>
              <h3 className="mb-2 font-semibold">Historial</h3>
              <ol className="flex flex-col gap-1 text-[var(--admin-text-muted)]">
                {[...selected.history].reverse().map((h, idx) => (
                  <li key={`${h.at}-${idx}`}>
                    {formatFecha(h.at)} — {h.note || estadoPedido(h.status).label}
                  </li>
                ))}
              </ol>
            </section>
            ) : null}
          </div>
        ) : null}
      </AdminModal>
    </div>
  );
}
