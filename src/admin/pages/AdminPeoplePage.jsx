import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { booksService, peopleService } from "../../services";
import {
  archivePerson,
  createPerson,
  fetchAdminPeople,
  updatePerson,
} from "../../redux/slices/peopleSlice";
import { fetchAdminBooks } from "../../redux/slices/booksSlice";
import { fetchAdminMedia } from "../../redux/slices/mediaSlice";
import { slugify } from "../../utils/slugify";
import { cleanLegacyTag } from "../../utils/celebrationsAdapter";
import { validarSlug } from "../utils/slug";
import { conOtrosIdiomas } from "../utils/traducciones";
import { enfocarPrimerError, erroresDeApi } from "../hooks/useAdminFormulario";
import { AdminSlugField, MSJ_SLUG_REPETIDO } from "../components/AdminSlugField";
import { AdminSelectorMedia } from "../components/AdminSelectorMedia";
import { AdminEstadoPublicacion } from "../components/AdminEstadoPublicacion";
import { useAdminPagination } from "../hooks/useAdminPagination";
import { AdminButton } from "../components/AdminButton";
import { AdminActualizado, AdminVerEnSitio } from "../components/AdminListado";
import { useAdminConfirm } from "../components/AdminConfirm";
import { useAdminToast } from "../components/AdminToast";
import { AdminModal, AdminModalActions } from "../components/AdminModal";
import { AdminSortableList, nextDisplayOrder } from "../components/AdminSortableList";
import { mediaUrl, thumbUrl } from "../utils/mediaUrl";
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
import { useCargarAlAbrir } from "../hooks/useCargarAlAbrir";

/** Países más comunes en el libro. El backend guarda el código de 2 letras. */
const PAISES = [
  ["AR", "Argentina"],
  ["IT", "Italia"],
  ["ES", "España"],
  ["UY", "Uruguay"],
  ["PY", "Paraguay"],
  ["CL", "Chile"],
  ["BO", "Bolivia"],
  ["PE", "Perú"],
  ["BR", "Brasil"],
  ["FR", "Francia"],
  ["DE", "Alemania"],
  ["PL", "Polonia"],
  ["PT", "Portugal"],
  ["IE", "Irlanda"],
  ["MX", "México"],
];

const ETIQUETAS = {
  displayName: "Nombre",
  slug: "Identificador",
  firstName: "Nombre de pila",
  lastName: "Apellido",
  birthPlace: "Lugar de nacimiento",
  birthDate: "Fecha de nacimiento",
  deathDate: "Fecha de fallecimiento",
  nationalityCode: "Nacionalidad",
  foto: "Fotos",
  bookId: "Libro",
  displayNumber: "Número en el mapa",
  chapterNumber: "Capítulo",
  pageReference: "Páginas",
};

function campoDeRutaPersona(path) {
  const [a, , c] = path;
  if (a === "translations")
    return { displayName: "displayName", slug: "slug", birthPlace: "birthPlace", shortBio: "shortBio", biography: "biography" }[c] || "displayName";
  if (a === "images") return "foto";
  if (a === "bookAssociations")
    return { displayNumber: "displayNumber", chapterNumber: "chapterNumber", pageReference: "pageReference" }[c] || "bookId";
  if (["firstName", "lastName", "birthDate", "deathDate", "nationalityCode"].includes(a)) return a;
  return null;
}

const CODIGOS_A_CAMPO = {
  BOOK_DISPLAY_NUMBER_IN_USE: "displayNumber",
  BOOK_PERSON_EXISTS: "bookId",
  BOOK_ASSOCIATION_DUPLICATED: "bookId",
};

/** Lo que define el vínculo con el libro, para saber si cambió. */
function asociacionDe(form) {
  if (!form.bookId) return null;
  return {
    bookId: form.bookId,
    displayNumber: Number(form.displayNumber),
    chapterNumber: String(form.chapterNumber).trim() ? Number(form.chapterNumber) : null,
    pageReference: String(form.pageReference).trim() || null,
  };
}

const emptyForm = {
  displayName: "",
  slug: "",
  firstName: "",
  lastName: "",
  birthPlace: "",
  birthDate: "",
  deathDate: "",
  nationalityCode: "",
  canonizationStage: "",
  isFeatured: false,
  featuredDisplayOrder: "",
  status: "DRAFT",
  shortBio: "",
  biography: "",
  bookId: "",
  displayNumber: "",
  chapterNumber: "",
  pageReference: "",
};

