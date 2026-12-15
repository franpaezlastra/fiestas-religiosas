import { useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  archiveConferencia,
  createConferencia,
  fetchAdminConferencias,
  updateConferencia,
} from "../../redux/slices/conferenciasSlice";
import { CONFERENCIAS_MOCKS, adminConferenciasService, conferenciasMockControls } from "../../services";
import { useAdminPagination } from "../hooks/useAdminPagination";
import { AdminButton } from "../components/AdminButton";
import { useAdminConfirm } from "../components/AdminConfirm";
import { useAdminToast } from "../components/AdminToast";
import { AdminModal, AdminModalActions } from "../components/AdminModal";
import { AdminEstadoPublicacion } from "../components/AdminEstadoPublicacion";
import { enfocarPrimerError } from "../hooks/useAdminFormulario";
import {
  AdminAlert,
  AdminBadge,
  AdminCheckbox,
  AdminField,
  AdminIconButton,
  AdminInput,
  AdminPageHeader,
  AdminPagination,
  AdminSearch,
  AdminSection,
  AdminSelect,
  AdminStatCard,
  AdminTable,
  AdminTextarea,
  AdminToolbar,
  AdminResumenErrores,
  MSJ_FALTA,
} from "../components/AdminForm";
import { CargadorImagenes } from "../../components/comunidad/Formulario";
import { FIESTAS_REF, PROVINCIAS_REF, erroresDeCampos, plural } from "../../utils/comunidad";
import {
  LIMITES_CONFERENCIA,
  TIPOS_CONFERENCIA,
  formatFechaConferencia,
  hoyISO,
  youtubeId,
} from "../../utils/conferencias";

const FORM_ID = "conferencia-form";
const L = LIMITES_CONFERENCIA;
const URL_RE = /^https?:\/\/\S+\.\S+/;

const vacio = () => ({
  type: "CONFERENCE",
  status: "DRAFT",
  title: "",
  summary: "",
  body: "",
  quote: "",
  date: hoyISO(),
  endDate: "",
  place: "",
  organizer: "",
  city: "",
  provinceSlug: "",
  audience: "",
  videoUrl: "",
  links: [],
  fiestaSlugs: [],
  photoCredit: "",
  featured: false,
});

function aFormulario(c) {
  return {
    type: c.type,
    status: c.status,
    title: c.title,
    summary: c.summary || "",
    body: c.body || "",
    quote: c.quote || "",
    date: c.date,
    endDate: c.endDate || "",
    place: c.place || "",
    organizer: c.organizer || "",
    city: c.city || "",
    provinceSlug: c.province?.slug || "",
    audience: c.audience ? String(c.audience) : "",
    videoUrl: c.videoUrl || "",
    links: (c.links || []).map((l) => ({ ...l })),
    fiestaSlugs: (c.fiestas || []).map((f) => f.slug),
    photoCredit: c.photoCredit || "",
    featured: Boolean(c.featured),
  };
}

function imagenesDe(c) {
  return (c.images || []).map((img) => ({ key: img.id, uploadId: img.id, url: img.url, alt: img.alt || "", estado: "listo", progreso: 1 }));
}

const filtrar = (list, q) =>
  !q
    ? list
    : list.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          (c.city || "").toLowerCase().includes(q) ||
          (c.organizer || "").toLowerCase().includes(q),
      );

