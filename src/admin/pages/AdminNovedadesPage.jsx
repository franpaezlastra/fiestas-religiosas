import { useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  archiveNovedad,
  createNovedad,
  fetchAdminNovedades,
  updateNovedad,
} from "../../redux/slices/novedadesSlice";
import { NOVEDADES_CAPS as CAPS, NOVEDADES_MOCKS, adminNovedadesService, novedadesMockControls } from "../../services";
import { useAdminPagination } from "../hooks/useAdminPagination";
import { AdminButton } from "../components/AdminButton";
import { useAdminConfirm } from "../components/AdminConfirm";
import { useAdminToast } from "../components/AdminToast";
import { AdminModal, AdminModalActions } from "../components/AdminModal";
import { AdminEstadoPublicacion } from "../components/AdminEstadoPublicacion";
import { enfocarPrimerError, erroresDeApi } from "../hooks/useAdminFormulario";
import {
  AdminAlert,
  AdminBadge,
  AdminField,
  AdminIconButton,
  AdminInput,
  AdminPageHeader,
  AdminPagination,
  AdminResumenErrores,
  AdminSearch,
  AdminSection,
  AdminSelect,
  AdminStatCard,
  AdminTable,
  AdminTextarea,
  AdminToolbar,
  MSJ_FALTA,
} from "../components/AdminForm";
import { CargadorImagenes } from "../../components/comunidad/Formulario";
import { PROVINCIAS_REF, plural } from "../../utils/comunidad";
import { LIMITES_NOVEDAD, TIPOS_NOVEDAD, formatFechaNovedad, hoyISO } from "../../utils/novedades";

const FORM_ID = "novedad-form";
const ETIQUETAS = {
  title: "Título",
  date: "Fecha del evento",
  summary: "Resumen",
  body: "Texto completo",
  externalUrl: "Link externo",
  imagenes: "Fotos",
};

const vacio = () => ({
  type: "PRESENTATION",
  status: "DRAFT",
  title: "",
  summary: "",
  body: "",
  date: hoyISO(),
  place: "",
  city: "",
  provinceSlug: "",
  externalUrl: "",
});

function aFormulario(n) {
  return {
    type: n.type,
    status: n.status,
    title: n.title,
    summary: n.summary || "",
    body: n.body || "",
    date: n.date,
    place: n.place || "",
    city: n.city || "",
    provinceSlug: n.province?.slug || "",
    externalUrl: n.externalUrl || "",
  };
}

function imagenesDe(n) {
  return (n.images || []).map((img) => ({ key: img.id, uploadId: img.id, url: img.url, alt: img.alt || "", estado: "listo", progreso: 1 }));
}

const filtrar = (list, q) => (!q ? list : list.filter((n) => n.title.toLowerCase().includes(q) || (n.city || "").toLowerCase().includes(q)));

