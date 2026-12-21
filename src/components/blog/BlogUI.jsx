import { useState } from "react";
import { Link } from "react-router-dom";
import { plural } from "../../utils/comunidad";
import { Portadilla } from "../ui/Portadilla";

/*
 * Piezas visuales compartidas por Novedades del libro y Conferencias y recorridos.
 * Usan el mismo lenguaje que el resto del sitio: tarjetas blancas con borde fino y
 * `card-hover` sobre fondo papel (como "Recorrer el sitio", la Tienda y la Comunidad),
 * fotos con `foto-libro` y epígrafe abajo, rótulos chicos en celeste, texto liviano,
 * filtros `filtro-chip` y la cita como la del Inicio.
 */

/* ---------- Íconos (trazo, heredan el color del texto) ---------- */

export function Icono({ d, className = "h-4 w-4" }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
      aria-hidden
    >
      {d}
    </svg>
  );
}

export const IC = {
  fecha: (
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="2" />
      <path d="M3.5 9.5h17M8 3v4M16 3v4" />
    </>
  ),
  lugar: (
    <>
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" />
      <circle cx="12" cy="10" r="2.3" />
    </>
  ),
  org: (
    <>
      <path d="M4 20V9l8-5 8 5v11" />
      <path d="M9 20v-6h6v6" />
    </>
  ),
  gente: (
    <>
      <circle cx="9" cy="8.5" r="3" />
      <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
      <path d="M15.5 6a3 3 0 0 1 0 5.6M17 19a5.5 5.5 0 0 0-2.2-4.4" />
    </>
  ),
  tipo: <path d="M4 7h16M4 12h16M4 17h10" />,
  foto: (
    <>
      <rect x="3" y="6" width="18" height="14" rx="2" />
      <circle cx="12" cy="13" r="3.5" />
      <path d="M8 6l1.5-2h5L16 6" />
    </>
  ),
  video: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m10 9 5 3-5 3Z" />
    </>
  ),
  link: (
    <>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </>
  ),
  flecha: <path d="M7 17 17 7M9 7h8v8" />,
  copiar: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </>
  ),
  ok: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  volver: <path d="M15 18 9 12l6-6" />,
  fiesta: (
    <>
      <path d="M12 3v3M5.6 5.6l2.1 2.1M3 12h3M18.4 5.6l-2.1 2.1M21 12h-3" />
      <path d="M7 21h10l-1.5-9h-7Z" />
    </>
  ),
  diario: (
    <>
      <path d="M4 5h13v14H6a2 2 0 0 1-2-2Z" />
      <path d="M17 9h3v8a2 2 0 0 1-2 2M8 9h5M8 13h5" />
    </>
  ),
};

/** Rótulo chico en mayúsculas, como los de las tarjetas del Inicio ("Recorrer el sitio"). */
export function Pastilla({ children }) {
  return <span className="text-xs uppercase tracking-wide text-celeste-cielo">{children}</span>;
}

function Rotulos({ etiquetas, className = "" }) {
  const lista = etiquetas.filter(Boolean);
  if (!lista.length) return null;
  return (
    <p className={`text-xs uppercase tracking-wide text-celeste-cielo ${className}`}>{lista.join(" · ")}</p>
  );
}

/** Botón de filtro: el mismo `filtro-chip` de la Comunidad. */
export function Chip({ activo, onClick, children }) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={onClick}
      className={`filtro-chip text-sm text-azul-petroleo ${activo ? "is-on" : ""}`}
    >
      {children}
    </button>
  );
}

/* ---------- Listado ---------- */

/** Caja de filtros, como la de la Galería. */
export function PanelFiltros({ children }) {
  return <div className="mb-10 flex flex-col gap-4 border border-azul-logo/15 bg-blanco p-4 md:p-5">{children}</div>;
}

export function FilaFiltro({ titulo, etiqueta, children, extra }) {
  return (
    <div className="flex flex-col gap-2 md:flex-row md:items-center md:gap-4">
      <h2 className="w-28 shrink-0 text-xs uppercase tracking-wide text-azul-logo">{titulo}</h2>
      <div role="group" aria-label={etiqueta || titulo} className="flex flex-wrap gap-2">
        {children}
      </div>
      {extra}
    </div>
  );
}

