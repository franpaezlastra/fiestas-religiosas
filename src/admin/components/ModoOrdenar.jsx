/**
 * ModoOrdenar: el "Reordenar" de los listados. Un botón para entrar/salir y, adentro,
 * la lista para arrastrar que guarda al soltar.
 *
 *   const orden = useModoOrdenar({ guardar: (ids) => videosService.reorder(ids), recargar, mensaje: "Orden de videos actualizado." });
 *   <ModoOrdenarBoton orden={orden} disabled={!items.length} />
 *   {orden.activo ? <ModoOrdenarLista orden={orden} items={ordenados} renderItem={…} /> : <tabla … />}
 */
import { useCallback, useState } from "react";
import { AdminButton } from "./AdminButton";
import { AdminSortableList } from "./AdminSortableList";
import { useAdminToast } from "./AdminToast";

export function useModoOrdenar({ guardar, recargar, mensaje = "Orden guardado.", mensajeError = "No se pudo reordenar" }) {
  const toast = useAdminToast();
  const [activo, setActivo] = useState(false);
  const [busy, setBusy] = useState(false);

  const onReorder = useCallback(
    async (ids, lista) => {
      setBusy(true);
      try {
        await guardar(ids, lista);
        toast.push({ type: "success", message: mensaje });
        recargar?.();
      } catch (err) {
        toast.push({ type: "error", message: err.message || mensajeError });
        /* Si se cortó a mitad, algunos ya cambiaron de número: se vuelve a pedir el listado. */
        recargar?.();
      } finally {
        setBusy(false);
      }
    },
    [guardar, recargar, mensaje, mensajeError, toast],
  );

  return { activo, setActivo, busy, onReorder };
}

export function ModoOrdenarBoton({ orden, disabled, etiquetaSalir = "Salir" }) {
  return (
    <AdminButton tamano="sm" variante="secondary" onClick={() => orden.setActivo((v) => !v)} disabled={disabled}>
      {orden.activo ? etiquetaSalir : "Reordenar"}
    </AdminButton>
  );
}

export function ModoOrdenarLista({ orden, items, renderItem, vacio = "No hay nada para ordenar." }) {
  return (
    <div className="mb-6">
      <p className="mb-3 text-sm text-[var(--admin-text-muted)]">
        Arrastrá para cambiar el orden. Se guarda al soltar.
      </p>
      <AdminSortableList items={items} busy={orden.busy} empty={vacio} onReorder={orden.onReorder} renderItem={renderItem} />
    </div>
  );
}