/** Elegir fiestas del libro: buscador + chips de las elegidas. */
function SelectorFiestas({ value, onChange, error }) {
  const [q, setQ] = useState("");
  const elegidas = value.map((slug) => FIESTAS_REF.find((f) => f.slug === slug)).filter(Boolean);
  const texto = q.trim().toLowerCase();
  const sugerencias = texto
    ? FIESTAS_REF.filter(
        (f) => !value.includes(f.slug) && `${f.nombre} ${f.provincia}`.toLowerCase().includes(texto),
      ).slice(0, 6)
    : [];
  return (
    <div className="sm:col-span-2">
      <AdminField label="Fiestas relacionadas" campo="fiestaSlugs" error={error} hint="Opcional. Aparecen como enlaces a la galería de cada fiesta.">
        <AdminInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscá por nombre o provincia…" disabled={value.length >= L.fiestas} />
      </AdminField>
      {sugerencias.length ? (
        <ul className="mt-1 border border-[var(--admin-border)] bg-[var(--admin-surface,white)]" style={{ borderRadius: "var(--radius-sm)" }}>
          {sugerencias.map((f) => (
            <li key={f.slug}>
              <button
                type="button"
                className="block w-full px-3 py-2 text-left text-sm hover:bg-[var(--admin-bg)]"
                onClick={() => {
                  onChange([...value, f.slug]);
                  setQ("");
                }}
              >
                {f.nombre} <span className="text-[var(--admin-text-muted)]">· {f.provincia}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {elegidas.length ? (
        <ul className="mt-2 flex flex-wrap gap-2">
          {elegidas.map((f) => (
            <li key={f.slug} className="flex items-center gap-1 border border-[var(--admin-border)] px-2 py-1 text-xs" style={{ borderRadius: "var(--radius-sm)" }}>
              {f.nombre}
              <button type="button" aria-label={`Quitar ${f.nombre}`} className="px-1 text-[var(--admin-danger)]" onClick={() => onChange(value.filter((s) => s !== f.slug))}>
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function EditorLinks({ links, onChange, error }) {
  const setLink = (i, key, v) => onChange(links.map((l, idx) => (idx === i ? { ...l, [key]: v } : l)));
  return (
    <div className="flex flex-col gap-3 sm:col-span-2" data-campo="links">
      {links.map((l, i) => (
        <div key={i} className="grid gap-3 sm:grid-cols-[1fr_1.4fr_auto]">
          <AdminField label={`Texto del link ${i + 1}`}>
            <AdminInput value={l.label} onChange={(e) => setLink(i, "label", e.target.value)} placeholder="Ej.: Grabación de la charla" />
          </AdminField>
          <AdminField label="Dirección">
            <AdminInput type="url" value={l.url} onChange={(e) => setLink(i, "url", e.target.value)} placeholder="https://" />
          </AdminField>
          <div className="flex items-end">
            <AdminButton variante="danger" tamano="sm" onClick={() => onChange(links.filter((_, idx) => idx !== i))}>
              Quitar
            </AdminButton>
          </div>
        </div>
      ))}
      {error ? <p className="text-xs text-[var(--admin-danger)]">{error}</p> : null}
      {links.length < L.links ? (
        <div>
          <AdminButton variante="secondary" tamano="sm" onClick={() => onChange([...links, { label: "", url: "" }])}>
            + Agregar link
          </AdminButton>
          <span className="ml-3 text-xs text-[var(--admin-text-muted)]">
            Presentación en PDF, grabación, nota en un diario, página del evento…
          </span>
        </div>
      ) : null}
    </div>
  );
}

const ETIQUETAS = {
  title: "Título",
  date: "Fecha",
  endDate: "Hasta",
  audience: "Asistentes",
  summary: "Resumen",
  quote: "Frase destacada",
  videoUrl: "Video de YouTube",
  links: "Links",
  fiestaSlugs: "Fiestas relacionadas",
  imagenes: "Fotos",
};

export function AdminConferenciasPage() {
  const dispatch = useDispatch();
  const items = useSelector((s) => s.conferencias.adminItems);
  const status = useSelector((s) => s.conferencias.adminStatus);
  const error = useSelector((s) => s.conferencias.adminError);
  const toast = useAdminToast();
  const confirm = useAdminConfirm();

  const [editando, setEditando] = useState(null); // null | "nueva" | conferencia
  const [form, setForm] = useState(vacio);
  const [imagenes, setImagenes] = useState([]);
  const [portada, setPortada] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [errores, setErrores] = useState({});
  const [errorForm, setErrorForm] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const alertaRef = useRef(null);
  const formRef = useRef(null);

  useEffect(() => {
    dispatch(fetchAdminConferencias());
  }, [dispatch]);

  /* Si el guardado falla, el aviso queda arriba del formulario: lo traemos a la vista. */
  useEffect(() => {
    if (errorForm) alertaRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [errorForm]);

  const [filtroEstado, setFiltroEstado] = useState("");
  const filtradas = useMemo(
    () => (filtroEstado ? items.filter((x) => x.status === filtroEstado) : items),
    [items, filtroEstado],
  );
  const pagination = useAdminPagination(filtradas, { filterFn: filtrar });
  const publicadas = items.filter((c) => c.status === "PUBLISHED");
  const provincias = useMemo(() => new Set(publicadas.map((c) => c.province?.slug).filter(Boolean)).size, [publicadas]);
  const fotos = useMemo(() => items.reduce((acc, c) => acc + c.images.length, 0), [items]);
  const esNueva = editando === "nueva";

  function abrir(c) {
    setEditando(c || "nueva");
    setForm(c ? aFormulario(c) : vacio());
    setImagenes(c ? imagenesDe(c) : []);
    setPortada(c?.coverImageId || null);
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
    if (!title) errs.title = MSJ_FALTA;
    else if (title.length < L.titleMin || title.length > L.titleMax) errs.title = `Tiene que tener entre ${L.titleMin} y ${L.titleMax} caracteres.`;
    if (!form.date) errs.date = MSJ_FALTA;
    if (form.endDate && form.endDate < form.date) errs.endDate = "Tiene que ser el mismo día o después del inicio.";
    if (form.summary.length > L.summaryMax) errs.summary = `Puede tener hasta ${L.summaryMax} caracteres.`;
    if (form.quote.length > L.quoteMax) errs.quote = `Puede tener hasta ${L.quoteMax} caracteres.`;
    if (form.audience && !/^\d+$/.test(String(form.audience).trim())) errs.audience = "Un número entero, aproximado. Ej.: 120";
    if (form.videoUrl.trim() && !youtubeId(form.videoUrl)) errs.videoUrl = "Pegá el link de YouTube (youtube.com o youtu.be).";
    const links = form.links.filter((l) => l.label.trim() || l.url.trim());
    if (links.some((l) => !l.label.trim() || !URL_RE.test(l.url.trim()))) {
      errs.links = "Cada link necesita un texto y una dirección que empiece con http:// o https://";
    }
    const imgErr = {};
    if (imagenes.some((i) => i.estado === "comprimiendo" || i.estado === "subiendo")) imgErr.general = "Esperá a que terminen de subir las fotos.";
    if (imagenes.some((i) => i.estado === "error")) imgErr.general = "Quitá las fotos que no se pudieron subir.";
    imagenes.forEach((i) => {
      if (i.estado === "listo" && !i.alt.trim()) imgErr[i.key] = "Describí la foto en pocas palabras.";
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
      status: estadoForzado || form.status,
      title,
      summary: form.summary.trim(),
      body: form.body.trim(),
      quote: form.quote.trim() || null,
      date: form.date,
      endDate: form.endDate || null,
      place: form.place.trim() || null,
      organizer: form.organizer.trim() || null,
      city: form.city.trim() || null,
      provinceSlug: form.provinceSlug || null,
      audience: form.audience ? Number(form.audience) : null,
      videoUrl: form.videoUrl.trim() || null,
      links: links.map((l) => ({ label: l.label.trim(), url: l.url.trim() })),
      fiestaSlugs: form.fiestaSlugs,
      photoCredit: form.photoCredit.trim() || null,
      featured: form.featured,
      images: listas.map((i) => ({ imageId: i.uploadId, alt: i.alt.trim() })),
      coverImageId: cover?.uploadId || null,
    };

    setGuardando(true);
    setErrorForm(null);
    try {
      if (esNueva) await dispatch(createConferencia(body)).unwrap();
      else await dispatch(updateConferencia({ id: editando.id, body })).unwrap();
      if (body.featured) dispatch(fetchAdminConferencias({ force: true }));
      toast.push({
        type: "success",
        message: body.status === "PUBLISHED" ? "Publicada: ya se ve en el sitio." : "Guardada como borrador.",
        link: body.status === "PUBLISHED" ? { href: "/conferencias", label: "Ver en el sitio" } : null,
      });
      setEditando(null);
    } catch (err) {
      const delServidor = err.code === "INVALID_REQUEST" || err.code === "VALIDATION_ERROR" ? erroresDeCampos(err) : {};
      if (Object.keys(delServidor).length) mostrarErrores(delServidor);
      else setErrorForm(err.message);
    } finally {
      setGuardando(false);
    }
  }

  async function archivar(c) {
    const ok = await confirm.ask({
      title: "Quitar publicación",
      message: `“${c.title}” deja de verse en el sitio.`,
      confirmLabel: "Quitar",
    });
    if (!ok) return;
    try {
      await dispatch(archiveConferencia(c.id)).unwrap();
      toast.push({ type: "success", message: "Publicación quitada." });
    } catch (err) {
      toast.push({ type: "error", message: err.message });
    }
  }

  async function reiniciar() {
    const ok = await confirm.ask({
      title: "Reiniciar simulación",
      message: "Las publicaciones vuelven a los ejemplos iniciales.",
      confirmLabel: "Reiniciar",
    });
    if (!ok) return;
    conferenciasMockControls.reset();
    dispatch(fetchAdminConferencias({ force: true }));
  }

  const columns = [
    {
      key: "title",
      label: "Publicación",
      render: (c) => (
        <button type="button" className="flex items-center gap-3 text-left" onClick={() => abrir(c)}>
          {c.cover ? (
            <img src={c.cover.url} alt="" className="h-10 w-14 shrink-0 object-cover" style={{ borderRadius: "var(--radius-sm)" }} />
          ) : (
            <span className="h-10 w-14 shrink-0 bg-[var(--admin-bg)]" style={{ borderRadius: "var(--radius-sm)" }} />
          )}
          <span>
            <span className="block font-medium text-[var(--admin-accent)] hover:underline">
              {c.featured ? "★ " : ""}
              {c.title}
            </span>
            <span className="text-xs text-[var(--admin-text-muted)]">
              {TIPOS_CONFERENCIA[c.type]}
              {c.city ? ` · ${c.city}` : ""} · {plural(c.images.length, "foto", "fotos")}
              {c.videoUrl ? " · video" : ""}
            </span>
          </span>
        </button>
      ),
    },
    { key: "date", label: "Fecha", render: (c) => <span className="whitespace-nowrap">{formatFechaConferencia(c)}</span> },
    { key: "status", label: "Estado", render: (c) => <AdminBadge status={c.status} /> },
    {
      key: "acciones",
      label: "",
      render: (c) => (
        <span className="flex justify-end gap-1">
          <AdminIconButton label={`Editar ${c.title}`} onClick={() => abrir(c)}>
            ✎
          </AdminIconButton>
          <AdminIconButton label={`Quitar ${c.title}`} onClick={() => archivar(c)} danger>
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
        title="Conferencias y recorridos"
        subtitle="Todo lo que vas haciendo: charlas, conferencias, visitas a fiestas, muestras, entrevistas, talleres… con fotos, video y links. Las publicadas se ven en /conferencias."
        actions={
          <>
            <AdminButton variante="secondary" to="/conferencias" target="_blank" rel="noopener">
              Ver en el sitio
            </AdminButton>
            {CONFERENCIAS_MOCKS ? (
              <AdminButton variante="ghost" onClick={reiniciar}>
                Reiniciar simulación
              </AdminButton>
            ) : null}
            <AdminButton onClick={() => abrir(null)}>+ Nueva publicación</AdminButton>
          </>
        }
      />

      {CONFERENCIAS_MOCKS ? (
        <div className="mb-4">
          <AdminAlert>Modo simulación: las publicaciones y sus fotos se guardan en este navegador.</AdminAlert>
        </div>
      ) : null}

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <AdminStatCard label="Publicadas" value={publicadas.length} />
        <AdminStatCard label="Borradores" value={items.filter((c) => c.status === "DRAFT").length} />
        <AdminStatCard label="Provincias" value={provincias} hint="En las publicadas" />
        <AdminStatCard label="Fotos" value={fotos} />
      </div>

      {status === "failed" ? (
        <div className="mb-4">
          <AdminAlert type="error">{error}</AdminAlert>
        </div>
      ) : null}

      <AdminToolbar search={<AdminSearch value={pagination.query} onChange={pagination.setQuery} placeholder="Buscar por título, ciudad u organizador…" />}>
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
        empty={status === "loading" ? "Cargando…" : "Todavía no hay publicaciones."}
        emptyAction={status === "loading" ? null : <AdminButton onClick={() => abrir(null)}>Cargar la primera</AdminButton>}
      />
      <AdminPagination {...pagination} onPageChange={pagination.setPage} />

      <AdminModal
        open={editando != null}
        title={esNueva ? "Nueva publicación" : "Editar publicación"}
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
          {errorForm ? (
            <div ref={alertaRef}>
              <AdminAlert type="error">{errorForm}</AdminAlert>
            </div>
          ) : null}
          <AdminResumenErrores
            errores={{ ...errores, imagenes: errores.imagenes ? "Revisá las fotos." : null }}
            etiquetas={ETIQUETAS}
          />

          <AdminSection title="1. Qué hiciste y cuándo">
            <AdminField label="Tipo de actividad">
              <AdminSelect value={form.type} onChange={(e) => set("type", e.target.value)}>
                {Object.entries(TIPOS_CONFERENCIA).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </AdminSelect>
            </AdminField>
            <AdminField label="Título" required span={2} campo="title" error={errores.title} max={L.titleMax} largo={form.title.length}>
              <AdminInput value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="Ej.: Charla en la Universidad Nacional de Tucumán" />
            </AdminField>
            <AdminField label="Fecha" required campo="date" error={errores.date} hint="Ordena la lista: la más reciente aparece primero.">
              <AdminInput type="date" value={form.date} max={hoyISO()} onChange={(e) => set("date", e.target.value)} />
            </AdminField>
            <AdminField label="Hasta" campo="endDate" error={errores.endDate} hint="Opcional. Si duró varios días.">
              <AdminInput type="date" value={form.endDate} min={form.date} onChange={(e) => set("endDate", e.target.value)} />
            </AdminField>
            <div className="sm:col-span-2">
              <AdminCheckbox
                label="Destacar arriba de todo"
                hint="Se muestra grande al principio de la sección. Solo puede haber una destacada."
                checked={form.featured}
                onChange={(e) => set("featured", e.target.checked)}
              />
            </div>
            <AdminEstadoPublicacion
              valor={form.status}
              onChange={(v) => set("status", v)}
              textos={{ PUBLISHED: "Se ve en el sitio, en Conferencias." }}
            />
          </AdminSection>

          <AdminSection title="2. Dónde y con quién" description="Con la provincia se arma el contador de “provincias recorridas”.">
            <AdminField label="Lugar" span={2}>
              <AdminInput value={form.place} onChange={(e) => set("place", e.target.value)} placeholder="Ej.: Facultad de Artes, Museo, Santuario…" />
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
            <AdminField label="Organizó / invitó" hint="Institución, escuela, municipio, medio…">
              <AdminInput value={form.organizer} onChange={(e) => set("organizer", e.target.value)} />
            </AdminField>
            <AdminField label="Asistentes" campo="audience" error={errores.audience} hint="Opcional y aproximado. Suma en las cifras de la sección.">
              <AdminInput inputMode="numeric" value={form.audience} onChange={(e) => set("audience", e.target.value)} />
            </AdminField>
          </AdminSection>

          <AdminSection title="3. Contalo">
            <AdminField label="Resumen" span={2} campo="summary" error={errores.summary} max={L.summaryMax} largo={form.summary.length} hint="Una o dos líneas. Se ve en la tarjeta del listado.">
              <AdminTextarea rows={2} value={form.summary} onChange={(e) => set("summary", e.target.value)} />
            </AdminField>
            <AdminField label="Frase destacada" span={2} campo="quote" error={errores.quote} max={L.quoteMax} largo={form.quote.length} hint="Opcional. Una frase tuya o de alguien que estuvo; se muestra grande.">
              <AdminInput value={form.quote} onChange={(e) => set("quote", e.target.value)} />
            </AdminField>
            <AdminField label="Texto completo" span={2} hint="Separá los párrafos con una línea en blanco.">
              <AdminTextarea rows={8} value={form.body} onChange={(e) => set("body", e.target.value)} />
            </AdminField>
          </AdminSection>

          <AdminSection title="4. Fotos">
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
                subir={adminConferenciasService.uploadImage}
                maximo={L.imagenes}
                ayuda={`Hasta ${L.imagenes}. Las achicamos antes de subirlas. La portada es la foto de la tarjeta. Describí cada foto en pocas palabras.`}
              />
            </div>
            <AdminField label="Crédito de las fotos" span={2} hint="Opcional. Ej.: Prensa UNT, o el nombre de quien sacó las fotos.">
              <AdminInput value={form.photoCredit} onChange={(e) => set("photoCredit", e.target.value)} />
            </AdminField>
          </AdminSection>

          <AdminSection title="5. Video, links y fiestas">
            <AdminField label="Video de YouTube" span={2} campo="videoUrl" error={errores.videoUrl} hint="Opcional. Pegá el link: se ve dentro de la publicación.">
              <AdminInput type="url" value={form.videoUrl} onChange={(e) => set("videoUrl", e.target.value)} placeholder="https://www.youtube.com/watch?v=…" />
            </AdminField>
            <EditorLinks links={form.links} onChange={(v) => set("links", v)} error={errores.links} />
            <SelectorFiestas value={form.fiestaSlugs} onChange={(v) => set("fiestaSlugs", v)} error={errores.fiestaSlugs} />
          </AdminSection>
        </form>
      </AdminModal>
    </div>
  );
}
