# Backend falso para probar el panel admin

`backend-falso.mjs` imita al backend real del socio (`../backend-preview/`, clon de la rama `preview`; se puede cambiar con `BACKEND_REF`) para las
secciones de contenido del panel: fiestas, personas, cronologías, videos, libros, redes,
imágenes y provincias. Es **solo para pruebas locales**: todo queda en memoria y se pierde al cerrarlo.

- Valida con los **esquemas Zod reales**: al arrancar los copia a `.deps/schemas/` y los carga
  con `node --experimental-strip-types` (si no le pasás el flag, el script se relanza solo).
  Si falta zod, lo instala en `.deps/` (`.deps/` está en `.gitignore`).
- Mismos sobres (`{ data }`, `{ error: { code, message, details } }`), mismos códigos de estado
  y la misma forma de los objetos que devuelve el backend real. Las rutas que el real no tiene
  (por ejemplo `PUT .../reorder` o `GET /admin/books/:id`) responden `404 ROUTE_NOT_FOUND`, igual que el real.
- Datos iniciales: los toma de la API pública de preview, solo con GET públicos. Si no hay red,
  usa datos escritos a mano. Para forzar los datos a mano: `SEED=offline`.
- Login del panel: `admin@prueba.com` con **cualquier** contraseña (cookie `fiestas_admin_session`).
- Las imágenes subidas no se guardan: devuelven una URL de picsum.photos con la forma real de Media
  (límites reales: hasta 5 imágenes JPG/PNG/WebP y 4 MB en total).
- No incluye tienda, comunidad, novedades ni conferencias: para eso el front tiene sus propias simulaciones.

## 1. Levantar el backend falso

Desde `frontend/`:

```bash
node scripts/e2e/backend-falso.mjs            # puerto 8787
PORT=9000 node scripts/e2e/backend-falso.mjs  # otro puerto
```

Cada request queda en la consola en una línea (`MÉTODO ruta estado [código]`).

- `GET http://localhost:8787/__log`: las últimas 200 requests en JSON, con el body que mandó el front.
  Sirve para que los tests comprueben qué se envió.
- `DELETE /__log`: vacía el log.
- `POST http://localhost:8787/__reset`: vuelve a cargar los datos iniciales y vacía el log.
  Las sesiones abiertas siguen valiendo.

## 2. Levantar el front apuntando al backend falso

En otra terminal, desde `frontend/` (Git Bash):

```bash
API_PROXY_TARGET=http://localhost:8787 VITE_USE_MOCKS=true VITE_COMMUNITY_MOCKS=true VITE_NOVEDADES_MOCKS=true VITE_CONFERENCIAS_MOCKS=true npm run dev
```

En PowerShell:

```powershell
$env:API_PROXY_TARGET="http://localhost:8787"; $env:VITE_USE_MOCKS="true"; $env:VITE_COMMUNITY_MOCKS="true"; $env:VITE_NOVEDADES_MOCKS="true"; $env:VITE_CONFERENCIAS_MOCKS="true"; npm run dev
```

Las variables de la terminal funcionan: `vite.config.js` usa `loadEnv(mode, cwd, "")`, y en
Vite las variables del proceso le ganan a las de `.env.development.local`. No hace falta tocar ningún `.env`.

Las miniaturas de los datos iniciales pueden verse rotas. Usan los `storageKey` de preview, y el
front arma la URL de Cloudinary con su propia nube. Es esperable y no afecta las pruebas de datos.

## 3. Entrar al panel

**Importante:** la simulación de la comunidad ya no tiene una cuenta con rol ADMIN (el backend
real nunca la tiene: las cuentas de la comunidad son siempre USER). El panel se abre solo con la
sesión del login de admin (`/auth/login`), que acá da el backend falso. Por `/ingresar`, el ingreso
único prueba primero la comunidad y, si la cuenta no existe, el login de admin.

Para tener la sesión del backend falso, hacé antes el login del panel contra la API. Cualquiera de estas dos sirve:

- En la consola del navegador, con el front abierto:
  ```js
  await fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "admin@prueba.com", password: "x" }) })
  ```
  Después recargá `/admin`.
- En Playwright: `await context.request.post("http://localhost:5173/api/v1/auth/login", { data: { email: "admin@prueba.com", password: "x" } })`
  y después `page.goto("http://localhost:5173/admin")`.

Con esa cookie, `RequireAuth` encuentra la sesión por `/auth/me` y el panel carga los datos del backend falso.
