import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { fetchMe } from "../../redux/slices/authSlice";

/**
 * Protege /admin/*. La sesión del panel es la de /auth/me (login de admin).
 * Las cuentas de la Comunidad son siempre USER y /users/auth/me no trae `role`
 * (backend-preview d08cc28), así que no abren el panel y no hace falta pedirlas acá.
 * Sin sesión, manda a /ingresar y guarda de dónde venía. Si ya se sabe que hay una cuenta
 * de la comunidad abierta, /ingresar explica que no tiene permiso.
 * El permiso real lo controla el backend en cada ruta /admin (requireRole("ADMIN")).
 */
export function RequireAuth() {
  const dispatch = useDispatch();
  const { admin, checked, vencida } = useSelector((state) => state.auth);
  const user = useSelector((state) => state.userAuth.user);
  const location = useLocation();

  useEffect(() => {
    if (!checked) dispatch(fetchMe());
  }, [checked, dispatch]);

  if (!admin && !checked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-papel text-azul-petroleo">
        Comprobando sesión…
      </div>
    );
  }

  if (!admin) {
    return (
      <Navigate
        to="/ingresar"
        replace
        state={{ from: { pathname: location.pathname, search: location.search }, sinPermiso: Boolean(user), sesionVencida: vencida }}
      />
    );
  }

  return <Outlet />;
}
