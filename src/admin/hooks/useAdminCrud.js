/**
 * useAdminCrud: lo que repiten todas las páginas de contenido alrededor del formulario.
 * Abrir/cerrar el modal, saber qué se edita, "hay cambios sin guardar", errores por campo
 * (con foco en el primero) y archivar con "Deshacer".
 *
 * Uso (ver AdminVideosPage):
 *   const crud = useAdminCrud({
 *     nombreDe: (row) => row.title,
 *     singular: "video",
 *     archivar: (id) => dispatch(archiveVideo(id)),
 *     restaurar: (row, estado) => dispatch(updateVideo({ id: row.id, body: { status: estado } })),
 *     recargar: () => dispatch(fetchAdminVideos()),
 *   });
 *   crud.abrirNuevo(); crud.abrirEditar(row); crud.cerrar();
 *   crud.marcarCambio("title");          // dirty + borra el error de ese campo
 *   crud.mostrarErrores({ title: "…" }); // marca y enfoca el primero
 *   <form ref={crud.formRef}> … crud.errores.title …
 *   onClick={() => crud.archivarFila(row)}
 */
import { useCallback, useRef, useState } from "react";
import { useAdminConfirm } from "../components/AdminConfirm";
import { useAdminToast } from "../components/AdminToast";
import { enfocarPrimerError } from "./useAdminFormulario";

export function useAdminCrud({ nombreDe, singular = "elemento", archivar, restaurar, recargar } = {}) {
  const toast = useAdminToast();
  const confirm = useAdminConfirm();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [errores, setErrores] = useState({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const formRef = useRef(null);

  const abrir = useCallback((id) => {
    setEditingId(id);
    setDirty(false);
    setErrores({});
    setError("");
    setModalOpen(true);
  }, []);

  const abrirNuevo = useCallback(() => abrir(null), [abrir]);
  const abrirEditar = useCallback((row) => abrir(row.id), [abrir]);

  const cerrar = useCallback(() => {
    setModalOpen(false);
    setEditingId(null);
    setDirty(false);
  }, []);

  /** La persona cambió un campo: hay cambios y el error de ese campo se va. */
  const marcarCambio = useCallback((campo) => {
    setDirty(true);
    if (campo) setErrores((prev) => (prev[campo] ? { ...prev, [campo]: null } : prev));
  }, []);

  const mostrarErrores = useCallback((nuevos) => {
    setErrores(nuevos);
    window.setTimeout(() => enfocarPrimerError(formRef.current, nuevos), 0);
  }, []);

  const archivarFila = useCallback(
    async (row) => {
      const nombre = nombreDe?.(row) || singular;
      const ok = await confirm.ask({
        title: `Archivar ${singular}`,
        message: `¿Archivar «${nombre}»? Deja de verse en el sitio. No se borra: lo encontrás eligiendo «Archivados» en el filtro y lo recuperás cambiando su estado.`,
        confirmLabel: "Archivar",
      });
      if (!ok) return false;
      const estadoAnterior = row.status || "DRAFT";
      const action = await archivar(row.id);
      if (action?.meta?.requestStatus === "rejected") {
        toast.push({ type: "error", message: action.payload?.message || "No se pudo archivar" });
        return false;
      }
      if (editingId === row.id) cerrar();
      const Singular = singular.charAt(0).toUpperCase() + singular.slice(1);
      toast.push({
        type: "success",
        message: `${Singular} archivado.`,
        undo: restaurar
          ? async () => {
              const r = await restaurar(row, estadoAnterior);
              /* restaurar devuelve la acción de Redux: un PATCH rechazado no tira, hay que mirarlo. */
              if (r?.meta?.requestStatus === "rejected") {
                toast.push({ type: "error", message: r.payload?.message || "No se pudo deshacer." });
              }
              recargar?.();
            }
          : undefined,
      });
      return true;
    },
    [archivar, restaurar, recargar, nombreDe, singular, confirm, toast, editingId, cerrar],
  );

  return {
    toast,
    confirmDialog: confirm.dialog,
    modalOpen,
    editingId,
    esNuevo: editingId == null,
    abrirNuevo,
    abrirEditar,
    cerrar,
    dirty,
    setDirty,
    marcarCambio,
    errores,
    setErrores,
    mostrarErrores,
    error,
    setError,
    saving,
    setSaving,
    formRef,
    archivarFila,
  };
}
