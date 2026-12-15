import { useEffect, useState } from "react";
import { AdminButton } from "../AdminButton";
import { AdminModal } from "../AdminModal";
import { AdminAlert, AdminField, AdminTextarea } from "../AdminForm";
import { MOTIVOS_DENUNCIA } from "../../../utils/comunidad";

/* Piezas compartidas por las pestañas de moderación (Cola, Denuncias, Usuarios). */

/** En el backend real el motivo es texto libre: si no es un código conocido, se muestra tal cual. */
export const motivo = (reason) => MOTIVOS_DENUNCIA[reason] || reason;

export const TIPO_DENUNCIA = { POST: "Publicación", COMMENT: "Comentario", USER: "Usuario" };
export const ACCIONES_LOG = {
  CREATED: "Creada",
  EDITED: "Editada por el autor",
  APPROVE_POST: "Aprobada",
  REJECT_POST: "Rechazada",
  REMOVE_POST: "Dada de baja",
  RESTORE_POST: "Restaurada",
};

/** Abre la publicación en el sitio público en otra pestaña. */
export function LinkSitio({ to, children }) {
  return (
    <a href={to} target="_blank" rel="noopener noreferrer" className="text-[var(--admin-accent)] underline">
      {children}
    </a>
  );
}

/* ---------- Nota obligatoria (rechazar / dar de baja / suspender) ---------- */

/**
 * `conNota={false}`: no pide motivo (se usa cuando el backend todavía no lo guarda, para no
 * hacerle creer al admin que quedó registrado). `aviso` se muestra en lugar del campo.
 */
export function ModalNota({ open, title, label, confirmLabel, onClose, onConfirm, children, layer, conNota = true, aviso }) {
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (open) {
      setNote("");
      setError(null);
    }
  }, [open]);

  async function submit(e) {
    e.preventDefault();
    if (conNota && !note.trim()) return setError("Escribí el motivo.");
    setSaving(true);
    try {
      await onConfirm(note.trim());
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminModal
      open={open}
      title={title}
      onClose={onClose}
      size="md"
      layer={layer}
      footer={
        <>
          <AdminButton variante="secondary" onClick={onClose}>
            Cancelar
          </AdminButton>
          <AdminButton variante="danger-solid" type="submit" form="modal-nota-form" disabled={saving}>
            {saving ? "Guardando…" : confirmLabel}
          </AdminButton>
        </>
      }
    >
      <form id="modal-nota-form" onSubmit={submit} className="flex flex-col gap-3">
        {children}
        {conNota ? (
          <AdminField label={label} required>
            <AdminTextarea rows={4} value={note} onChange={(e) => setNote(e.target.value)} />
          </AdminField>
        ) : aviso ? (
          <p className="text-sm text-[var(--admin-text-muted)]">{aviso}</p>
        ) : null}
        {error ? <AdminAlert type="error">{error}</AdminAlert> : null}
      </form>
    </AdminModal>
  );
}

