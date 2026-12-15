import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { fetchAdminMedia, mediaSubidas, removeMedia, updateMedia } from "../../redux/slices/mediaSlice";
import { mediaUrl } from "../utils/mediaUrl";
import { useAdminPagination } from "../hooks/useAdminPagination";
import { enfocarPrimerError, erroresDeApi } from "../hooks/useAdminFormulario";
import { AdminButton } from "../components/AdminButton";
import { useAdminConfirm } from "../components/AdminConfirm";
import { useAdminToast } from "../components/AdminToast";
import { AdminModal, AdminModalActions } from "../components/AdminModal";
import { AdminSubirImagenes } from "../components/AdminSubirImagenes";
import {
  AdminAlert,
  AdminField,
  AdminInput,
  AdminPageHeader,
  AdminPagination,
  AdminResumenErrores,
  AdminSearch,
  AdminSection,
  AdminStatCard,
  AdminTextarea,
  AdminToolbar,
} from "../components/AdminForm";

const emptyMeta = {
  title: "",
  altText: "",
  photographer: "",
  takenYear: "",
  rightsHolder: "",
};

const MAXIMOS = { title: 200, altText: 300, photographer: 200, rightsHolder: 200 };
const ETIQUETAS = {
  title: "Título",
  altText: "Qué se ve en la foto",
  photographer: "Fotógrafo",
  takenYear: "Año",
  rightsHolder: "Derechos",
};

function metaFromItem(item) {
  const tr =
    item.translations?.find((t) => t.locale === "es") ||
    item.translations?.[0] ||
    item.translation ||
    {};
  return {
    title: tr.title || item.title || "",
    altText: tr.altText || item.altText || "",
    photographer: item.photographer || "",
    takenYear: item.takenYear != null ? String(item.takenYear) : "",
    rightsHolder: item.rightsHolder || "",
  };
}

/** Errores de los datos de una foto (sirve para subir y para editar). */
function validarMeta(form, { original } = {}) {
  const e = {};
  for (const [campo, max] of Object.entries(MAXIMOS)) {
    if (form[campo].trim().length > max) e[campo] = `Puede tener hasta ${max} caracteres.`;
  }
  const anio = form.takenYear.trim();
  if (anio) {
    if (!/^\d{4}$/.test(anio) || Number(anio) < 1800 || Number(anio) > 2200)
      e.takenYear = "Escribí el año con 4 números, por ejemplo 2019.";
  } else if (original?.takenYear) {
    /* El backend no acepta vaciarlo (no es nullable): se avisa en vez de fallar */
    e.takenYear = "Por ahora el año se puede cambiar pero no borrar.";
  }
  return e;
}

