/**
 * Piezas chicas para las tablas del panel.
 *
 *   columna "Actualizado":  { key: "updatedAt", label: "Actualizado", render: (r) => <AdminActualizado fecha={r.updatedAt} /> }
 *   ver en el sitio:        <AdminVerEnSitio href="/galeria?fiesta=…" nombre="Fiesta de…" />
 */

const DIA = 24 * 60 * 60 * 1000;

/** "hace 5 minutos", "hoy", "ayer", "hace 3 días", "el 12 de marzo". */
export function haceCuanto(fecha, ahora = new Date()) {
  if (!fecha) return "";
  const d = new Date(fecha);
  if (Number.isNaN(d.getTime())) return "";
  const ms = ahora - d;
  if (ms < 60 * 1000) return "recién";
  if (ms < 60 * 60 * 1000) {
    const m = Math.floor(ms / 60000);
    return `hace ${m} ${m === 1 ? "minuto" : "minutos"}`;
  }
  const inicioHoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate()).getTime();
  if (d.getTime() >= inicioHoy) return "hoy";
  if (d.getTime() >= inicioHoy - DIA) return "ayer";
  const dias = Math.ceil((inicioHoy - d.getTime()) / DIA);
  if (dias < 7) return `hace ${dias} días`;
  const mismoAnio = d.getFullYear() === ahora.getFullYear();
  return `el ${d.toLocaleDateString("es-AR", { day: "numeric", month: "long", ...(mismoAnio ? {} : { year: "numeric" }) })}`;
}

export function AdminActualizado({ fecha }) {
  if (!fecha) return <span className="text-xs text-[var(--admin-text-muted)]">—</span>;
  const d = new Date(fecha);
  return (
    <time
      dateTime={d.toISOString()}
      title={d.toLocaleString("es-AR", { dateStyle: "long", timeStyle: "short" })}
      className="whitespace-nowrap text-xs text-[var(--admin-text-muted)]"
    >
      {haceCuanto(d)}
    </time>
  );
}

/** Ícono que abre la página pública en otra pestaña. Sin `href` no se muestra. */
export function AdminVerEnSitio({ href, nombre }) {
  if (!href) return null;
  const label = nombre ? `Ver «${nombre}» en el sitio` : "Ver en el sitio";
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      title={label}
      aria-label={label}
      className="admin-btn admin-btn--icon admin-btn--ghost"
    >
      ↗
    </a>
  );
}