const STAGE_LABELS = {
  SAINT: "Santo",
  BLESSED: "Beato",
  VENERABLE: "Venerable",
  SERVANT_OF_GOD: "Siervo de Dios",
  PRE_CAUSE: "Pre-causa",
};

function nameOf(person) {
  return person.translations?.find((t) => t.locale === "es")?.displayName || person.id;
}

function stageOf(person) {
  if (person.canonizationStage) return person.canonizationStage;
  const role = person.roles?.[0]?.role;
  if (role === "SAINT") return "SAINT";
  if (role === "BLESSED") return "BLESSED";
  if (role === "FEATURED_PERSON") return "SERVANT_OF_GOD";
  return null;
}

function stageLabel(person) {
  const stage = stageOf(person);
  if (STAGE_LABELS[stage]) return STAGE_LABELS[stage];
  if (person.isFeatured) return "Destacado";
  return "—";
}

function bookTitle(book) {
  if (!book) return "Libro";
  return (
    book.translations?.find((t) => t.locale === "es")?.title ||
    book.title ||
    book.isbn ||
    book.id
  );
}

function dateInputValue(value) {
  if (!value) return "";
  return String(value).slice(0, 10);
}

function formFromDetail(detail) {
  const tr = detail.translations?.find((t) => t.locale === "es") || detail.translations?.[0];
  const assoc =
    detail.bookAppearances?.[0] ||
    detail.bookAssociations?.[0] ||
    detail.books?.[0];
  return {
    displayName: tr?.displayName || "",
    slug: tr?.slug || "",
    firstName: detail.firstName || "",
    lastName: detail.lastName || "",
    birthPlace: tr?.birthPlace || "",
    birthDate: dateInputValue(detail.birthDate),
    deathDate: dateInputValue(detail.deathDate),
    nationalityCode: detail.nationalityCode || "",
    canonizationStage: stageOf(detail) || "",
    isFeatured: Boolean(detail.isFeatured),
    featuredDisplayOrder:
      detail.featuredDisplayOrder != null ? String(detail.featuredDisplayOrder) : "",
    status: detail.status || "DRAFT",
    shortBio: cleanLegacyTag(tr?.shortBio),
    biography: tr?.biography || "",
    bookId: assoc?.bookId || assoc?.book?.id || "",
    displayNumber: assoc?.displayNumber != null ? String(assoc.displayNumber) : "",
    chapterNumber: assoc?.chapterNumber != null ? String(assoc.chapterNumber) : "",
    pageReference: assoc?.pageReference || "",
  };
}

function buildTranslations(form) {
  return [
    {
      locale: "es",
      displayName: form.displayName.trim(),
      slug: (form.slug || slugify(form.displayName)).trim(),
      shortBio: cleanLegacyTag(form.shortBio) || null,
      biography: form.biography.trim() || null,
      birthPlace: form.birthPlace.trim() || null,
    },
  ];
}

function serializeImages(images, displayName = "") {
  const hayPrincipal = (images || []).some((img) => img.isPrimary);
  return (images || []).map((img, index) => {
    const mediaId = img.mediaId || img.media?.id;
    const trs =
      img.translations?.length > 0
        ? img.translations.map((t) => ({
            locale: t.locale,
            caption: t.caption ?? null,
            altText: t.altText ?? null,
          }))
        : [
            {
              locale: "es",
              caption: null,
              altText: displayName ? `Foto de ${displayName}`.slice(0, 300) : null,
            },
          ];
    return {
      mediaId,
      /* Una sola principal: la marcada, o la primera si no hay ninguna marcada */
      isPrimary: hayPrincipal ? Boolean(img.isPrimary) : index === 0,
      displayOrder: index,
      translations: trs,
    };
  });
}

function imageCaption(img) {
  const tr = img.translations?.find((t) => t.locale === "es") || img.translations?.[0];
  return tr?.caption || "";
}

