import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { booksService } from "../../services";
import {
  archiveBook,
  createBook,
  fetchAdminBooks,
  updateBook,
} from "../../redux/slices/booksSlice";
import { fetchAdminCelebrations } from "../../redux/slices/celebrationsSlice";
import { fetchAdminMedia } from "../../redux/slices/mediaSlice";
import { fetchAdminPeople } from "../../redux/slices/peopleSlice";
import { useAdminPagination } from "../hooks/useAdminPagination";
import { enfocarPrimerError, erroresDeApi } from "../hooks/useAdminFormulario";
import { conOtrosIdiomas } from "../utils/traducciones";
import { mediaUrl } from "../utils/mediaUrl";
import { AdminButton } from "../components/AdminButton";
import { AdminActualizado } from "../components/AdminListado";
import { useAdminConfirm } from "../components/AdminConfirm";
import { useAdminToast } from "../components/AdminToast";
import { AdminModal, AdminModalActions } from "../components/AdminModal";
import { AdminEstadoPublicacion } from "../components/AdminEstadoPublicacion";
import { AdminSelectorMedia, nombreDeMedia } from "../components/AdminSelectorMedia";
import { AdminSelectBuscable } from "../components/AdminSelectBuscable";
import {
  AdminAlert,
  AdminBadge,
  AdminField,
  AdminIconButton,
  AdminInput,
  AdminOpcionesAvanzadas,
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
import { useCargarAlAbrir } from "../hooks/useCargarAlAbrir";

/* Fotos que no son tapa ni contratapa */
const ROLES_FOTO = [
  { value: "GALLERY", label: "Foto de adentro" },
  { value: "PAPAL_DELIVERY", label: "Entrega al Papa" },
  { value: "OTHER", label: "Otra" },
];

const ROLES_AUTOR = [
  { value: "AUTHOR", label: "Autor" },
  { value: "WRITER", label: "Escritor" },
  { value: "EDITOR", label: "Editor" },
  { value: "PHOTOGRAPHER", label: "Fotógrafo" },
  { value: "ILLUSTRATOR", label: "Ilustrador" },
  { value: "TRANSLATOR", label: "Traductor" },
  { value: "PROOFREADER", label: "Corrector" },
  { value: "DESIGNER", label: "Diseñador" },
  { value: "COLLABORATOR", label: "Colaborador" },
];

const ETIQUETAS = {
  titulo: "Título",
  isbn: "ISBN",
  tapa: "Tapa",
  contratapa: "Contratapa",
  paginas: "Páginas",
  edicion: "Edición",
  editorial: "Editorial",
  autores: "Autores",
  personas: "Personas del libro",
  fiestas: "Fiestas del libro",
};

const vacio = {
  titulo: "",
  subtitulo: "",
  descripcion: "",
  isbn: "",
  editorial: "",
  paginas: "",
  edicion: "",
  fecha: "",
  status: "DRAFT",
};

let contador = 0;
const nuevaClave = (p) => `${p}-${Date.now()}-${(contador += 1)}`;

function titleOf(book) {
  return book.translations?.find((t) => t.locale === "es")?.title || book.isbn || "Sin título";
}

function personLabel(person) {
  if (!person) return "—";
  return (
    person.translations?.find((t) => t.locale === "es")?.displayName ||
    person.translations?.[0]?.displayName ||
    [person.firstName, person.lastName].filter(Boolean).join(" ") ||
    "Sin nombre"
  );
}

function celebrationLabel(item) {
  if (!item) return "—";
  return (
    item.translations?.find((t) => t.locale === "es")?.name ||
    item.translations?.[0]?.name ||
    "Sin nombre"
  );
}

const entero = (v) => (String(v ?? "").trim() ? Number(v) : null);
const esEnteroPositivo = (v) => /^\d+$/.test(String(v).trim()) && Number(v) > 0;
/* Páginas, edición, número de la persona, del mapa y capítulo son SmallInt en la base
   (backend-preview prisma/schema.prisma:514-515, 786-787, 804-805): más de 32767 falla al guardar. */
const MAX_SMALLINT = 32767;
const esEnteroChico = (v) => esEnteroPositivo(v) && Number(v) <= MAX_SMALLINT;
const textoONull = (v) => String(v || "").trim() || null;

/** Siguiente número libre (1, 2, 3…) entre los ya usados. */
function siguienteNumero(lista, campo) {
  const usados = lista.map((x) => Number(x[campo])).filter((n) => n > 0);
  return String(usados.length ? Math.max(...usados) + 1 : 1);
}

/* Lo que viene del backend → estado del formulario */
function desdeLibro(book) {
  const tr = book.translations?.find((t) => t.locale === "es") || book.translations?.[0];
  const images = book.images || [];
  const tapa = images.find((i) => i.imageRole === "COVER");
  const contratapa = images.find((i) => i.imageRole === "BACK_COVER");
  return {
    form: {
      titulo: tr?.title || "",
      subtitulo: tr?.subtitle || "",
      descripcion: tr?.description || "",
      isbn: book.isbn || "",
      editorial: book.publisher || "",
      paginas: book.pageCount != null ? String(book.pageCount) : "",
      edicion: book.editionNumber != null ? String(book.editionNumber) : "",
      fecha: book.publicationDate ? String(book.publicationDate).slice(0, 10) : "",
      status: book.status || "DRAFT",
    },
    tapa: tapa?.mediaId || "",
    contratapa: contratapa?.mediaId || "",
    fotos: images
      .filter((i) => i.imageRole !== "COVER" && i.imageRole !== "BACK_COVER")
      .map((i) => ({ _key: i.id || nuevaClave("foto"), mediaId: i.mediaId, imageRole: i.imageRole, media: i.media })),
    autores: (book.contributors || []).map((c) => ({
      _key: c.id || nuevaClave("autor"),
      personId: c.personId || c.person?.id || "",
      role: c.role || "AUTHOR",
    })),
    personas: (book.people || []).map((l) => ({
      _key: `p-${l.personId}`,
      personId: l.personId || l.person?.id || "",
      displayNumber: l.displayNumber != null ? String(l.displayNumber) : "",
      chapterNumber: l.chapterNumber != null ? String(l.chapterNumber) : "",
      pageReference: l.pageReference || "",
    })),
    fiestas: (book.celebrations || []).map((l) => ({
      _key: l.id || nuevaClave("fiesta"),
      celebrationId: l.celebrationId || l.celebration?.id || "",
      mapNumber: l.mapNumber != null ? String(l.mapNumber) : "",
      chapterNumber: l.chapterNumber != null ? String(l.chapterNumber) : "",
      pageReference: l.pageReference || "",
    })),
  };
}

/**
 * Fotos → `images` del backend. El orden se cuenta por rol (la base no deja dos con el mismo
 * rol y orden) y se conservan los epígrafes que ya tenían (el PATCH los borra si no se mandan).
 */
function imagenesParaEnviar({ tapa, contratapa, fotos }, originales = []) {
  const textos = new Map(
    originales.map((i) => [`${i.mediaId}|${i.imageRole}`, i.translations]),
  );
  const porRol = {};
  const filas = [
    tapa ? { mediaId: tapa, imageRole: "COVER" } : null,
    contratapa ? { mediaId: contratapa, imageRole: "BACK_COVER" } : null,
    ...fotos.filter((f) => f.mediaId).map((f) => ({ mediaId: f.mediaId, imageRole: f.imageRole })),
  ].filter(Boolean);
  return filas.map((f) => {
    const orden = porRol[f.imageRole] ?? 0;
    porRol[f.imageRole] = orden + 1;
    const tr = textos.get(`${f.mediaId}|${f.imageRole}`);
    const fila = { ...f, displayOrder: orden };
    if (tr?.length) {
      fila.translations = tr.map((t) => ({
        locale: t.locale,
        caption: t.caption ?? null,
        altText: t.altText ?? null,
      }));
    }
    return fila;
  });
}

function autoresParaEnviar(autores) {
  const porRol = {};
  return autores
    .filter((a) => a.personId)
    .map((a) => {
      const orden = porRol[a.role] ?? 0;
      porRol[a.role] = orden + 1;
      return { personId: a.personId, role: a.role, displayOrder: orden };
    });
}

function fiestasParaEnviar(fiestas) {
  return fiestas
    .filter((l) => l.celebrationId)
    .map((l) => ({
      celebrationId: l.celebrationId,
      mapNumber: entero(l.mapNumber),
      chapterNumber: entero(l.chapterNumber),
      pageReference: textoONull(l.pageReference),
    }));
}

function personaParaEnviar(l) {
  return {
    displayNumber: Number(l.displayNumber),
    chapterNumber: entero(l.chapterNumber),
    pageReference: textoONull(l.pageReference),
  };
}

/** Campo del formulario para un error 400 del backend (path de Zod). */
function campoDeRutaLibro(path) {
  const [raiz] = path;
  if (raiz === "isbn") return "isbn";
  if (raiz === "translations") return "titulo";
  if (raiz === "publisher") return "editorial";
  if (raiz === "pageCount") return "paginas";
  if (raiz === "editionNumber") return "edicion";
  if (raiz === "publicationDate") return "fecha";
  if (raiz === "images") return "tapa";
  if (raiz === "contributors") return "autores";
  if (raiz === "celebrations") return "fiestas";
  if (raiz === "people") return "personas";
  return null;
}

const CODIGOS_A_CAMPO = {
  BOOK_COVERS_REQUIRED: "tapa",
  BOOK_ASSOCIATIONS_DUPLICATED: "personas",
  BOOK_DISPLAY_NUMBER_IN_USE: "personas",
  BOOK_PERSON_EXISTS: "personas",
  PERSON_NOT_FOUND: "personas",
  SPANISH_TRANSLATION_REQUIRED: "titulo",
};

export function AdminBooksPage() {
  const dispatch = useDispatch();
  const toast = useAdminToast();
  const confirm = useAdminConfirm();

  const items = useSelector((state) => state.books.adminItems);
  const media = useSelector((state) => state.media.items);
  const people = useSelector((state) => state.people.adminItems);
  const celebrations = useSelector((state) => state.celebrations.adminItems);

  const [form, setForm] = useState(vacio);
  const [tapa, setTapa] = useState("");
  const [contratapa, setContratapa] = useState("");
  const [fotos, setFotos] = useState([]);
  const [autores, setAutores] = useState([]);
  const [personas, setPersonas] = useState([]);
  const [fiestas, setFiestas] = useState([]);
  /* En una edición, cada lista se manda solo si se tocó (si no, el backend la deja como está) */
  const [tocado, setTocado] = useState({});
  const [editingId, setEditingId] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [error, setError] = useState("");
  const [errores, setErrores] = useState({});
  const [saving, setSaving] = useState(false);
  const [statusFilter, setStatusFilter] = useState("");
  const formRef = useRef(null);

  useEffect(() => {
    dispatch(fetchAdminBooks());
  }, [dispatch]);

  useCargarAlAbrir(modalOpen, () => {
    dispatch(fetchAdminMedia());
    dispatch(fetchAdminPeople());
    dispatch(fetchAdminCelebrations());
  });

  const editando = useMemo(() => items.find((b) => b.id === editingId) || null, [items, editingId]);

  const statusFiltered = useMemo(() => {
    if (!statusFilter) return items;
    return items.filter((item) => item.status === statusFilter);
  }, [items, statusFilter]);

  const filterFn = useCallback((list, q) => {
    if (!q) return list;
    return list.filter((item) =>
      `${titleOf(item)} ${item.isbn || ""} ${item.publisher || ""}`.toLowerCase().includes(q),
    );
  }, []);

  const pager = useAdminPagination(statusFiltered, { filterFn });

  const stats = useMemo(() => {
    const published = items.filter((i) => i.status === "PUBLISHED").length;
    const draft = items.filter((i) => i.status === "DRAFT").length;
    return { total: items.length, published, draft };
  }, [items]);

  const opcionesPersonas = useMemo(
    () =>
      people
        .filter((p) => p.status !== "ARCHIVED")
        .map((p) => ({ value: p.id, label: personLabel(p), detalle: p.status === "DRAFT" ? "borrador" : "" }))
        .sort((a, b) => a.label.localeCompare(b.label, "es")),
    [people],
  );
  const opcionesFiestas = useMemo(
    () =>
      celebrations
        .filter((c) => c.status !== "ARCHIVED")
        .map((c) => ({ value: c.id, label: celebrationLabel(c), detalle: c.status === "DRAFT" ? "borrador" : "" }))
        .sort((a, b) => a.label.localeCompare(b.label, "es")),
    [celebrations],
  );

  const dirty = Boolean(tocado.algo);

  function marcar(lista, campos = []) {
    setTocado((t) => ({ ...t, algo: true, ...(lista ? { [lista]: true } : {}) }));
    if (campos.length) {
      setErrores((prev) => {
        if (!campos.some((c) => prev[c])) return prev;
        const next = { ...prev };
        for (const c of campos) next[c] = null;
        return next;
      });
    }
  }

  function setField(key, value) {
    marcar(null, [key]);
    setForm((f) => ({ ...f, [key]: value }));
  }

  function cargar(estado) {
    setForm(estado.form);
    setTapa(estado.tapa);
    setContratapa(estado.contratapa);
    setFotos(estado.fotos);
    setAutores(estado.autores);
    setPersonas(estado.personas);
    setFiestas(estado.fiestas);
    setTocado({});
    setErrores({});
    setError("");
  }

  function openCreate() {
    setEditingId(null);
    cargar({ form: vacio, tapa: "", contratapa: "", fotos: [], autores: [], personas: [], fiestas: [] });
    setModalOpen(true);
  }

  function openEdit(item) {
    /* No hay GET /admin/books/:id: el listado ya trae todo (fotos, autores, personas y fiestas) */
    setEditingId(item.id);
    cargar(desdeLibro(item));
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setEditingId(null);
    setTocado({});
  }

  /* —— listas —— */
  function cambiarFila(setLista, lista, key, patch, campos = []) {
    marcar(lista, campos);
    setLista((l) => l.map((x) => (x._key === key ? { ...x, ...patch } : x)));
  }
  function quitarFila(setLista, lista, key) {
    marcar(lista, [lista]);
    setLista((l) => l.filter((x) => x._key !== key));
  }

  function validar() {
    const e = {};
    if (!form.titulo.trim()) e.titulo = MSJ_FALTA;
    else if (form.titulo.trim().length > 250) e.titulo = "Puede tener hasta 250 caracteres.";
    if (form.subtitulo.trim().length > 300) e.subtitulo = "Puede tener hasta 300 caracteres.";
    const isbn = form.isbn.trim();
    if (!isbn) e.isbn = MSJ_FALTA;
    else if (isbn.length < 10 || isbn.length > 20)
      e.isbn = "El ISBN tiene 10 o 13 números (con guiones, hasta 20 caracteres).";
    if (form.paginas && !esEnteroChico(form.paginas)) e.paginas = "Tiene que ser un número entero (hasta 32767).";
    if (form.edicion && !esEnteroChico(form.edicion)) e.edicion = "Tiene que ser un número entero (1, 2, 3…).";
    if (form.editorial.trim().length > 200) e.editorial = "Puede tener hasta 200 caracteres.";
    if (form.status === "PUBLISHED") {
      if (!tapa) e.tapa = "Para publicar el libro hace falta la foto de la tapa.";
      if (!contratapa) e.contratapa = "Para publicar el libro hace falta la foto de la contratapa.";
    }
    if (tapa && tapa === contratapa) e.contratapa = "Elegiste la misma foto que la tapa.";

    const vistosAutor = new Set();
    for (const a of autores) {
      if (!a.personId) e.autores = "Elegí la persona en cada fila, o quitá la fila vacía.";
      else if (vistosAutor.has(`${a.personId}|${a.role}`))
        e.autores = `${personLabel(people.find((p) => p.id === a.personId))} está dos veces como ${ROLES_AUTOR.find((r) => r.value === a.role)?.label.toLowerCase()}.`;
      vistosAutor.add(`${a.personId}|${a.role}`);
    }

    const vistasPersonas = new Set();
    const numeros = new Set();
    for (const l of personas) {
      if (!l.personId) e.personas = "Elegí la persona en cada fila, o quitá la fila vacía.";
      else if (vistasPersonas.has(l.personId)) e.personas = `${personLabel(people.find((p) => p.id === l.personId))} está dos veces.`;
      else if (!esEnteroChico(l.displayNumber)) e.personas = "Cada persona necesita su número en el libro (1, 2, 3…, hasta 32767).";
      else if (numeros.has(Number(l.displayNumber))) e.personas = `El número ${l.displayNumber} está repetido.`;
      else if (l.chapterNumber && !esEnteroChico(l.chapterNumber)) e.personas = "El capítulo tiene que ser un número (hasta 32767).";
      else if (l.pageReference.length > 100) e.personas = "Las páginas pueden tener hasta 100 caracteres.";
      vistasPersonas.add(l.personId);
      numeros.add(Number(l.displayNumber));
    }

    const vistasFiestas = new Set();
    const mapas = new Set();
    for (const l of fiestas) {
      if (!l.celebrationId) e.fiestas = "Elegí la fiesta en cada fila, o quitá la fila vacía.";
      else if (vistasFiestas.has(l.celebrationId)) e.fiestas = `${celebrationLabel(celebrations.find((c) => c.id === l.celebrationId))} está dos veces.`;
      else if (l.mapNumber && !esEnteroChico(l.mapNumber)) e.fiestas = "El número en el mapa tiene que ser un número entero (hasta 32767).";
      else if (l.mapNumber && mapas.has(Number(l.mapNumber))) e.fiestas = `El número ${l.mapNumber} del mapa está repetido.`;
      else if (l.chapterNumber && !esEnteroChico(l.chapterNumber)) e.fiestas = "El capítulo tiene que ser un número (hasta 32767).";
      else if (l.pageReference.length > 100) e.fiestas = "Las páginas pueden tener hasta 100 caracteres.";
      vistasFiestas.add(l.celebrationId);
      if (l.mapNumber) mapas.add(Number(l.mapNumber));
    }
    return Object.fromEntries(Object.entries(e).filter(([, v]) => v));
  }

  function mostrarErrores(nuevos) {
    setErrores(nuevos);
    window.setTimeout(() => enfocarPrimerError(formRef.current, nuevos), 0);
  }

  /**
   * Las personas del libro tienen rutas propias (el PATCH del libro las ignora).
   * Quita, cambia y agrega en ese orden; los cambios de número pasan por un número
   * provisorio para no chocar si dos personas se intercambian el número.
   */
  async function sincronizarPersonas(bookId, originales) {
    const antes = new Map((originales || []).map((l) => [l.personId, l]));
    const ahora = new Map(personas.map((l) => [l.personId, l]));
    const quitar = [...antes.keys()].filter((id) => !ahora.has(id));
    const agregar = personas.filter((l) => !antes.has(l.personId));
    const cambiar = personas.filter((l) => {
      const o = antes.get(l.personId);
      if (!o) return false;
      const n = personaParaEnviar(l);
      return (
        n.displayNumber !== o.displayNumber ||
        (n.chapterNumber ?? null) !== (o.chapterNumber ?? null) ||
        (n.pageReference ?? null) !== (o.pageReference ?? null)
      );
    });
    for (const personId of quitar) await booksService.removePerson(bookId, personId);
    const cambiaNumero = cambiar.filter((l) => Number(l.displayNumber) !== antes.get(l.personId).displayNumber);
    if (cambiaNumero.length > 1) {
      /* displayNumber es SmallInt (máx. 32767): los provisorios se toman desde arriba, salteando
         los números que ya usa alguna persona del libro (antes o después del cambio). */
      const usados = new Set([
        ...personas.map((l) => Number(l.displayNumber)),
        ...(originales || []).map((o) => Number(o.displayNumber)),
      ]);
      let provisorio = MAX_SMALLINT;
      for (const l of cambiaNumero) {
        while (usados.has(provisorio)) provisorio -= 1;
        await booksService.updatePerson(bookId, l.personId, { displayNumber: provisorio });
        usados.add(provisorio);
      }
    }
    for (const l of cambiar) await booksService.updatePerson(bookId, l.personId, personaParaEnviar(l));
    for (const l of agregar) await booksService.addPerson(bookId, { personId: l.personId, ...personaParaEnviar(l) });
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

    const body = {
      isbn: form.isbn.trim(),
      publisher: textoONull(form.editorial),
      pageCount: entero(form.paginas),
      publicationDate: form.fecha || null,
      editionNumber: entero(form.edicion),
      status: form.status,
      translations: conOtrosIdiomas(
        [
          {
            locale: "es",
            title: form.titulo.trim(),
            subtitle: textoONull(form.subtitulo),
            description: textoONull(form.descripcion),
          },
        ],
        editando?.translations,
        ["title", "subtitle", "description"],
      ),
    };
    const imagenes = imagenesParaEnviar({ tapa, contratapa, fotos }, editando?.images);
    if (!editingId) {
      body.images = imagenes;
      body.contributors = autoresParaEnviar(autores);
      body.celebrations = fiestasParaEnviar(fiestas);
      body.people = personas.map((l) => ({ personId: l.personId, ...personaParaEnviar(l) }));
    } else {
      if (tocado.imagenes) body.images = imagenes;
      if (tocado.autores) body.contributors = autoresParaEnviar(autores);
      if (tocado.fiestas) body.celebrations = fiestasParaEnviar(fiestas);
    }

    const action = editingId
      ? await dispatch(updateBook({ id: editingId, body }))
      : await dispatch(createBook(body));

    if (action.meta.requestStatus === "rejected") {
      setSaving(false);
      const err = action.payload;
      if (err?.code === "UNIQUE_CONSTRAINT") {
        mostrarErrores({ isbn: "Ya hay otro libro con ese ISBN." });
        return;
      }
      const { errores: delServidor, general } = erroresDeApi(err, campoDeRutaLibro, {
        campoSlug: null,
        codigos: CODIGOS_A_CAMPO,
      });
      if (Object.keys(delServidor).length) mostrarErrores(delServidor);
      if (general) setError(general);
      return;
    }

    if (editingId && tocado.personas) {
      try {
        await sincronizarPersonas(editingId, editando?.people);
      } catch (err) {
        setSaving(false);
        dispatch(fetchAdminBooks({ force: true }));
        setError(
          `El libro se guardó, pero no se pudieron guardar las personas del libro: ${err?.message || "probá de nuevo."}`,
        );
        return;
      }
    }

    setSaving(false);
    toast.push({
      type: "success",
      message: editingId ? "Libro guardado." : "Libro creado.",
    });
    /* updateBook/createBook ya ponen el libro devuelto; las personas se guardan después con otros
       endpoints, así que solo en ese caso se pide el listado. */
    if (editingId && tocado.personas) dispatch(fetchAdminBooks({ force: true }));
    closeModal();
  }

  async function onArchive(item) {
    const ok = await confirm.ask({
      title: "Archivar libro",
      message: `¿Archivar «${titleOf(item)}»? Deja de verse en el sitio. No se borra: lo encontrás eligiendo «Archivados» en el filtro y lo recuperás cambiando su estado.`,
      confirmLabel: "Archivar",
    });
    if (!ok) return;

    const previousStatus = item.status || "DRAFT";
    const action = await dispatch(archiveBook(item.id));
    if (action.meta.requestStatus === "rejected") {
      toast.push({ type: "error", message: action.payload?.message || "No se pudo archivar" });
      return;
    }
    if (editingId === item.id) closeModal();
    toast.push({
      type: "success",
      message: "Libro archivado.",
      undo: async () => {
        await dispatch(updateBook({ id: item.id, body: { status: previousStatus } }));
        dispatch(fetchAdminBooks({ force: true }));
      },
    });
  }

  const columns = [
    {
      key: "title",
      label: "Libro",
      render: (row) => {
        const tapaRow = row.images?.find((i) => i.imageRole === "COVER");
        const src = mediaUrl(tapaRow);
        return (
          <div className="flex items-center gap-3">
            {src ? (
              <img src={src} alt="" className="h-12 w-9 shrink-0 object-cover" style={{ borderRadius: 2 }} />
            ) : (
              <span className="h-12 w-9 shrink-0 bg-[var(--admin-bg)]" style={{ borderRadius: 2 }} />
            )}
            <div>
              <p className="font-medium text-[var(--admin-text)]">{titleOf(row)}</p>
              <p className="text-xs text-[var(--admin-text-muted)]">
                ISBN {row.isbn}
                {row.publisher ? ` · ${row.publisher}` : ""}
              </p>
            </div>
          </div>
        );
      },
    },
    {
      key: "nested",
      label: "Contenido",
      render: (row) => (
        <span className="text-xs text-[var(--admin-text-muted)]">
          {row.people?.length ?? 0} personas · {row.celebrations?.length ?? 0} fiestas
        </span>
      ),
    },
    { key: "status", label: "Estado", render: (row) => <AdminBadge status={row.status} /> },
    { key: "updatedAt", label: "Actualizado", render: (row) => <AdminActualizado fecha={row.updatedAt} /> },
    {
      key: "actions",
      label: "",
      render: (row) => (
        <div className="flex justify-end gap-1 whitespace-nowrap">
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

  const usadas = [tapa, contratapa, ...fotos.map((f) => f.mediaId)].filter(Boolean);
  const altLibro = form.titulo.trim() ? `Libro «${form.titulo.trim()}»` : undefined;

  return (
    <div>
      {confirm.dialog}

      <AdminPageHeader
        title="Libros"
        subtitle="El libro con su tapa, sus autores y las personas y fiestas que aparecen en él."
        actions={
          <AdminButton tamano="sm" onClick={openCreate}>
            + Nuevo libro
          </AdminButton>
        }
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <AdminStatCard label="Libros" value={stats.total} />
        <AdminStatCard label="Publicados" value={stats.published} hint="Se ven en el sitio" />
        <AdminStatCard label="Borradores" value={stats.draft} hint="Solo se ven acá" />
      </div>

      <AdminToolbar
        search={
          <AdminSearch value={pager.query} onChange={pager.setQuery} placeholder="Buscar por título, ISBN o editorial…" />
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
          <option value="">Todos</option>
          <option value="PUBLISHED">Publicados</option>
          <option value="DRAFT">Borradores</option>
          <option value="ARCHIVED">Archivados</option>
        </AdminSelect>
      </AdminToolbar>

      <AdminTable
        columns={columns}
        rows={pager.pageItems}
        empty="Todavía no hay libros cargados."
        emptyAction={
          <AdminButton tamano="sm" onClick={openCreate}>
            + Nuevo libro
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
        size="xl"
        dirty={dirty}
        title={editingId ? "Editar libro" : "Nuevo libro"}
        footer={
          <AdminModalActions
            formId="book-form"
            onCancel={closeModal}
            saving={saving}
            submitLabel={editingId ? "Guardar cambios" : "Crear libro"}
            dirty={dirty}
          />
        }
      >
        <form id="book-form" ref={formRef} onSubmit={onSubmit} noValidate>
          <AdminResumenErrores errores={errores} etiquetas={ETIQUETAS} />

          <AdminSection title="Lo básico">
            <AdminField label="Título" required span={2} campo="titulo" error={errores.titulo} max={250} largo={form.titulo.length}>
              <AdminInput value={form.titulo} onChange={(e) => setField("titulo", e.target.value)} />
            </AdminField>
            <AdminField label="Subtítulo" span={2} campo="subtitulo" error={errores.subtitulo}>
              <AdminInput value={form.subtitulo} onChange={(e) => setField("subtitulo", e.target.value)} />
            </AdminField>
            <AdminField
              label="ISBN"
              required
              campo="isbn"
              error={errores.isbn}
              hint="Está en la contratapa, arriba del código de barras. Puede llevar guiones."
            >
              <AdminInput value={form.isbn} inputMode="numeric" onChange={(e) => setField("isbn", e.target.value)} placeholder="978-987-…" />
            </AdminField>
            <AdminField label="Editorial" campo="editorial" error={errores.editorial}>
              <AdminInput value={form.editorial} onChange={(e) => setField("editorial", e.target.value)} />
            </AdminField>
            <AdminField label="Descripción" span={2} hint="Opcional. De qué trata el libro.">
              <AdminTextarea rows={4} value={form.descripcion} onChange={(e) => setField("descripcion", e.target.value)} />
            </AdminField>
            <AdminEstadoPublicacion
              valor={form.status}
              onChange={(v) => setField("status", v)}
              textos={{ PUBLISHED: "Se ve en el sitio. Necesita la tapa y la contratapa." }}
            />
          </AdminSection>

          <AdminSection title="Tapa y fotos" description="Elegí las fotos de la biblioteca o subí nuevas.">
            <AdminSelectorMedia
              campo="tapa"
              label="Tapa"
              span={1}
              required={form.status === "PUBLISHED"}
              media={media}
              valor={tapa}
              excluir={usadas.filter((id) => id !== tapa)}
              altSugerido={altLibro ? `Tapa del ${altLibro}` : undefined}
              error={errores.tapa}
              onChange={(id) => {
                marcar("imagenes", ["tapa"]);
                setTapa(id || "");
              }}
            />
            <AdminSelectorMedia
              campo="contratapa"
              label="Contratapa"
              span={1}
              required={form.status === "PUBLISHED"}
              media={media}
              valor={contratapa}
              excluir={usadas.filter((id) => id !== contratapa)}
              altSugerido={altLibro ? `Contratapa del ${altLibro}` : undefined}
              error={errores.contratapa}
              onChange={(id) => {
                marcar("imagenes", ["contratapa", "tapa"]);
                setContratapa(id || "");
              }}
            />
            <div className="sm:col-span-2">
              <p className="mb-2 text-xs font-medium text-[var(--admin-text)]">Otras fotos</p>
              {fotos.length ? (
                <ul className="mb-3 flex flex-col gap-2">
                  {fotos.map((f) => {
                    const m = media.find((x) => x.id === f.mediaId) || f.media;
                    const src = mediaUrl(m);
                    return (
                      <li key={f._key} className="flex flex-wrap items-center gap-3 border border-[var(--admin-border)] p-2" style={{ borderRadius: "var(--radius-sm)" }}>
                        {src ? <img src={src} alt="" className="h-14 w-14 object-cover" style={{ borderRadius: 2 }} /> : null}
                        <span className="min-w-0 flex-1 truncate text-sm text-[var(--admin-text)]">{m ? nombreDeMedia(m) : "Foto"}</span>
                        <AdminSelect
                          aria-label={`Qué muestra ${m ? nombreDeMedia(m) : "la foto"}`}
                          className="!w-auto"
                          value={f.imageRole}
                          onChange={(e) => cambiarFila(setFotos, "imagenes", f._key, { imageRole: e.target.value })}
                        >
                          {ROLES_FOTO.map((r) => (
                            <option key={r.value} value={r.value}>
                              {r.label}
                            </option>
                          ))}
                        </AdminSelect>
                        <AdminButton variante="ghost" tamano="sm" type="button" onClick={() => quitarFila(setFotos, "imagenes", f._key)}>
                          Quitar
                        </AdminButton>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
              <AdminSelectorMedia
                boton="+ Agregar foto"
                media={media}
                excluir={usadas}
                altSugerido={altLibro}
                onChange={(id) => {
                  if (!id) return;
                  marcar("imagenes");
                  setFotos((l) => [...l, { _key: nuevaClave("foto"), mediaId: id, imageRole: "GALLERY" }]);
                }}
              />
            </div>
          </AdminSection>

          <AdminSection title="Autores y colaboradores">
            <div className="sm:col-span-2" data-campo="autores">
              {errores.autores ? <p className="mb-2 text-[11px] font-medium text-[var(--admin-danger)]">{errores.autores}</p> : null}
              {autores.map((a) => (
                <div key={a._key} className="mb-2 grid gap-2 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
                  <AdminField label="Persona">
                    <AdminSelectBuscable
                      opciones={opcionesPersonas}
                      valor={a.personId}
                      placeholder="Escribí un nombre…"
                      vacio="No está cargada. Cargala primero en Personas."
                      onChange={(id) => cambiarFila(setAutores, "autores", a._key, { personId: id }, ["autores"])}
                    />
                  </AdminField>
                  <AdminField label="Qué hizo">
                    <AdminSelect value={a.role} onChange={(e) => cambiarFila(setAutores, "autores", a._key, { role: e.target.value }, ["autores"])}>
                      {ROLES_AUTOR.map((r) => (
                        <option key={r.value} value={r.value}>
                          {r.label}
                        </option>
                      ))}
                    </AdminSelect>
                  </AdminField>
                  <AdminButton variante="ghost" tamano="sm" type="button" onClick={() => quitarFila(setAutores, "autores", a._key)}>
                    Quitar
                  </AdminButton>
                </div>
              ))}
              <AdminButton
                variante="secondary"
                tamano="sm"
                type="button"
                onClick={() => {
                  marcar("autores");
                  setAutores((l) => [...l, { _key: nuevaClave("autor"), personId: "", role: l.length ? "COLLABORATOR" : "AUTHOR" }]);
                }}
              >
                + Agregar autor o colaborador
              </AdminButton>
            </div>
          </AdminSection>

          <AdminSection
            title="Personas del libro"
            description="Santos, beatos y testigos que aparecen en el libro, con su número."
          >
            <div className="sm:col-span-2" data-campo="personas">
              {errores.personas ? <p className="mb-2 text-[11px] font-medium text-[var(--admin-danger)]">{errores.personas}</p> : null}
              {personas.map((l) => (
                <div key={l._key} className="mb-3 grid gap-2 border-b border-[var(--admin-border)] pb-3 sm:grid-cols-[1fr_6rem_6rem_8rem_auto] sm:items-end">
                  <AdminField label="Persona">
                    <AdminSelectBuscable
                      opciones={opcionesPersonas}
                      valor={l.personId}
                      placeholder="Escribí un nombre…"
                      vacio="No está cargada. Cargala primero en Personas."
                      onChange={(id) => cambiarFila(setPersonas, "personas", l._key, { personId: id }, ["personas"])}
                    />
                  </AdminField>
                  <AdminField label="Número">
                    <AdminInput inputMode="numeric" value={l.displayNumber} onChange={(e) => cambiarFila(setPersonas, "personas", l._key, { displayNumber: e.target.value }, ["personas"])} />
                  </AdminField>
                  <AdminField label="Capítulo">
                    <AdminInput inputMode="numeric" value={l.chapterNumber} onChange={(e) => cambiarFila(setPersonas, "personas", l._key, { chapterNumber: e.target.value }, ["personas"])} />
                  </AdminField>
                  <AdminField label="Páginas">
                    <AdminInput value={l.pageReference} placeholder="ej.: 42-45" onChange={(e) => cambiarFila(setPersonas, "personas", l._key, { pageReference: e.target.value }, ["personas"])} />
                  </AdminField>
                  <AdminButton variante="ghost" tamano="sm" type="button" onClick={() => quitarFila(setPersonas, "personas", l._key)}>
                    Quitar
                  </AdminButton>
                </div>
              ))}
              {!personas.length ? (
                <p className="mb-2 text-sm text-[var(--admin-text-muted)]">Todavía no hay personas en este libro.</p>
              ) : null}
              <AdminButton
                variante="secondary"
                tamano="sm"
                type="button"
                onClick={() => {
                  marcar("personas");
                  setPersonas((l) => [
                    ...l,
                    { _key: nuevaClave("persona"), personId: "", displayNumber: siguienteNumero(l, "displayNumber"), chapterNumber: "", pageReference: "" },
                  ]);
                }}
              >
                + Agregar persona
              </AdminButton>
            </div>
          </AdminSection>

          <AdminSection title="Fiestas del libro" description="Las fiestas que aparecen en el libro y su número en el mapa.">
            <div className="sm:col-span-2" data-campo="fiestas">
              {errores.fiestas ? <p className="mb-2 text-[11px] font-medium text-[var(--admin-danger)]">{errores.fiestas}</p> : null}
              {fiestas.map((l) => (
                <div key={l._key} className="mb-3 grid gap-2 border-b border-[var(--admin-border)] pb-3 sm:grid-cols-[1fr_6rem_6rem_8rem_auto] sm:items-end">
                  <AdminField label="Fiesta">
                    <AdminSelectBuscable
                      opciones={opcionesFiestas}
                      valor={l.celebrationId}
                      placeholder="Escribí el nombre…"
                      vacio="No está cargada. Cargala primero en Fiestas."
                      onChange={(id) => cambiarFila(setFiestas, "fiestas", l._key, { celebrationId: id }, ["fiestas"])}
                    />
                  </AdminField>
                  <AdminField label="Nº en el mapa">
                    <AdminInput inputMode="numeric" value={l.mapNumber} onChange={(e) => cambiarFila(setFiestas, "fiestas", l._key, { mapNumber: e.target.value }, ["fiestas"])} />
                  </AdminField>
                  <AdminField label="Capítulo">
                    <AdminInput inputMode="numeric" value={l.chapterNumber} onChange={(e) => cambiarFila(setFiestas, "fiestas", l._key, { chapterNumber: e.target.value }, ["fiestas"])} />
                  </AdminField>
                  <AdminField label="Páginas">
                    <AdminInput value={l.pageReference} placeholder="ej.: 42-45" onChange={(e) => cambiarFila(setFiestas, "fiestas", l._key, { pageReference: e.target.value }, ["fiestas"])} />
                  </AdminField>
                  <AdminButton variante="ghost" tamano="sm" type="button" onClick={() => quitarFila(setFiestas, "fiestas", l._key)}>
                    Quitar
                  </AdminButton>
                </div>
              ))}
              {!fiestas.length ? (
                <p className="mb-2 text-sm text-[var(--admin-text-muted)]">Todavía no hay fiestas en este libro.</p>
              ) : null}
              <AdminButton
                variante="secondary"
                tamano="sm"
                type="button"
                onClick={() => {
                  marcar("fiestas");
                  setFiestas((l) => [
                    ...l,
                    { _key: nuevaClave("fiesta"), celebrationId: "", mapNumber: siguienteNumero(l, "mapNumber"), chapterNumber: "", pageReference: "" },
                  ]);
                }}
              >
                + Agregar fiesta
              </AdminButton>
            </div>
          </AdminSection>

          <AdminOpcionesAvanzadas
            titulo="Datos de la edición"
            descripcion="Páginas, número de edición y fecha."
            hayErrores={Boolean(errores.paginas || errores.edicion)}
          >
            <AdminField label="Páginas" campo="paginas" error={errores.paginas}>
              <AdminInput inputMode="numeric" value={form.paginas} onChange={(e) => setField("paginas", e.target.value)} />
            </AdminField>
            <AdminField label="Edición" campo="edicion" error={errores.edicion} hint="1 para la primera edición.">
              <AdminInput inputMode="numeric" value={form.edicion} onChange={(e) => setField("edicion", e.target.value)} />
            </AdminField>
            <AdminField label="Fecha de publicación" campo="fecha" error={errores.fecha}>
              <AdminInput type="date" value={form.fecha} onChange={(e) => setField("fecha", e.target.value)} />
            </AdminField>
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
