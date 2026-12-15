import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  adminDeleteComment,
  adminRestoreComment,
  fetchAdminUserDetail,
  fetchCommunityUsers,
  reactivateCommunityUser,
  setUserTrusted,
  suspendCommunityUser,
} from "../../../redux/slices/communityAdminSlice";
import { useServerPagination } from "../../hooks/useServerPagination";
import { AdminButton } from "../AdminButton";
import { useAdminConfirm } from "../AdminConfirm";
import { useAdminToast } from "../AdminToast";
import { AdminModal } from "../AdminModal";
import { AdminAlert, AdminBadge, AdminField, AdminPagination, AdminSearch, AdminSelect, AdminTable, AdminToolbar } from "../AdminForm";
import { formatFechaLarga, formatHace } from "../../../utils/comunidad";
import { COMMUNITY_CAPS as CAPS } from "../../../services";
import { LinkSitio, ModalNota, TIPO_DENUNCIA, motivo } from "./compartido";

/* ---------- Usuarios ---------- */

export function CommunityUsersTab() {
  const dispatch = useDispatch();
  const toast = useAdminToast();
  const confirm = useAdminConfirm();
  const { items, total, status, error } = useSelector((s) => s.communityAdmin.usuarios);
  const [estado, setEstado] = useState("");
  const [detalle, setDetalle] = useState(null);
  const [suspender, setSuspender] = useState(null);
  const [dias, setDias] = useState("7");
  /* Búsqueda y paginación en el servidor. El filtro por estado: en el servidor si lo soporta
     (simulación), si no sobre la página actual (backend real, ver CAPS.filtrarUsuariosPorEstado). */
  const servidor = useServerPagination();
  const { page, pageSize, search, resetPage } = servidor;
  const filtrados = useMemo(() => (estado ? items.filter((u) => u.status === estado) : items), [items, estado]);

  const cargar = useCallback(
    () => dispatch(fetchCommunityUsers({ q: search, status: estado || undefined, page, pageSize })),
    [dispatch, search, estado, page, pageSize],
  );
  useEffect(() => {
    cargar();
  }, [cargar]);

  const pedidoUsuario = useRef(0);

  async function abrir(u) {
    const actual = ++pedidoUsuario.current;
    setDetalle({ ...u, posts: null });
    try {
      const data = await dispatch(fetchAdminUserDetail(u.id)).unwrap();
      if (pedidoUsuario.current === actual) setDetalle(data);
    } catch (err) {
      if (pedidoUsuario.current === actual) toast.push({ type: "error", message: err.message });
    }
  }

  async function refrescarDetalle(id) {
    if (detalle?.id === id) setDetalle(await dispatch(fetchAdminUserDetail(id)).unwrap());
  }

  async function confianza(u) {
    try {
      await dispatch(setUserTrusted({ id: u.id, canPublishDirectly: !u.canPublishDirectly })).unwrap();
      toast.push({ type: "success", message: u.canPublishDirectly ? "Sus publicaciones vuelven a revisión." : "Marcado como de confianza: publica sin revisión." });
      refrescarDetalle(u.id);
    } catch (err) {
      toast.push({ type: "error", message: err.message });
    }
  }

  async function reactivar(u) {
    const ok = await confirm.ask({ title: "Reactivar cuenta", message: `¿Reactivar a @${u.username}?`, confirmLabel: "Reactivar", confirmVariant: "primary" });
    if (!ok) return;
    try {
      await dispatch(reactivateCommunityUser(u.id)).unwrap();
      toast.push({ type: "success", message: "Cuenta reactivada." });
      refrescarDetalle(u.id);
    } catch (err) {
      toast.push({ type: "error", message: err.message });
    }
  }

  async function confirmarSuspension(reason) {
    try {
      await dispatch(
        suspendCommunityUser({ id: suspender.id, days: dias === "perm" ? null : Number(dias), reason: reason || undefined }),
      ).unwrap();
      toast.push({ type: "success", message: `@${suspender.username} suspendido.` });
      refrescarDetalle(suspender.id);
      setSuspender(null);
    } catch (err) {
      toast.push({ type: "error", message: err.message });
    }
  }

  async function moderarComentario(c) {
    try {
      if (c.status === "HIDDEN") await dispatch(adminRestoreComment(c.id)).unwrap();
      else await dispatch(adminDeleteComment(c.id)).unwrap();
      toast.push({ type: "success", message: c.status === "HIDDEN" ? "Comentario visible de nuevo." : "Comentario eliminado." });
      refrescarDetalle(detalle.id);
    } catch (err) {
      toast.push({ type: "error", message: err.message });
    }
  }

  const columns = [
    {
      key: "user",
      label: "Usuario",
      render: (u) => (
        <button type="button" className="text-left" onClick={() => abrir(u)}>
          <span className="block font-medium text-[var(--admin-accent)] hover:underline">{u.displayName}</span>
          <span className="text-xs text-[var(--admin-text-muted)]">@{u.username} · {u.email}</span>
        </button>
      ),
    },
    { key: "createdAt", label: "Alta", render: (u) => <span className="whitespace-nowrap">{formatHace(u.createdAt)}</span> },
    ...(CAPS.detalleCompletoUsuario
      ? [
          { key: "posts", label: "Publicaciones", render: (u) => u.stats?.posts ?? "—" },
          { key: "reports", label: "Denuncias", render: (u) => (u.reportsReceived ? <span className="text-[var(--admin-warning)]">{u.reportsReceived}</span> : 0) },
        ]
      : []),
    {
      key: "status",
      label: "Estado",
      render: (u) => (
        <span className="flex flex-col items-start gap-1">
          <AdminBadge status={u.status} />
          {u.canPublishDirectly ? <span className="text-xs text-[var(--admin-success)]">De confianza</span> : null}
          {!u.emailVerified ? <span className="text-xs text-[var(--admin-text-muted)]">Email sin confirmar</span> : null}
        </span>
      ),
    },
    {
      key: "acciones",
      label: "",
      render: (u) => (
        <AdminButton variante="secondary" tamano="sm" onClick={() => abrir(u)}>
          Ver
        </AdminButton>
      ),
    },
  ];

  return (
    <div>
      {confirm.dialog}
      <AdminToolbar search={<AdminSearch value={servidor.query} onChange={servidor.setQuery} placeholder="Buscar por nombre, usuario o email…" />}>
        <AdminSelect
          value={estado}
          onChange={(e) => {
            setEstado(e.target.value);
            resetPage();
          }} aria-label="Filtrar por estado" className="!w-auto">
          <option value="">Todos</option>
          <option value="ACTIVE">Activos</option>
          <option value="SUSPENDED">Suspendidos</option>
        </AdminSelect>
      </AdminToolbar>
      {status === "failed" ? <div className="mb-4"><AdminAlert type="error">{error}</AdminAlert></div> : null}
      {estado && !CAPS.filtrarUsuariosPorEstado ? (
        <p className="mb-2 text-xs text-[var(--admin-text-muted)]">
          El filtro por estado se aplica sobre la página que estás viendo (el servidor todavía no filtra por estado).
        </p>
      ) : null}
      <AdminTable columns={columns} rows={filtrados} empty={status === "loading" ? "Cargando…" : "No hay usuarios con esos filtros."} />
      <AdminPagination {...servidor.paginacion(total)} />

      <AdminModal
        open={Boolean(detalle)}
        title={detalle ? `${detalle.displayName} (@${detalle.username})` : ""}
        subtitle={detalle ? `${detalle.email} · alta ${formatFechaLarga(detalle.createdAt)}` : ""}
        onClose={() => setDetalle(null)}
        footer={
          detalle ? (
            <div className="flex w-full flex-wrap justify-between gap-2">
              <AdminButton variante="secondary" onClick={() => setDetalle(null)}>
                Cerrar
              </AdminButton>
              <div className="flex flex-wrap gap-2">
                <AdminButton variante="secondary" onClick={() => confianza(detalle)}>
                  {detalle.canPublishDirectly ? "Quitar “de confianza”" : "Marcar de confianza"}
                </AdminButton>
                {detalle.status === "SUSPENDED" ? (
                  <AdminButton onClick={() => reactivar(detalle)}>Reactivar</AdminButton>
                ) : (
                  <AdminButton variante="danger-solid" onClick={() => setSuspender(detalle)}>
                    Suspender
                  </AdminButton>
                )}
              </div>
            </div>
          ) : null
        }
      >
        {detalle ? (
          <div className="flex flex-col gap-5 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <AdminBadge status={detalle.status} />
              {detalle.status === "SUSPENDED" ? (
                <span className="text-[var(--admin-text-muted)]">
                  {detalle.suspendedUntil ? `hasta el ${formatFechaLarga(detalle.suspendedUntil)}` : "permanente"}
                  {detalle.suspensionReason ? ` · ${detalle.suspensionReason}` : ""}
                </span>
              ) : null}
              <span className="text-[var(--admin-text-muted)]">
                {detalle.canPublishDirectly
                  ? "Publica sin revisión"
                  : detalle.approvedPostsCount != null
                    ? `Publica con revisión (${detalle.approvedPostsCount} aprobadas)`
                    : "Publica con revisión"}
              </span>
            </div>
            <LinkSitio to={`/comunidad/u/${detalle.username}`}>Ver perfil público</LinkSitio>
            {!detalle.posts ? (
              <p>Cargando…</p>
            ) : (
              <>
                <section>
                  <h3 className="mb-2 font-semibold">
                    {CAPS.detalleCompletoUsuario ? `Publicaciones (${detalle.posts.length})` : `Publicaciones visibles (${detalle.posts.length})`}
                  </h3>
                  {detalle.posts.length ? (
                    <ul className="flex flex-col gap-1">
                      {detalle.posts.map((p) => (
                        <li key={p.id} className="flex flex-wrap items-center gap-2">
                          <AdminBadge status={p.status} /> {p.title}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[var(--admin-text-muted)]">Sin publicaciones.</p>
                  )}
                </section>
                {detalle.comments ? (
                <section>
                  <h3 className="mb-2 font-semibold">Últimos comentarios</h3>
                  {detalle.comments.length ? (
                    <ul className="flex flex-col gap-2">
                      {detalle.comments.map((c) => (
                        <li key={c.id} className="flex flex-wrap items-start justify-between gap-2">
                          <span className="min-w-0 flex-1">
                            {c.status === "DELETED" ? <em>Eliminado</em> : `“${c.body}”`}
                            <span className="block text-xs text-[var(--admin-text-muted)]">
                              en {c.postTitle} · {formatHace(c.createdAt)} {c.status === "HIDDEN" ? "· oculto por denuncias" : ""}
                            </span>
                          </span>
                          {c.status !== "DELETED" ? (
                            <AdminButton variante={c.status === "HIDDEN" ? "secondary" : "danger"} tamano="sm" onClick={() => moderarComentario(c)}>
                              {c.status === "HIDDEN" ? "Mostrar" : "Eliminar"}
                            </AdminButton>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[var(--admin-text-muted)]">Sin comentarios.</p>
                  )}
                </section>
                ) : null}
                {detalle.reportsReceived ? (
                <section>
                  <h3 className="mb-2 font-semibold">Denuncias recibidas</h3>
                  {detalle.reportsReceived.length ? (
                    <ul className="flex flex-col gap-1">
                      {detalle.reportsReceived.map((r) => (
                        <li key={r.id}>
                          {TIPO_DENUNCIA[r.targetType]} · {motivo(r.reason)} · @{r.reporter?.username} · {formatHace(r.createdAt)} · {r.status.toLowerCase()}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[var(--admin-text-muted)]">Sin denuncias.</p>
                  )}
                </section>
                ) : null}
              </>
            )}
          </div>
        ) : null}
      </AdminModal>

      <ModalNota
        open={Boolean(suspender)}
        layer="confirm"
        title={`Suspender a @${suspender?.username || ""}`}
        label={CAPS.detalleCompletoUsuario ? "Motivo (se le manda por email)" : "Motivo (para el registro del equipo)"}
        conNota={Boolean(CAPS.motivoSuspension)}
        aviso="El motivo todavía no se guarda en el sistema: si hace falta, anotalo aparte."
        confirmLabel="Suspender"
        onClose={() => setSuspender(null)}
        onConfirm={confirmarSuspension}
      >
        <AdminField label="Duración">
          <AdminSelect value={dias} onChange={(e) => setDias(e.target.value)}>
            <option value="7">7 días</option>
            <option value="30">30 días</option>
            <option value="perm">Permanente</option>
          </AdminSelect>
        </AdminField>
      </ModalNota>
    </div>
  );
}
