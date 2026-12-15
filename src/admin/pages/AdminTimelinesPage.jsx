import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  archiveTimeline,
  createTimeline,
  fetchAdminTimelines,
  updateTimeline,
} from "../../redux/slices/timelinesSlice";
import { fetchAdminMedia } from "../../redux/slices/mediaSlice";
import { timelinesService } from "../../services";
import { slugify } from "../../utils/slugify";
import { validarSlug } from "../utils/slug";
import { conOtrosIdiomas } from "../utils/traducciones";
import { textoDeFecha } from "../utils/fechasFiesta";
import { enfocarPrimerError, erroresDeApi } from "../hooks/useAdminFormulario";
import { AdminSlugField, MSJ_SLUG_REPETIDO } from "../components/AdminSlugField";
import { AdminSelectorMedia, nombreDeMedia } from "../components/AdminSelectorMedia";
import { AdminEstadoPublicacion } from "../components/AdminEstadoPublicacion";
import { useAdminPagination } from "../hooks/useAdminPagination";
import { AdminButton } from "../components/AdminButton";
import { AdminActualizado } from "../components/AdminListado";
import { useAdminConfirm } from "../components/AdminConfirm";
import { useAdminToast } from "../components/AdminToast";
import { AdminModal, AdminModalActions } from "../components/AdminModal";
import { AdminSortableList, nextDisplayOrder } from "../components/AdminSortableList";
import { mediaUrl } from "../utils/mediaUrl";
import {
  AdminAlert,
  AdminBadge,
  AdminCheckbox,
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

/** Código interno que pide el backend (A-Z, 0-9 y _): sale de la dirección. */
function codigoDesdeSlug(slug) {
  return normalizeCode(String(slug || "").replace(/-/g, "_")).slice(0, 100);
}

/** Texto de la fecha de un hito armado con las fechas ("13 de marzo de 2013"). */
function textoFechaHito(ev) {
  return textoDeFecha({ scheduleType: "ONE_TIME", startDate: ev.startDate, endDate: ev.endDate });
}

/** path de Zod → campo. Los hitos usan la clave "ev:<key>:<campo>". */
function campoDeRutaTimeline(path, events) {
  const [a, i, c, , e] = path;
  if (a === "translations") return { title: "title", slug: "slug" }[c] || "title";
  if (a === "code") return "slug";
  if (a === "events" && typeof i === "number") {
    const key = events[i]?._key;
    if (!key) return null;
    if (c === "translations") return `ev:${key}:${e === "dateDescription" ? "dateDescription" : "title"}`;
    if (c === "startDate" || c === "endDate") return `ev:${key}:${c}`;
    return `ev:${key}:title`;
  }
  return null;
}

const emptyForm = {
  code: "",
  title: "",
  slug: "",
  description: "",
  displayOrder: "0",
  status: "DRAFT",
};

function emptyEvent(order = 0) {
  return {
    _key: `new-${Date.now()}-${order}`,
    fechaManual: false,
    startDate: "",
    endDate: "",
    displayOrder: String(order),
    status: "PUBLISHED",
    title: "",
    dateDescription: "",
    description: "",
    images: [],
    pickMediaId: "",
    open: true,
  };
}

function titleOf(item) {
  return item.translations?.find((t) => t.locale === "es")?.title || item.code;
}

function normalizeCode(value) {
  return String(value || "")
    .toUpperCase()
    .replace(/[^A-Z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function mapApiEvent(ev, index) {
  const tr =
    ev.translation ||
    ev.translations?.find((t) => t.locale === "es") ||
    ev.translations?.[0];
  return {
    _key: ev.id || `evt-${index}`,
    id: ev.id,
    startDate: ev.startDate ? String(ev.startDate).slice(0, 10) : "",
    endDate: ev.endDate ? String(ev.endDate).slice(0, 10) : "",
    displayOrder: String(ev.displayOrder ?? index),
    status: ev.status || "PUBLISHED",
    title: tr?.title || "",
    dateDescription: tr?.dateDescription || "",
    description: tr?.description || "",
    images: Array.isArray(ev.images) ? ev.images : [],
    /* Traducciones en otros idiomas, para no borrarlas al guardar */
    otrasTraducciones: (ev.translations || []).filter((t) => t.locale !== "es"),
    pickMediaId: "",
    open: false,
    /* Si el texto no es el que sale de las fechas (ej. "Marzo de 2013"), se respeta */
    fechaManual: Boolean(tr?.dateDescription) && tr?.dateDescription !== textoFechaHito({
      startDate: ev.startDate ? String(ev.startDate).slice(0, 10) : "",
      endDate: ev.endDate ? String(ev.endDate).slice(0, 10) : "",
    }),
  };
}

function serializeEventImages(images) {
  const lista = (images || []).filter((img) => img.mediaId || img.media?.id);
  const hayPrincipal = lista.some((img) => img.isPrimary);
  return lista
    .map((img, i) => {
      const mediaId = img.mediaId || img.media?.id;
      return {
        mediaId,
        /* Una sola principal: la marcada, o la primera */
        isPrimary: hayPrincipal ? Boolean(img.isPrimary) : i === 0,
        displayOrder: i,
        translations: img.translations?.length
          ? img.translations.map((t) => ({
              locale: t.locale || "es",
              caption: t.caption ?? null,
              altText: t.altText ?? null,
            }))
          : [{ locale: "es", caption: null, altText: null }],
      };
    })
    .filter(Boolean);
}

function eventsToPayload(events) {
  /* El orden es único por cronología: se usa la posición en la lista */
  return events.map((ev, index) => ({
    startDate: ev.startDate || null,
    endDate: ev.endDate || null,
    displayOrder: index,
    status: ev.status || "PUBLISHED",
    translations: conOtrosIdiomas(
      [
        {
          locale: "es",
          title: ev.title.trim(),
          description: ev.description.trim() || null,
          dateDescription: (ev.dateDescription.trim() || textoFechaHito(ev) || String(index + 1)).slice(0, 100),
        },
      ],
      ev.otrasTraducciones,
      ["title", "description", "dateDescription"],
    ),
    images: serializeEventImages(ev.images),
  }));
}

export function AdminTimelinesPage() {
  const dispatch = useDispatch();
  const items = useSelector((state) => state.timelines.adminItems);
  const media = useSelector((state) => state.media.items);
  const toast = useAdminToast();
  const confirm = useAdminConfirm();
  const [form, setForm] = useState(emptyForm);
  const [events, setEvents] = useState([]);
  const [eventsDirty, setEventsDirty] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [statusFilter, setStatusFilter] = useState("");
  const [modoOrdenar, setModoOrdenar] = useState(false);
  const [reorderBusy, setReorderBusy] = useState(false);
  const [errores, setErrores] = useState({});
  const [formDirty, setFormDirty] = useState(false);
  const [traduccionesOriginales, setTraduccionesOriginales] = useState(null);
  const formRef = useRef(null);

  function setField(key, value) {
    setFormDirty(true);
    setErrores((prev) => (prev[key] ? { ...prev, [key]: null } : prev));
    setForm((f) => ({ ...f, [key]: value }));
  }

  useEffect(() => {
    dispatch(fetchAdminTimelines());
    dispatch(fetchAdminMedia());
  }, [dispatch]);

  const statusFiltered = useMemo(() => {
    if (!statusFilter) return items;
    return items.filter((item) => item.status === statusFilter);
  }, [items, statusFilter]);

  const filterFn = useCallback((list, q) => {
    if (!q) return list;
    return list.filter((item) =>
      `${titleOf(item)} ${item.code} ${item.status}`.toLowerCase().includes(q),
    );
  }, []);

  const pager = useAdminPagination(statusFiltered, { filterFn });

  const sortableItems = useMemo(
    () =>
      [...items].sort((a, b) => (a.displayOrder ?? 9999) - (b.displayOrder ?? 9999)),
    [items],
  );

  async function onReorderTimelines(ids) {
    setReorderBusy(true);
    try {
      await timelinesService.reorder(ids);
      toast.push({ type: "success", message: "Orden de cronologías actualizado." });
      dispatch(fetchAdminTimelines());
    } catch (err) {
      toast.push({
        type: "error",
        message: err.message || "No se pudo reordenar",
      });
    } finally {
      setReorderBusy(false);
    }
  }

  async function onArchive(row) {
    const ok = await confirm.ask({
      title: "Archivar cronología",
      message: `¿Archivar «${titleOf(row)}»? Deja de verse en el sitio. No se borra: la encontrás eligiendo «Archivadas» en el filtro y la recuperás cambiando su estado.`,
      confirmLabel: "Archivar",
    });
    if (!ok) return;
    const previousStatus = row.status || "DRAFT";
    const action = await dispatch(archiveTimeline(row.id));
    if (action.meta.requestStatus === "rejected") {
      toast.push({
        type: "error",
        message: action.payload?.message || "No se pudo archivar",
      });
      return;
    }
    if (editingId === row.id) closeModal();
    toast.push({
      type: "success",
      message: "Cronología archivada.",
      undo: async () => {
        await dispatch(
          updateTimeline({ id: row.id, body: { status: previousStatus } }),
        );
        dispatch(fetchAdminTimelines());
      },
    });
  }

  function openCreate() {
    setEditingId(null);
    setForm({
      ...emptyForm,
      displayOrder: String(nextDisplayOrder(items)),
    });
    setEvents([]);
    setEventsDirty(false);
    setFormDirty(false);
    setErrores({});
    setError("");
    setModalOpen(true);
  }

  async function openEdit(item) {
    setError("");
    setErrores({});
    setFormDirty(false);
    setLoadingDetail(true);
    setModalOpen(true);
    setEditingId(item.id);
    try {
      const detail = await timelinesService.adminGet(item.id);
      setTraduccionesOriginales(detail.translations || null);
      const tr =
        detail.translations?.find((t) => t.locale === "es") || detail.translations?.[0];
      setForm({
        code: detail.code || "",
        title: tr?.title || "",
        slug: tr?.slug || "",
        description: tr?.description || "",
        displayOrder: String(detail.displayOrder ?? 0),
        status: detail.status || "DRAFT",
      });
      const sorted = [...(detail.events || [])].sort(
        (a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0),
      );
      setEvents(sorted.map(mapApiEvent));
      setEventsDirty(false);
    } catch (err) {
      setError(err.message || "No se pudo cargar la cronología");
      const tr = item.translations?.find((t) => t.locale === "es") || item.translations?.[0];
      setForm({
        code: item.code || "",
        title: tr?.title || "",
        slug: tr?.slug || "",
        description: tr?.description || "",
        displayOrder: String(item.displayOrder ?? 0),
        status: item.status || "DRAFT",
      });
      setEvents((item.events || []).map(mapApiEvent));
      setEventsDirty(false);
    } finally {
      setLoadingDetail(false);
    }
  }

  function closeModal() {
    setModalOpen(false);
    setEditingId(null);
    setForm(emptyForm);
    setEvents([]);
    setEventsDirty(false);
    setFormDirty(false);
    setErrores({});
  }

  function updateEvent(key, patch) {
    /* Abrir o cerrar la tarjeta no es un cambio */
    const soloAbrir = Object.keys(patch).every((k) => k === "open");
    if (!soloAbrir) setEventsDirty(true);
    setErrores((prev) => {
      const sacar = Object.keys(patch).map((k) => `ev:${key}:${k}`).filter((k) => prev[k]);
      if (!sacar.length) return prev;
      const next = { ...prev };
      sacar.forEach((k) => delete next[k]);
      return next;
    });
    setEvents((list) =>
      list.map((ev) => {
        if (ev._key !== key) return ev;
        const next = { ...ev, ...patch };
        if ("dateDescription" in patch) next.fechaManual = true;
        if ("startDate" in patch && (!ev.endDate || ev.endDate < patch.startDate)) next.endDate = "";
        if (!next.fechaManual && ("startDate" in patch || "endDate" in patch)) {
          next.dateDescription = textoFechaHito(next);
        }
        return next;
      }),
    );
  }

  function removeEvent(key) {
    setEventsDirty(true);
    setEvents((list) => list.filter((ev) => ev._key !== key));
  }

  function addEvent() {
    setEventsDirty(true);
    setEvents((list) => [...list, emptyEvent(nextDisplayOrder(list))]);
  }

  function onReorderEvents(_ids, reordered) {
    setEventsDirty(true);
    setEvents(
      reordered.map((ev, index) => ({
        ...ev,
        displayOrder: String(index),
      })),
    );
  }

  function addImageToEvent(eventKey, mediaIdElegido) {
    setEvents((list) =>
      list.map((ev) => {
        const mediaId = mediaIdElegido || ev.pickMediaId;
        if (ev._key !== eventKey || !mediaId) return ev;
        const already = (ev.images || []).some(
          (img) => (img.mediaId || img.media?.id) === mediaId,
        );
        if (already) return { ...ev, pickMediaId: "" };
        const mediaItem = media.find((m) => m.id === mediaId);
        return {
          ...ev,
          pickMediaId: "",
          images: [
            ...(ev.images || []),
            {
              mediaId,
              isPrimary: (ev.images || []).length === 0,
              displayOrder: (ev.images || []).length,
              media: mediaItem,
              translations: [
                { locale: "es", caption: null, altText: ev.title.trim() ? `Foto de ${ev.title.trim()}`.slice(0, 300) : null },
              ],
            },
          ],
        };
      }),
    );
    setEventsDirty(true);
  }

  function removeImageFromEvent(eventKey, mediaId) {
    setEventsDirty(true);
    setEvents((list) =>
      list.map((ev) => {
        if (ev._key !== eventKey) return ev;
        const quedan = (ev.images || []).filter((img) => (img.mediaId || img.media?.id) !== mediaId);
        const hayPrincipal = quedan.some((img) => img.isPrimary);
        const next = quedan.map((img, index) => ({
          ...img,
          isPrimary: hayPrincipal ? img.isPrimary : index === 0,
          displayOrder: index,
        }));
        return { ...ev, images: next };
      }),
    );
  }

  function setPrimaryEventImage(eventKey, mediaId) {
    setEventsDirty(true);
    setEvents((list) =>
      list.map((ev) => {
        if (ev._key !== eventKey) return ev;
        return {
          ...ev,
          images: (ev.images || []).map((img) => ({
            ...img,
            isPrimary: (img.mediaId || img.media?.id) === mediaId,
          })),
        };
      }),
    );
  }

  function validar() {
    const e = {};
    const titulo = form.title.trim();
    if (!titulo) e.title = MSJ_FALTA;
    else if (titulo.length > 200) e.title = "Puede tener hasta 200 caracteres.";
    if (titulo) {
      const err = validarSlug(form.slug || slugify(form.title));
      if (err) e.slug = err;
    }
    if (eventsDirty || !editingId) {
      events.forEach((ev) => {
        const k = (campo) => `ev:${ev._key}:${campo}`;
        if (!ev.title.trim()) e[k("title")] = MSJ_FALTA;
        else if (ev.title.trim().length > 250) e[k("title")] = "Puede tener hasta 250 caracteres.";
        const texto = ev.dateDescription.trim() || textoFechaHito(ev);
        if (!texto) e[k("dateDescription")] = "Poné la fecha o escribí cuándo fue (ej.: «Marzo de 2013»).";
        else if (texto.length > 100) e[k("dateDescription")] = "Puede tener hasta 100 caracteres.";
        if (ev.startDate && ev.endDate && ev.endDate < ev.startDate)
          e[k("endDate")] = "No puede ser anterior a la fecha de inicio.";
      });
    }
    return e;
  }

  function mostrarErrores(nuevos) {
    setErrores(nuevos);
    /* Abrir los hitos con error para que el foco llegue al campo */
    const conError = new Set(
      Object.keys(nuevos)
        .filter((k) => k.startsWith("ev:"))
        .map((k) => k.split(":")[1]),
    );
    if (conError.size) setEvents((list) => list.map((ev) => (conError.has(ev._key) ? { ...ev, open: true } : ev)));
    window.setTimeout(() => enfocarPrimerError(formRef.current, nuevos), 30);
  }

  async function onSubmit(e) {
    e.preventDefault();
    setError("");
    const encontrados = validar();
    if (Object.keys(encontrados).length) {
      mostrarErrores(encontrados);
      return;
    }
    setErrores({});
    setSaving(true);

    const slug = (form.slug || slugify(form.title)).trim();
    const body = {
      /* Al crear, el código interno sale de la dirección; al editar no se cambia */
      code: editingId ? normalizeCode(form.code) || codigoDesdeSlug(slug) : codigoDesdeSlug(slug),
      displayOrder: Number(form.displayOrder) || 0,
      status: form.status,
      translations: conOtrosIdiomas(
        [{ locale: "es", title: form.title.trim(), slug, description: form.description.trim() || null }],
        editingId ? traduccionesOriginales : null,
        ["title", "slug", "description"],
      ),
    };

    // Create: incluir events (puede ser []). Update: solo si el editor de hitos cambió.
    if (!editingId) {
      body.events = eventsToPayload(events);
    } else if (eventsDirty) {
      body.events = eventsToPayload(events);
    }

    const action = editingId
      ? await dispatch(updateTimeline({ id: editingId, body }))
      : await dispatch(createTimeline(body));
    setSaving(false);
    if (action.meta.requestStatus === "rejected") {
      const { errores: delServidor, general } = erroresDeApi(action.payload, (path) =>
        campoDeRutaTimeline(path, events),
      );
      if (Object.keys(delServidor).length) mostrarErrores(delServidor);
      if (general) setError(general);
      return;
    }
    toast.push({
      type: "success",
      message: editingId ? "Cronología guardada." : "Cronología creada.",
    });
    dispatch(fetchAdminTimelines());
    closeModal();
  }

  const columns = [
    {
      key: "title",
      label: "Cronología",
      render: (row) => (
        <div>
          <p className="font-medium text-[var(--admin-text)]">{titleOf(row)}</p>
          <p className="text-xs text-[var(--admin-text-muted)]">
            {row.events?.length ?? 0} hitos
          </p>
        </div>
      ),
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
          <AdminIconButton label={`Editar ${titleOf(row)}`} onClick={() => openEdit(row)}>
            ✎
          </AdminIconButton>
          <AdminIconButton label={`Archivar ${titleOf(row)}`} danger onClick={() => onArchive(row)}>
            ⌫
          </AdminIconButton>
        </div>
      ),
    },
  ];

  return (
    <div>
      {confirm.dialog}
      <AdminPageHeader
        title="Cronologías"
        subtitle="Líneas de tiempo con sus hitos y fotos."
        actions={
          <div className="flex flex-wrap gap-2">
            <AdminButton
              tamano="sm"
              variante="secondary"
              onClick={() => setModoOrdenar((v) => !v)}
            >
              {modoOrdenar ? "Salir" : "Reordenar"}
            </AdminButton>
            {!modoOrdenar ? (
              <AdminButton tamano="sm" onClick={openCreate}>
                + Nueva cronología
              </AdminButton>
            ) : null}
          </div>
        }
      />

      <div className="mb-6">
        <AdminStatCard label="Total cronologías" value={items.length} />
      </div>

      {modoOrdenar ? (
        <div className="mb-6">
          <p className="mb-3 text-sm text-[var(--admin-text-muted)]">
            Arrastrá para cambiar el orden. Se guarda al soltar.
          </p>
          <AdminSortableList
            items={sortableItems}
            busy={reorderBusy}
            empty="No hay cronologías para ordenar."
            onReorder={onReorderTimelines}
            renderItem={(item) => (
              <div>
                <p className="font-medium text-[var(--admin-text)]">{titleOf(item)}</p>
                <p className="text-xs text-[var(--admin-text-muted)]">
                  {item.events?.length ?? 0} hitos
                </p>
              </div>
            )}
          />
        </div>
      ) : (
        <>
          <AdminToolbar
            search={
              <AdminSearch
                value={pager.query}
                onChange={pager.setQuery}
                placeholder="Buscar cronología…"
              />
            }
          >
            <AdminSelect
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                pager.setPage(1);
              }}
              aria-label="Filtrar por estado"
            >
              <option value="">Todas</option>
              <option value="PUBLISHED">Publicadas</option>
              <option value="DRAFT">Borradores</option>
              <option value="ARCHIVED">Archivadas</option>
            </AdminSelect>
          </AdminToolbar>

          <AdminTable
            columns={columns}
            rows={pager.pageItems}
            empty="Todavía no hay cronologías — creá la primera."
            emptyAction={
              <AdminButton tamano="sm" onClick={openCreate}>
                + Nueva cronología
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
        size="xl"
        dirty={eventsDirty || formDirty}
        title={editingId ? "Editar cronología" : "Nueva cronología"}
        footer={
          <AdminModalActions
            formId="timeline-form"
            onCancel={closeModal}
            saving={saving || loadingDetail}
            submitLabel={editingId ? "Guardar cambios" : "Crear cronología"}
            dirty={eventsDirty || formDirty}
          />
        }
      >
        {loadingDetail ? (
          <p className="py-8 text-center text-sm text-[var(--admin-text-muted)]">Cargando…</p>
        ) : (
          <form id="timeline-form" ref={formRef} onSubmit={onSubmit} noValidate>
            <AdminResumenErrores
              errores={errores}
              etiquetas={{
                title: "Título",
                slug: "Identificador",
                ...Object.fromEntries(
                  events.flatMap((ev, i) =>
                    ["title", "dateDescription", "endDate"].map((c) => [
                      `ev:${ev._key}:${c}`,
                      `Hito ${i + 1} (${{ title: "título", dateDescription: "fecha", endDate: "fecha de fin" }[c]})`,
                    ]),
                  ),
                ),
              }}
            />
            {error ? (
              <div className="mb-4">
                <AdminAlert type="error">{error}</AdminAlert>
              </div>
            ) : null}

            <AdminSection title="Lo básico">
              <AdminField label="Título" required span={2} campo="title" error={errores.title} max={200} largo={form.title.length}>
                <AdminInput
                  value={form.title}
                  onChange={(e) => setField("title", e.target.value)}
                  placeholder="Ej.: Francisco y la Argentina"
                />
              </AdminField>
              <AdminSlugField
                valor={form.slug}
                onChange={(slug) => setField("slug", slug)}
                fuente={form.title}
                esNuevo={!editingId}
                error={errores.slug}
                conflicto={errores.slug === MSJ_SLUG_REPETIDO}
              />
              <AdminField label="Texto de introducción" span={2} hint="Se ve arriba de la línea de tiempo. Opcional.">
                <AdminTextarea rows={3} value={form.description} onChange={(e) => setField("description", e.target.value)} />
              </AdminField>
              <AdminEstadoPublicacion valor={form.status} onChange={(v) => setField("status", v)} />
            </AdminSection>

            <section className="py-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--admin-text)]">Hitos</h3>
                  <p className="mt-1 text-xs text-[var(--admin-text-muted)]">
                    Cada momento de la línea de tiempo. Arrastrá para cambiar el orden; tocá uno para abrirlo.
                  </p>
                </div>
                <AdminButton variante="secondary" tamano="sm" type="button" onClick={addEvent}>
                  + Agregar hito
                </AdminButton>
              </div>

              {events.length === 0 ? (
                <div
                  className="border border-dashed border-[var(--admin-border)] px-4 py-8 text-center text-sm text-[var(--admin-text-muted)]"
                  style={{ borderRadius: "var(--radius-md)" }}
                >
                  Todavía no hay hitos.{" "}
                  <button type="button" className="underline" onClick={addEvent}>
                    Agregar el primero
                  </button>
                </div>
              ) : (
                <AdminSortableList
                  items={events}
                  getId={(ev) => ev._key}
                  onReorder={onReorderEvents}
                  empty="Todavía no hay hitos."
                  renderItem={(ev, index) => {
                    const k = (campo) => `ev:${ev._key}:${campo}`;
                    const conError = ["title", "dateDescription", "endDate"].some((c) => errores[k(c)]);
                    return (
                      <div className="admin-nested-card !border-0 !shadow-none">
                        <button
                          type="button"
                          className="admin-nested-card__head"
                          aria-expanded={ev.open}
                          onClick={() => updateEvent(ev._key, { open: !ev.open })}
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium text-[var(--admin-text)]">
                              {index + 1}. {ev.title || "Hito sin título"}
                            </span>
                            <span
                              className={`block text-xs ${conError ? "text-[var(--admin-danger)]" : "text-[var(--admin-text-muted)]"}`}
                            >
                              {conError ? "Hay algo para revisar" : ev.dateDescription || "Sin fecha"}
                              {ev.status === "DRAFT" ? " · Borrador" : ""}
                            </span>
                          </span>
                          <span className="text-[var(--admin-text-muted)]" aria-hidden="true">
                            {ev.open ? "▾" : "▸"}
                          </span>
                        </button>
                        {ev.open ? (
                          <div className="admin-nested-card__body">
                            <AdminField label="Título" required span={2} campo={k("title")} error={errores[k("title")]} max={250} largo={ev.title.length}>
                              <AdminInput value={ev.title} onChange={(e) => updateEvent(ev._key, { title: e.target.value })} />
                            </AdminField>
                            <AdminField label="Fecha" campo={k("startDate")}>
                              <AdminInput type="date" value={ev.startDate} onChange={(e) => updateEvent(ev._key, { startDate: e.target.value })} />
                            </AdminField>
                            <AdminField label="Hasta" campo={k("endDate")} error={errores[k("endDate")]} hint="Solo si duró varios días.">
                              <AdminInput
                                type="date"
                                min={ev.startDate || undefined}
                                value={ev.endDate}
                                onChange={(e) => updateEvent(ev._key, { endDate: e.target.value })}
                              />
                            </AdminField>
                            <AdminField
                              label="Así se lee la fecha"
                              span={2}
                              campo={k("dateDescription")}
                              error={errores[k("dateDescription")]}
                              max={100}
                              largo={ev.dateDescription.length}
                              hint={
                                ev.fechaManual
                                  ? "Lo escribiste a mano: cambiar la fecha no lo toca."
                                  : "Se arma solo con la fecha. Si no sabés el día, escribí por ejemplo «Marzo de 2013»."
                              }
                            >
                              <AdminInput value={ev.dateDescription} onChange={(e) => updateEvent(ev._key, { dateDescription: e.target.value })} />
                            </AdminField>
                            <AdminField label="Texto" span={2}>
                              <AdminTextarea rows={3} value={ev.description} onChange={(e) => updateEvent(ev._key, { description: e.target.value })} />
                            </AdminField>
                            <div className="sm:col-span-2">
                              <AdminCheckbox
                                label="Se ve en el sitio"
                                hint="Destildalo para dejar este hito como borrador."
                                checked={ev.status !== "DRAFT"}
                                onChange={(e) => updateEvent(ev._key, { status: e.target.checked ? "PUBLISHED" : "DRAFT" })}
                              />
                            </div>

                            <div className="sm:col-span-2 space-y-3 border-t border-[var(--admin-border)] pt-3">
                              <p className="text-sm font-medium text-[var(--admin-text)]">Fotos del hito</p>
                              {(ev.images || []).length > 0 ? (
                                <ul className="space-y-2">
                                  {(ev.images || []).map((img) => {
                                    const mid = img.mediaId || img.media?.id;
                                    const src = mediaUrl(img);
                                    return (
                                      <li key={mid} className="flex flex-wrap items-center gap-3 border border-[var(--admin-border)] px-2 py-2">
                                        {src ? (
                                          <img
                                            src={src}
                                            alt=""
                                            className="h-12 w-12 object-cover"
                                            style={{ borderRadius: "var(--radius-sm)" }}
                                            width={48}
                                            height={48}
                                          />
                                        ) : (
                                          <div className="flex h-12 w-12 items-center justify-center bg-[var(--admin-bg)] text-xs text-[var(--admin-text-muted)]">
                                            —
                                          </div>
                                        )}
                                        <div className="min-w-0 flex-1 text-xs text-[var(--admin-text-muted)]">
                                          {img.isPrimary ? (
                                            <span className="admin-badge admin-badge--published mr-2">Principal</span>
                                          ) : null}
                                          {nombreDeMedia(media.find((m) => m.id === mid) || img.media)}
                                        </div>
                                        <div className="flex flex-wrap gap-2">
                                          {!img.isPrimary ? (
                                            <AdminButton type="button" variante="secondary" tamano="sm" onClick={() => setPrimaryEventImage(ev._key, mid)}>
                                              Hacer principal
                                            </AdminButton>
                                          ) : null}
                                          <AdminButton type="button" variante="danger" tamano="sm" onClick={() => removeImageFromEvent(ev._key, mid)}>
                                            Quitar
                                          </AdminButton>
                                        </div>
                                      </li>
                                    );
                                  })}
                                </ul>
                              ) : (
                                <p className="text-xs text-[var(--admin-text-muted)]">Este hito no tiene fotos.</p>
                              )}
                              <AdminSelectorMedia
                                boton="+ Agregar foto"
                                media={media}
                                excluir={(ev.images || []).map((img) => img.mediaId || img.media?.id)}
                                onChange={(id) => addImageToEvent(ev._key, id)}
                                altSugerido={ev.title.trim() ? `Foto de ${ev.title.trim()}` : undefined}
                              />
                            </div>

                            <div className="sm:col-span-2">
                              <AdminButton variante="danger" tamano="sm" type="button" onClick={() => removeEvent(ev._key)}>
                                Quitar hito
                              </AdminButton>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  }}
                />
              )}
            </section>

            {editingId ? (
              <AdminOpcionesAvanzadas descripcion="Datos internos.">
                <p className="text-xs text-[var(--admin-text-muted)] sm:col-span-2">
                  Código interno: <code>{form.code || "—"}</code>. Posición en el listado:{" "}
                  {Number(form.displayOrder) + 1}. Se cambia con «Reordenar».
                </p>
              </AdminOpcionesAvanzadas>
            ) : null}
          </form>
        )}
      </AdminModal>
    </div>
  );
}
