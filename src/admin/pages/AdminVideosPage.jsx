import { useCallback, useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  archiveVideo,
  createVideo,
  fetchAdminVideos,
  updateVideo,
} from "../../redux/slices/videosSlice";
import { videosService } from "../../services";
import { useAdminPagination } from "../hooks/useAdminPagination";
import { AdminButton } from "../components/AdminButton";
import { AdminActualizado, AdminVerEnSitio } from "../components/AdminListado";
import { useAdminCrud } from "../hooks/useAdminCrud";
import { ModoOrdenarBoton, ModoOrdenarLista, useModoOrdenar } from "../components/ModoOrdenar";
import { AdminModal, AdminModalActions } from "../components/AdminModal";
import { nextDisplayOrder } from "../components/AdminSortableList";
import { AdminEstadoPublicacion } from "../components/AdminEstadoPublicacion";
import { erroresDeApi } from "../hooks/useAdminFormulario";
import { conOtrosIdiomas } from "../utils/traducciones";
import {
  AdminAlert,
  AdminBadge,
  AdminField,
  AdminIconButton,
  AdminInput,
  AdminOpcionesAvanzadas,
  AdminPageHeader,
  AdminResumenErrores,
  AdminPagination,
  AdminSearch,
  AdminSection,
  AdminSelect,
  AdminStatCard,
  AdminTable,
  AdminTextarea,
  AdminToolbar,
  MSJ_FALTA,
} from "../components/AdminForm";

const ETIQUETAS = { externalId: "Link de YouTube", title: "Título", duracion: "Duración" };

/** "4:05" o "1:02:30" → segundos. Vacío → null. Inválido → NaN. */
function segundosDeDuracion(texto) {
  const t = String(texto || "").trim();
  if (!t) return null;
  if (/^\d+$/.test(t)) return Number(t) * 60;
  const partes = t.split(":").map((p) => p.trim());
  if (partes.some((p) => !/^\d+$/.test(p)) || partes.length > 3) return NaN;
  return partes.reduce((acc, p) => acc * 60 + Number(p), 0);
}

function duracionDeSegundos(seg) {
  if (seg == null || seg === "") return "";
  const n = Number(seg);
  const h = Math.floor(n / 3600);
  const m = Math.floor((n % 3600) / 60);
  const s2 = String(n % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s2}` : `${m}:${s2}`;
}

/** Título del video desde YouTube (oEmbed, público). Si falla, null y se escribe a mano. */
async function tituloDeYoutube(id, signal) {
  try {
    const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`;
    const res = await fetch(url, { signal });
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data?.title === "string" ? data.title.slice(0, 250) : null;
  } catch {
    return null;
  }
}

const empty = {
  externalId: "",
  title: "",
  description: "",
  status: "DRAFT",
  /* Duración como se lee ("4:05"); se manda en segundos */
  duracion: "",
  sourcePublishedAt: "",
};

function titleOf(video) {
  return video.translations?.find((t) => t.locale === "es")?.title || video.externalId;
}