function MetaLinea({ fecha, lugar, className = "" }) {
  return (
    <p className={`flex flex-wrap gap-x-5 gap-y-1 font-light ${className}`}>
      <span className="inline-flex items-center gap-1.5">
        <Icono d={IC.fecha} className="h-3.5 w-3.5 text-celeste-cielo" />
        {fecha}
      </span>
      {lugar ? (
        <span className="inline-flex items-center gap-1.5">
          <Icono d={IC.lugar} className="h-3.5 w-3.5 text-celeste-cielo" />
          {lugar}
        </span>
      ) : null}
    </p>
  );
}

function FotoTarjeta({ cover, className = "aspect-[4/3]", eager = false }) {
  return (
    <div className={`foto-libro ${className}`}>
      {cover ? (
        <img src={cover.url} alt="" loading={eager ? "eager" : "lazy"} />
      ) : (
        <div className="flex h-full items-center justify-center text-azul-logo/30">
          <Icono d={IC.foto} className="h-10 w-10" />
        </div>
      )}
    </div>
  );
}

/** La publicación principal del listado: la misma tarjeta, pero con la foto al lado del texto. */
export function TarjetaDestacada({ to, cover, etiquetas = [], title, summary, fecha, lugar }) {
  return (
    <article className="card-hover border border-azul-logo/15 bg-blanco">
      <Link to={to} className="grid focus-visible:outline-offset-[-2px] md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <FotoTarjeta cover={cover} className="aspect-[4/3] md:aspect-auto md:min-h-[22rem]" eager />
        <div className="flex min-w-0 flex-col justify-center gap-3 p-6 [overflow-wrap:anywhere] md:p-10">
          <Rotulos etiquetas={etiquetas} />
          <h2 className="subtitulo-seccion !text-[1.75rem] md:!text-[2.1rem]">{title}</h2>
          {summary ? <p className="line-clamp-4 font-light leading-relaxed">{summary}</p> : null}
          <MetaLinea fecha={fecha} lugar={lugar} className="text-sm text-azul-logo" />
          <span className="mt-2 text-sm text-azul-logo">Leer más →</span>
        </div>
      </Link>
    </article>
  );
}

/** Tarjeta de la grilla (igual a las de la Tienda y la Comunidad). `extras` = [{ icono, texto }]. */
export function TarjetaBlog({ to, cover, etiqueta, title, summary, fecha, lugar, extras = [] }) {
  const pie = extras.filter((e) => e && e.texto);
  return (
    <article className="reveal-scroll card-hover flex h-full flex-col border border-azul-logo/15 bg-blanco">
      <Link to={to} className="flex h-full flex-col focus-visible:outline-offset-[-2px]">
        <FotoTarjeta cover={cover} />
        <div className="flex min-w-0 flex-1 flex-col gap-2 p-4 [overflow-wrap:anywhere]">
          <Rotulos etiquetas={[etiqueta, fecha]} />
          <h3 className="font-display text-lg leading-snug text-azul-petroleo">{title}</h3>
          {lugar ? (
            <p className="inline-flex items-start gap-1.5 text-sm font-light">
              <Icono d={IC.lugar} className="mt-0.5 h-3.5 w-3.5 text-celeste-cielo" />
              {lugar}
            </p>
          ) : null}
          {summary ? <p className="line-clamp-3 text-sm leading-snug font-light">{summary}</p> : null}
          <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-azul-logo/10 pt-3 text-xs text-azul-logo">
            <span className="flex flex-wrap gap-x-4 gap-y-1">
              {pie.map((e) => (
                <span key={e.texto} className="inline-flex items-center gap-1">
                  <Icono d={e.icono} className="h-3.5 w-3.5" />
                  {e.texto}
                </span>
              ))}
            </span>
            <span className="text-sm">Leer más →</span>
          </div>
        </div>
      </Link>
    </article>
  );
}

export function SkeletonsBlog() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <span className="sr-only" role="status">
        Cargando…
      </span>
      <div className="tienda-skeleton aspect-[21/9] w-full" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="tienda-skeleton aspect-[4/5]" />
        ))}
      </div>
    </div>
  );
}

/** Lo que se muestra cuando los filtros no dejan nada. */
export function SinResultados({ texto, accion }) {
  return (
    <div className="flex flex-wrap items-center gap-3 border border-azul-logo/15 bg-blanco p-6 font-light">
      <p>{texto}</p>
      {accion}
    </div>
  );
}

/* ---------- Detalle ---------- */

