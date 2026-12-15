/**
 * AdminEstadoPublicacion: "Borrador" o "Publicado" como dos opciones claras, con qué significa cada una.
 *
 * Uso:
 *   <AdminEstadoPublicacion valor={form.status} onChange={(s) => setField("status", s)} />
 * Si lo que se edita está archivado, aparece una tercera opción "Archivada" para que se vea su estado
 * (y se pueda recuperar eligiendo Borrador o Publicado).
 */
import { useId } from "react";

const OPCIONES = [
  { value: "DRAFT", label: "Borrador", ayuda: "Se guarda pero no se ve en el sitio." },
  { value: "PUBLISHED", label: "Publicado", ayuda: "Se ve en el sitio." },
];

export function AdminEstadoPublicacion({
  valor,
  onChange,
  campo = "status",
  error,
  textos = {},
  span = 2,
}) {
  const name = useId();
  const opciones =
    valor === "ARCHIVED"
      ? [...OPCIONES, { value: "ARCHIVED", label: "Archivado", ayuda: "No se ve en el sitio. Elegí otra opción para recuperarlo." }]
      : OPCIONES;
  return (
    <fieldset className={span === 2 ? "sm:col-span-2" : ""} data-campo={campo}>
      <legend className="text-xs font-medium text-[var(--admin-text)]">Estado</legend>
      <div className={`mt-1.5 grid gap-2 ${opciones.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
        {opciones.map((o) => {
          const activo = valor === o.value;
          return (
            <label
              key={o.value}
              className={`flex cursor-pointer items-start gap-2 border px-3 py-2.5 transition ${
                activo
                  ? "border-[var(--admin-accent)] bg-[color-mix(in_srgb,var(--admin-accent)_6%,white)]"
                  : "border-[var(--admin-border)] hover:border-[var(--admin-accent)]"
              }`}
              style={{ borderRadius: "var(--radius-sm)" }}
            >
              <input
                type="radio"
                name={name}
                value={o.value}
                checked={activo}
                onChange={() => onChange?.(o.value)}
                className="mt-0.5 accent-[var(--admin-accent)]"
              />
              <span>
                <span className="block text-sm font-medium text-[var(--admin-text)]">{o.label}</span>
                <span className="block text-[11px] text-[var(--admin-text-muted)]">
                  {textos[o.value] || o.ayuda}
                </span>
              </span>
            </label>
          );
        })}
      </div>
      {error ? (
        <p className="mt-1 text-[11px] font-medium text-[var(--admin-danger)]">{error}</p>
      ) : null}
    </fieldset>
  );
}
