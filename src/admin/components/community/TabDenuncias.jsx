import { useCallback, useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { fetchReportGroup, fetchReports, resolveReport } from "../../../redux/slices/communityAdminSlice";
import { AdminButton } from "../AdminButton";
import { useAdminConfirm } from "../AdminConfirm";
import { useAdminToast } from "../AdminToast";
import { AdminAlert, AdminBadge, AdminSelect, AdminTable, AdminToolbar } from "../AdminForm";
import { formatHace } from "../../../utils/comunidad";
import { COMMUNITY_CAPS as CAPS } from "../../../services";
import { LinkSitio, ModalNota, TIPO_DENUNCIA, motivo } from "./compartido";

/* ---------- Denuncias ---------- */

export function ReportsTab() {
  const dispatch = useDispatch();
  const toast = useAdminToast();
  const confirm = useAdminConfirm();
  const { items, status, error } = useSelector((s) => s.communityAdmin.reportes);
  const [tipo, setTipo] = useState("");
  const [estado, setEstado] = useState("OPEN");
  const [suspender, setSuspender] = useState(null);
  /* Grupos cuyo detalle se está pidiendo o falló: { [id]: "loading" | "failed" } */
  const [detalles, setDetalles] = useState({});

  /* El detalle (motivos y denunciantes) se pide al expandir el grupo, no al cargar la lista. */
  async function cargarDetalle(g) {
    if (g.reports || detalles[g.id] === "loading") return;
    setDetalles((d) => ({ ...d, [g.id]: "loading" }));
    try {
      await dispatch(fetchReportGroup(g.id)).unwrap();
      setDetalles((d) => ({ ...d, [g.id]: undefined }));
    } catch {
      setDetalles((d) => ({ ...d, [g.id]: "failed" }));
    }
  }

  const cargar = useCallback(() => dispatch(fetchReports({ status: estado, targetType: tipo || undefined })), [dispatch, estado, tipo]);
  useEffect(() => {
    cargar();
  }, [cargar]);

  async function resolver(grupo, action, note) {
    if (action === "REMOVE_CONTENT") {
      const ok = await confirm.ask({
        title: "Quitar contenido",
        message: `Se va a quitar ${grupo.targetType === "POST" ? "la publicación" : "el comentario"} y se cierran sus ${grupo.count} denuncias.`,
        confirmLabel: "Quitar",
      });
      if (!ok) return;
    }
    try {
      await dispatch(resolveReport({ id: grupo.id, action, note })).unwrap();
      toast.push({
        type: "success",
        message: action === "DISMISS" ? "Denuncias descartadas." : action === "SUSPEND_USER" ? "Usuario suspendido 7 días." : "Contenido quitado.",
      });
      setSuspender(null);
    } catch (err) {
      toast.push({ type: "error", message: err.message });
    }
  }

  return (
    <div>
      {confirm.dialog}
      <AdminToolbar>
        <AdminSelect value={tipo} onChange={(e) => setTipo(e.target.value)} aria-label="Tipo de contenido" className="!w-auto">
          <option value="">Todo</option>
          <option value="POST">Publicaciones</option>
          <option value="COMMENT">Comentarios</option>
          {CAPS.denunciarUsuarios ? <option value="USER">Usuarios</option> : null}
        </AdminSelect>
        {CAPS.historialDenuncias ? (
          <AdminSelect value={estado} onChange={(e) => setEstado(e.target.value)} aria-label="Estado" className="!w-auto">
            <option value="OPEN">Abiertas</option>
            <option value="DISMISSED">Descartadas</option>
            <option value="ACTIONED">Resueltas con acción</option>
          </AdminSelect>
        ) : null}
        <AdminButton variante="secondary" onClick={cargar}>
          Actualizar
        </AdminButton>
      </AdminToolbar>
      {status === "failed" ? <AdminAlert type="error">{error}</AdminAlert> : null}
      {status === "loading" && !items.length ? <p className="text-sm text-[var(--admin-text-muted)]">Cargando…</p> : null}
      {status === "succeeded" && !items.length ? (
        <AdminTable columns={[]} rows={[]} empty={estado === "OPEN" ? "No hay denuncias abiertas." : "No hay denuncias en este estado."} />
      ) : null}
      <ul className="flex flex-col gap-3">
        {items.map((g) => (
          <li key={g.id} className="border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4 text-sm" style={{ borderRadius: "var(--radius-md)" }}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--admin-text-muted)]">
                  {TIPO_DENUNCIA[g.targetType]} · {g.count} {g.count === 1 ? "denuncia" : "denuncias"}
                  {g.target?.hidden ? <span className="ml-2 text-[var(--admin-danger)]">· oculto automáticamente</span> : null}
                </p>
                {g.target?.missing ? (
                  <p className="mt-1 italic">El contenido ya no existe.</p>
                ) : g.targetType === "POST" ? (
                  <p className="mt-1 font-medium">{g.target.title}</p>
                ) : g.targetType === "COMMENT" ? (
                  <p className="mt-1">“{g.target.body || "Comentario eliminado"}” <span className="text-[var(--admin-text-muted)]">en {g.target.postTitle}</span></p>
                ) : (
                  <p className="mt-1 font-medium">
                    {g.target.displayName} (@{g.target.username}) <AdminBadge status={g.target.status} />
                  </p>
                )}
                {g.target?.author && g.targetType !== "USER" ? (
                  <p className="text-xs text-[var(--admin-text-muted)]">Autor: @{g.target.author.username}</p>
                ) : null}
                {g.reasons ? (
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {Object.entries(g.reasons).map(([reason, n]) => (
                      <li key={reason} className="admin-badge admin-badge--draft">
                        {motivo(reason)} {n > 1 ? `×${n}` : ""}
                      </li>
                    ))}
                  </ul>
                ) : null}
                <details className="mt-2" onToggle={(e) => e.currentTarget.open && cargarDetalle(g)}>
                  <summary className="cursor-pointer text-xs text-[var(--admin-accent)]">
                    {g.reports ? "Ver denuncias" : "Ver motivos y denunciantes"}
                  </summary>
                  {detalles[g.id] === "loading" ? (
                    <p className="mt-1 text-xs text-[var(--admin-text-muted)]" role="status">Cargando…</p>
                  ) : detalles[g.id] === "failed" ? (
                    <p className="mt-1 text-xs text-[var(--admin-danger)]" role="alert">
                      No pudimos cargar el detalle.{" "}
                      <button type="button" className="underline" onClick={() => cargarDetalle(g)}>
                        Reintentar
                      </button>
                    </p>
                  ) : g.reports ? (
                    <ul className="mt-1 flex flex-col gap-1 text-xs">
                      {g.reports.map((r) => (
                        <li key={r.id}>
                          @{r.reporter?.username} · {motivo(r.reason)} · {formatHace(r.createdAt)}
                          {r.details ? ` — “${r.details}”` : ""}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </details>
                {g.target?.url ? <p className="mt-2"><LinkSitio to={g.target.url}>Ver en el sitio</LinkSitio></p> : null}
              </div>
              {estado === "OPEN" ? (
                <div className="flex flex-wrap gap-2">
                  <AdminButton variante="secondary" tamano="sm" onClick={() => resolver(g, "DISMISS")}>
                    Descartar
                  </AdminButton>
                  {g.targetType !== "USER" && !g.target?.missing ? (
                    <AdminButton variante="danger" tamano="sm" onClick={() => resolver(g, "REMOVE_CONTENT")}>
                      Quitar contenido
                    </AdminButton>
                  ) : null}
                  {CAPS.suspenderDesdeDenuncia ? (
                    <AdminButton variante="danger-solid" tamano="sm" onClick={() => setSuspender(g)}>
                      Suspender usuario
                    </AdminButton>
                  ) : null}
                </div>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      <ModalNota
        open={Boolean(suspender)}
        title="Suspender usuario 7 días"
        label="Motivo (se le manda por email)"
        confirmLabel="Suspender"
        onClose={() => setSuspender(null)}
        onConfirm={(note) => resolver(suspender, "SUSPEND_USER", note)}
      >
        <p className="text-sm text-[var(--admin-text-muted)]">Para otra duración, usá la pestaña Usuarios.</p>
      </ModalNota>
    </div>
  );
}
