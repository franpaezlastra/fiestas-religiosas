import { useState } from "react";
import { Link } from "react-router-dom";
import { plural } from "../../utils/comunidad";

/*
 * Piezas visuales compartidas por las secciones tipo blog del sitio
 * (Novedades del libro y Conferencias y recorridos), para que se vean iguales.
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

export function Pastilla({ children, claro = false }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-3 py-1 font-display text-[0.7rem] font-semibold uppercase tracking-wider ${
        claro ? "bg-blanco/15 text-blanco ring-1 ring-blanco/30 backdrop-blur" : "bg-celeste-cielo/10 text-celeste-cielo"
      }`}
    >
      {children}
    </span>
  );
}

export function Chip({ activo, onClick, children }) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={onClick}
      className={`rounded-full border px-4 py-1.5 text-sm transition ${
        activo
          ? "border-azul-petroleo bg-azul-petroleo text-blanco"
          : "border-azul-logo/20 bg-blanco text-azul-petroleo hover:border-azul-petroleo"
      }`}
    >
      {children}
    </button>
  );
}

/* ---------- Listado ---------- */

/** Panel de filtros: una fila por grupo (título a la izquierda, botones a la derecha). */
export function PanelFiltros({ children }) {
  return (
    <div className="mb-8 flex flex-col gap-4 rounded-2xl border border-azul-logo/10 bg-blanco p-4 shadow-sm md:p-5">
      {children}
    </div>
  );
}

export function FilaFiltro({ titulo, etiqueta, children, extra }) {
  return (
    <div className="flex flex-col gap-2 md:flex-row md:items-center md:gap-4">
      <h2 className="w-36 shrink-0 font-display text-sm text-azul-petroleo">{titulo}</h2>
      <div role="group" aria-label={etiqueta || titulo} className="flex flex-wrap gap-2">
        {children}
      </div>
      {extra}
    </div>
  );
}

function MetaLinea({ fecha, lugar, className = "" }) {
  return (
    <p className={`flex flex-wrap gap-x-5 gap-y-1 ${className}`}>
      <span className="inline-flex items-center gap-1.5">
        <Icono d={IC.fecha} />
        {fecha}
      </span>
      {lugar ? (
        <span className="inline-flex items-center gap-1.5">
          <Icono d={IC.lugar} />
          {lugar}
        </span>
      ) : null}
    </p>
  );
}

/** La publicación principal del listado: foto de fondo a todo el ancho con el texto encima. */
export function TarjetaDestacada({ to, cover, etiquetas = [], title, summary, fecha, lugar }) {
  return (
    <article className="group relative overflow-hidden rounded-2xl bg-azul-petroleo shadow-lg shadow-azul-petroleo/10">
      <Link to={to} className="block">
        <div className="relative aspect-[4/5] sm:aspect-[16/9] lg:aspect-[21/9]">
          {cover ? (
            <img
              src={cover.url}
              alt=""
              className="absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-[1.03]"
            />
          ) : null}
          <div className="absolute inset-0 bg-gradient-to-t from-azul-petroleo via-azul-petroleo/55 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 flex flex-col gap-3 p-6 md:p-10">
            <div className="flex flex-wrap items-center gap-2">
              {etiquetas.filter(Boolean).map((e) => (
                <Pastilla key={e} claro>
                  {e}
                </Pastilla>
              ))}
            </div>
            <h2 className="max-w-3xl font-display text-2xl leading-tight text-blanco md:text-4xl">{title}</h2>
            {summary ? <p className="line-clamp-2 max-w-2xl text-blanco/85 md:text-lg">{summary}</p> : null}
            <MetaLinea fecha={fecha} lugar={lugar} className="text-sm text-blanco/80" />
          </div>
        </div>
      </Link>
    </article>
  );
}

