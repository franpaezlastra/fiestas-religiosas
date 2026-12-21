import { useEffect, useMemo } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link } from "react-router-dom";
import { fetchNovedades } from "../../redux/slices/novedadesSlice";
import { IC, TarjetaBlog } from "../../components/blog/BlogUI";
import { plural } from "../../utils/comunidad";
import { TIPOS_NOVEDAD, formatFechaNovedad, lugarNovedad, ordenarNovedades } from "../../utils/novedades";

const RUTA = "/novedades";

/** Tarjeta de una novedad (la usan el listado, el detalle y el Inicio). */
export function TarjetaNovedad({ n }) {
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

/**
 * Franja del Inicio con las últimas novedades del libro. Si no hay ninguna (o no cargan),
 * no se muestra nada: el Inicio queda como estaba.
 */
export function NovedadesInicio() {
  const dispatch = useDispatch();
  const { publicItems, status } = useSelector((s) => s.novedades);

  useEffect(() => {
    dispatch(fetchNovedades());
  }, [dispatch]);

  const ultimas = useMemo(() => ordenarNovedades(publicItems).slice(0, 3), [publicItems]);
  if (status === "failed" || !ultimas.length) return null;

  return (
    <section className="mx-auto max-w-6xl px-4 py-16 md:py-24" aria-labelledby="inicio-novedades">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="inicio-novedades" className="titulo-seccion">
            Novedades del libro
          </h2>
          <p className="mt-3 max-w-2xl font-light">Presentaciones, muestras y notas de prensa de Peregrinos.</p>
        </div>
        <Link to={RUTA} className="text-sm text-azul-logo hover:text-celeste-cielo">
          Ver todas las novedades →
        </Link>
      </div>
      <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {ultimas.map((n) => (
          <li key={n.id}>
            <TarjetaNovedad n={n} />
          </li>
        ))}
      </ul>
    </section>
  );
}