export function AdminNovedadesPage() {
  const dispatch = useDispatch();
  const items = useSelector((s) => s.novedades.adminItems);
  const status = useSelector((s) => s.novedades.adminStatus);
  const error = useSelector((s) => s.novedades.adminError);
  const toast = useAdminToast();
  const confirm = useAdminConfirm();

  const [editando, setEditando] = useState(null); // null | "nueva" | novedad
  const [form, setForm] = useState(vacio);
  const [imagenes, setImagenes] = useState([]);
  const [portada, setPortada] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [errores, setErrores] = useState({});
  const [errorForm, setErrorForm] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const formRef = useRef(null);

  useEffect(() => {
    dispatch(fetchAdminNovedades());
  }, [dispatch]);

  const [filtroEstado, setFiltroEstado] = useState("");
  const filtradas = useMemo(
    () => (filtroEstado ? items.filter((x) => x.status === filtroEstado) : items),
    [items, filtroEstado],
  );
  const pagination = useAdminPagination(filtradas, { filterFn: filtrar });
  /* Con el backend real el listado no trae fotos (solo el detalle): no se cuentan para no mostrar un 0 falso. */
  const fotosConocidas = items.every((n) => !n.resumenSinDetalle);
  const fotos = useMemo(() => items.reduce((acc, n) => acc + n.images.length, 0), [items]);
  const esNueva = editando === "nueva";

  const [cargandoDetalle, setCargandoDetalle] = useState(false);

  /* Con el backend real, el listado no trae texto ni fotos: se pide el detalle antes de editar. */
  async function abrir(resumen) {
    let n = resumen;
    if (resumen?.resumenSinDetalle) {
      setCargandoDetalle(true);
      try {
        n = await adminNovedadesService.get(resumen.id);
      } catch (err) {
        toast.push({ type: "error", message: err.message });
        return;
      } finally {
        setCargandoDetalle(false);
      }
    }
    setEditando(n || "nueva");
    setForm(n ? aFormulario(n) : vacio());
    setImagenes(n ? imagenesDe(n) : []);
    setPortada(n?.coverImageId || null);
    setErrores({});
    setErrorForm(null);
    setDirty(false);
  }

  function set(campo, valor) {
    setForm((f) => ({ ...f, [campo]: valor }));
    setDirty(true);
    setErrores((prev) => (prev[campo] ? { ...prev, [campo]: null } : prev));
  }

  function mostrarErrores(nuevos) {
    setErrores(nuevos);
    window.setTimeout(() => enfocarPrimerError(formRef.current, nuevos), 0);
  }

  function setImagenesDirty(updater) {
    setImagenes(updater);
    setDirty(true);
  }

  async function guardar(e, estadoForzado) {
    e?.preventDefault();
    const errs = {};
    const title = form.title.trim();
    const estadoFinal = estadoForzado || form.status;
    if (!title) errs.title = MSJ_FALTA;
    else if (title.length < LIMITES_NOVEDAD.titleMin || title.length > LIMITES_NOVEDAD.titleMax) {
      errs.title = `Tiene que tener entre ${LIMITES_NOVEDAD.titleMin} y ${LIMITES_NOVEDAD.titleMax} caracteres.`;
    }
    if (CAPS.fechaEvento && !form.date) errs.date = MSJ_FALTA;
    if (form.summary.length > LIMITES_NOVEDAD.summaryMax) errs.summary = `Puede tener hasta ${LIMITES_NOVEDAD.summaryMax} caracteres.`;
    /* El backend no deja publicar sin texto (BOOK_NEWS_BODY_REQUIRED): se avisa antes */
    if (estadoFinal === "PUBLISHED" && !form.body.trim()) errs.body = "Para publicar hace falta el texto.";
    if (form.externalUrl && !/^https?:\/\/\S+\.\S+/.test(form.externalUrl.trim())) {
      errs.externalUrl = "Tiene que empezar con http:// o https://";
    }
    const imgErr = {};
    if (imagenes.some((i) => i.estado === "comprimiendo" || i.estado === "subiendo")) imgErr.general = "Esperá a que terminen de subir las fotos.";
    if (imagenes.some((i) => i.estado === "error")) imgErr.general = "Quitá las fotos que no se pudieron subir.";
    imagenes.forEach((i) => {
      if (CAPS.descripcionFotos && i.estado === "listo" && !i.alt.trim()) imgErr[i.key] = "Describí la foto en pocas palabras.";
    });
    if (Object.keys(imgErr).length) errs.imagenes = imgErr;
    setErrorForm(null);
    if (Object.keys(errs).length) {
      mostrarErrores(errs);
      return;
    }
    setErrores({});

    const listas = imagenes.filter((i) => i.estado === "listo");
    const cover = listas.find((i) => i.key === portada) || listas[0];
    const body = {
      type: form.type,
      status: estadoFinal,
      title,
      summary: form.summary.trim(),
      body: form.body.trim(),
      date: form.date,
      place: form.place.trim() || null,
      city: form.city.trim() || null,
      provinceSlug: form.provinceSlug || null,
      externalUrl: form.externalUrl.trim() || null,
      images: listas.map((i) => ({ imageId: i.uploadId, alt: i.alt.trim() })),
      coverImageId: cover?.uploadId || null,
    };

    setGuardando(true);
    setErrorForm(null);
    try {
      if (esNueva) await dispatch(createNovedad(body)).unwrap();
      else await dispatch(updateNovedad({ id: editando.id, body })).unwrap();
      toast.push({
        type: "success",
        message: body.status === "PUBLISHED" ? "Novedad publicada: ya se ve en el sitio." : "Guardada como borrador.",
        link: body.status === "PUBLISHED" ? { href: "/novedades", label: "Ver en el sitio" } : null,
      });
      setEditando(null);
    } catch (err) {
      const { errores: delServidor, general } = erroresDeApi(
        err,
        (path) => ({ title: "title", body: "body", summary: "summary", date: "date", externalUrl: "externalUrl", gallery: "imagenes", images: "imagenes" })[path[0]] || null,
        { campoSlug: null, codigos: { BOOK_NEWS_BODY_REQUIRED: "body" } },
      );
      if (Object.keys(delServidor).length) mostrarErrores(delServidor);
      setErrorForm(general);
    } finally {
      setGuardando(false);
    }
  }

  async function archivar(n) {
    const ok = await confirm.ask({
      title: CAPS.archivar ? "Quitar novedad" : "Pasar a borrador",
      message: CAPS.archivar
        ? `“${n.title}” deja de verse en el sitio.`
        : `“${n.title}” deja de verse en el sitio y queda como borrador: la podés volver a publicar cuando quieras.`,
      confirmLabel: CAPS.archivar ? "Quitar" : "Pasar a borrador",
    });
    if (!ok) return;
    try {
      await dispatch(archiveNovedad(n.id)).unwrap();
      toast.push({ type: "success", message: CAPS.archivar ? "Novedad quitada." : "Novedad pasada a borrador." });
      if (!CAPS.archivar) dispatch(fetchAdminNovedades({ force: true }));
    } catch (err) {
      toast.push({ type: "error", message: err.message });
    }
  }

  async function reiniciar() {
    const ok = await confirm.ask({
      title: "Reiniciar simulación",
      message: "Las novedades vuelven a los ejemplos iniciales.",
      confirmLabel: "Reiniciar",
    });
    if (!ok) return;
    novedadesMockControls.reset();
    dispatch(fetchAdminNovedades({ force: true }));
  }

  const columns = [
    {
      key: "title",
      label: "Novedad",
      render: (n) => (
        <button type="button" className="flex items-center gap-3 text-left" onClick={() => abrir(n)}>
          {n.cover ? (
            <img src={n.cover.url} alt="" className="h-10 w-14 shrink-0 object-cover" style={{ borderRadius: "var(--radius-sm)" }} />
          ) : (
            <span className="h-10 w-14 shrink-0 bg-[var(--admin-bg)]" style={{ borderRadius: "var(--radius-sm)" }} />
          )}
          <span>
            <span className="block font-medium text-[var(--admin-accent)] hover:underline">{n.title}</span>
            <span className="text-xs text-[var(--admin-text-muted)]">
              {TIPOS_NOVEDAD[n.type]}
              {n.city ? ` · ${n.city}` : ""}
              {n.resumenSinDetalle ? "" : ` · ${plural(n.images.length, "foto", "fotos")}`}
            </span>
          </span>
        </button>
      ),
    },
    {
      key: "date",
      label: "Fecha",
      render: (n) => (
<span className="whitespace-nowrap">{formatFechaNovedad(n)}</span>
      ),
    },
    { key: "status", label: "Estado", render: (n) => <AdminBadge status={n.status} /> },
    {
      key: "acciones",
      label: "",
      render: (n) => (
        <span className="flex justify-end gap-1">
          <AdminIconButton label={`Editar ${n.title}`} onClick={() => abrir(n)}>
            ✎
          </AdminIconButton>
          <AdminIconButton label={`Quitar ${n.title}`} onClick={() => archivar(n)} danger>
            🗑
          </AdminIconButton>
        </span>
      ),
    },
  ];

  return (
    <div>
      {confirm.dialog}
      <AdminPageHeader
        title="Novedades del libro"
        subtitle="Blog de noticias del libro: presentaciones, muestras y notas de prensa, con fotos. Las publicadas se ven en El libro → Novedades."
        actions={
          <>
            <AdminButton variante="secondary" to="/novedades" target="_blank" rel="noopener">
              Ver en el sitio
            </AdminButton>
            {NOVEDADES_MOCKS ? (
              <AdminButton variante="ghost" onClick={reiniciar}>
                Reiniciar simulación
              </AdminButton>
            ) : null}
            <AdminButton onClick={() => abrir(null)}>+ Nueva novedad</AdminButton>
          </>
        }
      />

      {NOVEDADES_MOCKS ? (
        <div className="mb-4">
          <AdminAlert>Modo simulación: las novedades y sus fotos se guardan en este navegador.</AdminAlert>
        </div>
      ) : null}

      {cargandoDetalle ? (
        <div className="mb-4" role="status">
          <AdminAlert>Abriendo la novedad…</AdminAlert>
        </div>
      ) : null}

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <AdminStatCard label="Publicadas" value={items.filter((n) => n.status === "PUBLISHED").length} />
        <AdminStatCard label="Borradores" value={items.filter((n) => n.status === "DRAFT").length} />
        {fotosConocidas ? (
          <AdminStatCard label="Fotos" value={fotos} hint="En todas las novedades" />
        ) : (
          <AdminStatCard label="Total" value={items.length} hint="Las fotos se ven al abrir cada novedad" />
        )}
      </div>

      {status === "failed" ? (
        <div className="mb-4">
          <AdminAlert type="error">{error}</AdminAlert>
        </div>
      ) : null}

      <AdminToolbar search={<AdminSearch value={pagination.query} onChange={pagination.setQuery} placeholder="Buscar por título o ciudad…" />}>
        <AdminSelect
          aria-label="Filtrar por estado"
          value={filtroEstado}
          onChange={(e) => {
            setFiltroEstado(e.target.value);
            pagination.setPage(1);
          }}
        >
          <option value="">Todas</option>
          <option value="PUBLISHED">Publicadas</option>
          <option value="DRAFT">Borradores</option>
        </AdminSelect>
      </AdminToolbar>
      <AdminTable
        columns={columns}
        rows={pagination.pageItems}
        empty={status === "loading" ? "Cargando…" : "Todavía no hay novedades."}
        emptyAction={status === "loading" ? null : <AdminButton onClick={() => abrir(null)}>Cargar la primera</AdminButton>}
      />
      <AdminPagination {...pagination} onPageChange={pagination.setPage} />

      <AdminModal
        open={editando != null}
        title={esNueva ? "Nueva novedad" : "Editar novedad"}
        onClose={() => setEditando(null)}
        dirty={dirty}
        footer={
          <div className="flex w-full flex-wrap justify-end gap-2">
            {form.status === "DRAFT" ? (
              <AdminButton variante="secondary" onClick={(e) => guardar(e, "PUBLISHED")} disabled={guardando}>
                Guardar y publicar
              </AdminButton>
            ) : null}
            <AdminModalActions
              formId={FORM_ID}
              saving={guardando}
              dirty={dirty || esNueva}
              submitLabel={form.status === "PUBLISHED" ? "Guardar cambios" : "Guardar borrador"}
              onCancel={() => setEditando(null)}
            />
          </div>
        }
      >
        <form id={FORM_ID} ref={formRef} onSubmit={guardar} noValidate>
          {errorForm ? <AdminAlert type="error">{errorForm}</AdminAlert> : null}
          <AdminResumenErrores
            errores={{ ...errores, imagenes: errores.imagenes ? "Revisá las fotos." : null }}
            etiquetas={ETIQUETAS}
          />

          <AdminSection title={CAPS.tipo ? "Qué y cuándo" : "Novedad"}>
            {CAPS.tipo ? (
            <AdminField label="Tipo">
              <AdminSelect value={form.type} onChange={(e) => set("type", e.target.value)}>
                {Object.entries(TIPOS_NOVEDAD).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </AdminSelect>
            </AdminField>
            ) : null}
            <AdminField label="Título" required span={2} campo="title" error={errores.title} max={LIMITES_NOVEDAD.titleMax} largo={form.title.length}>
              <AdminInput value={form.title} onChange={(e) => set("title", e.target.value)} />
            </AdminField>
            {CAPS.fechaEvento ? (
            <AdminField label="Fecha del evento" required campo="date" error={errores.date} hint="Ordena el blog: la más reciente aparece primero.">
              <AdminInput type="date" value={form.date} onChange={(e) => set("date", e.target.value)} />
            </AdminField>
            ) : null}
            <AdminEstadoPublicacion
              valor={form.status}
              onChange={(v) => set("status", v)}
              textos={{ PUBLISHED: "Se ve en el sitio, en El libro → Novedades." }}
            />
          </AdminSection>

          {CAPS.lugar ? (
          <AdminSection title="Dónde fue" description="Opcional. Se muestra debajo del título.">
            <AdminField label="Lugar" span={2}>
              <AdminInput value={form.place} onChange={(e) => set("place", e.target.value)} placeholder="Ej.: Museo de Arte Sacro" />
            </AdminField>
            <AdminField label="Ciudad">
              <AdminInput value={form.city} onChange={(e) => set("city", e.target.value)} />
            </AdminField>
            <AdminField label="Provincia">
              <AdminSelect value={form.provinceSlug} onChange={(e) => set("provinceSlug", e.target.value)}>
                <option value="">Sin provincia</option>
                {PROVINCIAS_REF.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.name}
                  </option>
                ))}
              </AdminSelect>
            </AdminField>
          </AdminSection>
          ) : null}

          <AdminSection title="Texto" description={CAPS.resumen ? null : "Para publicar, la novedad necesita texto. La fecha que se muestra es la de publicación."}>
            {CAPS.resumen ? (
            <AdminField label="Resumen" span={2} campo="summary" error={errores.summary} max={LIMITES_NOVEDAD.summaryMax} largo={form.summary.length} hint="Se ve en la tarjeta del listado.">
              <AdminTextarea rows={2} value={form.summary} onChange={(e) => set("summary", e.target.value)} />
            </AdminField>
            ) : null}
            <AdminField label="Texto completo" span={2} campo="body" error={errores.body} required={form.status === "PUBLISHED"} hint="Separá los párrafos con una línea en blanco. Hace falta para publicar.">
              <AdminTextarea rows={7} value={form.body} onChange={(e) => set("body", e.target.value)} />
            </AdminField>
            {CAPS.linkExterno ? (
            <AdminField label="Link externo" span={2} campo="externalUrl" error={errores.externalUrl} hint="Opcional. Por ejemplo, la nota en un diario o la página del evento.">
              <AdminInput type="url" value={form.externalUrl} onChange={(e) => set("externalUrl", e.target.value)} placeholder="https://" />
            </AdminField>
            ) : null}
          </AdminSection>

          <AdminSection title="Fotos">
            <div className="sm:col-span-2" data-campo="imagenes">
              <CargadorImagenes
                imagenes={imagenes}
                setImagenes={setImagenesDirty}
                portada={portada}
                setPortada={(k) => {
                  setPortada(k);
                  setDirty(true);
                }}
                errores={errores.imagenes}
                subir={adminNovedadesService.uploadImage}
                maximo={CAPS.maxFotos}
                conDescripcion={CAPS.descripcionFotos}
                ayuda={
                  CAPS.descripcionFotos
                    ? "Las achicamos antes de subirlas. La portada es la foto de la tarjeta. Describí cada foto en pocas palabras."
                    : `Hasta ${CAPS.maxFotos} fotos. Las achicamos antes de subirlas. La portada es la foto de la tarjeta.`
                }
              />
            </div>
          </AdminSection>
        </form>
      </AdminModal>
    </div>
  );
}