/** Tarjeta de la grilla. `extras` = [{ icono, texto }] para el pie (fotos, video, links…). */
export function TarjetaBlog({ to, cover, etiqueta, title, summary, fecha, lugar, extras = [] }) {
  const pie = extras.filter((e) => e && e.texto);
  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-azul-logo/10 bg-blanco shadow-sm transition hover:-translate-y-1 hover:shadow-xl hover:shadow-azul-petroleo/10">
      <Link to={to} className="flex h-full flex-col focus-visible:outline-offset-[-2px]">
        <div className="relative aspect-[4/3] overflow-hidden bg-papel">
          {cover ? (
            <img
              src={cover.url}
              alt=""
              loading="lazy"
              className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-azul-logo/30">
              <Icono d={IC.foto} className="h-12 w-12" />
            </div>
          )}
          {etiqueta ? (
            <span className="absolute left-3 top-3 inline-flex rounded-full bg-blanco/95 px-3 py-1 font-display text-[0.7rem] font-semibold uppercase tracking-wider text-azul-petroleo shadow-sm">
              {etiqueta}
            </span>
          ) : null}
        </div>
        <div className="flex flex-1 flex-col gap-2 p-5">
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-celeste-cielo">
            <Icono d={IC.fecha} className="h-3.5 w-3.5" />
            {fecha}
          </p>
          <h3 className="font-display text-lg leading-snug text-azul-petroleo transition group-hover:text-celeste-cielo">
            {title}
          </h3>
          {lugar ? (
            <p className="inline-flex items-start gap-1.5 text-sm">
              <Icono d={IC.lugar} className="mt-0.5 h-3.5 w-3.5" />
              {lugar}
            </p>
          ) : null}
          {summary ? <p className="line-clamp-3 text-sm leading-relaxed">{summary}</p> : null}
          {pie.length ? (
            <p className="mt-auto flex flex-wrap gap-x-4 gap-y-1 border-t border-azul-logo/10 pt-3 text-xs text-azul-logo">
              {pie.map((e) => (
                <span key={e.texto} className="inline-flex items-center gap-1">
                  <Icono d={e.icono} className="h-3.5 w-3.5" />
                  {e.texto}
                </span>
              ))}
            </p>
          ) : null}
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
      <div className="tienda-skeleton h-24 w-full rounded-2xl" />
      <div className="tienda-skeleton aspect-[21/9] w-full rounded-2xl" />
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="tienda-skeleton aspect-[4/5] rounded-2xl" />
        ))}
      </div>
    </div>
  );
}

/** Lo que se muestra cuando los filtros no dejan nada. */
export function SinResultados({ texto, accion }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-papel p-6">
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
      <div className="tienda-skeleton h-[60vh] min-h-80 w-full" />
      <div className="mx-auto mt-10 max-w-6xl px-4">
        <div className="tienda-skeleton h-8 w-2/3 rounded-xl" />
        <div className="tienda-skeleton mt-4 h-40 w-full rounded-xl" />
      </div>
    </div>
  );
}

/** Portada del detalle: la foto de fondo con el título encima. */
export function PortadaDetalle({ volverA, volverTexto, cover, etiquetas = [], title, fecha, lugar, onVerFoto }) {
  return (
    <header className="relative isolate overflow-hidden bg-azul-petroleo">
      {cover ? <img src={cover.url} alt="" className="absolute inset-0 -z-10 h-full w-full object-cover" /> : null}
      <div className="absolute inset-0 -z-10 bg-gradient-to-t from-azul-petroleo via-azul-petroleo/70 to-azul-petroleo/20" />
      <div className="mx-auto flex min-h-[22rem] max-w-6xl flex-col justify-end px-4 pt-10 pb-10 md:min-h-[30rem] md:pb-14">
        <nav aria-label="Migas de pan" className="mb-auto pb-8">
          <Link
            to={volverA}
            className="inline-flex items-center gap-1 rounded-full bg-blanco/10 px-3 py-1.5 text-sm text-blanco ring-1 ring-blanco/25 backdrop-blur transition hover:bg-blanco/20"
          >
            <Icono d={IC.volver} />
            {volverTexto}
          </Link>
        </nav>
        <div className="flex flex-wrap gap-2">
          {etiquetas.filter(Boolean).map((e) => (
            <Pastilla key={e} claro>
              {e}
            </Pastilla>
          ))}
        </div>
        <h1 className="mt-4 max-w-4xl font-display text-3xl leading-tight text-blanco md:text-5xl">{title}</h1>
        <MetaLinea fecha={fecha} lugar={lugar} className="mt-4 gap-x-6 gap-y-2 text-blanco/85" />
        {cover && onVerFoto ? (
          <button
            type="button"
            onClick={onVerFoto}
            className="mt-6 inline-flex w-fit items-center gap-2 text-sm text-blanco/80 underline-offset-4 hover:text-blanco hover:underline"
          >
            <Icono d={IC.foto} />
            Ver foto completa
          </button>
        ) : null}
      </div>
    </header>
  );
}

