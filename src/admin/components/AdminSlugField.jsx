/**
 * AdminSlugField: la "dirección web" de un elemento, sin pedirle a nadie que sepa qué es un slug.
 *
 * Uso:
 *   <AdminSlugField
 *     campo="slug"                 // para el foco al primer error (data-campo)
 *     valor={form.slug}
 *     onChange={(slug) => setField("slug", slug)}
 *     fuente={form.titulo}         // de dónde sale sola
 *     esNuevo={!editingId}
 *     rutaPublica="/novedades/"    // si el recurso tiene página pública; si no, se muestra "Identificador"
 *     error={errores.slug}
 *     conflicto={errores.slug === MSJ_SLUG_REPETIDO} // muestra el botón "Usar <slug>-2"
 *   />
 *
 * Al crear: una línea de vista previa y un botón "Cambiar". Al editar: queda fija y "Cambiar"
 * avisa que los links compartidos dejan de funcionar.
 */
import { useId, useState } from "react";
import { useSlugAutomatico } from "../hooks/useSlugAutomatico";
import { limpiarSlug, siguienteSlug, SLUG_MAX } from "../utils/slug";

export const MSJ_SLUG_REPETIDO = "Ya existe otra con esa dirección.";
const SITIO = "fiestasreligiosas.com";

export function AdminSlugField({
  campo = "slug",
  valor,
  onChange,
  fuente,
  esNuevo,
  rutaPublica,
  error,
  conflicto = false,
  span = 2,
}) {
  const id = useId();
  const errorId = `${id}-error`;
  const slug = useSlugAutomatico({ fuente, valor, onChange, esNuevo });
  const [editando, setEditando] = useState(false);
  const mostrarInput = editando || Boolean(error);
  const prefijo = rutaPublica ? `${SITIO}${rutaPublica}` : null;
  const etiqueta = rutaPublica ? "Dirección web" : "Identificador";
  const sugerencia = conflicto ? siguienteSlug(valor) : "";

  return (
    <div className={span === 2 ? "sm:col-span-2" : ""} data-campo={campo}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <span className="font-medium text-[var(--admin-text)]">{etiqueta}:</span>
        <code className="break-all text-[var(--admin-text-muted)]">
          {prefijo}
          <span className="text-[var(--admin-text)]">{valor || "…"}</span>
        </code>
        {!mostrarInput ? (
          <button
            type="button"
            className="admin-btn admin-btn--ghost admin-btn--sm"
            onClick={() => setEditando(true)}
          >
            Cambiar
          </button>
        ) : null}
        {esNuevo && slug.manual ? (
          <button
            type="button"
            className="admin-btn admin-btn--ghost admin-btn--sm"
            onClick={() => {
              slug.volverAAutomatico();
              setEditando(false);
            }}
          >
            Volver a automático
          </button>
        ) : null}
      </div>

      {mostrarInput ? (
        <div className="mt-2">
          {!esNuevo ? (
            <p className="mb-1 text-[11px] text-[var(--admin-warning)]">
              Si cambiás la dirección, los links que ya se compartieron dejan de funcionar.
            </p>
          ) : null}
          <label className="sr-only" htmlFor={id}>
            {etiqueta}
          </label>
          <input
            id={id}
            className="admin-input"
            value={valor}
            maxLength={SLUG_MAX}
            onChange={(e) => slug.escribir(e.target.value)}
            onBlur={(e) => {
              const limpio = limpiarSlug(e.target.value);
              if (limpio !== e.target.value) onChange(limpio);
            }}
            aria-invalid={error ? "true" : undefined}
            aria-describedby={error ? errorId : undefined}
            aria-required="true"
            autoComplete="off"
            spellCheck={false}
          />
          {!esNuevo ? null : (
            <span className="mt-1 block text-[11px] text-[var(--admin-text-muted)]">
              Solo letras, números y guiones. Se corrige sola mientras escribís.
            </span>
          )}
        </div>
      ) : null}

      {error ? (
        <p id={errorId} className="mt-1 text-[11px] font-medium text-[var(--admin-danger)]">
          {error}
          {sugerencia ? (
            <>
              {" "}
              <button
                type="button"
                className="underline"
                onClick={() => {
                  slug.escribir(sugerencia);
                }}
              >
                Usar «{sugerencia}»
              </button>
            </>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
