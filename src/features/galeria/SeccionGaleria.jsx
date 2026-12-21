import { useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useSearchParams } from "react-router-dom";
import { GaleriaModal } from "../../components/gallery/GaleriaModal";
import { ProtectedImage } from "../../components/gallery/ProtectedImage";
import { Portadilla } from "../../components/ui/Portadilla";
import { SectionLoader } from "../../components/ui/SectionLoader";
import { BloqueComunidadFiesta } from "../../components/comunidad/BloqueComunidadFiesta";
import { fetchPublicCelebrations, selectFiestasUi } from "../../redux/slices/celebrationsSlice";
import { celebrationsService } from "../../services";
import {
  celebrationImageUrls,
  fiestaNumero,
} from "../../utils/celebrationsAdapter";
import {
  coincideFiltro,
  filtrosActivos,
  MESES,
  MES_NOMBRE,
  mesesDe,
  provinciasDe,
} from "../../utils/fiestaFiltros";
import { fotoPortada, tieneFotosApi } from "../../utils/galeria";
import { isPublicLoading, preloadUrls } from "../../utils/preload";

function useFiestas() {
  const dispatch = useDispatch();
  const FIESTAS = useSelector(selectFiestasUi);
  const status = useSelector((s) => s.celebrations.status);

  useEffect(() => {
    dispatch(fetchPublicCelebrations());
  }, [dispatch]);

  return { FIESTAS, status };
}

/** Homenaje al papa: vive en /francisco, no en la galería de fiestas. */
function esHomenajePapa(f) {
  if (!f) return false;
  if (f.capitulo === "homenaje") return true;
  return /fallecimiento\s+papa\s+francisco/i.test(String(f.nombre || ""));
}

function leerFiltros(params) {
  return {
    q: params.get("q") || "",
    provincia: params.get("provincia") || "todas",
    mes: params.get("mes") || "todos",
  };
}

function labelProvincia(r) {
  if (r === "todas") return "Todas";
  if (r === "Argentina") return "Todo el país";
  return r;
}

function paramsIguales(a, b) {
  return a.toString() === b.toString();
}

