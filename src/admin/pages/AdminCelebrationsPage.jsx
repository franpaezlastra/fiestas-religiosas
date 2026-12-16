import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useSearchParams } from "react-router-dom";
import { celebrationsService } from "../../services";
import {
  archiveCelebration,
  createCelebration,
  fetchAdminCelebrations,
  updateCelebration,
} from "../../redux/slices/celebrationsSlice";
import { fetchAdminMedia } from "../../redux/slices/mediaSlice";
import { fetchAdminBooks } from "../../redux/slices/booksSlice";
import { fetchProvinces } from "../../redux/slices/provincesSlice";
import { slugify } from "../../utils/slugify";
import { validarSlug } from "../utils/slug";
import { conOtrosIdiomas } from "../utils/traducciones";
import { MESES as NOMBRES_MESES, TIPOS_DE_FECHA, diasDelMes, textoDeFecha } from "../utils/fechasFiesta";
import { enfocarPrimerError, erroresDeApi } from "../hooks/useAdminFormulario";
import { AdminSlugField, MSJ_SLUG_REPETIDO } from "../components/AdminSlugField";
import { AdminSelectorMedia } from "../components/AdminSelectorMedia";
import { AdminEstadoPublicacion } from "../components/AdminEstadoPublicacion";
import { cleanLegacyTag } from "../../utils/celebrationsAdapter";
import { useAdminPagination } from "../hooks/useAdminPagination";
import { AdminButton } from "../components/AdminButton";
import { ModoOrdenarBoton, ModoOrdenarLista, useModoOrdenar } from "../components/ModoOrdenar";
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

const MESES = NOMBRES_MESES.map((nombre, i) => ({
  value: String(i + 1),
  label: nombre[0].toUpperCase() + nombre.slice(1),
}));

/** Nombres de los campos para el resumen de errores. */
const ETIQUETAS = {
  name: "Nombre",
  slug: "Identificador",
  shortDescription: "Texto de la ficha",
  provinceId: "Provincia",
  ubicacion: "Ubicación en el mapa",
  scheduleType: "Tipo de fecha",
  dateDescription: "Fecha en texto",
  startDay: "Día",
  startMonth: "Mes",
  endDay: "Día de fin",
  endMonth: "Mes de fin",
  startDate: "Fecha",
  endDate: "Fecha de fin",
  foto: "Foto principal",
  mapNumber: "Número en el mapa",
  chapterNumber: "Capítulo",
  pageReference: "Páginas",
};

/** path de Zod del backend → campo del formulario. */
function campoDeRutaFiesta(path) {
  const [a, , c] = path;
  if (a === "translations") return { name: "name", slug: "slug", shortDescription: "shortDescription" }[c] || "name";
  if (a === "latitude" || a === "longitude") return "ubicacion";
  if (a === "provinceId") return "provinceId";
  if (a === "locality") return "locality";
  if (a === "placeName") return "placeName";
  if (a === "schedules") {
    if (c === "translations") return "dateDescription";
    if (["startDay", "startMonth", "endDay", "endMonth", "startDate", "endDate"].includes(c)) return c;
    return "startDay";
  }
  if (a === "images") return "foto";
  if (a === "bookAssociations") return { mapNumber: "mapNumber", chapterNumber: "chapterNumber", pageReference: "pageReference" }[c] || "bookId";
  return null;
}

const CODIGOS_A_CAMPO = {
  MAP_COORDINATES_REQUIRED: "ubicacion",
  COORDINATES_INCOMPLETE: "ubicacion",
  SCHEDULE_REQUIRED: "dateDescription",
  PRIMARY_IMAGE_REQUIRED: "foto",
  BOOK_MAP_NUMBER_IN_USE: "mapNumber",
  BOOK_ASSOCIATION_EXISTS: "bookId",
};

/** "-24.18, -65.33" (como lo copia Google Maps) → { lat, lng }. */
function parsearUbicacion(texto) {
  const nums = String(texto || "")
    .replace(/[()]/g, " ")
    .match(/-?\d+(?:[.,]\d+)?/g);
  if (!nums || nums.length < 2) return null;
  const lat = Number(nums[0].replace(",", "."));
  const lng = Number(nums[1].replace(",", "."));
  if (Number.isNaN(lat) || Number.isNaN(lng)) return null;
  return { lat, lng };
}

const emptyForm = {
  name: "",
  slug: "",
  description: "",
  shortDescription: "",
  locality: "",
  placeName: "",
  provinceId: "",
  latitude: "",
  longitude: "",
  /* Latitud y longitud en un solo campo, como las copia Google Maps */
  ubicacion: "",
  status: "DRAFT",
  isFeatured: false,
  showOnMap: true,
  showOnCalendar: true,
  displayOrder: "",
  dateDescription: "",
  startMonth: "",
  startDay: "",
  endMonth: "",
  endDay: "",
  startDate: "",
  endDate: "",
  scheduleType: "FIXED_ANNUAL",
  primaryMediaId: "",
  // Asociación a libro (create o borrador local en edit)
  bookId: "",
  mapNumber: "",
  chapterNumber: "",
  pageReference: "",
};

