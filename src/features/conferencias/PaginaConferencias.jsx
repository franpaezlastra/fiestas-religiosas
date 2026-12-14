import { useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { fetchConferencia, fetchConferencias } from "../../redux/slices/conferenciasSlice";
import { Portadilla } from "../../components/ui/Portadilla";
import { Boton } from "../../components/ui/Boton";
import { MensajeTienda } from "../../components/tienda/TiendaUI";
import { TextoPlano } from "../../components/comunidad/ComunidadUI";
import { LightboxComunidad } from "../../components/comunidad/Interaccion";
import {
  Bajada,
  Chip,
  Compartir,
  CuerpoDetalle,
  FilaFiltro,
  Ficha,
  FraseDestacada,
  Galeria,
  IC,
  Icono,
  ListaEnlaces,
  MasPublicaciones,
  PanelFiltros,
  PortadaDetalle,
  SinResultados,
  SkeletonDetalle,
  SkeletonsBlog,
  TarjetaBlog,
  TarjetaDestacada,
  TarjetaLateral,
} from "../../components/blog/BlogUI";
import { useMetaPagina } from "../../hooks/useMetaPagina";
import { plural } from "../../utils/comunidad";
import {
  TIPOS_CONFERENCIA,
  TIPOS_CONFERENCIA_PLURAL,
  formatFechaConferencia,
  lugarConferencia,
  ordenarConferencias,
  youtubeId,
} from "../../utils/conferencias";

const RUTA = "/conferencias";
const numeroFmt = new Intl.NumberFormat("es-AR");

/* ---------- Piezas ---------- */

function Tarjeta({ c }) {
  return (
    <TarjetaBlog
      to={`${RUTA}/${c.slug}`}
      cover={c.cover}
      etiqueta={TIPOS_CONFERENCIA[c.type]}
      title={c.title}
      summary={c.summary}
      fecha={formatFechaConferencia(c)}
      lugar={lugarConferencia(c)}
      extras={[
        c.images.length ? { icono: IC.foto, texto: plural(c.images.length, "foto", "fotos") } : null,
        c.videoUrl ? { icono: IC.video, texto: "Video" } : null,
        c.links.length ? { icono: IC.link, texto: plural(c.links.length, "link", "links") } : null,
      ]}
    />
  );
}

function Cifras({ items }) {
  const provincias = new Set(items.map((c) => c.province?.slug).filter(Boolean)).size;
  const ciudades = new Set(items.map((c) => c.city?.toLowerCase()).filter(Boolean)).size;
  const personas = items.reduce((acc, c) => acc + (c.audience || 0), 0);
  const datos = [
    [items.length, items.length === 1 ? "actividad" : "actividades", IC.tipo],
    [provincias, provincias === 1 ? "provincia" : "provincias", IC.lugar],
    [ciudades, ciudades === 1 ? "ciudad" : "ciudades", IC.org],
    ...(personas ? [[personas, "personas en las charlas", IC.gente]] : []),
  ];
  return (
    <dl className="mb-10 grid grid-cols-2 gap-3 md:grid-cols-4">
      {datos.map(([n, label, icono]) => (
        <div key={label} className="flex items-center gap-3 rounded-2xl bg-papel px-4 py-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-blanco text-celeste-cielo shadow-sm">
            <Icono d={icono} className="h-5 w-5" />
          </span>
          <div>
            <dt className="sr-only">{label}</dt>
            <dd>
              <span className="block font-display text-2xl leading-none text-azul-petroleo">{numeroFmt.format(n)}</span>
              <span className="text-xs">{label}</span>
            </dd>
          </div>
        </div>
      ))}
    </dl>
  );
}

/* ---------- /conferencias ---------- */

export function PaginaConferencias() {
  useMetaPagina({
    title: "Conferencias y recorridos",
    description:
      "Charlas, conferencias, visitas a fiestas, muestras y entrevistas de Federico Lanati por todo el país, con fotos.",
  });
  const dispatch = useDispatch();
  const { publicItems, status, error } = useSelector((s) => s.conferencias);
  const [params, setParams] = useSearchParams();
  const tipo = params.get("tipo") || "";
  const provincia = params.get("provincia") || "";
  const anio = params.get("anio") || "";

  useEffect(() => {
    dispatch(fetchConferencias());
  }, [dispatch]);

  const todas = useMemo(() => ordenarConferencias(publicItems), [publicItems]);
  const tiposPresentes = useMemo(
    () => Object.keys(TIPOS_CONFERENCIA).filter((k) => todas.some((c) => c.type === k)),
    [todas],
  );
  const provincias = useMemo(() => {
    const m = new Map();
    todas.forEach((c) => {
      if (!c.province) return;
      const prev = m.get(c.province.slug) || { ...c.province, n: 0 };
      m.set(c.province.slug, { ...prev, n: prev.n + 1 });
    });
    return [...m.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  }, [todas]);
  const anios = useMemo(() => [...new Set(todas.map((c) => c.date.slice(0, 4)))], [todas]);

  const filtradas = todas.filter(
    (c) =>
      (!tipo || c.type === tipo) &&
      (!provincia || c.province?.slug === provincia) &&
      (!anio || c.date.startsWith(anio)),
  );
  const hayFiltros = Boolean(tipo || provincia || anio);
  const destacada = (!hayFiltros && filtradas.find((c) => c.featured)) || filtradas[0];
  const resto = filtradas.filter((c) => c !== destacada);
  const cargando = status === "idle" || (status === "loading" && !publicItems.length);

  function setFiltro(clave, valor) {
    const next = new URLSearchParams(params);
    if (valor) next.set(clave, valor);
    else next.delete(clave);
    setParams(next, { replace: true });
  }

  return (
    <section>
      <Portadilla id="conferencias" titulo="Conferencias y recorridos" />
      <div className="mx-auto max-w-6xl px-4 py-10 md:py-14">
        <p className="mb-10 max-w-3xl text-lg leading-relaxed md:text-xl">
          Charlas, conferencias, visitas a las fiestas, muestras y entrevistas: lo que Federico Lanati va haciendo por el
          país después del libro, contado con fotos.
        </p>
        {status === "failed" ? (
          <MensajeTienda
            tono="error"
            titulo="No pudimos cargar las publicaciones"
            texto={error}
            accion={<Boton onClick={() => dispatch(fetchConferencias())}>Reintentar</Boton>}
          />
        ) : cargando ? (
          <SkeletonsBlog />
        ) : todas.length === 0 ? (
          <MensajeTienda titulo="Todavía no hay publicaciones" texto="Pronto vamos a compartir las charlas y los recorridos." />
        ) : (
          <>
            <Cifras items={todas} />

            <PanelFiltros>
              {provincias.length ? (
                <FilaFiltro titulo="Provincias recorridas" etiqueta="Filtrar por provincia">
                  {provincias.map((p) => (
                    <Chip
                      key={p.slug}
                      activo={provincia === p.slug}
                      onClick={() => setFiltro("provincia", provincia === p.slug ? "" : p.slug)}
                    >
                      {p.name} <span className="opacity-60">{p.n}</span>
                    </Chip>
                  ))}
                </FilaFiltro>
              ) : null}
              <FilaFiltro
                titulo="Qué hizo"
                etiqueta="Filtrar por tipo"
                extra={
                  anios.length > 1 ? (
                    <label className="flex items-center gap-2 text-sm md:ml-auto">
                      Año
                      <select
                        value={anio}
                        onChange={(e) => setFiltro("anio", e.target.value)}
                        className="rounded-full border border-azul-logo/20 bg-blanco px-3 py-1.5"
                      >
                        <option value="">Todos</option>
                        {anios.map((a) => (
                          <option key={a} value={a}>
                            {a}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : null
                }
              >
                <Chip activo={!tipo} onClick={() => setFiltro("tipo", "")}>
                  Todas
                </Chip>
                {tiposPresentes.map((k) => (
                  <Chip key={k} activo={tipo === k} onClick={() => setFiltro("tipo", k)}>
                    {TIPOS_CONFERENCIA_PLURAL[k]}
                  </Chip>
                ))}
              </FilaFiltro>
            </PanelFiltros>

            {!destacada ? (
              <SinResultados
                texto="No hay publicaciones con esos filtros."
                accion={
                  <Boton variante="secundario" tamano="sm" onClick={() => setParams({}, { replace: true })}>
                    Ver todas
                  </Boton>
                }
              />
            ) : (
              <>
                <TarjetaDestacada
                  to={`${RUTA}/${destacada.slug}`}
                  cover={destacada.cover}
                  etiquetas={[destacada.featured ? "Destacado" : null, TIPOS_CONFERENCIA[destacada.type]]}
                  title={destacada.title}
                  summary={destacada.summary}
                  fecha={formatFechaConferencia(destacada)}
                  lugar={lugarConferencia(destacada)}
                />
                {resto.length ? (
                  <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                    {resto.map((c) => (
                      <li key={c.id}>
                        <Tarjeta c={c} />
                      </li>
                    ))}
                  </ul>
                ) : null}
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}

/* ---------- /conferencias/:slug ---------- */

export function PaginaConferencia() {
  const { slug } = useParams();
  const dispatch = useDispatch();
  const entry = useSelector((s) => s.conferencias.bySlug[slug]);
  const todas = useSelector((s) => s.conferencias.publicItems);
  const c = entry?.item;
  const [lightbox, setLightbox] = useState(null);

  useMetaPagina({ title: c?.title || "Conferencias y recorridos", description: c?.summary, image: c?.cover?.url });

  useEffect(() => {
    dispatch(fetchConferencia(slug));
    dispatch(fetchConferencias());
  }, [dispatch, slug]);

  const relacionadas = useMemo(() => {
    if (!c) return [];
    const puntaje = (x) =>
      (x.province?.slug && x.province.slug === c.province?.slug ? 2 : 0) + (x.type === c.type ? 1 : 0);
    return ordenarConferencias(todas.filter((x) => x.id !== c.id))
      .sort((a, b) => puntaje(b) - puntaje(a))
      .slice(0, 3);
  }, [todas, c]);

  if (!c && (!entry || entry.status === "loading")) return <SkeletonDetalle />;

  if (!c) {
    const noExiste = entry?.error?.code === "NOT_FOUND";
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <MensajeTienda
          tono={noExiste ? "info" : "error"}
          titulo={noExiste ? "Esta publicación no está disponible" : "No pudimos cargar la publicación"}
          texto={noExiste ? null : entry?.error?.message}
          accion={<Boton to={RUTA}>Ver todas</Boton>}
        />
      </div>
    );
  }

  const video = youtubeId(c.videoUrl);
  const lugar = lugarConferencia(c);
  const portadaIndice = Math.max(0, c.images.findIndex((i) => i.id === c.coverImageId));

  const lateral = (
    <>
      <TarjetaLateral titulo="La actividad">
        <Ficha
          datos={[
            { icono: IC.tipo, label: "Qué", valor: TIPOS_CONFERENCIA[c.type] },
            { icono: IC.fecha, label: "Cuándo", valor: formatFechaConferencia(c) },
            { icono: IC.lugar, label: "Dónde", valor: lugar },
            { icono: IC.org, label: "Organizó", valor: c.organizer },
            { icono: IC.gente, label: "Asistentes", valor: c.audience ? `${numeroFmt.format(c.audience)} personas` : null },
          ]}
        />
      </TarjetaLateral>

      {c.fiestas.length ? (
        <TarjetaLateral titulo="Fiestas relacionadas">
          <ul className="flex flex-col gap-2">
            {c.fiestas.map((f) => (
              <li key={f.slug}>
                <Link
                  to={`/galeria?fiesta=${f.number}`}
                  className="group flex items-center gap-3 rounded-xl bg-papel px-3 py-2.5 text-sm transition hover:bg-celeste-cielo/10"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blanco text-naranja-libro">
                    <Icono d={IC.fiesta} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-azul-petroleo group-hover:text-celeste-cielo">{f.name}</span>
                    {f.province ? <span className="text-xs">{f.province}</span> : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </TarjetaLateral>
      ) : null}

      {c.links.length ? (
        <TarjetaLateral titulo="Material y enlaces">
          <ListaEnlaces links={c.links} />
        </TarjetaLateral>
      ) : null}

      <Compartir titulo={c.title} />
    </>
  );

  return (
    <article className="pb-16">
      <PortadaDetalle
        volverA={RUTA}
        volverTexto="Conferencias y recorridos"
        cover={c.cover}
        etiquetas={[TIPOS_CONFERENCIA[c.type]]}
        title={c.title}
        fecha={formatFechaConferencia(c)}
        lugar={lugar}
        onVerFoto={() => setLightbox(portadaIndice)}
      />

      <CuerpoDetalle lateral={lateral}>
        {c.summary ? <Bajada>{c.summary}</Bajada> : null}
        {c.quote ? <FraseDestacada>{c.quote}</FraseDestacada> : null}
        {c.body ? <TextoPlano texto={c.body} className="mt-6 text-lg leading-relaxed" /> : null}
        {c.images.length ? <Galeria imagenes={c.images} credito={c.photoCredit} onAbrir={setLightbox} /> : null}
        {video ? (
          <section aria-label="Video" className="mt-12">
            <h2 className="subtitulo-seccion mb-4">Video</h2>
            <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-azul-petroleo shadow-lg shadow-azul-petroleo/10">
              <iframe
                className="absolute inset-0 h-full w-full"
                src={`https://www.youtube-nocookie.com/embed/${video}`}
                title={`Video: ${c.title}`}
                loading="lazy"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          </section>
        ) : null}
      </CuerpoDetalle>

      {relacionadas.length ? (
        <MasPublicaciones titulo="Más recorridos" verTodasA={RUTA}>
          {relacionadas.map((x) => (
            <li key={x.id}>
              <Tarjeta c={x} />
            </li>
          ))}
        </MasPublicaciones>
      ) : null}

      <LightboxComunidad imagenes={c.images} indice={lightbox} onClose={() => setLightbox(null)} titulo={c.title} />
    </article>
  );
}