export function SeccionGaleria() {
  const { FIESTAS, status } = useFiestas();
  const [searchParams, setSearchParams] = useSearchParams();
  const inicial = leerFiltros(searchParams);

  const [provincia, setProvincia] = useState(inicial.provincia);
  const [mes, setMes] = useState(inicial.mes);
  const [q, setQ] = useState(inicial.q);
  const [activaId, setActivaId] = useState(null);
  const [fotosAlbum, setFotosAlbum] = useState([]);
  const [cargandoAlbum, setCargandoAlbum] = useState(false);
  const [albumListo, setAlbumListo] = useState(false);
  const [errorAlbum, setErrorAlbum] = useState(null);
  const [lightbox, setLightbox] = useState(null);
  const [rotas, setRotas] = useState(() => new Set());
  const [indiceListo, setIndiceListo] = useState(false);
  /** Evita borrar ?fiesta= en el refresh antes de resolver el deep-link */
  const deepLinkListo = useRef(false);
  /** El usuario pidió el índice: no reabrir el álbum con el ?fiesta= que todavía está en la URL */
  const cerrarAlbum = useRef(false);

  // Solo fiestas con portada real del API (sin homenaje al papa ni huecos vacíos)
  const conMedia = useMemo(
    () =>
      FIESTAS.filter(
        (f) => !esHomenajePapa(f) && tieneFotosApi(f) && Boolean(fotoPortada(f)),
      ),
    [FIESTAS],
  );

  const PROVINCIAS = useMemo(() => provinciasDe(conMedia), [conMedia]);
  const MESES_OPTS = useMemo(() => {
    const disponibles = mesesDe(conMedia);
    return disponibles.length > 1 ? disponibles : MESES;
  }, [conMedia]);

  /* Las que cumplen los filtros (con o sin portada rota) y las que se muestran. La precarga
     depende de `candidatas`, no de `rotas`: si dependiera de `rotas`, cada portada rota volvía a
     precargar todas las demás y a montar la grilla (con ~90 rotas, miles de pedidos). */
  const candidatas = useMemo(
    () => conMedia.filter((f) => coincideFiltro(f, { provincia, mes, q })),
    [conMedia, provincia, mes, q],
  );
  const filtradas = useMemo(() => candidatas.filter((f) => !rotas.has(f.id)), [candidatas, rotas]);
  const rotasRef = useRef(rotas);
  useEffect(() => {
    rotasRef.current = rotas;
  }, [rotas]);

  const hayFiltros = filtrosActivos({ provincia, mes, q });
  const activa = useMemo(
    () => FIESTAS.find((f) => f.id === activaId) || null,
    [FIESTAS, activaId],
  );

  const cargandoFiestas = isPublicLoading(status);

  // Índice: no mostrar la grilla hasta que bajen TODAS las portadas
  useEffect(() => {
    if (activaId) return undefined;
    if (cargandoFiestas) {
      setIndiceListo(false);
      return undefined;
    }
    const pendientes = candidatas.filter((f) => !rotasRef.current.has(f.id));
    if (pendientes.length === 0) {
      setIndiceListo(true);
      return undefined;
    }

    let cancelled = false;
    setIndiceListo(false);
    const urls = pendientes.map((f) => fotoPortada(f));
    preloadUrls(urls).then((fallidas) => {
      if (cancelled) return;
      if (fallidas?.length) {
        const malas = new Set(fallidas);
        setRotas((prev) => {
          const next = new Set(prev);
          pendientes.forEach((f) => {
            if (malas.has(fotoPortada(f))) next.add(f.id);
          });
          return next;
        });
      }
      setIndiceListo(true);
    });

    return () => {
      cancelled = true;
    };
  }, [candidatas, activaId, cargandoFiestas]);

  // Restaurar álbum desde ?fiesta= (después del API; el mock local no tiene fotos)
  useEffect(() => {
    const param = searchParams.get("fiesta");
    if (cerrarAlbum.current) {
      if (!param) cerrarAlbum.current = false;
      return;
    }
    if (!param) {
      deepLinkListo.current = true;
      return;
    }
    if (activaId) {
      deepLinkListo.current = true;
      return;
    }
    if (cargandoFiestas) return;

    const match = FIESTAS.find(
      (f) =>
        String(f.id) === param ||
        String(fiestaNumero(f)) === param ||
        f.apiId === param,
    );
    if (match && !esHomenajePapa(match) && tieneFotosApi(match)) {
      setActivaId(match.id);
    }
    deepLinkListo.current = true;
  }, [FIESTAS, searchParams, cargandoFiestas, activaId]);

  // Escribir filtros + ?fiesta= en la URL (sin pisar el deep-link al refrescar)
  useEffect(() => {
    const next = new URLSearchParams();
    if (q.trim()) next.set("q", q.trim());
    if (provincia !== "todas") next.set("provincia", provincia);
    if (mes !== "todos") next.set("mes", mes);

    if (activaId) {
      const f = FIESTAS.find((x) => x.id === activaId);
      if (f) next.set("fiesta", String(fiestaNumero(f) || f.id));
    } else {
      const pending = searchParams.get("fiesta");
      // Conservar ?fiesta= hasta que el deep-link se resuelva (o falle tras el API)
      if (pending && !deepLinkListo.current) {
        next.set("fiesta", pending);
      }
    }

    if (!paramsIguales(next, searchParams)) {
      setSearchParams(next, { replace: true });
    }
  }, [q, provincia, mes, activaId, FIESTAS, searchParams, setSearchParams]);

  // Álbum: depende de activaId (estable) para no cancelar el fetch en loop
  useEffect(() => {
    if (!activaId) {
      setFotosAlbum([]);
      setCargandoAlbum(false);
      setAlbumListo(false);
      setErrorAlbum(null);
      return;
    }

    const fiesta = FIESTAS.find((f) => f.id === activaId);
    if (!fiesta) return;

    const celebrationId = fiesta.apiId || activaId;
    let cancelled = false;

    setCargandoAlbum(true);
    setAlbumListo(false);
    setErrorAlbum(null);
    setFotosAlbum([]);

    celebrationsService
      .publicImages(celebrationId)
      .then(async (rows) => {
        if (cancelled) return;
        const list = Array.isArray(rows) ? rows : [];
        const urls = celebrationImageUrls({ images: list }, { maxWidth: 1200 });
        setFotosAlbum(urls);
        setCargandoAlbum(false);
        if (urls.length === 0) {
          setAlbumListo(true);
          return;
        }
        await preloadUrls(urls);
        if (!cancelled) setAlbumListo(true);
      })
      .catch((err) => {
        if (cancelled) return;
        setFotosAlbum([]);
        setErrorAlbum(err?.message || "No se pudieron cargar las fotos");
        setCargandoAlbum(false);
        setAlbumListo(true);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activaId]);

  const mostrandoIndiceLoader =
    !activaId && (cargandoFiestas || (filtradas.length > 0 && !indiceListo));
  const mostrandoAlbumLoader =
    Boolean(activaId) && (cargandoAlbum || (fotosAlbum.length > 0 && !albumListo));
  /** Refresh con ?fiesta=N: no mostrar el índice mientras resolvemos el álbum */
  const abriendoDesdeUrl = Boolean(searchParams.get("fiesta")) && !activa;

  function elegirFiesta(f) {
    deepLinkListo.current = true;
    setActivaId(f.id);
    setLightbox(null);
  }

  function volverIndice() {
    cerrarAlbum.current = true;
    deepLinkListo.current = true;
    setActivaId(null);
    setLightbox(null);
    setFotosAlbum([]);
    setErrorAlbum(null);
    setCargandoAlbum(false);
    setAlbumListo(false);
  }

  function limpiarFiltros() {
    setQ("");
    setProvincia("todas");
    setMes("todos");
  }

  function marcarRota(id) {
    setRotas((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }

  const provinciaSelect = PROVINCIAS.includes(provincia) ? provincia : "todas";
  const mesSelect = MESES_OPTS.includes(mes) ? mes : "todos";

  return (
    <section>
      <Portadilla id="galeria" titulo="Galería" kicker="Photographs of the celebrations" />

      <div className="mx-auto max-w-6xl px-4 py-10 md:py-14">
        <p className="max-w-2xl font-light leading-relaxed">
          Preview de cada celebración. Elegí una fiesta para ver su galería completa. Filtrá por
          provincia o mes, o buscá por nombre. Las imágenes son de consulta: no se pueden descargar
          ni abrir en otra pestaña.
        </p>

        {abriendoDesdeUrl ? (
          <SectionLoader
            texto="Abriendo galería…"
            hint="Recuperando las fotos de esta fiesta."
          />
        ) : !activa ? (
          <>
            <div className="galeria-filtros sticky top-16 z-30 mt-8 border border-azul-logo/15 bg-blanco/95 px-3 py-3 shadow-sm backdrop-blur-sm md:px-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="text-sm">
                  Buscar
                  <input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    className="mt-1 w-full border border-azul-logo/40 bg-blanco px-3 py-2"
                    placeholder="Nombre, lugar, número…"
                  />
                </label>
                <label className="text-sm">
                  Provincia
                  <select
                    value={provinciaSelect}
                    onChange={(e) => setProvincia(e.target.value)}
                    className="mt-1 w-full border border-azul-logo/40 bg-blanco px-3 py-2"
                  >
                    {PROVINCIAS.map((r) => (
                      <option key={r} value={r}>
                        {labelProvincia(r)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm">
                  Mes
                  <select
                    value={mesSelect}
                    onChange={(e) => setMes(e.target.value)}
                    className="mt-1 w-full border border-azul-logo/40 bg-blanco px-3 py-2"
                  >
                    {MESES_OPTS.map((m) => (
                      <option key={m} value={m}>
                        {m === "todos" ? "Todos" : MES_NOMBRE[Number(m)] || m}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex items-end">
                  <button
                    type="button"
                    disabled={!hayFiltros}
                    onClick={limpiarFiltros}
                    className="w-full border border-azul-logo/40 px-3 py-2 text-sm text-azul-petroleo disabled:cursor-default disabled:opacity-40"
                  >
                    Limpiar filtros
                  </button>
                </div>
              </div>
              <p className="mt-3 text-sm text-azul-logo">
                {mostrandoIndiceLoader
                  ? "Cargando portadas…"
                  : `${filtradas.length} fiesta${filtradas.length === 1 ? "" : "s"}`}
                {!mostrandoIndiceLoader && hayFiltros ? " con estos filtros" : ""}
                {!mostrandoIndiceLoader && provincia !== "todas"
                  ? ` · ${labelProvincia(provincia)}`
                  : ""}
                {!mostrandoIndiceLoader && mes !== "todos"
                  ? ` · ${MES_NOMBRE[Number(mes)] || mes}`
                  : ""}
              </p>
            </div>

            {mostrandoIndiceLoader ? (
              <SectionLoader
                texto="Cargando galería…"
                hint="Esperamos a que bajen todas las portadas."
              />
            ) : (
              <>
                <ul className="galeria-indice mt-6">
                  {filtradas.map((f) => {
                    const portada = fotoPortada(f);
                    if (!portada) return null;
                    return (
                      <li key={f.id}>
                        <button
                          type="button"
                          className="galeria-indice-card group w-full text-left"
                          onClick={() => elegirFiesta(f)}
                        >
                          <span className="galeria-indice-thumb">
                            <ProtectedImage
                              src={portada}
                              alt=""
                              fit="natural"
                              eager
                              onError={() => marcarRota(f.id)}
                            />
                            <span className="galeria-indice-hover">
                              <span>Ver galería de {f.nombre}</span>
                            </span>
                          </span>
                          <span className="block px-1 pt-2.5">
                            <span className="font-display text-base text-azul-petroleo transition-colors group-hover:text-celeste-cielo">
                              <span className="mr-1.5 font-body text-xs tabular-nums opacity-70">
                                {String(fiestaNumero(f)).padStart(2, "0")}
                              </span>
                              {f.nombre}
                            </span>
                            <span className="mt-0.5 block text-xs font-light">
                              {f.lugar}
                              {f.provincia && f.lugar !== f.provincia ? `, ${f.provincia}` : ""}
                              {f.fecha ? ` · ${f.fecha}` : ""}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>

                {filtradas.length === 0 ? (
                  <p className="mt-10 text-sm">
                    {hayFiltros
                      ? "No hay fiestas con fotos para estos filtros."
                      : "Las fotos de las fiestas no están disponibles en este momento. Probá de nuevo en un rato."}{" "}
                    {hayFiltros ? (
                      <button
                        type="button"
                        className="text-celeste-cielo underline"
                        onClick={limpiarFiltros}
                      >
                        Limpiar
                      </button>
                    ) : null}
                  </p>
                ) : null}
              </>
            )}
          </>
        ) : (
          <div className="mt-8">
            <button
              type="button"
              className="text-sm font-medium uppercase tracking-wide text-celeste-cielo"
              onClick={volverIndice}
            >
              ← Todas las fiestas
            </button>

            <header className="mt-4 border-b border-azul-logo/20 pb-4">
              <h3 className="font-display text-2xl text-azul-petroleo md:text-3xl">
                <span className="mr-2 font-body text-base tabular-nums opacity-70">
                  {String(fiestaNumero(activa)).padStart(2, "0")}
                </span>
                {activa.nombre}
              </h3>
              <p className="mt-1 text-sm font-light">
                {activa.lugar}
                {activa.provincia && activa.lugar !== activa.provincia
                  ? `, ${activa.provincia}`
                  : ""}
                {activa.fecha ? ` · ${activa.fecha}` : ""}
                {!mostrandoAlbumLoader && !errorAlbum && fotosAlbum.length > 0
                  ? ` · ${fotosAlbum.length} foto${fotosAlbum.length === 1 ? "" : "s"}`
                  : null}
              </p>
            </header>

            {mostrandoAlbumLoader ? (
              <SectionLoader
                texto="Cargando fotos…"
                hint="Un momento, estamos trayendo la galería."
              />
            ) : null}

            {errorAlbum ? (
              <p className="mt-4 text-sm text-naranja-libro">{errorAlbum}</p>
            ) : null}

            {!mostrandoAlbumLoader && !errorAlbum && fotosAlbum.length > 0 ? (
              <ul className="galeria-album mt-4">
                {fotosAlbum.map((url, i) => (
                  <li key={`${url}-${i}`}>
                    <button
                      type="button"
                      className="galeria-album-thumb"
                      onClick={() => setLightbox(i)}
                      aria-label={`Ver foto ${i + 1}`}
                    >
                      <ProtectedImage src={url} alt="" fit="natural" eager />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}

            {!mostrandoAlbumLoader && !errorAlbum && fotosAlbum.length === 0 ? (
              <p className="mt-4 text-sm">Esta celebración aún no tiene fotos reales en la galería.</p>
            ) : null}

            <BloqueComunidadFiesta slug={activa.slug} nombre={activa.nombre} />
          </div>
        )}
      </div>

      <GaleriaModal
        abierta={lightbox != null}
        titulo={activa ? `${fiestaNumero(activa)}. ${activa.nombre}` : ""}
        fotos={fotosAlbum}
        indiceInicial={lightbox ?? 0}
        onCerrar={() => setLightbox(null)}
      />
    </section>
  );
}