export function AdminMediaPage() {
  const dispatch = useDispatch();
  const items = useSelector((state) => state.media.items);
  const toast = useAdminToast();
  const confirm = useAdminConfirm();

  const [error, setError] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadMeta, setUploadMeta] = useState(emptyMeta);

  const [editOpen, setEditOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [editForm, setEditForm] = useState(emptyMeta);
  const [errores, setErrores] = useState({});
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const formRef = useRef(null);

  useEffect(() => {
    dispatch(fetchAdminMedia());
  }, [dispatch]);

  const filterFn = useCallback((list, q) => {
    if (!q) return list;
    return list.filter((item) => {
      const m = metaFromItem(item);
      return `${m.title} ${m.altText} ${m.photographer} ${m.takenYear} ${item.originalFilename || ""}`
        .toLowerCase()
        .includes(q);
    });
  }, []);

  const pager = useAdminPagination(items, { pageSize: 12, filterFn });

  const totalBytes = useMemo(
    () => items.reduce((sum, m) => sum + (Number(m.sizeBytes) || 0), 0),
    [items],
  );

  const erroresSubida = validarMeta(uploadMeta);
  /* Lo que se completa al subir se aplica a todas las fotos de esa subida */
  const metadataSubida = Object.fromEntries(
    Object.entries(uploadMeta)
      .map(([k, v]) => [k, v.trim()])
      .filter(([k, v]) => v && k !== "title"),
  );

  function openUpload() {
    setUploadMeta(emptyMeta);
    setError("");
    setUploadOpen(true);
  }

  function openEdit(item) {
    setEditing(item);
    setEditForm(metaFromItem(item));
    setErrores({});
    setDirty(false);
    setError("");
    setEditOpen(true);
  }

  function closeEdit() {
    setEditOpen(false);
    setEditing(null);
    setEditForm(emptyMeta);
    setDirty(false);
  }

  function setEditField(key, value) {
    setDirty(true);
    setErrores((prev) => (prev[key] ? { ...prev, [key]: null } : prev));
    setEditForm((f) => ({ ...f, [key]: value }));
  }

  function onSubidas(medias) {
    const lista = Array.isArray(medias) ? medias : [];
    setUploadOpen(false);
    dispatch(mediaSubidas(lista));
    toast.push({
      type: "success",
      message:
        lista.length === 1
          ? "Foto subida. Ponele un título para encontrarla después."
          : `${lista.length} fotos subidas.`,
    });
    /* Con una sola foto, se abre para completar título y descripción */
    if (lista.length === 1) openEdit(lista[0]);
  }

  function mostrarErrores(nuevos) {
    setErrores(nuevos);
    window.setTimeout(() => enfocarPrimerError(formRef.current, nuevos), 0);
  }

  async function onEditSubmit(e) {
    e.preventDefault();
    if (!editing) return;
    setError("");
    const original = metaFromItem(editing);
    const encontrados = validarMeta(editForm, { original });
    if (Object.keys(encontrados).length) {
      mostrarErrores(encontrados);
      return;
    }
    /* Solo lo que cambió; un texto borrado se manda vacío para que se borre */
    const body = {};
    for (const campo of ["title", "altText", "photographer", "rightsHolder"]) {
      const v = editForm[campo].trim();
      if (v !== original[campo]) body[campo] = v;
    }
    if (editForm.takenYear.trim() && editForm.takenYear.trim() !== original.takenYear) {
      body.takenYear = Number(editForm.takenYear.trim());
    }
    if (!Object.keys(body).length) {
      closeEdit();
      return;
    }

    setSaving(true);
    const action = await dispatch(updateMedia({ id: editing.id, body }));
    setSaving(false);
    if (action.meta.requestStatus === "rejected") {
      const { errores: delServidor, general } = erroresDeApi(
        action.payload,
        (path) => (ETIQUETAS[path[0]] ? path[0] : null),
        { campoSlug: null },
      );
      if (Object.keys(delServidor).length) mostrarErrores(delServidor);
      if (general) setError(general);
      return;
    }
    toast.push({ type: "success", message: "Datos de la foto guardados." });
    /* updateMedia.fulfilled ya reemplaza la foto con la respuesta del PATCH. */
    closeEdit();
  }

  async function onDelete(item) {
    const nombre = metaFromItem(item).title || item.originalFilename || "esta foto";
    const ok = await confirm.ask({
      title: "Borrar foto",
      message: `¿Borrar «${nombre}» de la biblioteca? Se borra para siempre. Si la foto está en una fiesta, persona, cronología o libro, no se puede borrar: primero quitala de ahí.`,
      confirmLabel: "Borrar foto",
    });
    if (!ok) return;
    const action = await dispatch(removeMedia(item.id));
    if (action.meta.requestStatus === "rejected") {
      toast.push({
        type: "error",
        message: action.payload?.message || "No se pudo borrar.",
      });
      return;
    }
    if (editing?.id === item.id) closeEdit();
    toast.push({ type: "success", message: "Foto borrada." });
  }

  return (
    <div>
      {confirm.dialog}
      <AdminPageHeader
        title="Imágenes"
        subtitle="Todas las fotos del sitio. Las que subas acá se pueden usar en fiestas, personas, cronologías y libros."
        actions={
          <AdminButton tamano="sm" onClick={openUpload}>
            + Subir fotos
          </AdminButton>
        }
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-2">
        <AdminStatCard label="Fotos" value={items.length} />
        <AdminStatCard label="Peso total" value={`${(totalBytes / 1e6).toFixed(1).replace(".", ",")} MB`} />
      </div>

      {items.length === 0 ? (
        <div
          className="border border-dashed border-[var(--admin-border)] bg-[var(--admin-surface)] px-6 py-16 text-center"
          style={{ borderRadius: "var(--radius-lg)" }}
        >
          <p className="mb-4 text-sm text-[var(--admin-text-muted)]">
            Todavía no hay fotos en la biblioteca.
          </p>
          <AdminButton tamano="sm" onClick={openUpload}>
            + Subir fotos
          </AdminButton>
        </div>
      ) : (
        <>
          <AdminToolbar
            search={
              <AdminSearch
                value={pager.query}
                onChange={pager.setQuery}
                placeholder="Buscar por título, descripción, fotógrafo o año…"
              />
            }
          />
          {pager.total === 0 ? (
            <p className="py-10 text-center text-sm text-[var(--admin-text-muted)]">
              Ninguna foto coincide con «{pager.query}».
            </p>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {pager.pageItems.map((item) => {
              const url = mediaUrl(item);
              const meta = metaFromItem(item);
              const nombre = meta.title || item.originalFilename || "Sin título";
              return (
                <figure
                  key={item.id}
                  className="overflow-hidden border border-[var(--admin-border)] bg-[var(--admin-surface)] shadow-[var(--shadow-card)]"
                  style={{ borderRadius: "var(--radius-lg)" }}
                >
                  {url ? (
                    <img
                      src={url}
                      alt={meta.altText || meta.title || ""}
                      loading="lazy"
                      className="aspect-[4/3] w-full object-cover"
                    />
                  ) : (
                    <div className="flex aspect-[4/3] items-center justify-center bg-[var(--admin-bg)] text-xs text-[var(--admin-text-muted)]">
                      Sin vista previa
                    </div>
                  )}
                  <figcaption className="space-y-2 p-3">
                    <p className="truncate text-sm font-medium text-[var(--admin-text)]">{nombre}</p>
                    <p className="truncate text-xs text-[var(--admin-text-muted)]">
                      {[meta.photographer, meta.takenYear].filter(Boolean).join(" · ") ||
                        (meta.title ? item.originalFilename : "Sin datos")}
                    </p>
                    <div className="flex gap-2 pt-1">
                      <AdminButton
                        variante="secondary"
                        tamano="sm"
                        aria-label={`Editar ${nombre}`}
                        onClick={() => openEdit(item)}
                      >
                        Editar
                      </AdminButton>
                      <AdminButton
                        variante="danger"
                        tamano="sm"
                        aria-label={`Borrar ${nombre}`}
                        onClick={() => onDelete(item)}
                      >
                        Borrar
                      </AdminButton>
                    </div>
                  </figcaption>
                </figure>
              );
            })}
          </div>
          <div className="mt-4">
            <AdminPagination
              page={pager.page}
              totalPages={pager.totalPages}
              from={pager.from}
              to={pager.to}
              total={pager.total}
              onPageChange={pager.setPage}
            />
          </div>
        </>
      )}

      <AdminModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Subir fotos"
        size="md"
        footer={
          <AdminButton variante="secondary" onClick={() => setUploadOpen(false)}>
            Cerrar
          </AdminButton>
        }
      >
        <AdminSection
          title="Datos para todas (opcional)"
          description="Si todas las fotos son del mismo fotógrafo, completalo antes de soltarlas. El título y la descripción se ponen después, foto por foto."
        >
          <AdminField label="Fotógrafo" campo="photographer" error={erroresSubida.photographer}>
            <AdminInput
              value={uploadMeta.photographer}
              onChange={(e) => setUploadMeta((f) => ({ ...f, photographer: e.target.value }))}
            />
          </AdminField>
          <AdminField label="Año" campo="takenYear" error={erroresSubida.takenYear}>
            <AdminInput
              inputMode="numeric"
              placeholder="2019"
              value={uploadMeta.takenYear}
              onChange={(e) => setUploadMeta((f) => ({ ...f, takenYear: e.target.value }))}
            />
          </AdminField>
          <AdminField label="Derechos" span={2} hint="Quién tiene los derechos, si no es el fotógrafo." campo="rightsHolder" error={erroresSubida.rightsHolder}>
            <AdminInput
              value={uploadMeta.rightsHolder}
              onChange={(e) => setUploadMeta((f) => ({ ...f, rightsHolder: e.target.value }))}
            />
          </AdminField>
        </AdminSection>
        <div className="pt-2">
          <AdminSubirImagenes
            onSubidas={onSubidas}
            metadata={metadataSubida}
            disabled={Object.keys(erroresSubida).length > 0}
          />
        </div>
      </AdminModal>

      <AdminModal
        open={editOpen}
        onClose={closeEdit}
        title="Datos de la foto"
        size="md"
        dirty={dirty}
        footer={
          <AdminModalActions
            formId="media-edit-form"
            onCancel={closeEdit}
            saving={saving}
            submitLabel="Guardar"
            dirty={dirty}
          />
        }
      >
        {editing ? (
          <form id="media-edit-form" ref={formRef} onSubmit={onEditSubmit} noValidate>
            {mediaUrl(editing) ? (
              <img
                src={mediaUrl(editing)}
                alt=""
                className="mb-2 max-h-72 w-full object-contain bg-[var(--admin-bg)]"
                style={{ borderRadius: "var(--radius-md)" }}
              />
            ) : null}
            {editing.originalFilename ? (
              <p className="mb-4 truncate text-xs text-[var(--admin-text-muted)]">
                Archivo: {editing.originalFilename}
              </p>
            ) : null}
            <AdminResumenErrores errores={errores} etiquetas={ETIQUETAS} />
            <AdminSection title="Lo básico">
              <AdminField
                label="Título"
                span={2}
                campo="title"
                error={errores.title}
                max={200}
                largo={editForm.title.length}
                hint="Para encontrarla en la biblioteca. Ej.: Procesión de la Virgen del Valle"
              >
                <AdminInput value={editForm.title} onChange={(e) => setEditField("title", e.target.value)} />
              </AdminField>
              <AdminField
                label="Qué se ve en la foto"
                span={2}
                campo="altText"
                error={errores.altText}
                max={300}
                largo={editForm.altText.length}
                hint="Lo leen las personas ciegas y Google. Una frase: «Peregrinos subiendo al santuario con antorchas»."
              >
                <AdminTextarea rows={2} value={editForm.altText} onChange={(e) => setEditField("altText", e.target.value)} />
              </AdminField>
            </AdminSection>
            <AdminSection title="Créditos">
              <AdminField label="Fotógrafo" campo="photographer" error={errores.photographer}>
                <AdminInput value={editForm.photographer} onChange={(e) => setEditField("photographer", e.target.value)} />
              </AdminField>
              <AdminField label="Año" campo="takenYear" error={errores.takenYear}>
                <AdminInput inputMode="numeric" placeholder="2019" value={editForm.takenYear} onChange={(e) => setEditField("takenYear", e.target.value)} />
              </AdminField>
              <AdminField label="Derechos" span={2} campo="rightsHolder" error={errores.rightsHolder} hint="Quién tiene los derechos, si no es el fotógrafo.">
                <AdminInput value={editForm.rightsHolder} onChange={(e) => setEditField("rightsHolder", e.target.value)} />
              </AdminField>
            </AdminSection>
            {error ? (
              <div className="py-3">
                <AdminAlert type="error">{error}</AdminAlert>
              </div>
            ) : null}
          </form>
        ) : null}
      </AdminModal>
    </div>
  );
}
