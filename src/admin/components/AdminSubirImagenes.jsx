/**
 * AdminSubirImagenes: zona para arrastrar y soltar fotos (o tocar y elegir), con vista previa,
 * progreso y los mismos límites que el backend (JPG, PNG o WebP; hasta 5 fotos y 4 MB en total).
 *
 * Uso:
 *   <AdminSubirImagenes onSubidas={(medias) => …} metadata={{ altText: "Foto de …" }} />
 * `onSubidas` recibe lo que devuelve POST /admin/media (lista de media creadas).
 */
import { useEffect, useId, useRef, useState } from "react";
import { uploadWithProgress } from "../../services/apiClient";

export const TIPOS_IMAGEN = ["image/jpeg", "image/png", "image/webp"];
export const MAX_FOTOS_POR_SUBIDA = 5;
/* El backend corta por el Content-Length de TODO el multipart (media-upload.middleware.ts:12-17),
   que suma bordes, cabeceras y los campos de texto: se deja un margen para no recibir un 413. */
export const MAX_BYTES_SUBIDA = 4 * 1024 * 1024 - 64 * 1024;

function mb(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

/** Devuelve el problema en castellano, o null si se puede subir. */
export function problemaConFotos(files) {
  const lista = [...(files || [])];
  if (!lista.length) return "Elegí al menos una foto.";
  if (lista.length > MAX_FOTOS_POR_SUBIDA)
    return `Podés subir hasta ${MAX_FOTOS_POR_SUBIDA} fotos por vez. Elegiste ${lista.length}.`;
  const otroTipo = lista.find((f) => !TIPOS_IMAGEN.includes(f.type));
  if (otroTipo) return `«${otroTipo.name}» no es JPG, PNG ni WebP.`;
  const total = lista.reduce((s, f) => s + f.size, 0);
  if (total > MAX_BYTES_SUBIDA) {
    return lista.length === 1
      ? `La foto pesa ${mb(total)} y el máximo es 4 MB. Achicala o exportala en menor calidad.`
      : `Las fotos juntas pesan ${mb(total)} y el máximo por subida es 4 MB. Subilas de a menos.`;
  }
  return null;
}

export function AdminSubirImagenes({ onSubidas, metadata = {}, compacto = false, disabled = false }) {
  const inputId = useId();
  const inputRef = useRef(null);
  const [encima, setEncima] = useState(false);
  const [previas, setPrevias] = useState([]);
  const [progreso, setProgreso] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => () => previas.forEach((p) => URL.revokeObjectURL(p.url)), [previas]);

  async function subir(fileList) {
    const files = [...(fileList || [])];
    const problema = problemaConFotos(files);
    setError(problema || "");
    if (problema) return;
    setPrevias(files.map((f) => ({ name: f.name, url: URL.createObjectURL(f) })));
    setProgreso(0);
    const fd = new FormData();
    files.forEach((f) => fd.append("images", f));
    Object.entries(metadata).forEach(([k, v]) => {
      if (v != null && v !== "") fd.append(k, String(v));
    });
    try {
      const res = await uploadWithProgress("/admin/media", fd, setProgreso);
      const medias = Array.isArray(res) ? res : res ? [res] : [];
      setPrevias([]);
      onSubidas?.(medias);
    } catch (err) {
      setError(err.message || "No se pudo subir la foto.");
    } finally {
      setProgreso(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  const subiendo = progreso != null;

  return (
    <div>
      <label
        htmlFor={inputId}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled && !subiendo) setEncima(true);
        }}
        onDragLeave={() => setEncima(false)}
        onDrop={(e) => {
          e.preventDefault();
          setEncima(false);
          if (!disabled && !subiendo) subir(e.dataTransfer.files);
        }}
        className={`flex cursor-pointer flex-col items-center justify-center gap-1 border-2 border-dashed text-center transition ${
          compacto ? "px-3 py-4" : "px-4 py-8"
        } ${
          encima
            ? "border-[var(--admin-accent)] bg-[color-mix(in_srgb,var(--admin-accent)_6%,white)]"
            : "border-[var(--admin-border)] bg-[var(--admin-bg)] hover:border-[var(--admin-accent)]"
        } ${disabled || subiendo ? "pointer-events-none opacity-60" : ""}`}
        style={{ borderRadius: "var(--radius-sm)" }}
      >
        <span className="text-sm font-medium text-[var(--admin-text)]">
          {subiendo ? "Subiendo…" : "Arrastrá fotos acá o tocá para elegirlas"}
        </span>
        <span className="text-[11px] text-[var(--admin-text-muted)]">
          JPG, PNG o WebP · hasta {MAX_FOTOS_POR_SUBIDA} por vez · 4 MB en total
        </span>
        <input
          id={inputId}
          ref={inputRef}
          type="file"
          accept={TIPOS_IMAGEN.join(",")}
          multiple
          className="sr-only"
          disabled={disabled || subiendo}
          onChange={(e) => subir(e.target.files)}
        />
      </label>

      {previas.length ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {previas.map((p) => (
            <img
              key={p.url}
              src={p.url}
              alt={p.name}
              className="h-14 w-14 object-cover opacity-70"
              style={{ borderRadius: "var(--radius-sm)" }}
            />
          ))}
        </div>
      ) : null}

      {subiendo ? (
        <div
          className="mt-2 h-1.5 w-full overflow-hidden bg-[var(--admin-border)]"
          role="progressbar"
          aria-label="Progreso de la subida"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progreso * 100)}
          style={{ borderRadius: 999 }}
        >
          <div
            className="h-full bg-[var(--admin-accent)] transition-all"
            style={{ width: `${Math.round(progreso * 100)}%` }}
          />
        </div>
      ) : null}

      {error ? (
        <p className="mt-2 text-[11px] font-medium text-[var(--admin-danger)]" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
