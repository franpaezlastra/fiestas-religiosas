import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { fetchMe, setAdminDesdeUsuario } from "../../redux/slices/authSlice";
import { fetchUserMe } from "../../redux/slices/userAuthSlice";

/**
 * Protege /admin/*. Se entra de dos formas:
 * - la sesión del panel de siempre (/auth/me);
 * - una cuenta con role "ADMIN" del ingreso único (/ingresar).
 * Sin ninguna, manda a /ingresar y guarda de dónde venía.
 * El permiso real lo tiene que controlar el backend en cada ruta /admin (requireRole("ADMIN")).
 */
export function RequireAuth() {
  const dispatch = useDispatch();
  const { admin, checked, vencida } = useSelector((state) => state.auth);
  const { user, checked: userChecked } = useSelector((state) => state.userAuth);
  const location = useLocation();
  const usuarioAdmin = user?.role === "ADMIN" ? user : null;

  useEffect(() => {
    if (!checked) dispatch(fetchMe());
    if (!userChecked) dispatch(fetchUserMe());
  }, [checked, userChecked, dispatch]);

  useEffect(() => {
    if (usuarioAdmin && !admin) dispatch(setAdminDesdeUsuario(usuarioAdmin));
  }, [usuarioAdmin, admin, dispatch]);

  if (!admin && !usuarioAdmin && (!checked || !userChecked)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-papel text-azul-petroleo">
        Comprobando sesión…
      </div>
    );
  }

  if (!admin && !usuarioAdmin) {
    const sinPermiso = Boolean(user);
    return (
      <Navigate
        to="/ingresar"
        replace
        state={{ from: { pathname: location.pathname, search: location.search }, sinPermiso, sesionVencida: vencida }}
      />
    );
  }

  return <Outlet />;
}