function translationName(item) {
  return item.translations?.find((t) => t.locale === "es")?.name || "Sin nombre";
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

function normalizeBookAssociations(detail) {
  const raw = detail?.bookAssociations || detail?.books || [];
  if (!Array.isArray(raw)) return [];
  return raw.map((row) => ({
    id: row.id,
    bookId: row.bookId || row.book?.id,
    mapNumber: row.mapNumber ?? null,
    chapterNumber: row.chapterNumber ?? null,
    pageReference: row.pageReference ?? null,
    book: row.book || null,
  })).filter((row) => row.bookId);
}

function provinceName(item) {
  return item.province?.name || "—";
}

function scheduleLabel(item) {
  const s = item.schedules?.[0];
  const t = s?.translations?.find((x) => x.locale === "es") || s?.translations?.[0];
  return t?.dateDescription || "—";
}

function imageCaption(img) {
  const tr = img.translations?.find((t) => t.locale === "es") || img.translations?.[0];
  return tr?.caption || "";
}

/** Los horarios de la fiesta en su orden. El formulario edita el primero. */
function horariosDe(detail) {
  return [...(detail?.schedules || [])].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
}

const fechaISO = (v) => (v ? String(v).slice(0, 10) : null);

/**
 * Los otros horarios (el formulario edita solo el primero). El PATCH con `schedules` reemplaza la
 * lista entera en el backend: si no se reenvían tal cual, se borran.
 */
function otrosHorarios(detail) {
  return horariosDe(detail)
    .slice(1)
    .map((s, i) => ({
      scheduleType: s.scheduleType,
      startMonth: s.startMonth ?? null,
      startDay: s.startDay ?? null,
      endMonth: s.endMonth ?? null,
      endDay: s.endDay ?? null,
      startDate: fechaISO(s.startDate),
      endDate: fechaISO(s.endDate),
      displayOrder: i + 1,
      translations: (s.translations || []).map((t) => ({ locale: t.locale, dateDescription: t.dateDescription })),
    }));
}

function formFromDetail(detail) {
  const tr = detail.translations?.find((t) => t.locale === "es") || detail.translations?.[0];
  const schedule = horariosDe(detail)[0];
  const scheduleTr =
    schedule?.translations?.find((t) => t.locale === "es") || schedule?.translations?.[0];
  const primary = detail.images?.find((img) => img.isPrimary) || detail.images?.[0];
  return {
    name: tr?.name || "",
    slug: tr?.slug || "",
    description: tr?.description || "",
    shortDescription: cleanLegacyTag(tr?.shortDescription),
    locality: detail.locality || "",
    placeName: detail.placeName || "",
    provinceId: detail.provinceId || "",
    latitude: detail.latitude != null ? String(Number(detail.latitude)) : "",
    longitude: detail.longitude != null ? String(Number(detail.longitude)) : "",
    ubicacion:
      detail.latitude != null && detail.longitude != null
        ? `${Number(detail.latitude)}, ${Number(detail.longitude)}`
        : "",
    status: detail.status || "DRAFT",
    isFeatured: Boolean(detail.isFeatured),
    showOnMap: detail.showOnMap !== false,
    showOnCalendar: detail.showOnCalendar !== false,
    displayOrder: detail.displayOrder != null ? String(detail.displayOrder) : "",
    dateDescription: scheduleTr?.dateDescription || "",
    startMonth: schedule?.startMonth != null ? String(schedule.startMonth) : "",
    startDay: schedule?.startDay != null ? String(schedule.startDay) : "",
    endMonth: schedule?.endMonth != null ? String(schedule.endMonth) : "",
    endDay: schedule?.endDay != null ? String(schedule.endDay) : "",
    startDate: schedule?.startDate ? String(schedule.startDate).slice(0, 10) : "",
    endDate: schedule?.endDate ? String(schedule.endDate).slice(0, 10) : "",
    scheduleType: schedule?.scheduleType || "FIXED_ANNUAL",
    primaryMediaId: primary?.mediaId || "",
    bookId: "",
    mapNumber: "",
    chapterNumber: "",
    pageReference: "",
  };
}

export function AdminCelebrationsPage() {
  const dispatch = useDispatch();
  const toast = useAdminToast();
  const confirm = useAdminConfirm();
  const items = useSelector((state) => state.celebrations.adminItems);
  const provinces = useSelector((state) => state.provinces.items);
  const media = useSelector((state) => state.media.items);
  const books = useSelector((state) => state.books.adminItems);

  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [galleryImages, setGalleryImages] = useState([]);
  const [bookAssociations, setBookAssociations] = useState([]);
  const [galleryBusy, setGalleryBusy] = useState(false);
  const [booksBusy, setBooksBusy] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [statusFilter, setStatusFilter] = useState("");
  const orden = useModoOrdenar({
    guardar: (ids) => celebrationsService.reorder(ids, sortableItems, items),
    recargar: () => dispatch(fetchAdminCelebrations({ force: true })),
    mensaje: "Orden de fiestas actualizado.",
    mensajeError: "No se pudo reordenar las fiestas",
  });
  const [errores, setErrores] = useState({});
  const [dirty, setDirty] = useState(false);
  /* El texto de la fecha se arma solo hasta que la persona lo escribe a mano */
  const [fechaManual, setFechaManual] = useState(false);
  /* Lo que vino del backend al abrir: para no borrar las traducciones en otros idiomas */
  const [detalle, setDetalle] = useState(null);
  const formRef = useRef(null);

  useEffect(() => {
    dispatch(fetchAdminCelebrations());
  }, [dispatch]);

  useCargarAlAbrir(modalOpen, () => {
    dispatch(fetchProvinces());
    dispatch(fetchAdminMedia());
    dispatch(fetchAdminBooks());
  });

  /* "+ Cargar una fiesta" del inicio llega con ?nueva=1: se abre el formulario vacío */
  const [params, setParams] = useSearchParams();
  const pideNueva = params.get("nueva") === "1";
  useEffect(() => {
    if (!pideNueva) return;
    openCreate();
    setParams({}, { replace: true });
  }, [pideNueva, setParams]);

  const statusFiltered = useMemo(() => {
    if (!statusFilter) return items;
    return items.filter((item) => item.status === statusFilter);
  }, [items, statusFilter]);

  const filterFn = useCallback((list, q) => {
    return [...list]
      .filter((item) => {
        if (!q) return true;
        const name = translationName(item).toLowerCase();
        const place = `${item.locality || ""} ${item.placeName || ""} ${provinceName(item)}`.toLowerCase();
        return name.includes(q) || place.includes(q) || item.status?.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const oa = a.displayOrder ?? 9999;
        const ob = b.displayOrder ?? 9999;
        if (oa !== ob) return oa - ob;
        return translationName(a).localeCompare(translationName(b), "es");
      });
  }, []);

  const pager = useAdminPagination(statusFiltered, { filterFn });

  const sortableItems = useMemo(
    () =>
      [...statusFiltered].sort(
        (a, b) => (a.displayOrder ?? 9999) - (b.displayOrder ?? 9999),
      ),
    [statusFiltered],
  );

  const stats = useMemo(() => {
    const published = items.filter((i) => i.status === "PUBLISHED").length;
    const onMap = items.filter((i) => i.showOnMap && i.status === "PUBLISHED").length;
    return { total: items.length, published, onMap };
  }, [items]);

  function setField(key, value) {
    setDirty(true);
    setErrores((prev) => {
      if (!prev[key] && !(key === "ubicacion" && prev.ubicacion)) return prev;
      return { ...prev, [key]: null };
    });
    if (key === "dateDescription") setFechaManual(true);
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      /* Autocompletar: el fin arranca igual al inicio */
      if (key === "startDate" && (!prev.endDate || prev.endDate < value)) next.endDate = value;
      if (key === "startMonth" && !prev.endMonth) next.endMonth = value;
      if (key === "startDay" && !prev.endDay) next.endDay = value;
      if (key === "ubicacion") {
        const p = parsearUbicacion(value);
        next.latitude = p ? String(p.lat) : "";
        next.longitude = p ? String(p.lng) : "";
      }
      if (!fechaManual && key !== "dateDescription") next.dateDescription = textoDeFecha(next);
      return next;
    });
  }

  /** Validación antes de enviar, con los mismos límites que el backend. */
  function validar(f) {
    const e = {};
    const nombre = f.name.trim();
    if (!nombre) e.name = MSJ_FALTA;
    else if (nombre.length > 200) e.name = "Puede tener hasta 200 caracteres.";
    const slugError = validarSlug(f.slug || slugify(f.name));
    if (nombre && slugError) e.slug = slugError;
    if (f.locality.trim().length > 150) e.locality = "Puede tener hasta 150 caracteres.";
    if (f.placeName.trim().length > 250) e.placeName = "Puede tener hasta 250 caracteres.";

    const tieneUbicacion = f.ubicacion.trim() !== "";
    const p = parsearUbicacion(f.ubicacion);
    if (tieneUbicacion && !p) e.ubicacion = "Pegá la latitud y la longitud separadas por coma. Ej.: -24.18, -65.33";
    else if (p && (Math.abs(p.lat) > 90 || Math.abs(p.lng) > 180))
      e.ubicacion = "Esos números no son una ubicación válida. Revisá que no estén al revés.";

    const tipo = f.scheduleType;
    const conFecha = tipo === "YEAR_ROUND" || f.dateDescription.trim() || f.startDay || f.startMonth || f.startDate;
    if (conFecha && tipo !== "YEAR_ROUND") {
      if (!f.dateDescription.trim()) e.dateDescription = MSJ_FALTA;
      else if (f.dateDescription.trim().length > 200) e.dateDescription = "Puede tener hasta 200 caracteres.";
      if (["FIXED_ANNUAL", "ANNUAL_RANGE"].includes(tipo)) {
        if (!f.startMonth) e.startMonth = MSJ_FALTA;
        if (!f.startDay) e.startDay = MSJ_FALTA;
        else if (Number(f.startDay) > diasDelMes(f.startMonth))
          e.startDay = `Ese mes tiene ${diasDelMes(f.startMonth)} días.`;
      }
      if (tipo === "ANNUAL_RANGE") {
        if (!f.endMonth) e.endMonth = MSJ_FALTA;
        if (!f.endDay) e.endDay = MSJ_FALTA;
        else if (Number(f.endDay) > diasDelMes(f.endMonth)) e.endDay = `Ese mes tiene ${diasDelMes(f.endMonth)} días.`;
      }
      if (["VARIABLE_ANNUAL", "ONE_TIME"].includes(tipo)) {
        if (!f.startDate) e.startDate = MSJ_FALTA;
        if (f.startDate && f.endDate && f.endDate < f.startDate)
          e.endDate = "La fecha de fin no puede ser anterior a la de inicio.";
      }
    }

    if (f.status === "PUBLISHED") {
      if (!conFecha) e.dateDescription = "Para publicar hace falta la fecha. Si no la sabés, guardala como borrador.";
      const tieneFoto = editingId ? galleryImages.some((img) => img.isPrimary) : Boolean(f.primaryMediaId);
      if (!tieneFoto) e.foto = "Para publicar hace falta una foto principal. Si todavía no la tenés, guardala como borrador.";
      if (f.showOnMap && !p && !e.ubicacion)
        e.ubicacion = "Para que aparezca en el mapa hace falta la ubicación. Si no la tenés, destildá «Mostrar en el mapa».";
    }
    if (f.bookId) {
      for (const k of ["mapNumber", "chapterNumber"]) {
        const v = String(f[k] || "").trim();
        if (v && (!/^\d+$/.test(v) || Number(v) < 1)) e[k] = "Tiene que ser un número entero, 1 o más.";
      }
      if (String(f.pageReference || "").trim().length > 100) e.pageReference = "Puede tener hasta 100 caracteres.";
    }
    return Object.fromEntries(Object.entries(e).filter(([, v]) => v));
  }

  function mostrarErrores(nuevos) {
    setErrores(nuevos);
    window.setTimeout(() => enfocarPrimerError(formRef.current, nuevos), 0);
  }

  function openCreate() {
    setEditingId(null);
    setDetalle(null);
    setErrores({});
    setDirty(false);
    setFechaManual(false);
    setForm(emptyForm);
    setGalleryImages([]);
    setBookAssociations([]);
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
    setErrores({});
    setDirty(false);
    /* Las traducciones que se reenvían (conOtrosIdiomas) tienen que ser de ESTA fiesta. */
    setDetalle(null);
    try {
      const detail = await celebrationsService.adminGet(item.id);
      setDetalle(detail);
      const inicial = formFromDetail(detail);
      /* Si el texto de la fecha no es el automático (ej. "Primer domingo de octubre"), se respeta */
      setFechaManual(Boolean(inicial.dateDescription) && inicial.dateDescription !== textoDeFecha(inicial));
      setForm(inicial);
      setGalleryImages(detail.images || []);
      setBookAssociations(normalizeBookAssociations(detail));
    } catch (err) {
      setError(err.message || "No se pudo cargar la fiesta");
      /* El listado del panel trae las traducciones y las fechas: sin ellas se borraría el inglés. */
      setDetalle(item);
      setForm(formFromDetail(item));
      setGalleryImages(item.images || []);
      setBookAssociations(normalizeBookAssociations(item));
    } finally {
      setLoadingDetail(false);
    }
  }

  function closeModal() {
    setModalOpen(false);
    setEditingId(null);
    setForm(emptyForm);
    setGalleryImages([]);
    setBookAssociations([]);
    setError("");
    setMessage("");
    setErrores({});
    setDirty(false);
    setLoadingDetail(false);
  }

  /* Recarga fotos y libros. No toca el resto del formulario: si había cambios sin guardar, siguen. */
  async function refreshGallery(celebrationId) {
    const detail = await celebrationsService.adminGet(celebrationId);
    setGalleryImages(detail.images || []);
    setBookAssociations(normalizeBookAssociations(detail));
    dispatch(fetchAdminCelebrations({ force: true }));
    return detail;
  }

  async function onAddGalleryImage(mediaIdElegido) {
    const galleryMediaId = mediaIdElegido;
    if (!editingId || !galleryMediaId) return;
    setGalleryBusy(true);
    setError("");
    try {
      await celebrationsService.addImage(editingId, {
        mediaId: galleryMediaId,
        isPrimary: galleryImages.length === 0,
        /* El orden es único por fiesta: después del más alto (si se quitó una, length choca) */
        displayOrder: nextDisplayOrder(galleryImages),
        translations: [
          { locale: "es", altText: form.name.trim() ? `Foto de ${form.name.trim()}`.slice(0, 300) : null, caption: null },
        ],
      });
      await refreshGallery(editingId);
      toast.push({ type: "success", message: "Foto agregada." });
    } catch (err) {
      setError(err.message || "No se pudo agregar la imagen");
    } finally {
      setGalleryBusy(false);
    }
  }

  async function onSetPrimary(imageId) {
    if (!editingId) return;
    setGalleryBusy(true);
    setError("");
    try {
      await celebrationsService.updateImage(editingId, imageId, { isPrimary: true });
      await refreshGallery(editingId);
      toast.push({ type: "success", message: "Ahora es la foto principal." });
    } catch (err) {
      setError(err.message || "No se pudo marcar como primaria");
    } finally {
      setGalleryBusy(false);
    }
  }

  async function onRemoveGalleryImage(imageId) {
    if (!editingId) return;
    setGalleryBusy(true);
    setError("");
    try {
      await celebrationsService.removeImage(editingId, imageId);
      await refreshGallery(editingId);
      toast.push({ type: "success", message: "Foto quitada." });
    } catch (err) {
      setError(err.message || "No se pudo quitar la imagen");
    } finally {
      setGalleryBusy(false);
    }
  }

  async function onReorderGallery(ids, reordered) {
    if (!editingId) return;
    setGalleryImages(reordered);
    setGalleryBusy(true);
    setError("");
    try {
      await celebrationsService.reorderImages(editingId, ids, reordered);
      toast.push({ type: "success", message: "Orden de las fotos guardado." });
      await refreshGallery(editingId);
    } catch (err) {
      setError(err.message || "No se pudo reordenar la galería");
      try {
        await refreshGallery(editingId);
      } catch {
        /* ignore */
      }
    } finally {
      setGalleryBusy(false);
    }
  }

  function buildBookAssociationFromForm() {
    if (!form.bookId) return null;
    const assoc = { bookId: form.bookId };
    if (form.mapNumber.trim()) assoc.mapNumber = Number(form.mapNumber);
    if (form.chapterNumber.trim()) assoc.chapterNumber = Number(form.chapterNumber);
    if (form.pageReference.trim()) assoc.pageReference = form.pageReference.trim();
    return assoc;
  }

  async function onAddBookAssociation() {
    if (!editingId || !form.bookId) return;
    const body = buildBookAssociationFromForm();
    if (!body) return;
    setBooksBusy(true);
    setError("");
    try {
      await celebrationsService.addBook(editingId, body);
      setForm((prev) => ({
        ...prev,
        bookId: "",
        mapNumber: "",
        chapterNumber: "",
        pageReference: "",
      }));
      await refreshGallery(editingId);
      toast.push({ type: "success", message: "Libro vinculado." });
    } catch (err) {
      setError(err.message || "No se pudo asociar el libro");
    } finally {
      setBooksBusy(false);
    }
  }

  async function onRemoveBookAssociation(bookId) {
    if (!editingId || !bookId) return;
    setBooksBusy(true);
    setError("");
    try {
      await celebrationsService.removeBook(editingId, bookId);
      await refreshGallery(editingId);
      toast.push({ type: "success", message: "Libro desvinculado." });
    } catch (err) {
      setError(err.message || "No se pudo quitar el libro");
    } finally {
      setBooksBusy(false);
    }
  }

  function buildSchedules() {
    if (!form.dateDescription.trim() && form.scheduleType !== "YEAR_ROUND") return [];
    return [horarioDelFormulario(), ...(editingId ? otrosHorarios(detalle) : [])];
  }

  /** El horario que se edita en el formulario: el primero de la fiesta. */
  function horarioDelFormulario() {
    const base = {
      scheduleType: form.scheduleType,
      displayOrder: 0,
      translations: conOtrosIdiomas(
        [{ locale: "es", dateDescription: form.dateDescription.trim() || "Todo el año" }],
        editingId ? horariosDe(detalle)[0]?.translations : null,
        ["dateDescription"],
      ),
    };

    if (form.scheduleType === "YEAR_ROUND") return base;

    if (["FIXED_ANNUAL", "ANNUAL_RANGE"].includes(form.scheduleType)) {
      base.startMonth = form.startMonth ? Number(form.startMonth) : null;
      base.startDay = form.startDay ? Number(form.startDay) : null;
      base.endMonth = null;
      base.endDay = null;
      base.startDate = null;
      base.endDate = null;
    }
    if (form.scheduleType === "ANNUAL_RANGE") {
      base.endMonth = form.endMonth ? Number(form.endMonth) : null;
      base.endDay = form.endDay ? Number(form.endDay) : null;
    }
    if (["VARIABLE_ANNUAL", "ONE_TIME"].includes(form.scheduleType)) {
      base.startMonth = null;
      base.startDay = null;
      base.endMonth = null;
      base.endDay = null;
      base.startDate = form.startDate || null;
      base.endDate = form.endDate || null;
    }
    return base;
  }

  function buildPayload() {
    const schedules = buildSchedules();
    const body = {
      provinceId: form.provinceId || null,
      locality: form.locality.trim() || null,
      placeName: form.placeName.trim() || null,
      latitude: form.latitude !== "" ? Number(form.latitude) : null,
      longitude: form.longitude !== "" ? Number(form.longitude) : null,
      status: form.status,
      isFeatured: form.isFeatured,
      showOnMap: form.showOnMap,
      showOnCalendar: form.showOnCalendar,
      displayOrder: editingId
        ? form.displayOrder !== ""
          ? Number(form.displayOrder)
          : null
        : nextDisplayOrder(items),
      translations: conOtrosIdiomas(
        [
          {
            locale: "es",
            name: form.name.trim(),
            slug: (form.slug || slugify(form.name)).trim(),
            /* "description" no existe en el backend (se descartaba en silencio): no se manda */
            shortDescription: cleanLegacyTag(form.shortDescription) || null,
          },
        ],
        editingId ? detalle?.translations : null,
        ["name", "slug", "shortDescription"],
      ),
    };

    // Create: schedules + images + bookAssociations (Swagger CelebrationInput).
    // Update: schedules solo si hay contenido; NUNCA images ni bookAssociations en PATCH.
    if (!editingId) {
      body.schedules = schedules;
      body.bookAssociations = [];
      const assoc = buildBookAssociationFromForm();
      if (assoc) body.bookAssociations = [assoc];

      if (form.primaryMediaId) {
        body.images = [
          {
            mediaId: form.primaryMediaId,
            isPrimary: true,
            displayOrder: 0,
            translations: [
              {
                locale: "es",
                altText: `Foto de ${form.name.trim()}`.slice(0, 300),
                caption: null,
              },
            ],
          },
        ];
      } else {
        body.images = [];
      }
    } else if (schedules.length > 0) {
      body.schedules = schedules;
    }

    return body;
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

    const body = buildPayload();

    const action = editingId
      ? await dispatch(updateCelebration({ id: editingId, body }))
      : await dispatch(createCelebration(body));

    if (action.meta.requestStatus === "rejected") {
      setSaving(false);
      const { errores: delServidor, general } = erroresDeApi(action.payload, campoDeRutaFiesta, {
        codigos: CODIGOS_A_CAMPO,
      });
      if (Object.keys(delServidor).length) mostrarErrores(delServidor);
      if (general) setError(general);
      return;
    }

    setSaving(false);
    const successMsg = editingId ? "Fiesta guardada." : "Fiesta creada.";
    setMessage(successMsg);
    toast.push({ type: "success", message: successMsg });
    /* create/updateCelebration.fulfilled ya ponen la fiesta que devuelve el backend (con fotos y
       libros); las fotos nuevas de la biblioteca las suma mediaSubidas. No hace falta recargar. */
    setTimeout(() => closeModal(), 450);
  }

  async function onArchive(item) {
    const ok = await confirm.ask({
      title: "Archivar fiesta",
      message: `¿Archivar «${translationName(item)}»? Deja de verse en el sitio. No se borra: la encontrás eligiendo «Archivadas» en el filtro y la recuperás cambiando su estado.`,
      confirmLabel: "Archivar",
    });
    if (!ok) return;

    const previousStatus = item.status || "DRAFT";
    const action = await dispatch(archiveCelebration(item.id));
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
      message: "Fiesta archivada.",
      undo: async () => {
        await dispatch(updateCelebration({ id: item.id, body: { status: previousStatus } }));
        dispatch(fetchAdminCelebrations({ force: true }));
      },
    });
  }

  const needsDayMonth = ["FIXED_ANNUAL", "ANNUAL_RANGE"].includes(form.scheduleType);
  const needsRange = form.scheduleType === "ANNUAL_RANGE";
  const needsExactDate = ["VARIABLE_ANNUAL", "ONE_TIME"].includes(form.scheduleType);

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
      label: "Fiesta",
      render: (row) => (
        <div>
          <p className="font-medium text-[var(--admin-text)]">{translationName(row)}</p>
          <p className="text-xs text-[var(--admin-text-muted)]">
            {row.placeName || row.locality || "Sin lugar"} · {provinceName(row)}
          </p>
        </div>
      ),
    },
    {
      key: "date",
      label: "Fecha",
      render: (row) => <span className="text-sm">{scheduleLabel(row)}</span>,
    },
    {
      key: "status",
      label: "Estado",
      render: (row) => <AdminBadge status={row.status} />,
    },
    { key: "updatedAt", label: "Actualizado", render: (row) => <AdminActualizado fecha={row.updatedAt} /> },
    {
      key: "flags",
      label: "Visibilidad",
      render: (row) => (
        <div className="flex flex-wrap gap-1 text-[10px] uppercase tracking-wide">
          {row.showOnMap ? (
            <span className="border border-[var(--admin-border)] px-1.5 py-0.5">Mapa</span>
          ) : null}
          {row.showOnCalendar ? (
            <span className="border border-[var(--admin-border)] px-1.5 py-0.5">Calendario</span>
          ) : null}
          {row.isFeatured ? (
            <span className="border border-[color-mix(in_srgb,var(--admin-accent)_40%,transparent)] px-1.5 py-0.5 text-[var(--admin-accent)]">
              Destacada
            </span>
          ) : null}
        </div>
      ),
    },
    {
      key: "actions",
      label: "",
      render: (row) => (
        <div className="flex justify-end gap-1 whitespace-nowrap">
          <AdminVerEnSitio href={row.status === "PUBLISHED" ? `/galeria?fiesta=${row.id}` : null} nombre={translationName(row)} />
          <AdminIconButton label={`Editar ${translationName(row)}`} onClick={() => openEdit(row)}>
            ✎
          </AdminIconButton>
          <AdminIconButton label={`Archivar ${translationName(row)}`} danger onClick={() => onArchive(row)}>
            ⌫
          </AdminIconButton>
        </div>
      ),
    },
  ];

  const bookOptions = books.filter(
    (b) => !bookAssociations.some((a) => a.bookId === b.id) || b.id === form.bookId,
  );

  return (
    <div>
      {confirm.dialog}

      <AdminPageHeader
        title="Fiestas"
        subtitle="Las fiestas del mapa y del calendario."
        actions={
          <div className="flex flex-wrap gap-2">
            <ModoOrdenarBoton orden={orden} etiquetaSalir="Salir de ordenar" />
            {!orden.activo ? (
              <AdminButton tamano="sm" onClick={openCreate}>
                + Nueva fiesta
              </AdminButton>
            ) : null}
          </div>
        }
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <AdminStatCard label="Total de fiestas" value={stats.total} hint="Incluye borradores y archivadas" />
        <AdminStatCard
          label="Publicadas"
          value={stats.published}
          hint="Visibles en el sitio"
          accent="petroleo"
        />
        <AdminStatCard
          label="En el mapa"
          value={stats.onMap}
          hint="Publicadas con «Mostrar en el mapa»"
          accent="naranja"
        />
      </div>

      <AdminToolbar
        search={
          orden.activo ? null : (
            <AdminSearch
              value={pager.query}
              onChange={pager.setQuery}
              placeholder="Buscar por nombre, lugar, provincia o estado…"
            />
          )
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

      {orden.activo ? (
        <ModoOrdenarLista
          orden={orden}
          items={sortableItems}
          vacio="No hay fiestas para reordenar."
            renderItem={(item) => {
              const src = thumbUrl(item);
              return (
                <div className="flex items-center gap-3">
                  {src ? (
                    <img
                      src={src}
                      alt=""
                      className="h-10 w-10 object-cover"
                      style={{ borderRadius: "var(--radius-sm)" }}
                      width={40}
                      height={40}
                    />
                  ) : (
                    <div
                      className="flex h-10 w-10 items-center justify-center bg-[var(--admin-bg)] text-[10px] text-[var(--admin-text-muted)]"
                      style={{ borderRadius: "var(--radius-sm)" }}
                    >
                      —
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="truncate font-medium text-[var(--admin-text)]">
                      {translationName(item)}
                    </p>
                    <p className="truncate text-xs text-[var(--admin-text-muted)]">
                      Orden actual: {item.displayOrder ?? "—"} · {provinceName(item)}
                    </p>
                  </div>
                </div>
              );
            }}
          />
      ) : (
        <>
          <AdminTable
            columns={columns}
            rows={pager.pageItems}
            empty="Todavía no hay fiestas. Creá la primera con «Nueva fiesta»."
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
        </>
      )}

      <AdminModal
        open={modalOpen}
        onClose={closeModal}
        title={editingId ? "Editar fiesta" : "Nueva fiesta"}
        subtitle={editingId ? undefined : "Con el nombre, la provincia y la fecha alcanza para empezar. Lo demás se completa solo o se puede cargar después."}
        size="xl"
        dirty={dirty}
        footer={
          <AdminModalActions
            formId="celebration-form"
            onCancel={closeModal}
            saving={saving || loadingDetail}
            submitLabel={editingId ? "Guardar cambios" : "Crear fiesta"}
            dirty={dirty}
          />
        }
      >
        {loadingDetail ? (
          <p className="py-8 text-sm text-[var(--admin-text-muted)]">Cargando fiesta…</p>
        ) : (
          <form id="celebration-form" ref={formRef} onSubmit={onSubmit} noValidate>
            <AdminResumenErrores errores={errores} etiquetas={ETIQUETAS} />

            <AdminSection title="Lo básico">
              <AdminField label="Nombre de la fiesta" required span={2} campo="name" error={errores.name} max={200} largo={form.name.length}>
                <AdminInput
                  value={form.name}
                  onChange={(e) => setField("name", e.target.value)}
                  placeholder="Ej.: Señor y Virgen del Milagro"
                />
              </AdminField>
              <AdminSlugField
                valor={form.slug}
                onChange={(slug) => setField("slug", slug)}
                fuente={form.name}
                esNuevo={!editingId}
                error={errores.slug}
                conflicto={errores.slug === MSJ_SLUG_REPETIDO}
              />
              <AdminField label="Provincia" campo="provinceId" error={errores.provinceId}>
                <AdminSelect value={form.provinceId} onChange={(e) => setField("provinceId", e.target.value)}>
                  <option value="">Elegí la provincia…</option>
                  {provinces.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </AdminSelect>
              </AdminField>
              <AdminField label="Localidad" campo="locality" error={errores.locality}>
                <AdminInput
                  value={form.locality}
                  onChange={(e) => setField("locality", e.target.value)}
                  placeholder="Ej.: Salta"
                />
              </AdminField>
              <AdminField
                label="Texto de la ficha"
                span={2}
                campo="shortDescription"
                error={errores.shortDescription}
                hint="Un párrafo corto que se ve en la ficha de la fiesta, en el mapa y en el calendario."
              >
                <AdminTextarea
                  value={form.shortDescription}
                  onChange={(e) => setField("shortDescription", e.target.value)}
                  rows={3}
                />
              </AdminField>
              <AdminEstadoPublicacion
                valor={form.status}
                onChange={(v) => setField("status", v)}
                textos={{
                  PUBLISHED: "Se ve en el mapa y en el calendario. Necesita fecha y foto principal.",
                }}
              />
            </AdminSection>

            <AdminSection title="Fecha">
              <AdminField label="¿Cuándo es?" span={2} campo="scheduleType">
                <AdminSelect value={form.scheduleType} onChange={(e) => setField("scheduleType", e.target.value)}>
                  {TIPOS_DE_FECHA.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </AdminSelect>
              </AdminField>
              {needsDayMonth ? (
                <>
                  <AdminField label={needsRange ? "Empieza el día" : "Día"} campo="startDay" error={errores.startDay}>
                    <AdminInput
                      type="number"
                      inputMode="numeric"
                      min="1"
                      max={diasDelMes(form.startMonth)}
                      value={form.startDay}
                      onChange={(e) => setField("startDay", e.target.value)}
                    />
                  </AdminField>
                  <AdminField label="de" campo="startMonth" error={errores.startMonth}>
                    <AdminSelect value={form.startMonth} onChange={(e) => setField("startMonth", e.target.value)}>
                      <option value="">Mes…</option>
                      {MESES.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </AdminSelect>
                  </AdminField>
                </>
              ) : null}
              {needsRange ? (
                <>
                  <AdminField label="Termina el día" campo="endDay" error={errores.endDay}>
                    <AdminInput
                      type="number"
                      inputMode="numeric"
                      min="1"
                      max={diasDelMes(form.endMonth)}
                      value={form.endDay}
                      onChange={(e) => setField("endDay", e.target.value)}
                    />
                  </AdminField>
                  <AdminField label="de" campo="endMonth" error={errores.endMonth}>
                    <AdminSelect value={form.endMonth} onChange={(e) => setField("endMonth", e.target.value)}>
                      <option value="">Mes…</option>
                      {MESES.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </AdminSelect>
                  </AdminField>
                </>
              ) : null}
              {needsExactDate ? (
                <>
                  <AdminField
                    label={form.scheduleType === "VARIABLE_ANNUAL" ? "Fecha de este año" : "Fecha"}
                    campo="startDate"
                    error={errores.startDate}
                  >
                    <AdminInput type="date" value={form.startDate} onChange={(e) => setField("startDate", e.target.value)} />
                  </AdminField>
                  <AdminField
                    label="Hasta"
                    campo="endDate"
                    error={errores.endDate}
                    hint="Si dura un solo día, dejala igual."
                  >
                    <AdminInput
                      type="date"
                      min={form.startDate || undefined}
                      value={form.endDate}
                      onChange={(e) => setField("endDate", e.target.value)}
                    />
                  </AdminField>
                </>
              ) : null}
              {form.scheduleType !== "YEAR_ROUND" ? (
                <AdminField
                  label="Así se lee en el sitio"
                  span={2}
                  campo="dateDescription"
                  error={errores.dateDescription}
                  max={200}
                  largo={form.dateDescription.length}
                  hint={
                    fechaManual
                      ? "Lo escribiste a mano. Cambiá el día o el mes y no se toca."
                      : "Se arma solo con la fecha. Podés cambiarlo, por ejemplo: «Primer domingo de octubre»."
                  }
                >
                  <AdminInput
                    value={form.dateDescription}
                    onChange={(e) => setField("dateDescription", e.target.value)}
                  />
                </AdminField>
              ) : null}
              {fechaManual && form.scheduleType !== "YEAR_ROUND" && textoDeFecha(form) ? (
                <div className="sm:col-span-2 -mt-2">
                  <button
                    type="button"
                    className="admin-btn admin-btn--ghost admin-btn--sm"
                    onClick={() => {
                      setFechaManual(false);
                      setDirty(true);
                      setForm((prev) => ({ ...prev, dateDescription: textoDeFecha(prev) }));
                    }}
                  >
                    Volver al texto automático («{textoDeFecha(form)}»)
                  </button>
                </div>
              ) : null}
            </AdminSection>

            <AdminSection title="Lugar y mapa">
              <AdminField label="Santuario, iglesia o lugar" span={2} campo="placeName" error={errores.placeName}>
                <AdminInput
                  value={form.placeName}
                  onChange={(e) => setField("placeName", e.target.value)}
                  placeholder="Ej.: Catedral Basílica de Salta"
                />
              </AdminField>
              <AdminField
                label="Ubicación en el mapa"
                span={2}
                campo="ubicacion"
                error={errores.ubicacion}
                hint="En Google Maps, hacé clic derecho sobre el lugar y tocá los números de arriba: se copian solos. Pegalos acá."
              >
                <AdminInput
                  value={form.ubicacion}
                  onChange={(e) => setField("ubicacion", e.target.value)}
                  placeholder="Ej.: -24.7883, -65.4106"
                  inputMode="decimal"
                />
              </AdminField>
              <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                <a
                  className="admin-btn admin-btn--ghost admin-btn--sm"
                  href={`https://www.google.com/maps/search/${encodeURIComponent(
                    [form.placeName, form.locality, provinces.find((p) => p.id === form.provinceId)?.name, "Argentina"]
                      .filter(Boolean)
                      .join(", "),
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Buscar el lugar en Google Maps ↗
                </a>
                {form.latitude && form.longitude ? (
                  <span className="text-xs text-[var(--admin-text-muted)]">
                    Latitud {form.latitude} · Longitud {form.longitude}
                  </span>
                ) : null}
              </div>
              <div className="sm:col-span-2">
                <AdminCheckbox
                  label="Mostrar en el mapa"
                  hint="Necesita la ubicación."
                  checked={form.showOnMap}
                  onChange={(e) => setField("showOnMap", e.target.checked)}
                />
              </div>
            </AdminSection>

            <AdminSection
              title="Fotos"
              description={
                editingId
                  ? "La principal es la que se ve en el mapa y en las fichas. Arrastrá para cambiar el orden."
                  : "Elegí la foto principal. Después de crear la fiesta podés agregar más."
              }
            >
              {!editingId ? (
                <AdminSelectorMedia
                  campo="foto"
                  label="Foto principal"
                  media={media}
                  valor={form.primaryMediaId}
                  onChange={(id) => setField("primaryMediaId", id)}
                  altSugerido={form.name.trim() ? `Foto de ${form.name.trim()}` : undefined}
                  error={errores.foto}
                />
              ) : (
                <div className="sm:col-span-2 space-y-3" data-campo="foto">
                  {errores.foto ? (
                    <p className="text-[11px] font-medium text-[var(--admin-danger)]">{errores.foto}</p>
                  ) : null}
                  {galleryImages.length === 0 ? (
                    <p className="text-sm text-[var(--admin-text-muted)]">Todavía no hay fotos en esta fiesta.</p>
                  ) : (
                    <AdminSortableList
                      items={galleryImages}
                      getId={(img) => img.id}
                      busy={galleryBusy}
                      empty="Todavía no hay fotos en esta fiesta."
                      onReorder={onReorderGallery}
                      renderItem={(img) => {
                        const src = mediaUrl(img) || thumbUrl(img);
                        return (
                          <div className="flex items-center gap-3">
                            {src ? (
                              <img
                                src={src}
                                alt=""
                                className="h-12 w-12 shrink-0 object-cover"
                                width={48}
                                height={48}
                                style={{ borderRadius: "var(--radius-sm)" }}
                              />
                            ) : (
                              <div className="flex h-12 w-12 shrink-0 items-center justify-center bg-[var(--admin-bg)] text-xs text-[var(--admin-text-muted)]">
                                —
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                {img.isPrimary ? (
                                  <span className="admin-badge admin-badge--published">Principal</span>
                                ) : null}
                                {imageCaption(img) ? (
                                  <span className="truncate text-xs text-[var(--admin-text-muted)]">
                                    {imageCaption(img)}
                                  </span>
                                ) : null}
                              </div>
                              <div className="mt-2 flex flex-wrap gap-2">
                                {!img.isPrimary ? (
                                  <AdminButton
                                    variante="secondary"
                                    tamano="sm"
                                    type="button"
                                    disabled={galleryBusy}
                                    onClick={() => onSetPrimary(img.id)}
                                  >
                                    Hacer principal
                                  </AdminButton>
                                ) : null}
                                <AdminButton
                                  variante="danger"
                                  tamano="sm"
                                  type="button"
                                  disabled={galleryBusy || (img.isPrimary && form.status === "PUBLISHED" && items.find((i) => i.id === editingId)?.status === "PUBLISHED")}
                                  title={
                                    img.isPrimary && items.find((i) => i.id === editingId)?.status === "PUBLISHED"
                                      ? "Una fiesta publicada necesita foto principal: primero elegí otra como principal."
                                      : undefined
                                  }
                                  onClick={() => onRemoveGalleryImage(img.id)}
                                >
                                  Quitar
                                </AdminButton>
                              </div>
                            </div>
                          </div>
                        );
                      }}
                    />
                  )}
                  <AdminSelectorMedia
                    boton="+ Agregar foto"
                    media={media}
                    excluir={galleryImages.map((img) => img.mediaId)}
                    onChange={(id) => onAddGalleryImage(id)}
                    altSugerido={form.name.trim() ? `Foto de ${form.name.trim()}` : undefined}
                    disabled={galleryBusy}
                  />
                </div>
              )}
            </AdminSection>

            <AdminSection
              title="En el libro"
              description="Si la fiesta está en el libro, en qué mapa, capítulo y páginas aparece."
            >
              {editingId && bookAssociations.length > 0 ? (
                <ul className="sm:col-span-2 space-y-2">
                  {bookAssociations.map((assoc) => {
                    const book = assoc.book || books.find((b) => b.id === assoc.bookId);
                    return (
                      <li
                        key={assoc.id || assoc.bookId}
                        className="flex flex-wrap items-center justify-between gap-2 border border-[var(--admin-border)] px-3 py-2"
                      >
                        <div className="min-w-0 text-sm">
                          <p className="font-medium text-[var(--admin-text)]">{bookTitle(book)}</p>
                          <p className="text-xs text-[var(--admin-text-muted)]">
                            {assoc.mapNumber != null ? `Mapa nº ${assoc.mapNumber}` : "Sin número de mapa"}
                            {assoc.chapterNumber != null ? ` · Capítulo ${assoc.chapterNumber}` : ""}
                            {assoc.pageReference ? ` · Páginas ${assoc.pageReference}` : ""}
                          </p>
                        </div>
                        <AdminButton
                          type="button"
                          variante="danger"
                          tamano="sm"
                          disabled={booksBusy}
                          onClick={() => onRemoveBookAssociation(assoc.bookId)}
                        >
                          Quitar
                        </AdminButton>
                      </li>
                    );
                  })}
                </ul>
              ) : null}

              <AdminField label="Libro" span={2} campo="bookId" error={errores.bookId}>
                <AdminSelect value={form.bookId} onChange={(e) => setField("bookId", e.target.value)} disabled={booksBusy}>
                  <option value="">{editingId && bookAssociations.length ? "Vincular otro libro…" : "No está en ningún libro"}</option>
                  {(editingId ? bookOptions : books).map((b) => (
                    <option key={b.id} value={b.id}>
                      {bookTitle(b)}
                    </option>
                  ))}
                </AdminSelect>
              </AdminField>
              {form.bookId ? (
                <>
                  <AdminField label="Número en el mapa del libro" campo="mapNumber" error={errores.mapNumber}>
                    <AdminInput
                      type="number"
                      inputMode="numeric"
                      min={1}
                      value={form.mapNumber}
                      onChange={(e) => setField("mapNumber", e.target.value)}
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
                      placeholder="Ej.: 7"
                    />
                  </AdminField>
                  <AdminField label="Páginas" span={2} campo="pageReference" error={errores.pageReference}>
                    <AdminInput
                      value={form.pageReference}
                      onChange={(e) => setField("pageReference", e.target.value)}
                      placeholder="Ej.: 274-279"
                    />
                  </AdminField>
                  {editingId ? (
                    <div className="sm:col-span-2">
                      <AdminButton type="button" tamano="sm" disabled={booksBusy} onClick={onAddBookAssociation}>
                        Vincular libro
                      </AdminButton>
                    </div>
                  ) : null}
                </>
              ) : null}
            </AdminSection>

            <AdminOpcionesAvanzadas descripcion="Destacada y calendario.">
              <AdminCheckbox
                label="Destacada"
                hint="Aparece primero en las listas del sitio."
                checked={form.isFeatured}
                onChange={(e) => setField("isFeatured", e.target.checked)}
              />
              <AdminCheckbox
                label="Mostrar en el calendario"
                checked={form.showOnCalendar}
                onChange={(e) => setField("showOnCalendar", e.target.checked)}
              />
              {editingId ? (
                <p className="text-xs text-[var(--admin-text-muted)] sm:col-span-2">
                  Posición en el listado: {form.displayOrder !== "" ? Number(form.displayOrder) + 1 : "—"}. Se cambia
                  con «Reordenar».
                </p>
              ) : null}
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
