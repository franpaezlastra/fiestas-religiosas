import { useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { LineaTiempo } from "../../components/timeline/LineaTiempo";
import { Portadilla } from "../../components/ui/Portadilla";
import { SectionLoader } from "../../components/ui/SectionLoader";
import { HITOS_LEON_XIV } from "../../data/leonXIV";
import { fetchPublicTimelines } from "../../redux/slices/timelinesSlice";
import { selectTimelineHitos } from "../../utils/timelinesAdapter";
import { isPublicLoading, preloadUrls } from "../../utils/preload";

/** Código de la línea de tiempo que se carga desde el admin. */
export const CODIGO_LEON_XIV = "LEON_XIV";

export function SeccionLeonXIV() {
  const dispatch = useDispatch();
  const [fotosListas, setFotosListas] = useState(false);
  const publicItems = useSelector((s) => s.timelines.publicItems);
  const status = useSelector((s) => s.timelines.status);
  const hitosApi = useMemo(
    () => selectTimelineHitos(publicItems, CODIGO_LEON_XIV),
    [publicItems],
  );
  const hitos = hitosApi.length ? hitosApi : HITOS_LEON_XIV;
  const loading = isPublicLoading(status) || !fotosListas;

  useEffect(() => {
    dispatch(fetchPublicTimelines());
  }, [dispatch]);

  useEffect(() => {
    let cancelled = false;
    setFotosListas(false);
    preloadUrls(hitos.map((h) => h.foto).filter(Boolean)).then(() => {
      if (!cancelled) setFotosListas(true);
    });
    return () => {
      cancelled = true;
    };
  }, [hitos]);

  return (
    <section>
      <Portadilla id="leon-xiv" titulo="León XIV" kicker="Pope Leo XIV" />

      <div className="mx-auto max-w-6xl px-4 py-12 md:py-20">
        <p className="max-w-3xl font-light leading-relaxed">
          Robert Francis Prevost, agustino, misionero en el Perú y obispo de Chiclayo, fue elegido
          sucesor de Francisco el 8 de mayo de 2025. Eligió el nombre de León XIV.
        </p>
      </div>

      {loading ? (
        <div className="mx-auto max-w-5xl px-4 pb-16">
          <SectionLoader texto="Cargando línea de tiempo…" hint="Preparando los hitos de León XIV." />
        </div>
      ) : (
        <div className="bg-papel">
          <div className="mx-auto max-w-5xl px-4 py-12 md:py-20">
            <h3 className="titulo-seccion text-[1.75rem] md:text-[2rem]">
              De Chicago a la sede de Pedro
            </h3>
            <div className="mt-8">
              <LineaTiempo id="linea-leon" variante="papado" hitos={hitos} />
            </div>

            <blockquote className="mx-auto mt-16 max-w-2xl text-center md:mt-20">
              <p className="font-display text-[1.65rem] leading-snug text-azul-petroleo md:text-[2.15rem] md:leading-tight">
                «La paz esté con todos ustedes.»
              </p>
              <footer className="mt-8 text-sm font-light text-texto md:text-base">
                — León XIV, primer saludo desde el balcón de San Pedro, 8 de mayo de 2025
              </footer>
            </blockquote>
          </div>
        </div>
      )}
    </section>
  );
}
