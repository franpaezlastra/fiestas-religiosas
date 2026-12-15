import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { fetchBlockedWords, saveBlockedWords } from "../../../redux/slices/communityAdminSlice";
import { AdminButton } from "../AdminButton";
import { useAdminToast } from "../AdminToast";
import { AdminField, AdminInput } from "../AdminForm";

/* ---------- Palabras bloqueadas ---------- */

export function BlockedWordsTab() {
  const dispatch = useDispatch();
  const toast = useAdminToast();
  const { words, status } = useSelector((s) => s.communityAdmin.palabras);
  const [nueva, setNueva] = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    dispatch(fetchBlockedWords());
  }, [dispatch]);

  async function guardar(lista, mensaje) {
    setGuardando(true);
    try {
      await dispatch(saveBlockedWords(lista)).unwrap();
      toast.push({ type: "success", message: mensaje });
    } catch (err) {
      toast.push({ type: "error", message: err.message });
    } finally {
      setGuardando(false);
    }
  }

  function agregar(e) {
    e.preventDefault();
    const w = nueva.trim().toLowerCase();
    if (!w) return;
    if (words.includes(w)) {
      toast.push({ type: "info", message: "Esa palabra ya está en la lista." });
      return;
    }
    setNueva("");
    guardar([...words, w], `“${w}” agregada.`);
  }

  return (
    <div className="max-w-2xl">
      <p className="mb-4 text-sm text-[var(--admin-text-muted)]">
        Si un título, texto, comentario o descripción de foto contiene alguna de estas palabras, no se puede publicar (error CONTENT_BLOCKED). Se comparan palabras completas, sin distinguir mayúsculas.
      </p>
      <form onSubmit={agregar} className="mb-4 flex gap-2">
        <AdminField label="Nueva palabra" className="flex-1">
          <AdminInput value={nueva} onChange={(e) => setNueva(e.target.value)} placeholder="Ej.: estafa" />
        </AdminField>
        <div className="flex items-end">
          <AdminButton type="submit" disabled={guardando}>
            Agregar
          </AdminButton>
        </div>
      </form>
      {status === "loading" ? <p className="text-sm">Cargando…</p> : null}
      {status === "succeeded" && !words.length ? <p className="text-sm text-[var(--admin-text-muted)]">La lista está vacía.</p> : null}
      <ul className="flex flex-wrap gap-2">
        {words.map((w) => (
          <li key={w} className="inline-flex items-center gap-1 border border-[var(--admin-border)] bg-[var(--admin-surface)] px-2 py-1 text-sm" style={{ borderRadius: "var(--radius-sm)" }}>
            {w}
            <button
              type="button"
              className="px-1 text-[var(--admin-danger)]"
              aria-label={`Quitar ${w}`}
              disabled={guardando}
              onClick={() => guardar(words.filter((x) => x !== w), `“${w}” quitada.`)}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
