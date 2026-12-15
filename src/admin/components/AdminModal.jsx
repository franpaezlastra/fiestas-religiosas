import { useEffect, useRef } from "react";
import { AdminButton } from "./AdminButton";
import { useAdminConfirm } from "./AdminConfirm";

/**
 * Modal admin: focus trap básico, Escape, footer sticky, overlay blur.
 * Si dirty=true, pide confirmación con AdminConfirm (nunca window.confirm).
 *
 * Importante: el auto-focus SOLO corre al abrir el modal. Si se re-ejecuta al
 * cambiar dirty/onClose (cada tecla), el foco salta al primer input y no se puede escribir.
 */
export function AdminModal({
  open,
  title,
  subtitle,
  onClose,
  children,
  footer,
  size = "lg",
  dirty = false,
  layer = "default",
}) {
  const panelRef = useRef(null);
  const firstFocusRef = useRef(null);
  const dirtyRef = useRef(dirty);
  const onCloseRef = useRef(onClose);
  const confirm = useAdminConfirm();

  dirtyRef.current = dirty;
  onCloseRef.current = onClose;

  async function requestClose() {
    if (dirtyRef.current) {
      const ok = await confirm.ask({
        title: "Cambios sin guardar",
        message: "Hay cambios sin guardar. ¿Cerrar igual?",
        confirmLabel: "Cerrar igual",
        confirmVariant: "primary",
      });
      if (!ok) return;
    }
    onCloseRef.current?.();
  }

  /* Con cambios sin guardar, cerrar la pestaña o recargar pide confirmación del navegador. */
  useEffect(() => {
    if (!open || !dirty) return undefined;
    function avisar(e) {
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [open, dirty]);

  // Solo al abrir: body scroll lock + foco inicial (una vez)
  useEffect(() => {
    if (!open) return undefined;

    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    /* Al cerrar, el foco vuelve al botón que abrió el modal (para teclado y lectores de pantalla) */
    const abrioElModal = document.activeElement;

    const t = window.setTimeout(() => {
      const root = panelRef.current;
      if (!root) return;
      // Si el usuario ya está escribiendo en un campo, no robar el foco
      if (root.contains(document.activeElement)) return;
      const focusable = root.querySelector(
        "input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]), [href]",
      );
      (firstFocusRef.current || focusable)?.focus?.();
    }, 30);

    function onKey(e) {
      /* Ctrl/Cmd+S guarda el formulario del modal (si tiene uno) en vez de guardar la página. */
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "s") {
        const form = panelRef.current?.querySelector("form");
        if (!form) return;
        e.preventDefault();
        if (layer !== "confirm" && document.querySelectorAll("[role='dialog']").length > 1) return;
        form.requestSubmit();
        return;
      }
      if (e.key !== "Escape") return;
      e.preventDefault();
      requestClose();
    }

    function onTab(e) {
      if (e.key !== "Tab" || !panelRef.current) return;
      const nodes = [
        ...panelRef.current.querySelectorAll(
          'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((el) => el.offsetParent !== null);
      if (!nodes.length) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }

    window.addEventListener("keydown", onKey);
    window.addEventListener("keydown", onTab);
    return () => {
      document.body.style.overflow = prev;
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keydown", onTab);
      if (abrioElModal && abrioElModal !== document.body && document.contains(abrioElModal)) {
        window.setTimeout(() => abrioElModal.focus?.(), 0);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir
  }, [open]);

  if (!open) return null;

  const width =
    size === "sm"
      ? "max-w-lg"
      : size === "md"
        ? "max-w-2xl"
        : size === "xl"
          ? "max-w-5xl"
          : "max-w-3xl";

  const zClass = layer === "confirm" ? "z-[100]" : "z-[80]";

  return (
    <>
      {confirm.dialog}
      <div className={`fixed inset-0 ${zClass} flex items-end justify-center sm:items-center sm:p-4`}>
        <button
          type="button"
          className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
          aria-label="Cerrar"
          onClick={requestClose}
        />
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-label={title}
          className={`relative flex max-h-[92vh] w-full flex-col border border-[var(--admin-border)] bg-[var(--admin-surface)] shadow-[var(--shadow-modal)] ${width}`}
          style={{ borderRadius: "var(--radius-lg)" }}
        >
          <header className="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--admin-border)] px-5 py-4">
            <div>
              <h2 className="text-lg font-semibold text-[var(--admin-text)]">{title}</h2>
              {subtitle ? (
                <p className="mt-1 text-sm text-[var(--admin-text-muted)]">{subtitle}</p>
              ) : null}
            </div>
            <AdminButton variante="ghost" tamano="icon" onClick={requestClose} aria-label="Cerrar">
              ×
            </AdminButton>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer ? (
            <footer className="sticky bottom-0 flex shrink-0 flex-wrap items-center gap-2 border-t border-[var(--admin-border)] bg-[var(--admin-surface)] px-5 py-4">
              {footer}
            </footer>
          ) : null}
        </div>
      </div>
    </>
  );
}

export function AdminModalActions({
  onCancel,
  saving,
  submitLabel,
  cancelLabel = "Cancelar",
  formId,
  dirty = false,
}) {
  const confirm = useAdminConfirm();

  async function handleCancel() {
    if (dirty) {
      const ok = await confirm.ask({
        title: "Cambios sin guardar",
        message: "Hay cambios sin guardar. ¿Cerrar igual?",
        confirmLabel: "Cerrar igual",
        confirmVariant: "primary",
      });
      if (!ok) return;
    }
    onCancel?.();
  }

  return (
    <>
      {confirm.dialog}
      <AdminButton type="submit" form={formId} disabled={saving}>
        {saving ? "Guardando…" : submitLabel}
      </AdminButton>
      <AdminButton variante="secondary" onClick={handleCancel} disabled={saving}>
        {cancelLabel}
      </AdminButton>
    </>
  );
}