/** Acepta ID o URL completa de YouTube → solo el externalId. */
function parseYoutubeId(raw) {
  const value = String(raw || "").trim();
  if (!value) return "";
  if (/^[\w-]{11}$/.test(value)) return value;
  try {
    const url = new URL(value);
    if (url.hostname.includes("youtu.be")) {
      return url.pathname.replace(/^\//, "").split("/")[0];
    }
    const v = url.searchParams.get("v");
    if (v) return v;
    const embed = url.pathname.match(/\/(?:embed|shorts)\/([\w-]{11})/);
    if (embed) return embed[1];
  } catch {
    /* no es URL */
  }
  return value;
}

/** input type="date" manda YYYY-MM-DD; el API pide ISO datetime. */
function toIsoDateTime(dateOnly) {
  const d = String(dateOnly || "").trim();
  if (!d) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return `${d}T00:00:00.000Z`;
  return d;
}

export function AdminVideosPage() {
  const dispatch = useDispatch();
  const items = useSelector((state) => state.videos.adminItems);
  const crud = useAdminCrud({
    nombreDe: titleOf,
    singular: "video",
    archivar: (id) => dispatch(archiveVideo(id)),
    restaurar: (row, estado) => dispatch(updateVideo({ id: row.id, body: { status: estado } })),
    recargar: () => dispatch(fetchAdminVideos({ force: true })),
  });
  const { toast, modalOpen, editingId, dirty, errores, mostrarErrores, error, setError, saving, setSaving, formRef } = crud;
  const orden = useModoOrdenar({
    guardar: (ids) => videosService.reorder(ids, items),
    recargar: () => dispatch(fetchAdminVideos({ force: true })),
    mensaje: "Orden de videos actualizado.",
  });

  const [form, setForm] = useState(empty);
  const [statusFilter, setStatusFilter] = useState("");
  /* El título se trae de YouTube mientras nadie lo escriba a mano */
  const [tituloManual, setTituloManual] = useState(false);
  const [buscandoTitulo, setBuscandoTitulo] = useState(false);
  const videoId = parseYoutubeId(form.externalId);
  const idValido = /^[\w-]{11}$/.test(videoId);

  useEffect(() => {
    if (!modalOpen || !idValido || tituloManual) return undefined;
    const ctrl = new AbortController();
    setBuscandoTitulo(true);
    tituloDeYoutube(videoId, ctrl.signal).then((titulo) => {
      if (ctrl.signal.aborted) return;
      setBuscandoTitulo(false);
      if (titulo) setForm((f) => ({ ...f, title: titulo }));
    });
    return () => {
      ctrl.abort();
      setBuscandoTitulo(false);
    };
  }, [modalOpen, videoId, idValido, tituloManual]);

  useEffect(() => {
    dispatch(fetchAdminVideos());
  }, [dispatch]);

  const statusFiltered = useMemo(() => {
    if (!statusFilter) return items;
    return items.filter((item) => item.status === statusFilter);
  }, [items, statusFilter]);

  const filterFn = useCallback((list, q) => {
    if (!q) return list;
    return list.filter((item) =>
      `${titleOf(item)} ${item.externalId} ${item.status}`.toLowerCase().includes(q),
    );
  }, []);

  const pager = useAdminPagination(statusFiltered, { filterFn });

  const sortableItems = useMemo(
    () =>
      [...(Array.isArray(items) ? items : [])].sort(
        (a, b) => (a.displayOrder ?? 9999) - (b.displayOrder ?? 9999),
      ),
    [items],
  );

  function setField(key, value) {
    crud.marcarCambio(key);
    if (key === "title") setTituloManual(true);
    setForm((f) => ({ ...f, [key]: value }));
  }

  function openCreate() {
    setTituloManual(false);
    setForm(empty);
    crud.abrirNuevo();
  }

  function openEdit(item) {
    const tr = item.translations?.find((t) => t.locale === "es") || item.translations?.[0];
    setForm({
      externalId: item.externalId || "",
      title: tr?.title || "",
      description: tr?.description || "",
      status: item.status || "DRAFT",
      duracion: duracionDeSegundos(item.durationSeconds),
      sourcePublishedAt: item.sourcePublishedAt
        ? String(item.sourcePublishedAt).slice(0, 10)
        : "",
    });
    /* Al editar, el título ya está: no se reemplaza con el de YouTube */
    setTituloManual(true);
    crud.abrirEditar(item);
  }

  function closeModal() {
    crud.cerrar();
    setForm(empty);
  }

  function validar() {
    const e = {};
    if (!form.externalId.trim()) e.externalId = MSJ_FALTA;
    else if (!idValido) e.externalId = "No parece un link de YouTube. Copiá el link del video desde el navegador o desde «Compartir».";
    if (!form.title.trim()) e.title = MSJ_FALTA;
    else if (form.title.trim().length > 250) e.title = "Puede tener hasta 250 caracteres.";
    const seg = segundosDeDuracion(form.duracion);
    if (Number.isNaN(seg) || seg === 0) e.duracion = "Escribila como minutos:segundos, por ejemplo 4:05.";
    return Object.fromEntries(Object.entries(e).filter(([, v]) => v));
  }

  async function onSubmit(e) {
    e.preventDefault();
    setError("");
    const encontrados = validar();
    if (Object.keys(encontrados).length) {
      mostrarErrores(encontrados);
      return;
    }
    crud.setErrores({});
    setSaving(true);

    const body = {
      provider: "YOUTUBE",
      externalId: videoId,
      status: form.status,
      translations: conOtrosIdiomas(
        [{ locale: "es", title: form.title.trim(), description: form.description.trim() || null }],
        items.find((v) => v.id === editingId)?.translations,
        ["title", "description"],
      ),
    };
    if (!editingId) {
      body.displayOrder = nextDisplayOrder(sortableItems);
    } else {
      const current = items.find((v) => v.id === editingId);
      body.displayOrder = current?.displayOrder ?? 0;
    }
    const seg = segundosDeDuracion(form.duracion);
    if (seg) body.durationSeconds = seg;
    else if (editingId) body.durationSeconds = null;
    const original = items.find((v) => v.id === editingId)?.sourcePublishedAt;
    if (original && String(original).slice(0, 10) === form.sourcePublishedAt) {
      /* Misma fecha: se manda la original para no perder la hora */
      body.sourcePublishedAt = new Date(original).toISOString();
    } else if (form.sourcePublishedAt.trim()) {
      body.sourcePublishedAt = toIsoDateTime(form.sourcePublishedAt);
    } else if (editingId) {
      body.sourcePublishedAt = null;
    }

    const action = editingId
      ? await dispatch(updateVideo({ id: editingId, body }))
      : await dispatch(createVideo(body));
    setSaving(false);
    if (action.meta.requestStatus === "rejected") {
      const { errores: delServidor, general } = erroresDeApi(
        action.payload,
        (path) => ({ externalId: "externalId", durationSeconds: "duracion", translations: "title" })[path[0]] || null,
        { campoSlug: null },
      );
      if (Object.keys(delServidor).length) mostrarErrores(delServidor);
      if (general) setError(general);
      return;
    }
    toast.push({
      type: "success",
      message: editingId ? "Video guardado." : "Video creado.",
      link: form.status === "PUBLISHED" ? { href: "/video", label: "Ver en el sitio" } : null,
    });
    /* create/updateVideo.fulfilled ya ponen el video que devuelve el backend. */
    closeModal();
  }

  const columns = [
    {
      key: "title",
      label: "Video",
      render: (row) => (
        <div>
          <p className="font-medium text-[var(--admin-text)]">{titleOf(row)}</p>
          <p className="font-mono text-xs text-[var(--admin-text-muted)]">{row.externalId}</p>
        </div>
      ),
    },
    {
      key: "order",
      label: "Orden",
      render: (row) => row.displayOrder ?? 0,
    },
    {
      key: "status",
      label: "Estado",
      render: (row) => <AdminBadge status={row.status} />,
    },
    { key: "updatedAt", label: "Actualizado", render: (row) => <AdminActualizado fecha={row.updatedAt} /> },
    {
      key: "actions",
      label: "",
      render: (row) => (
        <div className="flex justify-end gap-1">
          <AdminVerEnSitio href={row.status === "PUBLISHED" ? "/video" : null} nombre={titleOf(row)} />
          <AdminIconButton label={`Editar ${titleOf(row)}`} onClick={() => openEdit(row)}>
            ✎
          </AdminIconButton>
          <AdminIconButton label={`Archivar ${titleOf(row)}`} danger onClick={() => crud.archivarFila(row)}>
            ⌫
          </AdminIconButton>
        </div>
      ),
    },
  ];

  const editingOrder =
    editingId != null
      ? items.find((v) => v.id === editingId)?.displayOrder
      : nextDisplayOrder(sortableItems);

  return (
    <div>
      {crud.confirmDialog}
      <AdminPageHeader
        title="Videos"
        subtitle="Los videos de YouTube que se ven en el sitio. El orden se cambia con «Reordenar»."
        actions={
          <div className="flex flex-wrap gap-2">
            <ModoOrdenarBoton orden={orden} disabled={!sortableItems.length} />
            {!orden.activo ? (
              <AdminButton tamano="sm" onClick={openCreate}>
                + Nuevo video
              </AdminButton>
            ) : null}
          </div>
        }
      />

      <div className="mb-6">
        <AdminStatCard label="Total videos" value={items.length} />
      </div>

      {orden.activo ? (
        <ModoOrdenarLista
          orden={orden}
          items={sortableItems}
          vacio="No hay videos para ordenar."
          renderItem={(item) => (
            <div>
              <p className="font-medium text-[var(--admin-text)]">{titleOf(item)}</p>
              <p className="text-xs text-[var(--admin-text-muted)]">
                {item.externalId} · orden {item.displayOrder ?? "—"}
              </p>
            </div>
          )}
        />
      ) : (
        <>
          <AdminToolbar
            search={
              <AdminSearch
                value={pager.query}
                onChange={pager.setQuery}
                placeholder="Buscar video…"
              />
            }
          >
            <AdminSelect
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filtrar por estado"
            >
              <option value="">Todos</option>
              <option value="PUBLISHED">Publicados</option>
              <option value="DRAFT">Borradores</option>
              <option value="ARCHIVED">Archivados</option>
            </AdminSelect>
          </AdminToolbar>

          <AdminTable
            columns={columns}
            rows={pager.pageItems}
            empty="Todavía no hay videos — creá el primero."
            emptyAction={
              <AdminButton tamano="sm" onClick={openCreate}>
                + Nuevo video
              </AdminButton>
            }
          />
          <AdminPagination
            page={pager.page}
            totalPages={pager.totalPages}
            from={pager.from}
            to={pager.to}
            total={pager.total}
            onPageChange={pager.setPage}
          />
        </>
      )}

      <AdminModal
        open={modalOpen}
        onClose={closeModal}
        title={editingId ? "Editar video" : "Nuevo video"}
        dirty={dirty}
        footer={
          <AdminModalActions
            formId="video-form"
            onCancel={closeModal}
            saving={saving}
            submitLabel={editingId ? "Guardar cambios" : "Crear video"}
            dirty={dirty}
          />
        }
      >
        <form id="video-form" ref={formRef} onSubmit={onSubmit} noValidate>
          <AdminResumenErrores errores={errores} etiquetas={ETIQUETAS} />
          <AdminSection title="Lo básico">
            <AdminField
              label="Link de YouTube"
              required
              span={2}
              campo="externalId"
              error={errores.externalId}
              hint="Pegá el link del video. El título se completa solo."
            >
              <AdminInput
                value={form.externalId}
                onChange={(e) => setField("externalId", e.target.value)}
                placeholder="https://www.youtube.com/watch?v=…"
                inputMode="url"
              />
            </AdminField>
            {idValido ? (
              <div className="sm:col-span-2">
                <div className="aspect-video w-full overflow-hidden bg-black" style={{ borderRadius: "var(--radius-sm)" }}>
                  <iframe
                    title="Vista previa del video"
                    src={`https://www.youtube-nocookie.com/embed/${videoId}`}
                    className="h-full w-full"
                    allow="encrypted-media; picture-in-picture"
                    allowFullScreen
                    loading="lazy"
                  />
                </div>
              </div>
            ) : null}
            <AdminField
              label="Título"
              required
              span={2}
              campo="title"
              error={errores.title}
              max={250}
              largo={form.title.length}
              hint={buscandoTitulo ? "Buscando el título en YouTube…" : !tituloManual && form.title ? "Traído de YouTube. Podés cambiarlo." : undefined}
            >
              <AdminInput value={form.title} onChange={(e) => setField("title", e.target.value)} />
            </AdminField>
            <AdminField label="Descripción" span={2} hint="Opcional. Se ve debajo del video.">
              <AdminTextarea rows={3} value={form.description} onChange={(e) => setField("description", e.target.value)} />
            </AdminField>
            <AdminEstadoPublicacion valor={form.status} onChange={(v) => setField("status", v)} />
          </AdminSection>
          <AdminOpcionesAvanzadas descripcion="Duración y fecha de publicación en YouTube." hayErrores={Boolean(errores.duracion)}>
            <AdminField label="Duración" campo="duracion" error={errores.duracion} hint="Minutos:segundos. Ej.: 4:05">
              <AdminInput value={form.duracion} onChange={(e) => setField("duracion", e.target.value)} placeholder="4:05" />
            </AdminField>
            <AdminField label="Publicado en YouTube el">
              <AdminInput type="date" value={form.sourcePublishedAt} onChange={(e) => setField("sourcePublishedAt", e.target.value)} />
            </AdminField>
            {editingId ? (
              <p className="text-xs text-[var(--admin-text-muted)] sm:col-span-2">
                Posición en la lista: {(editingOrder ?? 0) + 1}. Se cambia con «Reordenar».
              </p>
            ) : null}
          </AdminOpcionesAvanzadas>
          {error ? (
            <div className="py-3">
              <AdminAlert type="error">{error}</AdminAlert>
            </div>
          ) : null}
        </form>
      </AdminModal>
    </div>
  );
}