export function SkeletonDetalle() {
  return (
    <div aria-busy="true">
      <span className="sr-only" role="status">
        Cargando…
      </span>
      <div className="bg-portadilla h-40 w-full" />
      <div className="mx-auto mt-10 max-w-4xl px-4">
        <div className="tienda-skeleton h-8 w-2/3" />
        <div className="tienda-skeleton mt-6 aspect-[16/9] w-full" />
      </div>
    </div>
  );
}

/**
 * Encabezado del detalle: la Portadilla de la sección, el título y la foto con su epígrafe,
 * como las fotos de Santos o Tres argentinos.
 */
export function PortadaDetalle({ volverA, volverTexto, cover, etiquetas = [], title, fecha, lugar, onVerFoto }) {
  return (
    <header>
      <Portadilla titulo={volverTexto} />
      <div className="mx-auto max-w-6xl px-4 pt-8 md:pt-12">
        <nav aria-label="Migas de pan" className="mb-8 text-sm font-light">
          <Link to={volverA} className="inline-flex items-center gap-1 text-azul-logo hover:text-celeste-cielo">
            <Icono d={IC.volver} />
            Volver a {volverTexto}
          </Link>
        </nav>
        <Rotulos etiquetas={etiquetas} />
        <h1 className="titulo-seccion mt-3 max-w-4xl [overflow-wrap:anywhere]">{title}</h1>
        <MetaLinea fecha={fecha} lugar={lugar} className="mt-4 gap-x-6 gap-y-2 text-azul-logo" />
        {cover ? (
          <figure className="mt-10">
            {onVerFoto ? (
              <button
                type="button"
                onClick={onVerFoto}
                className="foto-libro block max-h-[70vh] w-full cursor-zoom-in"
                aria-label="Ver la foto completa"
              >
                <img src={cover.url} alt="" className="max-h-[70vh]" />
              </button>
            ) : (
              <div className="foto-libro max-h-[70vh]">
                <img src={cover.url} alt="" className="max-h-[70vh]" />
              </div>
            )}
            {cover.alt && cover.alt !== title ? <figcaption className="mt-3 text-sm">{cover.alt}</figcaption> : null}
          </figure>
        ) : null}
      </div>
    </header>
  );
}

/** Cuerpo del detalle: relato a la izquierda y ficha a la derecha. */
export function CuerpoDetalle({ children, lateral }) {
  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-4 pt-10 md:pt-14 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-14">
      <div className="min-w-0 font-light leading-relaxed [overflow-wrap:anywhere]">{children}</div>
      <aside className="flex flex-col gap-6 lg:sticky lg:top-24 lg:self-start">{lateral}</aside>
    </div>
  );
}

export function Bajada({ children }) {
  return <p className="font-display text-xl leading-snug text-azul-petroleo md:text-2xl">{children}</p>;
}

/** Cita destacada, igual que la del Inicio. */
export function FraseDestacada({ children }) {
  return (
    <figure className="my-10 bg-[color-mix(in_srgb,var(--color-celeste-cielo)_6%,white)] px-6 py-10 text-center md:px-10">
      <blockquote className="font-display text-[1.5rem] leading-snug text-azul-petroleo md:text-[1.9rem]">«{children}»</blockquote>
    </figure>
  );
}

/** Recuadro de la columna lateral, en papel como las fichas de Francisco. */
export function TarjetaLateral({ titulo, children }) {
  return (
    <div className="border border-azul-logo/15 bg-papel p-5">
      {titulo ? <p className="mb-4 text-xs uppercase tracking-wide text-celeste-cielo">{titulo}</p> : null}
      {children}
    </div>
  );
}

export function Ficha({ datos }) {
  return (
    <dl className="flex flex-col gap-4 text-sm">
      {datos
        .filter((d) => d && d.valor)
        .map((d) => (
          <div key={d.label} className="flex gap-3">
            <Icono d={d.icono} className="mt-0.5 h-4 w-4 text-celeste-cielo" />
            <div className="min-w-0">
              <dt className="text-xs uppercase tracking-wide text-azul-logo">{d.label}</dt>
              <dd className="font-light text-azul-petroleo">{d.valor}</dd>
            </div>
          </div>
        ))}
    </dl>
  );
}