export function AdminPeoplePage() {
  const dispatch = useDispatch();
  const toast = useAdminToast();
  const confirm = useAdminConfirm();
  const items = useSelector((state) => state.people.adminItems);
  const media = useSelector((state) => state.media.items);
  const books = useSelector((state) => state.books.adminItems);

  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [personImages, setPersonImages] = useState([]);
  const [imagesDirty, setImagesDirty] = useState(false);
  const [formDirty, setFormDirty] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [statusFilter, setStatusFilter] = useState("");
  const [errores, setErrores] = useState({});
  /* Vínculo con el libro tal como estaba al abrir (para saber si hay que cambiarlo) */
  const [asociacionOriginal, setAsociacionOriginal] = useState(null);
  /* Traducciones en otros idiomas tal como vinieron (el backend reemplaza todas) */
  const [traduccionesOriginales, setTraduccionesOriginales] = useState(null);
  const formRef = useRef(null);

  useEffect(() => {
    dispatch(fetchAdminPeople());
  }, [dispatch]);

  useCargarAlAbrir(modalOpen, () => {
    dispatch(fetchAdminMedia());
    dispatch(fetchAdminBooks());
  });

  const statusFiltered = useMemo(() => {
    if (!statusFilter) return items;
    return items.filter((item) => item.status === statusFilter);
  }, [items, statusFilter]);

  const filterFn = useCallback((list, q) => {
    if (!q) return list;
    return list.filter((item) =>
      `${nameOf(item)} ${stageLabel(item)} ${item.status}`.toLowerCase().includes(q),
    );
  }, []);

  const pager = useAdminPagination(statusFiltered, { filterFn });

  const stats = useMemo(() => {
    const published = items.filter((i) => i.status === "PUBLISHED").length;
    const drafts = items.filter((i) => i.status === "DRAFT").length;
    return { total: items.length, published, drafts };
  }, [items]);

  function setField(key, value) {
    setFormDirty(true);
    setErrores((prev) => (prev[key] ? { ...prev, [key]: null } : prev));
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === "nationalityCode") {
        next.nationalityCode = String(value)
          .replace(/[^a-zA-Z]/g, "")
          .slice(0, 2)
          .toUpperCase();
      }
      return next;
    });
  }

  function openCreate() {
    setEditingId(null);
    setErrores({});
    setAsociacionOriginal(null);
    setTraduccionesOriginales(null);
    setForm(emptyForm);
    setPersonImages([]);
    setImagesDirty(false);
    setFormDirty(false);
    setMessage("");
    setError("");
    setLoadingDetail(false);
    setModalOpen(true);
  }

  async function openEdit(item) {
    setError("");
    setMessage("");
    setLoadingDetail(true);
    setModalOpen(true);
    setEditingId(item.id);
    setImagesDirty(false);
    setFormDirty(false);
    setErrores({});
    /* Las traducciones que se reenvían (conOtrosIdiomas) tienen que ser de ESTA persona. */
    setTraduccionesOriginales(null);
    try {
      const detail = await peopleService.adminGet(item.id);
      const inicial = formFromDetail(detail);
      setTraduccionesOriginales(detail.translations || null);
      setForm(inicial);
      setAsociacionOriginal(asociacionDe(inicial));
      setPersonImages(detail.images || []);
    } catch (err) {
      setError(err.message || "No se pudo cargar la persona");
      setTraduccionesOriginales(item.translations || null);
      setForm(formFromDetail(item));
      setAsociacionOriginal(asociacionDe(formFromDetail(item)));
      setPersonImages(item.images || []);
    } finally {
      setLoadingDetail(false);
    }
  }

  function closeModal() {
    setModalOpen(false);
    setEditingId(null);
    setForm(emptyForm);
    setPersonImages([]);
    setImagesDirty(false);
    setFormDirty(false);
    setError("");
    setMessage("");
    setLoadingDetail(false);
    setImageBusy(false);
    setErrores({});
  }

  function buildScalarBody() {
    const nationality = form.nationalityCode.trim().toUpperCase();
    const featuredItems = (Array.isArray(items) ? items : []).filter(
      (p) => p.isFeatured || p.roles?.some((r) => r.role === "FEATURED_PERSON"),
    );
    let featuredOrder = null;
    if (form.isFeatured) {
      if (editingId && form.featuredDisplayOrder.trim() !== "") {
        featuredOrder = Number(form.featuredDisplayOrder);
      } else {
        featuredOrder = nextDisplayOrder(featuredItems, "featuredDisplayOrder");
      }
    }
    return {
      firstName: form.firstName.trim() || null,
      lastName: form.lastName.trim() || null,
      birthDate: form.birthDate || null,
      deathDate: form.deathDate || null,
      nationalityCode: nationality.length === 2 ? nationality : null,
      status: form.status,
      translations: conOtrosIdiomas(buildTranslations(form), editingId ? traduccionesOriginales : null, [
        "displayName",
        "slug",
        "shortBio",
        "biography",
        "birthPlace",
      ]),
      isFeatured: Boolean(form.isFeatured),
      featuredDisplayOrder: form.isFeatured ? featuredOrder : null,
      canonizationStage: form.canonizationStage || null,
    };
  }

  function buildBookAssociations() {
    if (!form.bookId || !form.displayNumber.trim()) return [];
    const assoc = {
      bookId: form.bookId,
      displayNumber: Number(form.displayNumber),
    };
    if (form.chapterNumber.trim()) assoc.chapterNumber = Number(form.chapterNumber);
    if (form.pageReference.trim()) assoc.pageReference = form.pageReference.trim();
    return [assoc];
  }

  /**
   * Al editar, el vínculo con el libro se maneja con sus propios endpoints:
   * mismo libro → PATCH; otro libro → se quita el viejo y se agrega el nuevo; sin libro → se quita.
   * Si nada cambió, no se toca. Devuelve un mensaje de error o null.
   */
  async function sincronizarLibro(personId) {
    const nueva = asociacionDe(form);
    const vieja = asociacionOriginal;
    const igual =
      JSON.stringify(nueva) === JSON.stringify(vieja);
    if (igual) return null;
    try {
      if (vieja && nueva && vieja.bookId === nueva.bookId) {
        await booksService.updatePerson(nueva.bookId, personId, {
          displayNumber: nueva.displayNumber,
          chapterNumber: nueva.chapterNumber,
          pageReference: nueva.pageReference,
        });
        return null;
      }
      if (vieja) await booksService.removePerson(vieja.bookId, personId);
      if (nueva) {
        await booksService.addPerson(nueva.bookId, {
          personId,
          displayNumber: nueva.displayNumber,
          chapterNumber: nueva.chapterNumber,
          pageReference: nueva.pageReference,
        });
      }
      return null;
    } catch (err) {
      return `Se guardó la persona, pero no el vínculo con el libro: ${err.message}`;
    }
  }

  /* Las fotos se arman acá y se guardan con «Guardar» (crear o editar, igual). */
  function onAddImage(mediaId) {
    if (!mediaId) return;
    if (personImages.some((img) => (img.mediaId || img.media?.id) === mediaId)) return;
    setPersonImages((prev) => [
      ...prev,
      {
        mediaId,
        isPrimary: prev.length === 0,
        displayOrder: prev.length,
        translations: [
          {
            locale: "es",
            caption: null,
            altText: form.displayName.trim() ? `Foto de ${form.displayName.trim()}`.slice(0, 300) : null,
          },
        ],
        media: media.find((m) => m.id === mediaId),
      },
    ]);
    setImagesDirty(true);
    setErrores((prev) => (prev.foto ? { ...prev, foto: null } : prev));
  }

  function onRemoveImage(mediaId) {
    setPersonImages((prev) => {
      const quedan = prev.filter((img) => (img.mediaId || img.media?.id) !== mediaId);
      const hayPrincipal = quedan.some((img) => img.isPrimary);
      return quedan.map((img, index) => ({
        ...img,
        isPrimary: hayPrincipal ? img.isPrimary : index === 0,
        displayOrder: index,
      }));
    });
    setImagesDirty(true);
  }

  function onHacerPrincipal(mediaId) {
    setPersonImages((prev) =>
      prev.map((img) => ({ ...img, isPrimary: (img.mediaId || img.media?.id) === mediaId })),
    );
    setImagesDirty(true);
  }

  function validar(f) {
    const e = {};
    const nombre = f.displayName.trim();
    if (!nombre) e.displayName = MSJ_FALTA;
    else if (nombre.length > 250) e.displayName = "Puede tener hasta 250 caracteres.";
    const slug = f.slug || slugify(f.displayName);
    if (nombre) {
      const err = validarSlug(slug);
      if (err) e.slug = err;
      else if (slug.length > 270) e.slug = "Puede tener hasta 270 caracteres.";
    }
    if (f.firstName.trim().length > 120) e.firstName = "Puede tener hasta 120 caracteres.";
    if (f.lastName.trim().length > 120) e.lastName = "Puede tener hasta 120 caracteres.";
    if (f.birthPlace.trim().length > 250) e.birthPlace = "Puede tener hasta 250 caracteres.";
    if (f.birthDate && f.deathDate && f.deathDate < f.birthDate)
      e.deathDate = "No puede ser anterior a la fecha de nacimiento.";
    if (f.nationalityCode && f.nationalityCode.length !== 2) e.nationalityCode = "Son 2 letras, por ejemplo AR.";
    if (f.bookId) {
      const n = String(f.displayNumber).trim();
      if (!n) e.displayNumber = MSJ_FALTA;
      else if (!/^\d+$/.test(n) || Number(n) < 1 || Number(n) > 32767) e.displayNumber = "Tiene que ser un número entero, de 1 a 32767.";
      const c = String(f.chapterNumber).trim();
      if (c && (!/^\d+$/.test(c) || Number(c) < 1 || Number(c) > 32767)) e.chapterNumber = "Tiene que ser un número entero, de 1 a 32767.";
      if (String(f.pageReference).trim().length > 100) e.pageReference = "Puede tener hasta 100 caracteres.";
    }
    return Object.fromEntries(Object.entries(e).filter(([, v]) => v));
  }

  function mostrarErrores(nuevos) {
    setErrores(nuevos);
    window.setTimeout(() => enfocarPrimerError(formRef.current, nuevos), 0);
  }

  async function onSubmit(e) {
    e.preventDefault();
    setError("");
    setMessage("");
    const encontrados = validar(form);
    if (Object.keys(encontrados).length) {
      mostrarErrores(encontrados);
      return;
    }
    setErrores({});
    setSaving(true);

    const body = buildScalarBody();
    if (!editingId) {
      body.images = serializeImages(personImages, form.displayName.trim());
      body.bookAssociations = buildBookAssociations();
    } else if (imagesDirty) {
      body.images = serializeImages(personImages, form.displayName.trim());
    }

    const action = editingId
      ? await dispatch(updatePerson({ id: editingId, body }))
      : await dispatch(createPerson(body));

    if (action.meta.requestStatus === "rejected") {
      setSaving(false);
      const { errores: delServidor, general } = erroresDeApi(action.payload, campoDeRutaPersona, {
        codigos: CODIGOS_A_CAMPO,
      });
      if (Object.keys(delServidor).length) mostrarErrores(delServidor);
      if (general) setError(general);
      return;
    }

    /* Al crear, el vínculo va en el mismo POST. Al editar, con sus endpoints. */
    const cambioLibro = Boolean(editingId) && JSON.stringify(asociacionDe(form)) !== JSON.stringify(asociacionOriginal);
    const problemaLibro = editingId ? await sincronizarLibro(editingId) : null;

    setSaving(false);
    setImagesDirty(false);
    setFormDirty(false);
    /* updatePerson.fulfilled ya trae la persona; solo si cambió el vínculo con el libro (otros
       endpoints, después del PATCH) hay que pedir el listado para verlo. */
    if (cambioLibro) dispatch(fetchAdminPeople({ force: true }));
    if (problemaLibro) {
      setError(problemaLibro);
      toast.push({ type: "error", message: problemaLibro });
      return;
    }
    const successMsg = editingId ? "Persona guardada." : "Persona creada.";
    toast.push({ type: "success", message: successMsg });
    closeModal();
  }

  async function onArchive(item) {
    const ok = await confirm.ask({
      title: "Archivar persona",
      message: `¿Archivar «${nameOf(item)}»? Deja de verse en el sitio. No se borra: la encontrás eligiendo «Archivadas» en el filtro y la recuperás cambiando su estado.`,
      confirmLabel: "Archivar",
    });
    if (!ok) return;

    const previousStatus = item.status || "DRAFT";
    const action = await dispatch(archivePerson(item.id));
    if (action.meta.requestStatus === "rejected") {
      toast.push({
        type: "error",
        message: action.payload?.message || "No se pudo archivar",
      });
      return;
    }
    if (editingId === item.id) closeModal();
    toast.push({
      type: "success",
      message: "Persona archivada.",
      undo: async () => {
        await dispatch(updatePerson({ id: item.id, body: { status: previousStatus } }));
        dispatch(fetchAdminPeople({ force: true }));
      },
    });
  }


  const columns = [
    {
      key: "thumb",
      label: "",
      render: (row) => {
        const src = thumbUrl(row);
        return src ? (
          <img
            src={src}
            alt=""
            className="h-11 w-11 object-cover"
            style={{ borderRadius: "var(--radius-sm)" }}
            width={44}
            height={44}
          />
        ) : (
          <div
            className="flex h-11 w-11 items-center justify-center bg-[var(--admin-bg)] text-[10px] text-[var(--admin-text-muted)]"
            style={{ borderRadius: "var(--radius-sm)" }}
          >
            —
          </div>
        );
      },
    },
    {
      key: "name",
      label: "Persona",
      render: (row) => (
        <div>
          <p className="font-medium text-[var(--admin-text)]">{nameOf(row)}</p>
          <p className="text-xs text-[var(--admin-text-muted)]">{stageLabel(row)}</p>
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
        <div className="flex justify-end gap-1 whitespace-nowrap">
          <AdminVerEnSitio href={row.status === "PUBLISHED" ? "/santos" : null} nombre={nameOf(row)} />
          <AdminIconButton label={`Editar ${nameOf(row)}`} onClick={() => openEdit(row)}>
            ✎
          </AdminIconButton>
          <AdminIconButton label={`Archivar ${nameOf(row)}`} danger onClick={() => onArchive(row)}>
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
        title="Personas"
        subtitle="Santos, beatos, escritores y figuras destacadas."
        actions={
          <AdminButton tamano="sm" onClick={openCreate}>
            + Nueva persona
          </AdminButton>
        }
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <AdminStatCard label="Total personas" value={stats.total} hint="Incluye borradores y archivadas" />
        <AdminStatCard
          label="Publicadas"
          value={stats.published}
          hint="Visibles en el sitio"
          accent="petroleo"
        />
        <AdminStatCard
          label="Borradores"
          value={stats.drafts}
          hint="Sin publicar"
          accent="naranja"
        />
      </div>

      <AdminToolbar
        search={
          <AdminSearch
            value={pager.query}
            onChange={pager.setQuery}
            placeholder="Buscar persona, etapa o estado…"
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
        empty="Todavía no hay personas. Creá la primera con «Nueva persona»."
        emptyAction={
          <AdminButton tamano="sm" onClick={openCreate}>
            Creá la primera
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

      <AdminModal
        open={modalOpen}
        onClose={closeModal}
        title={editingId ? "Editar persona" : "Nueva persona"}
        subtitle={editingId ? undefined : "Con el nombre alcanza para empezar. Lo demás se puede cargar después."}
        size="lg"
        dirty={formDirty || imagesDirty}
        footer={
          <AdminModalActions
            formId="person-form"
            onCancel={closeModal}
            saving={saving || loadingDetail}
            submitLabel={editingId ? "Guardar cambios" : "Crear persona"}
            dirty={formDirty || imagesDirty}
          />
        }
      >
        {loadingDetail ? (
          <p className="py-8 text-center text-sm text-[var(--admin-text-muted)]">
            Cargando persona…
          </p>
        ) : (
          <form id="person-form" ref={formRef} onSubmit={onSubmit} noValidate>
            <AdminResumenErrores errores={errores} etiquetas={ETIQUETAS} />

            <AdminSection title="Lo básico">
              <AdminField
                label="Nombre"
                required
                span={2}
                campo="displayName"
                error={errores.displayName}
                max={250}
                largo={form.displayName.length}
                hint="Como se ve en el sitio. Ej.: Santo Cura Brochero."
              >
                <AdminInput value={form.displayName} onChange={(e) => setField("displayName", e.target.value)} />
              </AdminField>
              <AdminSlugField
                valor={form.slug}
                onChange={(slug) => setField("slug", slug)}
                fuente={form.displayName}
                esNuevo={!editingId}
                error={errores.slug}
                conflicto={errores.slug === MSJ_SLUG_REPETIDO}
              />
              <AdminField
                label="Etapa de canonización"
                span={2}
                hint="Solo para santos, beatos y causas abiertas. Dejalo vacío para el resto."
              >
                <AdminSelect value={form.canonizationStage} onChange={(e) => setField("canonizationStage", e.target.value)}>
                  <option value="">No corresponde</option>
                  <option value="SAINT">Santo</option>
                  <option value="BLESSED">Beato</option>
                  <option value="VENERABLE">Venerable</option>
                  <option value="SERVANT_OF_GOD">Siervo de Dios</option>
                  <option value="PRE_CAUSE">Causa todavía no abierta</option>
                </AdminSelect>
              </AdminField>
              <AdminEstadoPublicacion valor={form.status} onChange={(v) => setField("status", v)} />
            </AdminSection>

            <AdminSection title="Biografía">
              <AdminField
                label="Resumen"
                span={2}
                hint="Dos o tres líneas que se ven en la tarjeta de la persona."
              >
                <AdminTextarea rows={3} value={form.shortBio} onChange={(e) => setField("shortBio", e.target.value)} />
              </AdminField>
              <AdminField label="Biografía completa" span={2}>
                <AdminTextarea rows={6} value={form.biography} onChange={(e) => setField("biography", e.target.value)} />
              </AdminField>
            </AdminSection>

            <AdminSection title="Fechas y lugar">
              <AdminField label="Fecha de nacimiento" campo="birthDate" error={errores.birthDate}>
                <AdminInput type="date" value={form.birthDate} onChange={(e) => setField("birthDate", e.target.value)} />
              </AdminField>
              <AdminField label="Fecha de fallecimiento" campo="deathDate" error={errores.deathDate}>
                <AdminInput
                  type="date"
                  min={form.birthDate || undefined}
                  value={form.deathDate}
                  onChange={(e) => setField("deathDate", e.target.value)}
                />
              </AdminField>
              <AdminField label="Lugar de nacimiento" campo="birthPlace" error={errores.birthPlace} hint="Ej.: Villa Santa Rosa, Córdoba.">
                <AdminInput value={form.birthPlace} onChange={(e) => setField("birthPlace", e.target.value)} />
              </AdminField>
              <AdminField label="Nacionalidad" campo="nationalityCode" error={errores.nationalityCode}>
                <AdminSelect
                  value={PAISES.some(([c]) => c === form.nationalityCode) || !form.nationalityCode ? form.nationalityCode : "__otro"}
                  onChange={(e) => setField("nationalityCode", e.target.value === "__otro" ? "" : e.target.value)}
                >
                  <option value="">Sin dato</option>
                  {PAISES.map(([codigo, nombre]) => (
                    <option key={codigo} value={codigo}>
                      {nombre}
                    </option>
                  ))}
                  {form.nationalityCode && !PAISES.some(([c]) => c === form.nationalityCode) ? (
                    <option value="__otro">Otro ({form.nationalityCode})</option>
                  ) : null}
                </AdminSelect>
              </AdminField>
            </AdminSection>

            <AdminSection
              title="Fotos"
              description="La principal es la que se ve en la tarjeta. Arrastrá para cambiar el orden. Los cambios se guardan con «Guardar»."
            >
              <div className="sm:col-span-2 space-y-3" data-campo="foto">
                {errores.foto ? (
                  <p className="text-[11px] font-medium text-[var(--admin-danger)]">{errores.foto}</p>
                ) : null}
                {personImages.length === 0 ? (
                  <p className="text-sm text-[var(--admin-text-muted)]">Todavía no tiene fotos.</p>
                ) : (
                  <AdminSortableList
                    items={personImages}
                    getId={(img) => img.id || img.mediaId || img.media?.id}
                    busy={imageBusy}
                    empty="Todavía no tiene fotos."
                    onReorder={(_ids, reordered) => {
                      setPersonImages(reordered.map((img, index) => ({ ...img, displayOrder: index })));
                      setImagesDirty(true);
                    }}
                    renderItem={(img) => {
                      const mid = img.mediaId || img.media?.id;
                      const src = mediaUrl(img) || thumbUrl(img);
                      return (
                        <div className="flex items-center gap-3">
                          {src ? (
                            <img
                              src={src}
                              alt=""
                              className="h-10 w-10 shrink-0 object-cover"
                              width={40}
                              height={40}
                              style={{ borderRadius: "var(--radius-sm)" }}
                            />
                          ) : (
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center bg-[var(--admin-bg)] text-xs text-[var(--admin-text-muted)]">
                              —
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            {img.isPrimary ? (
                              <span className="admin-badge admin-badge--published">Principal</span>
                            ) : null}
                            {imageCaption(img) ? (
                              <p className="truncate text-xs text-[var(--admin-text-muted)]">{imageCaption(img)}</p>
                            ) : null}
                          </div>
                          {!img.isPrimary ? (
                            <AdminButton variante="secondary" tamano="sm" type="button" onClick={() => onHacerPrincipal(mid)}>
                              Hacer principal
                            </AdminButton>
                          ) : null}
                          <AdminButton
                            variante="danger"
                            tamano="sm"
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onRemoveImage(mid);
                            }}
                          >
                            Quitar
                          </AdminButton>
                        </div>
                      );
                    }}
                  />
                )}
                <AdminSelectorMedia
                  boton="+ Agregar foto"
                  media={media}
                  excluir={personImages.map((img) => img.mediaId || img.media?.id)}
                  onChange={onAddImage}
                  altSugerido={form.displayName.trim() ? `Foto de ${form.displayName.trim()}` : undefined}
                />
              </div>
            </AdminSection>

            <AdminSection title="En el libro" description="Si la persona aparece en el libro, con qué número y en qué páginas.">
              <AdminField label="Libro" span={2} campo="bookId" error={errores.bookId}>
                <AdminSelect value={form.bookId} onChange={(e) => setField("bookId", e.target.value)}>
                  <option value="">No aparece en ningún libro</option>
                  {books.map((b) => (
                    <option key={b.id} value={b.id}>
                      {bookTitle(b)}
                    </option>
                  ))}
                </AdminSelect>
              </AdminField>
              {form.bookId ? (
                <>
                  <AdminField
                    label="Número en el mapa de santos"
                    required
                    campo="displayNumber"
                    error={errores.displayNumber}
                    hint="El número con el que aparece en el mapa del libro."
                  >
                    <AdminInput
                      type="number"
                      inputMode="numeric"
                      min={1}
                      value={form.displayNumber}
                      onChange={(e) => setField("displayNumber", e.target.value)}
                      placeholder="Ej.: 12"
                    />
                  </AdminField>
                  <AdminField label="Capítulo" campo="chapterNumber" error={errores.chapterNumber}>
                    <AdminInput
                      type="number"
                      inputMode="numeric"
                      min={1}
                      value={form.chapterNumber}
                      onChange={(e) => setField("chapterNumber", e.target.value)}
                    />
                  </AdminField>
                  <AdminField label="Páginas" span={2} campo="pageReference" error={errores.pageReference}>
                    <AdminInput
                      value={form.pageReference}
                      onChange={(e) => setField("pageReference", e.target.value)}
                      placeholder="Ej.: 40-41"
                    />
                  </AdminField>
                </>
              ) : null}
            </AdminSection>

            <AdminOpcionesAvanzadas
              descripcion="Destacada, nombre y apellido por separado."
              hayErrores={Boolean(errores.firstName || errores.lastName)}
            >
              <div className="sm:col-span-2">
                <AdminCheckbox
                  label="Destacada"
                  hint="Aparece en la sección de personas destacadas del sitio. Se agrega al final de esa lista."
                  checked={form.isFeatured}
                  onChange={(e) => setField("isFeatured", e.target.checked)}
                />
              </div>
              <AdminField label="Nombre de pila" campo="firstName" error={errores.firstName} hint="Para ordenar por apellido. Opcional.">
                <AdminInput value={form.firstName} onChange={(e) => setField("firstName", e.target.value)} />
              </AdminField>
              <AdminField label="Apellido" campo="lastName" error={errores.lastName}>
                <AdminInput value={form.lastName} onChange={(e) => setField("lastName", e.target.value)} />
              </AdminField>
            </AdminOpcionesAvanzadas>

            <div className="space-y-2 py-3">
              {error ? <AdminAlert type="error">{error}</AdminAlert> : null}
              {message ? <AdminAlert type="success">{message}</AdminAlert> : null}
            </div>
          </form>
        )}
      </AdminModal>
    </div>
  );
}
