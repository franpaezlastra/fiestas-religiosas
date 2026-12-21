import { useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useParams, useSearchParams } from "react-router-dom";
import { fetchNovedad, fetchNovedades } from "../../redux/slices/novedadesSlice";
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
  Galeria,
  IC,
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
import { TIPOS_NOVEDAD, formatFechaNovedad, lugarNovedad, ordenarNovedades } from "../../utils/novedades";

const RUTA = "/novedades";

const TIPOS_PLURAL = {
  PRESENTATION: "Presentaciones",
  EXHIBITION: "Muestras",
  PRESS: "Prensa",
  OTHER: "Otras novedades",
};

function Tarjeta({ n }) {
  return (
    <TarjetaBlog
      to={`${RUTA}/${n.slug}`}
      cover={n.cover}
      etiqueta={TIPOS_NOVEDAD[n.type]}
      title={n.title}
      summary={n.summary}
      fecha={formatFechaNovedad(n)}
      lugar={lugarNovedad(n)}
      extras={[
        n.images.length ? { icono: IC.foto, texto: plural(n.images.length, "foto", "fotos") } : null,
        n.externalUrl ? { icono: n.type === "PRESS" ? IC.diario : IC.link, texto: n.type === "PRESS" ? "Nota completa" : "Más información" } : null,
      ]}
    />
  );
}

/* ---------- /novedades ---------- */

export function PaginaNovedades() {
  useMetaPagina({
    title: "Novedades del libro",
    description: "Presentaciones, muestras y notas de prensa de Peregrinos. 80 fiestas populares argentinas.",
  });
  const dispatch = useDispatch();
  const { publicItems, status, error } = useSelector((s) => s.novedades);
  const [params, setParams] = useSearchParams();
  const tipo = params.get("tipo") || "";
  const anio = params.get("anio") || "";

  useEffect(() => {
    dispatch(fetchNovedades());
  }, [dispatch]);

  const todas = useMemo(() => ordenarNovedades(publicItems), [publicItems]);
  const tiposPresentes = useMemo(
    () => Object.keys(TIPOS_NOVEDAD).filter((k) => todas.some((n) => n.type === k)),
    [todas],
  );
  const anios = useMemo(() => [...new Set(todas.map((n) => n.date.slice(0, 4)))], [todas]);
  const filtradas = todas.filter((n) => (!tipo || n.type === tipo) && (!anio || n.date.startsWith(anio)));
  const [destacada, ...resto] = filtradas;
  const cargando = status === "idle" || (status === "loading" && !publicItems.length);

  function setFiltro(clave, valor) {
    const next = new URLSearchParams(params);
    if (valor) next.set(clave, valor);
    else next.delete(clave);
    setParams(next, { replace: true });
  }

  return (
    <section>
      <Portadilla id="novedades" titulo="Novedades del libro" />
      <div className="bg-papel px-4 py-12 md:py-20">
        <div className="mx-auto max-w-6xl">
        <p className="mb-10 max-w-2xl font-light leading-relaxed">
          Presentaciones, muestras y notas de prensa de <em>Peregrinos. 80 fiestas populares argentinas</em>.
        </p>
        {status === "failed" ? (
          <MensajeTienda
            tono="error"
            titulo="No pudimos cargar las novedades"
            texto={error}
            accion={<Boton onClick={() => dispatch(fetchNovedades())}>Reintentar</Boton>}
          />
        ) : cargando ? (
          <SkeletonsBlog />
        ) : todas.length === 0 ? (
          <MensajeTienda titulo="Todavía no hay novedades" texto="Pronto vamos a compartir presentaciones, muestras y notas sobre el libro." />
        ) : (
          <>
            {tiposPresentes.length > 1 || anios.length > 1 ? (
              <PanelFiltros>
                <FilaFiltro
                  titulo="Mostrar"
                  etiqueta="Filtrar por tipo"
                  extra={
                    anios.length > 1 ? (
                      <label className="flex items-center gap-2 text-sm md:ml-auto">
                        Año
                        <select
                          value={anio}
                          onChange={(e) => setFiltro("anio", e.target.value)}
                          className="border border-azul-logo/25 bg-blanco px-3 py-1.5"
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
                      {TIPOS_PLURAL[k] || TIPOS_NOVEDAD[k]}
                    </Chip>
                  ))}
                </FilaFiltro>
              </PanelFiltros>
            ) : null}

            {!destacada ? (
              <SinResultados
                texto="No hay novedades de este tipo todavía."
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
                  etiquetas={[tipo ? null : "Lo último", TIPOS_NOVEDAD[destacada.type]]}
                  title={destacada.title}
                  summary={destacada.summary}
                  fecha={formatFechaNovedad(destacada)}
                  lugar={lugarNovedad(destacada)}
                />
                {resto.length ? (
                  <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {resto.map((n) => (
                      <li key={n.id}>
                        <Tarjeta n={n} />
                      </li>
                    ))}
                  </ul>
                ) : null}
              </>
            )}
          </>
        )}
        </div>
      </div>
    </section>
  );
}