/** Lista de enlaces externos con ícono y flecha. */
export function ListaEnlaces({ links }) {
  return (
    <ul className="flex flex-col divide-y divide-azul-logo/15">
      {links.map((l) => (
        <li key={l.url}>
          <a
            href={l.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between gap-3 py-2.5 text-sm text-azul-petroleo hover:text-celeste-cielo"
          >
            <span className="inline-flex items-center gap-2">
              <Icono d={l.icono || IC.link} className="h-4 w-4 text-celeste-cielo" />
              {l.label}
            </span>
            <span aria-hidden>→</span>
            <span className="sr-only"> (se abre en otra pestaña)</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

export function Compartir({ titulo }) {
  const [copiado, setCopiado] = useState(false);
  const url = typeof window !== "undefined" ? window.location.href : "";
  const texto = `${titulo} — Fiestas Religiosas`;

  async function copiar() {
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2500);
    } catch {
      /* el navegador no deja copiar: no pasa nada */
    }
  }

  const boton =
    "inline-flex items-center justify-center gap-1.5 whitespace-nowrap border border-azul-logo/25 bg-blanco px-2 py-2 text-sm text-azul-petroleo transition hover:border-celeste-cielo hover:text-celeste-cielo";
  return (
    <TarjetaLateral titulo="Compartir">
      <div className="grid grid-cols-3 gap-2 lg:grid-cols-1 xl:grid-cols-3">
        <a className={boton} href={`https://wa.me/?text=${encodeURIComponent(`${texto} ${url}`)}`} target="_blank" rel="noopener noreferrer">
          WhatsApp<span className="sr-only"> (se abre en otra pestaña)</span>
        </a>
        <a className={boton} href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer">
          Facebook<span className="sr-only"> (se abre en otra pestaña)</span>
        </a>
        <button type="button" className={boton} onClick={copiar}>
          <Icono d={copiado ? IC.ok : IC.copiar} />
          {copiado ? "¡Copiado!" : "Copiar"}
        </button>
      </div>
      <span className="sr-only" role="status">
        {copiado ? "Link copiado" : ""}
      </span>
    </TarjetaLateral>
  );
}

/* Mosaico según cuántas fotos hay, para que nunca quede un hueco. */
const GRILLA = {
  1: "",
  2: "grid-cols-2",
  3: "grid-cols-2 sm:grid-cols-3 sm:grid-rows-2",
  4: "grid-cols-2 sm:grid-cols-4 sm:grid-rows-2",
};

function celda(n, i) {
  if (n === 1) return "aspect-[16/10]";
  if (n === 2) return "aspect-[4/3]";
  if (i === 0) return "col-span-2 aspect-[4/3] sm:row-span-2 sm:aspect-auto";
  /* Con 4 fotos, la segunda ocupa dos columnas: [0 0 1 1] / [0 0 2 3]. */
  if (n === 4 && i === 1) return "col-span-2 aspect-[2/1]";
  return "aspect-square";
}

export function Galeria({ imagenes, credito, onAbrir }) {
  const n = imagenes.length;
  const visibles = imagenes.slice(0, 5);
  const resto = n - visibles.length;
  return (
    <section aria-label="Fotos" className="mt-12">
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="subtitulo-seccion">Fotos</h2>
        <span className="text-sm">{plural(n, "foto", "fotos")}</span>
      </div>
      <div className={`grid gap-2 ${GRILLA[Math.min(n, 4)]}`}>
        {visibles.map((img, i) => (
          <button
            key={img.id}
            type="button"
            onClick={() => onAbrir(i)}
            className={`foto-libro group cursor-zoom-in ${celda(n, i)}`}
            aria-label={`Ampliar foto ${i + 1} de ${n}${img.alt ? `: ${img.alt}` : ""}`}
          >
            <img
              src={img.url}
              alt=""
              loading={i === 0 ? "eager" : "lazy"}
              className="transition duration-300 group-hover:opacity-90"
            />
            {i === visibles.length - 1 && resto > 0 ? (
              <span className="absolute inset-0 z-[1] flex items-center justify-center bg-azul-petroleo/70 font-display text-2xl text-blanco">
                +{resto}
              </span>
            ) : null}
          </button>
        ))}
      </div>
      {credito ? <p className="mt-3 text-sm">Fotos: {credito}</p> : null}
    </section>
  );
}

/** Banda final con otras publicaciones, en papel como "Recorrer el sitio". */
export function MasPublicaciones({ titulo, verTodasA, children }) {
  return (
    <section className="mt-20 bg-papel px-4 py-16 md:py-20">
      <div className="mx-auto max-w-6xl">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
          <h2 className="titulo-seccion">{titulo}</h2>
          <Link to={verTodasA} className="text-sm text-azul-logo hover:text-celeste-cielo">
            Ver todas →
          </Link>
        </div>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</ul>
      </div>
    </section>
  );
}
