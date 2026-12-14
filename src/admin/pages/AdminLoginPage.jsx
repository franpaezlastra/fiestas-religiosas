import { Navigate, useLocation } from "react-router-dom";

/**
 * /admin/login quedó unificado con el ingreso de todos (/ingresar): según el rol de la cuenta
 * se abre el panel de administración o la comunidad. Se mantiene la ruta para no romper links viejos.
 */
export function AdminLoginPage() {
  const location = useLocation();
  const from = location.state?.from || { pathname: "/admin" };
  return <Navigate to="/ingresar" replace state={{ ...location.state, from }} />;
}
