/**
 * AdminSelectorMedia: elegir una foto de la biblioteca viendo las fotos, no nombres de archivo.
 * Tiene búsqueda y, si hace falta, se sube una nueva ahí mismo (arrastrar y soltar).
 *
 * Uso:
 *   <AdminSelectorMedia
 *     campo="foto"
 *     label="Foto principal"
 *     media={media}                      // lista de /admin/media (state.media.items)
 *     valor={form.primaryMediaId}
 *     onChange={(id) => setField("primaryMediaId", id)}
 *     excluir={idsYaUsados}              // opcional: no ofrecer las que ya están
 *     altSugerido="Foto de …"            // texto alternativo para las que se suben acá
 *     error={errores.foto}
 *   />
 * Si `boton` está, en vez de mostrar la elegida se muestra solo el botón (para "Agregar foto").
 */
import { useMemo, useState } from "react";
import { useDispatch } from "react-redux";
import { fetchAdminMedia } from "../../redux/slices/mediaSlice";
import { mediaUrl } from "../utils/mediaUrl";
import { AdminSubirImagenes } from "./AdminSubirImagenes";

const MAX_VISIBLES = 48;

/* El título y el texto alternativo vienen en translations (es); algunos listados los aplanan. */
function traduccionEs(m) {
  return m?.translations?.find((t) => t.locale === "es") || m?.translations?.[0] || m?.translation || {};
}

function textoDe(m) {
  const tr = traduccionEs(m);
  return [tr.title, m.title, m.originalFilename, tr.altText, m.altText].filter(Boolean).join(" ");
}

export function nombreDeMedia(m) {
  return traduccionEs(m).title || m?.title || m?.originalFilename || "Foto sin nombre";
}

export function AdminSelectorMedia({
  campo,
  label = "Foto",
  hint,
  media = [],
  valor,
  onChange,
  excluir = [],
  altSugerido,
  error,
  required = false,
  boton,
  disabled = false,
  span = 2,
}) {
  const dispatch = useDispatch();
  const [abierto, setAbierto] = useState(false);
  const [q, setQ] = useState("");
  const elegida = media.find((m) => m.id === valor);

  const opciones = useMemo(() => {
    const fuera = new Set(excluir);
    const texto = q.trim().toLowerCase();
    return media
      .filter((m) => !fuera.has(m.id))
      .filter((m) => !texto || textoDe(m).toLowerCase().includes(texto));
  }, [media, excluir, q]);

  function elegir(id) {
    onChange?.(id);
    setAbierto(false);
    setQ("");
  }

  return (
    <div className={span === 2 ? "sm:col-span-2" : ""} data-campo={campo || undefined}>
      {boton ? null : (
        <p className="text-xs font-medium text-[var(--admin-text)]">
          {label}
          {required ? (
            <span className="text-[var(--admin-danger)]" aria-hidden="true">
              {" "}
              *
            </span>
          ) : null}
        </p>
      )}

      {boton ? (
        <button
          type="button"
          className="admin-btn admin-btn--secondary admin-btn--sm"
          disabled={disabled}
          aria-expanded={abierto}
          onClick={() => setAbierto((v) => !v)}
        >
          {abierto ? "Cerrar" : boton}
        </button>
      ) : (
        <div className="mt-1.5 flex items-center gap-3">
          {elegida && mediaUrl(elegida) ? (
            <img
              src={mediaUrl(elegida)}
              alt=""
              className="h-16 w-16 shrink-0 object-cover"
              style={{ borderRadius: "var(--radius-sm)" }}
            />
          ) : (
            <div
              className="flex h-16 w-16 shrink-0 items-center justify-center border border-dashed border-[var(--admin-border)] text-[10px] text-[var(--admin-text-muted)]"
              style={{ borderRadius: "var(--radius-sm)" }}
            >
              Sin foto
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-[var(--admin-text)]">
              {elegida ? nombreDeMedia(elegida) : "Todavía no elegiste ninguna."}
            </p>
            <div className="mt-1 flex flex-wrap gap-2">
              <button
                type="button"
                className="admin-btn admin-btn--secondary admin-btn--sm"
                disabled={disabled}
                aria-expanded={abierto}
                aria-invalid={error ? "true" : undefined}
                onClick={() => setAbierto((v) => !v)}
              >
                {abierto ? "Cerrar" : elegida ? "Cambiar foto" : "Elegir foto"}
              </button>
              {elegida && !required ? (
                <button
                  type="button"
                  className="admin-btn admin-btn--ghost admin-btn--sm"
                  disabled={disabled}
                  onClick={() => onChange?.("")}
                >
                  Quitar
                </button>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {error ? (
        <p className="mt-1 text-[11px] font-medium text-[var(--admin-danger)]">{error}</p>
      ) : null}
      {hint && !abierto ? (
        <p className="mt-1 text-[11px] text-[var(--admin-text-muted)]">{hint}</p>
      ) : null}

      {abierto ? (
        <div
          className="mt-3 space-y-3 border border-[var(--admin-border)] bg-[var(--admin-surface)] p-3"
          style={{ borderRadius: "var(--radius-sm)" }}
        >
          <AdminSubirImagenes
            compacto
            metadata={altSugerido ? { altText: altSugerido.slice(0, 300) } : {}}
            onSubidas={(nuevas) => {
              dispatch(fetchAdminMedia({ force: true }));
              if (nuevas[0]?.id) elegir(nuevas[0].id);
            }}
          />
          <input
            className="admin-input"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="O buscá en la biblioteca por nombre…"
            aria-label="Buscar foto en la biblioteca"
          />
          {opciones.length ? (
            <ul className="grid max-h-72 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-6">
              {opciones.slice(0, MAX_VISIBLES).map((m) => {
                const src = mediaUrl(m);
                const activa = m.id === valor;
                return (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => elegir(m.id)}
                      title={nombreDeMedia(m)}
                      aria-label={`Elegir ${nombreDeMedia(m)}`}
                      aria-pressed={activa}
                      className={`block w-full overflow-hidden border-2 ${
                        activa ? "border-[var(--admin-accent)]" : "border-transparent hover:border-[var(--admin-border)]"
                      }`}
                      style={{ borderRadius: "var(--radius-sm)" }}
                    >
                      {src ? (
                        <img src={src} alt="" loading="lazy" className="aspect-square w-full object-cover" />
                      ) : (
                        <span className="flex aspect-square items-center justify-center text-[10px]">
                          {nombreDeMedia(m)}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-xs text-[var(--admin-text-muted)]">
              {media.length ? "No hay fotos con ese nombre." : "La biblioteca está vacía: subí la primera."}
            </p>
          )}
          {opciones.length > MAX_VISIBLES ? (
            <p className="text-[11px] text-[var(--admin-text-muted)]">
              Se muestran {MAX_VISIBLES} de {opciones.length}. Escribí para encontrar la que buscás.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
