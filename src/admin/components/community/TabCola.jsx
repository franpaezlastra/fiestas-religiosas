import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  approvePost,
  fetchAdminPostDetail,
  fetchModerationPosts,
  rejectPost,
  removePost,
  restorePost,
} from "../../../redux/slices/communityAdminSlice";
import { useServerPagination } from "../../hooks/useServerPagination";
import { AdminButton } from "../AdminButton";
import { useAdminToast } from "../AdminToast";
import { AdminModal } from "../AdminModal";
import { AdminAlert, AdminBadge, AdminPagination, AdminSearch, AdminSelect, AdminTable, AdminToolbar } from "../AdminForm";
import { formatFechaLarga, formatHace } from "../../../utils/comunidad";
import { COMMUNITY_CAPS as CAPS } from "../../../services";
import { ACCIONES_LOG, LinkSitio, ModalNota, motivo } from "./compartido";

/* ---------- Cola de moderación ---------- */

/* El backend no busca en la cola: se filtra la página que se está viendo. */
const filterPosts = (list, q) =>
  !q ? list : list.filter((p) => p.title.toLowerCase().includes(q) || p.author?.username?.includes(q));

export function ModerationQueueTab() {
  const dispatch = useDispatch();
  const toast = useAdminToast();
  const { items, total, status, error } = useSelector((s) => s.communityAdmin.cola);
  const [estado, setEstado] = useState("PENDING");
  const [detalle, setDetalle] = useState(null);
  const [cargandoDetalle, setCargandoDetalle] = useState(false);
  const [nota, setNota] = useState(null); // "reject" | "remove"
  /* Paginación en el servidor; la búsqueda filtra solo la página actual */
  const servidor = useServerPagination();
  const { page, pageSize, setPage, resetPage } = servidor;
  const [buscar, setBuscar] = useState("");
  const visibles = useMemo(() => filterPosts(items, buscar.trim().toLowerCase()), [items, buscar]);
  /* Descarta respuestas de un detalle que ya se cerró o se moderó */
  const pedido = useRef(0);

  const cargar = useCallback(
    () => dispatch(fetchModerationPosts({ status: estado, page, pageSize })),
    [dispatch, estado, page, pageSize],
  );
  useEffect(() => {
    cargar();
  }, [cargar]);

  /* Si se moderó lo último de una página, volver a la anterior */
  useEffect(() => {
    if (status === "succeeded" && !items.length && page > 1) setPage(page - 1);
  }, [status, items.length, page, setPage]);

  async function abrir(post) {
    const actual = ++pedido.current;
    setCargandoDetalle(true);
    setDetalle({ ...post, images: [] });
    try {
      const data = await dispatch(fetchAdminPostDetail(post.id)).unwrap();
      if (pedido.current === actual) setDetalle(data);
    } catch (err) {
      if (pedido.current !== actual) return;
      toast.push({ type: "error", message: err.message });
      setDetalle(null);
    } finally {
      if (pedido.current === actual) setCargandoDetalle(false);
    }
  }

  function cerrar() {
    pedido.current += 1;
    setDetalle(null);
    setCargandoDetalle(false);
  }

  async function accion(thunk, arg, mensaje) {
    try {
      await dispatch(thunk(arg)).unwrap();
      toast.push({ type: "success", message: mensaje });
      cerrar();
      setNota(null);
      cargar(); /* rellena la página con lo que sigue en la cola */
    } catch (err) {
      toast.push({ type: "error", message: err.message });
    }
  }

  const columns = [
    {
      key: "title",
      label: "Publicación",
      render: (p) => (
        <button type="button" className="text-left" onClick={() => abrir(p)}>
          <span className="flex items-center gap-3">
            {p.cover ? <img src={p.cover.url} alt="" className="h-10 w-14 shrink-0 object-cover" style={{ borderRadius: "var(--radius-sm)" }} /> : null}
            <span>
              <span className="block font-medium text-[var(--admin-accent)] hover:underline">{p.title}</span>
              <span className="text-xs text-[var(--admin-text-muted)]">{p.celebration?.name || "Sin fiesta"}{p.imageCount != null ? ` · ${p.imageCount} fotos` : ""}</span>
            </span>
          </span>
        </button>
      ),
    },
    {
      key: "author",
      label: "Autor",
      render: (p) => (
        <span>
          {p.author?.displayName}
          <span className="block text-xs text-[var(--admin-text-muted)]">@{p.author?.username}</span>
        </span>
      ),
    },
    { key: "createdAt", label: "Enviada", render: (p) => <span className="whitespace-nowrap">{formatHace(p.createdAt)}</span> },
    {
      key: "status",
      label: "Estado",
      render: (p) => (
        <span className="flex flex-col items-start gap-1">
          <AdminBadge status={p.status} />
          {p.hidden ? <span className="text-xs text-[var(--admin-danger)]">Oculta por denuncias</span> : null}
          {p.reportCount ? <span className="text-xs text-[var(--admin-warning)]">{p.reportCount} denuncias</span> : null}
        </span>
      ),
    },
    {
      key: "acciones",
      label: "",
      render: (p) => (
        <AdminButton variante="secondary" tamano="sm" onClick={() => abrir(p)}>
          Revisar
        </AdminButton>
      ),
    },
  ];

  return (
    <div>
      <AdminToolbar search={<AdminSearch value={buscar} onChange={setBuscar} placeholder="Buscar en esta página por título o autor…" />}>
        {CAPS.moderarTodosLosEstados ? (
        <AdminSelect
          value={estado}
          onChange={(e) => {
            setEstado(e.target.value);
            resetPage();
          }} aria-label="Filtrar por estado" className="!w-auto">
          <option value="PENDING">En revisión</option>
          <option value="PUBLISHED">Publicadas</option>
          <option value="REJECTED">Rechazadas</option>
          <option value="REMOVED">Dadas de baja</option>
        </AdminSelect>
        ) : null}
        <AdminButton variante="secondary" onClick={cargar} disabled={status === "loading"}>
          Actualizar
        </AdminButton>
      </AdminToolbar>
      {status === "failed" ? <div className="mb-4"><AdminAlert type="error">{error}</AdminAlert></div> : null}
      <AdminTable
        columns={columns}
        rows={visibles}
        empty={status === "loading" ? "Cargando…" : estado === "PENDING" ? "No hay publicaciones esperando revisión. ¡Al día!" : "No hay publicaciones en este estado."}
      />
      <AdminPagination {...servidor.paginacion(total)} />

      <AdminModal
        open={Boolean(detalle)}
        title={detalle?.title || ""}
        subtitle={detalle ? `@${detalle.author?.username} · ${formatFechaLarga(detalle.createdAt)}` : ""}
        onClose={cerrar}
        footer={
          detalle ? (
            <div className="flex w-full flex-wrap justify-between gap-2">
              <AdminButton variante="secondary" onClick={cerrar}>
                Cerrar
              </AdminButton>
              <fieldset disabled={cargandoDetalle} className="flex flex-wrap gap-2 disabled:opacity-60">
                {detalle.status === "PENDING" ? (
                  <>
                    <AdminButton variante="danger" onClick={() => setNota("reject")}>
                      Rechazar
                    </AdminButton>
                    <AdminButton onClick={() => accion(approvePost, detalle.id, "Publicación aprobada.")}>Aprobar y publicar</AdminButton>
                  </>
                ) : null}
                {detalle.status === "PUBLISHED" && CAPS.quitarYRestaurarPublicaciones ? (
                  <>
                    {detalle.hidden ? (
                      <AdminButton variante="secondary" onClick={() => accion(restorePost, detalle.id, "Publicación visible de nuevo.")}>
                        Volver a mostrar
                      </AdminButton>
                    ) : null}
                    <AdminButton variante="danger" onClick={() => setNota("remove")}>
                      Dar de baja
                    </AdminButton>
                  </>
                ) : null}
                {["REMOVED", "REJECTED"].includes(detalle.status) && CAPS.quitarYRestaurarPublicaciones ? (
                  <AdminButton variante="secondary" onClick={() => accion(restorePost, detalle.id, "Publicación restaurada.")}>
                    Restaurar y publicar
                  </AdminButton>
                ) : null}
              </fieldset>
            </div>
          ) : null
        }
      >
        {detalle ? (
          <div className="flex flex-col gap-5 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <AdminBadge status={detalle.status} />
              {detalle.author ? (
                <span className="text-[var(--admin-text-muted)]">
                  {[
                    detalle.author.displayName,
                    detalle.author.email,
                    detalle.author.canPublishDirectly ? "de confianza" : detalle.author.approvedPostsCount != null ? `${detalle.author.approvedPostsCount} aprobadas` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              ) : null}
            </div>
            {detalle.moderationNote ? <AdminAlert>Nota enviada al autor: {detalle.moderationNote}</AdminAlert> : null}
            <p className="text-[var(--admin-text-muted)]">
              {[detalle.celebration?.name, detalle.province?.name, detalle.yearAttended ? `fue en ${detalle.yearAttended}` : null, ...(detalle.people || []).map((p) => p.displayName)]
                .filter(Boolean)
                .join(" · ") || "Sin etiquetas"}
            </p>
            {cargandoDetalle ? (
              <p>Cargando vista previa…</p>
            ) : (
              <>
                {detalle.images?.length ? (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {detalle.images.map((img) => (
                      <figure key={img.id}>
                        <img src={img.url} alt={img.alt} className="aspect-[4/3] w-full object-cover" style={{ borderRadius: "var(--radius-sm)" }} />
                        <figcaption className="mt-1 text-xs text-[var(--admin-text-muted)]">
                          {img.alt || <em className="text-[var(--admin-danger)]">Sin descripción</em>}
                          {img.id === detalle.coverUploadId ? " · portada" : ""}
                        </figcaption>
                      </figure>
                    ))}
                  </div>
                ) : null}
                <div className="whitespace-pre-line leading-relaxed">{detalle.body}</div>
                {detalle.status === "PUBLISHED" ? <LinkSitio to={`/comunidad/p/${detalle.slug}`}>Ver en el sitio</LinkSitio> : null}
                {detalle.reports?.length ? (
                  <section>
                    <h3 className="mb-2 font-semibold">Denuncias</h3>
                    <ul className="flex flex-col gap-1">
                      {detalle.reports.map((r) => (
                        <li key={r.id}>
                          {motivo(r.reason)} — @{r.reporter?.username} · {formatHace(r.createdAt)} {r.status !== "OPEN" ? `(${r.status.toLowerCase()})` : ""}
                          {r.details ? <span className="block text-xs text-[var(--admin-text-muted)]">“{r.details}”</span> : null}
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}
                {detalle.history?.length ? (
                  <section>
                    <h3 className="mb-2 font-semibold">Historial</h3>
                    <ul className="flex flex-col gap-1 text-[var(--admin-text-muted)]">
                      {detalle.history.map((h, i) => (
                        <li key={`${h.at}-${i}`}>
                          {formatHace(h.at)} — {ACCIONES_LOG[h.action] || h.action}
                          {h.note ? `: ${h.note}` : ""}
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}
              </>
            )}
          </div>
        ) : null}
      </AdminModal>

      <ModalNota
        open={nota === "reject"}
        layer="confirm"
        title="Rechazar publicación"
        label="Motivo para el autor (lo va a ver en su cuenta y por email)"
        confirmLabel="Rechazar"
        onClose={() => setNota(null)}
        onConfirm={(note) => accion(rejectPost, { id: detalle.id, note }, "Publicación rechazada. Le avisamos al autor.")}
      />
      <ModalNota
        open={nota === "remove"}
        layer="confirm"
        title="Dar de baja la publicación"
        label="Motivo (queda en el historial)"
        confirmLabel="Dar de baja"
        onClose={() => setNota(null)}
        onConfirm={(note) => accion(removePost, { id: detalle.id, note }, "Publicación dada de baja.")}
      />
    </div>
  );
}
