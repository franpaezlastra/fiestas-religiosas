import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { AdminAlert, AdminPageHeader, AdminStatCard } from "../components/AdminForm";
import { AdminButton } from "../components/AdminButton";
import { fetchOrderCounts } from "../../redux/slices/ordersSlice";
import { fetchCommunityStats } from "../../redux/slices/communityAdminSlice";
import { COMMUNITY_MOCKS, dashboardService } from "../../services";

const CARDS = [
  {
    to: "/admin/celebraciones",
    title: "Fiestas",
    text: "Cada fiesta con su fecha, su lugar en el mapa y sus fotos.",
    key: "celebrations",
  },
  {
    to: "/admin/personas",
    title: "Personas",
    text: "Santos, beatos y figuras destacadas.",
    key: "people",
  },
  {
    to: "/admin/cronologias",
    title: "Cronologías",
    text: "Las líneas de tiempo (Francisco y otras).",
    key: "timelines",
  },
  {
    to: "/admin/videos",
    title: "Videos",
    text: "Los videos de YouTube que se ven en el sitio.",
    key: "videos",
  },
  {
    to: "/admin/libros",
    title: "Libros",
    text: "El libro, su tapa y lo que aparece en él.",
    key: "books",
  },
  {
    to: "/admin/redes",
    title: "Redes",
    text: "Instagram, Facebook y YouTube.",
    key: "social",
  },
  {
    to: "/admin/media",
    title: "Imágenes",
    text: "Todas las fotos del sitio, para usar en fiestas, personas y libros.",
    key: "media",
  },
];

export function AdminHomePage() {
  const dispatch = useDispatch();
  /* Los totales vienen todos juntos de GET /admin/dashboard (antes se bajaban 7 listados para contarlos) */
  const [resumen, setResumen] = useState(null);
  const [resumenError, setResumenError] = useState(null);
  /* Con la comunidad simulada, sus números salen del simulador y no del servidor */
  const statsSimuladas = useSelector((s) => s.communityAdmin.stats);
  const orderCounts = useSelector((s) => s.orders.counts);

  useEffect(() => {
    let vigente = true;
    dashboardService
      .summary()
      .then((data) => vigente && setResumen(data))
      .catch((err) => vigente && setResumenError(err?.message || "el servidor no respondió"));
    if (COMMUNITY_MOCKS) dispatch(fetchCommunityStats());
    dispatch(fetchOrderCounts(["paid"]));
    return () => {
      vigente = false;
    };
  }, [dispatch]);

  const counts = {
    celebrations: resumen?.celebrations?.total,
    people: resumen?.people,
    timelines: resumen?.timelines,
    videos: resumen?.videos,
    books: resumen?.books,
    social: resumen?.socialLinks,
    media: resumen?.media,
  };

  const communityStats = COMMUNITY_MOCKS ? statsSimuladas : resumen?.community ?? null;
  const publishedFiestas = resumen?.celebrations?.published;
  const pendientes = communityStats?.pendingPosts ?? null;
  const paraPreparar = orderCounts?.paid ?? null;

  return (
    <div>
      <AdminPageHeader
        title="Inicio"
        subtitle="Lo que cargues y publiques acá se ve en el sitio."
      />

      {resumenError ? (
        <div className="mb-6">
          <AdminAlert type="error">
            No se pudo leer el resumen del sitio ({resumenError}). Los totales van a aparecer vacíos hasta
            que vuelva la conexión. Si estás en modo simulación, el contenido necesita el servidor real o el
            de prueba.
          </AdminAlert>
        </div>
      ) : null}

      <nav aria-label="Accesos directos" className="mb-8 flex flex-wrap gap-2">
        <AdminButton to="/admin/celebraciones?nueva=1">+ Cargar una fiesta</AdminButton>
        <AdminButton variante="secondary" to="/admin/comunidad">
          Moderar comunidad{pendientes != null ? ` (${pendientes} ${pendientes === 1 ? "pendiente" : "pendientes"})` : ""}
        </AdminButton>
        <AdminButton variante="secondary" to="/admin/pedidos?estado=paid">
          Pedidos para preparar{paraPreparar != null ? ` (${paraPreparar})` : ""}
        </AdminButton>
      </nav>

      <div className="mb-8 grid gap-3 sm:grid-cols-3">
        <AdminStatCard
          label="Fiestas"
          value={counts.celebrations ?? "—"}
          hint={publishedFiestas != null ? `${publishedFiestas} publicadas` : undefined}
        />
        <AdminStatCard label="Imágenes" value={counts.media ?? "—"} accent="naranja" />
        <AdminStatCard label="Personas" value={counts.people ?? "—"} accent="petroleo" />
      </div>

      {communityStats ? (
        <div className="mb-8 grid gap-3 sm:grid-cols-2">
          <Link to="/admin/comunidad" className="block transition hover:-translate-y-0.5">
            <AdminStatCard
              label="Comunidad: publicaciones en revisión"
              value={communityStats.pendingPosts}
              hint={communityStats.pendingPosts ? "Revisar ahora →" : "Al día"}
            />
          </Link>
          <Link to="/admin/comunidad?tab=denuncias" className="block transition hover:-translate-y-0.5">
            <AdminStatCard
              label="Comunidad: denuncias abiertas"
              value={communityStats.openReports}
              hint={communityStats.openReports ? "Ver denuncias →" : "Sin denuncias"}
            />
          </Link>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {CARDS.map((card) => (
          <Link
            key={card.to}
            to={card.to}
            className="group border border-azul-logo/15 bg-blanco p-5 shadow-[0_8px_24px_rgb(3_62_96/0.04)] transition hover:-translate-y-0.5 hover:border-celeste-cielo hover:shadow-[0_14px_28px_rgb(3_62_96/0.1)]"
          >
            <div className="flex items-start justify-between gap-3">
              <p className="font-display text-xl text-azul-petroleo group-hover:text-celeste-cielo">
                {card.title}
              </p>
              <span className="font-display text-2xl text-celeste-cielo/80">
                {counts[card.key] ?? "—"}
              </span>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-texto/80">{card.text}</p>
            <p className="mt-4 text-xs font-medium tracking-wide text-celeste-cielo uppercase">
              Abrir →
            </p>
          </Link>
        ))}
      </div>
    </div>
  );
}
