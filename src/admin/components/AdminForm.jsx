import { cloneElement, Fragment, isValidElement, useId, useState } from "react";

const inputClass = "admin-input";

export function AdminPageHeader({ title, subtitle, actions }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--admin-text)]">{title}</h1>
        {subtitle ? (
          <p className="mt-1 max-w-2xl text-sm text-[var(--admin-text-muted)]">{subtitle}</p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function AdminStatCard({ label, value, hint }) {
  return (
    <div
      className="border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4"
      style={{ borderRadius: "var(--radius-lg)", boxShadow: "var(--shadow-card)" }}
    >
      <p className="text-[11px] font-semibold tracking-wide text-[var(--admin-text-muted)] uppercase">
        {label}
      </p>
      <p className="mt-1 text-3xl font-semibold text-[var(--admin-accent)]">{value}</p>
      {hint ? <p className="mt-1 text-xs text-[var(--admin-text-muted)]">{hint}</p> : null}
    </div>
  );
}

export function AdminPagination({ page, totalPages, from, to, total, onPageChange }) {
  if (total === 0) return null;
  return (
    <div
      className="mt-0 flex flex-wrap items-center justify-between gap-3 border border-t-0 border-[var(--admin-border)] bg-[var(--admin-surface)] px-4 py-3 text-sm"
      style={{ borderRadius: "0 0 var(--radius-lg) var(--radius-lg)" }}
    >
      <p className="text-[var(--admin-text-muted)]">
        Mostrando{" "}
        <span className="font-medium text-[var(--admin-text)]">
          {from}–{to}
        </span>{" "}
        de <span className="font-medium text-[var(--admin-text)]">{total}</span>
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="admin-btn admin-btn--secondary admin-btn--sm disabled:cursor-not-allowed disabled:opacity-40"
        >
          Anterior
        </button>
        <span className="min-w-[4.5rem] text-center text-xs text-[var(--admin-text-muted)]">
          {page} / {totalPages}
        </span>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="admin-btn admin-btn--secondary admin-btn--sm disabled:cursor-not-allowed disabled:opacity-40"
        >
          Siguiente
        </button>
      </div>
    </div>
  );
}

export function AdminSection({ title, description, children }) {
  return (
    <section className="border-b border-[var(--admin-border)] py-5 last:border-b-0 last:pb-0">
      <div className="mb-4">
        <h3 className="text-sm font-semibold text-[var(--admin-text)]">{title}</h3>
        {description ? (
          <p className="mt-1 text-xs leading-relaxed text-[var(--admin-text-muted)]">{description}</p>
        ) : null}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

/**
 * Campo con etiqueta. Opcionales (todo lo de antes sigue andando igual):
 * - `campo`: nombre del dato; marca el contenedor con data-campo para llevar el foco al primer error.
 * - `error`: mensaje debajo del campo; pone aria-invalid y aria-describedby en el input.
 * - `max` + `largo`: contador "12/200" (largo = cantidad de caracteres escritos).
 * `required` muestra el asterisco y pone aria-required en el input.
 */
export function AdminField({
  label,
  hint,
  required,
  className = "",
  children,
  span = 1,
  campo,
  error,
  max,
  largo,
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;
  /* Un solo hijo (el input): le pasamos los aria. Fragments o varios hijos quedan como están. */
  const conAria = isValidElement(children) && children.type !== Fragment ? children : null;
  const inputId = conAria?.props.id || `${id}-input`;
  const hijo = conAria
    ? cloneElement(conAria, {
        id: inputId,
        "aria-invalid": error ? "true" : conAria.props["aria-invalid"],
        "aria-describedby": describedBy || conAria.props["aria-describedby"],
        "aria-required": required ? "true" : conAria.props["aria-required"],
      })
    : children;
  const mostrarContador = max != null && largo != null;

  const titulo = (
    <span className="flex items-baseline justify-between gap-2 text-xs font-medium text-[var(--admin-text)]">
      {/* La etiqueta tiene solo el nombre del campo: el contador, el error y la ayuda van aparte */}
      {conAria ? (
        <label htmlFor={inputId}>
          {label}
          {required ? (
            <span className="text-[var(--admin-danger)]" aria-hidden="true">
              {" "}
              *
            </span>
          ) : null}
        </label>
      ) : (
        <span>
          {label}
          {required ? (
            <span className="text-[var(--admin-danger)]" aria-hidden="true">
              {" "}
              *
            </span>
          ) : null}
        </span>
      )}
      {mostrarContador ? (
        <span
          aria-hidden="true"
          className={`text-[11px] font-normal ${
            largo > max ? "text-[var(--admin-danger)]" : "text-[var(--admin-text-muted)]"
          }`}
        >
          {largo}/{max}
        </span>
      ) : null}
    </span>
  );
  const pie = (
    <>
      {error ? (
        <span
          id={errorId}
          className="mt-1 block text-[11px] font-medium leading-snug text-[var(--admin-danger)]"
        >
          {error}
        </span>
      ) : null}
      {hint ? (
        <span
          id={hintId}
          className="mt-1 block text-[11px] leading-snug text-[var(--admin-text-muted)]"
        >
          {hint}
        </span>
      ) : null}
    </>
  );
  const clases = `block ${span === 2 ? "sm:col-span-2" : ""} ${className}`;

  /* Sin un único input adentro (varios hijos), se mantiene el <label> que envuelve todo */
  if (!conAria) {
    return (
      <label className={clases} data-campo={campo || undefined}>
        {titulo}
        {hijo}
        {pie}
      </label>
    );
  }
  return (
    <div className={clases} data-campo={campo || undefined}>
      {titulo}
      {hijo}
      {pie}
    </div>
  );
}

/**
 * Resumen arriba del formulario: "Faltan 2 datos: Nombre y Provincia".
 * `errores` = { campo: mensaje }, `etiquetas` = { campo: "Nombre" }.
 */
export function AdminResumenErrores({ errores, etiquetas = {} }) {
  const campos = Object.keys(errores || {}).filter((k) => errores[k]);
  if (!campos.length) return null;
  const nombres = campos.map((c) => etiquetas[c] || c);
  const lista =
    nombres.length === 1
      ? nombres[0]
      : `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}`;
  const todosFaltan = campos.every((c) => errores[c] === MSJ_FALTA);
  const titulo = todosFaltan
    ? campos.length === 1
      ? "Falta 1 dato"
      : `Faltan ${campos.length} datos`
    : campos.length === 1
      ? "Revisá 1 dato"
      : `Revisá ${campos.length} datos`;
  return (
    <div className="mb-2" role="alert">
      <AdminAlert type="error">
        {titulo}: {lista}.
      </AdminAlert>
    </div>
  );
}

/** Mensaje estándar de dato obligatorio vacío (el resumen lo usa para decir "Faltan"). */
export const MSJ_FALTA = "Completá este dato.";

/**
 * AdminOpcionesAvanzadas: sección colapsable "Más opciones" para lo que casi nunca se toca.
 *
 * Uso:
 *   <AdminOpcionesAvanzadas hayErrores={Boolean(errores.lat || errores.lng)}>
 *     <AdminField …/> …
 *   </AdminOpcionesAvanzadas>
 * Arranca cerrada; se abre sola si adentro hay un error (para que el foco llegue al campo).
 */
export function AdminOpcionesAvanzadas({
  titulo = "Más opciones",
  descripcion,
  hayErrores = false,
  children,
}) {
  const [abierta, setAbierta] = useState(false);
  const open = abierta || hayErrores;
  return (
    <section className="border-b border-[var(--admin-border)] py-4 last:border-b-0">
      <button
        type="button"
        className="flex w-full items-center gap-2 text-left text-sm font-semibold text-[var(--admin-text)]"
        aria-expanded={open}
        onClick={() => setAbierta((v) => !v)}
      >
        <span aria-hidden="true" className="inline-block w-3 text-[var(--admin-text-muted)]">
          {open ? "▾" : "▸"}
        </span>
        {titulo}
      </button>
      {descripcion && !open ? (
        <p className="mt-1 pl-5 text-xs text-[var(--admin-text-muted)]">{descripcion}</p>
      ) : null}
      {/* Cerrada se oculta con CSS y no se desmonta: los valores y los errores se conservan. */}
      <div className={`mt-4 grid gap-4 sm:grid-cols-2 ${open ? "" : "hidden"}`}>{children}</div>
    </section>
  );
}

export function AdminInput({ className = "", ...props }) {
  return <input className={`${inputClass} ${className}`} {...props} />;
}

export function AdminTextarea({ className = "", rows = 4, ...props }) {
  return <textarea rows={rows} className={`${inputClass} resize-y ${className}`} {...props} />;
}

export function AdminSelect({ className = "", children, ...props }) {
  return (
    <select className={`${inputClass} ${className}`} {...props}>
      {children}
    </select>
  );
}

export function AdminCheckbox({ label, hint, checked, onChange, name }) {
  return (
    <label
      className="flex cursor-pointer items-start gap-3 border border-[var(--admin-border)] bg-[var(--admin-bg)] px-3 py-3 transition hover:border-[var(--admin-accent)]"
      style={{ borderRadius: "var(--radius-sm)" }}
    >
      <input
        type="checkbox"
        name={name}
        checked={checked}
        onChange={onChange}
        className="mt-0.5 h-4 w-4 accent-[var(--admin-accent)]"
      />
      <span>
        <span className="block text-sm font-medium text-[var(--admin-text)]">{label}</span>
        {hint ? (
          <span className="mt-0.5 block text-[11px] text-[var(--admin-text-muted)]">{hint}</span>
        ) : null}
      </span>
    </label>
  );
}

export function AdminAlert({ type = "info", children }) {
  const styles =
    type === "error"
      ? "border-[color-mix(in_srgb,var(--admin-danger)_35%,transparent)] bg-[color-mix(in_srgb,var(--admin-danger)_8%,white)] text-[var(--admin-danger)]"
      : type === "success"
        ? "border-[color-mix(in_srgb,var(--admin-success)_35%,transparent)] bg-[color-mix(in_srgb,var(--admin-success)_8%,white)] text-[var(--admin-success)]"
        : "border-[var(--admin-border)] bg-[var(--admin-bg)] text-[var(--admin-text)]";
  return (
    <div className={`border px-3 py-2.5 text-sm ${styles}`} style={{ borderRadius: "var(--radius-sm)" }}>
      {children}
    </div>
  );
}

export function AdminBadge({ status }) {
  const cls = ["PUBLISHED", "ACTIVE"].includes(status)
    ? "admin-badge admin-badge--published"
    : ["ARCHIVED", "REJECTED", "REMOVED", "SUSPENDED"].includes(status)
      ? "admin-badge admin-badge--archived"
      : "admin-badge admin-badge--draft";
  const labels = {
    DRAFT: "Borrador",
    PUBLISHED: "Publicado",
    ARCHIVED: "Archivado",
    PENDING: "En revisión",
    REJECTED: "Rechazada",
    REMOVED: "Dada de baja",
    ACTIVE: "Activa",
    SUSPENDED: "Suspendida",
  };
  return <span className={cls}>{labels[status] || status}</span>;
}

export function AdminPanel({ title, children, footer }) {
  return (
    <div
      className="border border-[var(--admin-border)] bg-[var(--admin-surface)]"
      style={{ borderRadius: "var(--radius-lg)", boxShadow: "var(--shadow-card)" }}
    >
      {title ? (
        <div className="border-b border-[var(--admin-border)] px-5 py-3">
          <h2 className="text-base font-semibold text-[var(--admin-text)]">{title}</h2>
        </div>
      ) : null}
      <div className="px-5 py-2">{children}</div>
      {footer ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--admin-border)] px-5 py-4">
          {footer}
        </div>
      ) : null}
    </div>
  );
}

/* La columna de botones queda fija a la derecha en pantallas chicas (ver admin.css) */
const esAcciones = (col) => col.key === "actions" || col.key === "acciones";

export function AdminTable({ columns, rows, empty, emptyAction }) {
  if (!rows.length) {
    return (
      <div
        className="border border-dashed border-[var(--admin-border)] bg-[var(--admin-surface)] px-6 py-14 text-center"
        style={{ borderRadius: "var(--radius-lg)" }}
      >
        <p className="text-sm text-[var(--admin-text-muted)]">
          {empty || "No hay registros todavía."}
        </p>
        {emptyAction ? <div className="mt-4 flex justify-center">{emptyAction}</div> : null}
      </div>
    );
  }

  return (
    <div className="admin-table-wrap">
      <div className="overflow-x-auto">
        <table className="admin-table">
          <thead>
            <tr>
              {columns.map((col) => (
                <th key={col.key} className={esAcciones(col) ? "admin-table__acciones" : undefined}>
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                {columns.map((col) => (
                  <td key={col.key} className={esAcciones(col) ? "admin-table__acciones" : undefined}>
                    {col.render ? col.render(row) : row[col.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminSearch({ value, onChange, placeholder = "Buscar…" }) {
  return (
    <div className="admin-search">
      <span className="admin-search-icon" aria-hidden>
        ⌕
      </span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="admin-input admin-search-input"
        aria-label={placeholder}
      />
    </div>
  );
}

export function AdminToolbar({ search, children }) {
  return (
    <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 flex-1 sm:max-w-md">{search}</div>
      {children ? <div className="flex flex-wrap gap-2">{children}</div> : null}
    </div>
  );
}

export function AdminIconButton({ label, onClick, children, danger = false }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={`admin-btn admin-btn--icon admin-btn--ghost ${danger ? "text-[var(--admin-danger)]" : ""}`}
    >
      {children}
    </button>
  );
}