/* ---------- /novedades/:slug ---------- */

export function PaginaNovedad() {
  const { slug } = useParams();
  const dispatch = useDispatch();
  const entry = useSelector((s) => s.novedades.bySlug[slug]);
  const todas = useSelector((s) => s.novedades.publicItems);
  const n = entry?.item;
  const [lightbox, setLightbox] = useState(null);

  useMetaPagina({ title: n?.title || "Novedad", description: n?.summary, image: n?.cover?.url });

  useEffect(() => {
    dispatch(fetchNovedad(slug));
    dispatch(fetchNovedades());
  }, [dispatch, slug]);

  const otras = useMemo(
    () => (n ? ordenarNovedades(todas.filter((x) => x.id !== n.id)).slice(0, 3) : []),
    [todas, n],
  );

  if (!n && (!entry || entry.status === "loading")) return <SkeletonDetalle />;

  if (!n) {
    const noExiste = entry?.error?.code === "NOT_FOUND";
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <MensajeTienda
          tono={noExiste ? "info" : "error"}
          titulo={noExiste ? "Esta novedad no está disponible" : "No pudimos cargar la novedad"}
          texto={noExiste ? null : entry?.error?.message}
          accion={<Boton to={RUTA}>Ver todas las novedades</Boton>}
        />
      </div>
    );
  }

  const lugar = lugarNovedad(n);
  const portadaIndice = Math.max(0, n.images.findIndex((i) => i.id === n.coverImageId));
  const esPrensa = n.type === "PRESS";

  const lateral = (
    <>
      <TarjetaLateral titulo="La novedad">
        <Ficha
          datos={[
            { icono: IC.tipo, label: "Qué", valor: TIPOS_NOVEDAD[n.type] },
            { icono: IC.fecha, label: "Cuándo", valor: formatFechaNovedad(n) },
            { icono: IC.lugar, label: "Dónde", valor: lugar },
          ]}
        />
      </TarjetaLateral>

      {n.externalUrl ? (
        <TarjetaLateral titulo={esPrensa ? "La nota" : "Más información"}>
          <ListaEnlaces
            links={[
              {
                url: n.externalUrl,
                label: esPrensa ? "Leer la nota completa" : "Ver la página del evento",
                icono: esPrensa ? IC.diario : IC.link,
              },
            ]}
          />
        </TarjetaLateral>
      ) : null}

      <Compartir titulo={n.title} />
    </>
  );

  return (
    <article className="pb-16">
      <PortadaDetalle
        volverA={RUTA}
        volverTexto="Novedades del libro"
        cover={n.cover}
        etiquetas={[TIPOS_NOVEDAD[n.type]]}
        title={n.title}
        fecha={formatFechaNovedad(n)}
        lugar={lugar}
        onVerFoto={() => setLightbox(portadaIndice)}
      />

      <CuerpoDetalle lateral={lateral}>
        {n.summary ? <Bajada>{n.summary}</Bajada> : null}
        {n.body ? <TextoPlano texto={n.body} className="mt-6 text-lg leading-relaxed" /> : null}
        {n.images.length ? <Galeria imagenes={n.images} onAbrir={setLightbox} /> : null}
      </CuerpoDetalle>

      {otras.length ? (
        <MasPublicaciones titulo="Más novedades" verTodasA={RUTA}>
          {otras.map((x) => (
            <li key={x.id}>
              <Tarjeta n={x} />
            </li>
          ))}
        </MasPublicaciones>
      ) : null}

      <LightboxComunidad imagenes={n.images} indice={lightbox} onClose={() => setLightbox(null)} titulo={n.title} />
    </article>
  );
}