/** Cuerpo del detalle: relato a la izquierda y barra lateral fija a la derecha. */
export function CuerpoDetalle({ children, lateral }) {
  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-4 pt-10 md:pt-14 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-14">
      <div className="min-w-0">{children}</div>
      <aside className="flex flex-col gap-6 lg:sticky lg:top-24 lg:self-start">{lateral}</aside>
    </div>
  );
}

export function Bajada({ children }) {
  return <p className="font-display text-xl leading-relaxed text-azul-petroleo md:text-2xl">{children}</p>;
}

export function FraseDestacada({ children }) {
  return (
    <figure className="relative my-10 rounded-2xl bg-papel px-6 pt-14 pb-8 md:px-10 md:pb-10">
      <span aria-hidden className="absolute top-3 left-6 font-display text-7xl leading-none text-celeste-cielo md:left-10">
        “
      </span>
      <blockquote className="relative font-display text-2xl leading-snug text-azul-petroleo md:text-3xl">{children}</blockquote>
    </figure>
  );
}

export function TarjetaLateral({ titulo, children, suave = false }) {
  return (
    <div className={suave ? "rounded-2xl bg-papel p-5" : "rounded-2xl border border-azul-logo/10 bg-blanco p-5 shadow-sm"}>
      {titulo ? <p className="mb-4 font-display text-sm text-azul-petroleo">{titulo}</p> : null}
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
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-celeste-cielo/10 text-celeste-cielo">
              <Icono d={d.icono} />
            </span>
            <div className="min-w-0">
              <dt className="text-[0.7rem] font-semibold uppercase tracking-wider text-azul-logo">{d.label}</dt>
              <dd className="text-azul-petroleo">{d.valor}</dd>
            </div>
          </div>
        ))}
    </dl>
  );
}

/** Lista de enlaces externos con ícono y flecha. */
export function ListaEnlaces({ links }) {
  return (
    <ul className="flex flex-col divide-y divide-azul-logo/10">
      {links.map((l) => (
        <li key={l.url}>
          <a
            href={l.url}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex items-center justify-between gap-3 py-2.5 text-sm font-medium text-azul-petroleo hover:text-celeste-cielo"
          >
            <span className="inline-flex items-center gap-2">
              <Icono d={l.icono || IC.link} className="h-4 w-4 text-celeste-cielo" />
              {l.label}
            </span>
            <Icono d={IC.flecha} className="h-4 w-4 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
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
    "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-azul-logo/20 bg-blanco px-2 py-2 text-sm font-medium text-azul-petroleo transition hover:border-azul-petroleo hover:bg-azul-petroleo hover:text-blanco";
  return (
    <TarjetaLateral titulo="Compartir" suave>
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
            className={`group relative overflow-hidden rounded-xl bg-papel ${celda(n, i)}`}
            aria-label={`Ampliar foto ${i + 1} de ${n}${img.alt ? `: ${img.alt}` : ""}`}
          >
            <img
              src={img.url}
              alt=""
              loading={i === 0 ? "eager" : "lazy"}
              className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
            />
            {i === visibles.length - 1 && resto > 0 ? (
              <span className="absolute inset-0 flex items-center justify-center bg-azul-petroleo/60 font-display text-2xl text-blanco">
                +{resto}
              </span>
            ) : null}
          </button>
        ))}
      </div>
      {credito ? <p className="mt-2 text-xs">Fotos: {credito}</p> : null}
    </section>
  );
}

/** Banda final con otras publicaciones. */
export function MasPublicaciones({ titulo, verTodasA, children }) {
  return (
    <section className="mt-20 bg-papel py-14">
      <div className="mx-auto max-w-6xl px-4">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <h2 className="titulo-seccion !text-3xl">{titulo}</h2>
          <Link to={verTodasA} className="text-sm font-medium text-celeste-cielo hover:text-azul-petroleo">
            Ver todas →
          </Link>
        </div>
        <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{children}</ul>
      </div>
    </section>
  );
}
