# Contexto para la revisión: Fiestas Religiosas / "Peregrinos"

Fecha: 2026-12-14. Rama del frontend: `fase-2` (último commit `3e4349a`).

Este documento describe el código tal como está. Donde algo no se pudo comprobar dice **NO DETERMINADO**. No incluye valores de secretos: solo nombres de variables.

**Qué hay en el zip:**
- `frontend/`: rama `fase-2` del frontend (lo que se revisa).
- `backend-fase2/`: **el backend de la fase 2**, copia de la rama `origin/preview` (commit `b81eb7f`) del socio. Es el que usa el sitio de prueba (`https://api-preview.fiestasreligiosas.com`). Las comparaciones de la sección 5.5 se hicieron contra este código. Se sacó `.env.example`.
- `backend/`: el repo del socio en la rama `main` (fase 1), con cambios suyos sin commitear. **No tiene** Comunidad, Tienda, Pedidos, Mercado Pago ni Novedades. Sirve solo como referencia de lo publicado.
- `guias-backend-fase2/`: guías que el socio escribió para conectar el frontend: Comunidad (PDF), Novedades del libro (PDF) y Tienda (`.md`, pasada a texto desde un mensaje; se perdió el formato). Swagger en vivo: `https://api-preview.fiestasreligiosas.com/docs`. Guía técnica del socio: `backend-fase2/docs/frontend-connection.md`.
- `docs/`: este documento y el resto de la documentación del frontend.

---

## 0. Cómo está organizado el trabajo: dos fases

El proyecto se hace en **dos fases**. La revisión es sobre la **fase 2**.

| | Fase 1: publicada | Fase 2: en preparación (lo que se revisa) |
|---|---|---|
| Rama del frontend | `main` (commit `60d7a26`), se publica sola en DonWeb con cada push | `fase-2` (commit `3e4349a`), **no publicada** |
| Backend | En producción (`api.fiestasreligiosas.com`) | `origin/preview`, en `api-preview.fiestasreligiosas.com` |
| Qué incluye | El sitio editorial: inicio, mapa y calendario, galería, Francisco, santos, escritores, autor, video, créditos. El panel de contenido: celebraciones, personas, cronologías, videos, libros, redes, media | Tienda con Mercado Pago, pedidos y stock; Comunidad (registro, publicaciones, me gusta, comentarios, denuncias, moderación); ingreso único con roles; Mi cuenta; Novedades del libro; Conferencias y recorridos; textos legales de compra y comunidad; envíos (todavía sin integración) |

Cambio entre las dos ramas: 96 archivos (+21.000 / −100 líneas). Casi todo es nuevo; la fase 1 casi no se tocó.

**Qué se espera de la revisión:**
- **Fase 2:** encontrar lo que falta o está mal **antes** de publicarla. Es la prioridad: sobre todo el panel de administración, la integración con el backend, la seguridad y los pagos.
- **Fase 1:** ya está en producción. Basta con señalar problemas graves (seguridad, roturas). Los cambios grandes quedan para después.

Cuando este documento dice "backend real" se refiere al backend de la fase 2 (`origin/preview`). La lista de endpoints que se le pidió al backend para la fase 2 está en `docs/FASE2_ENDPOINTS.md`.

---

## 1. Resumen

**Qué es.** El sitio del libro *Peregrinos. 80 fiestas populares argentinas* (autor Federico Lanati). Tiene cuatro partes:

- **Sitio editorial:** mapa y calendario de fiestas, galería, santos y beatos, Francisco, escritores, video, créditos.
- **Tienda:** venta del libro con Mercado Pago.
- **Comunidad:** los usuarios cuentan su experiencia en una fiesta, con fotos, "me gusta", comentarios y moderación.
- **Panel de administración:** carga de contenido, pedidos y moderación.

También hay secciones de "Novedades del libro" y "Conferencias y recorridos".

**Stack del frontend** (`frontend/package.json`):

| Pieza | Versión |
|---|---|
| React / React DOM | ^18.3.1 |
| Vite | ^8.2.2 (`@vitejs/plugin-react` ^6.1.1; el bundler es rolldown) |
| Router | react-router-dom ^6.30.6 (`BrowserRouter` + `<Routes>`, en `src/App.jsx`) |
| Estado | Redux Toolkit ^2.12.0 + react-redux ^9.3.0 (`src/redux/store.js`, 17 slices) |
| Estilos | Tailwind CSS ^4.3.3 (`@tailwindcss/vite`), tokens en `src/styles/index.css` (`@theme`) |
| UI | Sin librería de componentes: componentes propios |
| Mapa | maplibre-gl ^4.7.1 + react-map-gl ^7.1.9 |
| HTTP | `fetch` nativo envuelto en `src/services/apiClient.js` (sin axios) |
| Lint | ESLint 9 (`eslint.config.js`): `react-hooks`, `react-refresh` |
| Tests | No hay tests unitarios. Playwright ^1.63 está como devDependency y se usó para pruebas manuales; no hay specs en el repo |

**Build:** `npm run build` (`vite build`). Hay chunks manuales en `vite.config.js`: `maplibre` y `admin` (todo `src/admin/`). `rollup-plugin-visualizer` genera `dist/stats.html`.

**Deploy** (`frontend/DEPLOY-DONWEB.md`, `.github/workflows/deploy-donweb.yml`):

- En cada push a `main`, GitHub Actions buildea y sube `dist/` por FTP a DonWeb (`public_html`).
- `fiestasreligiosas.com` y `preview.fiestasreligiosas.com` comparten el mismo `dist/`. El front elige la API según el hostname (`resolveApiUrl()` en `apiClient.js`).
- Existen además un `Dockerfile` y un `nginx.conf` (SPA con `try_files … /index.html`). NO DETERMINADO si se usan en producción.

**Desarrollo:** `npm run dev` levanta Vite con un proxy `/api` hacia `API_PROXY_TARGET` (por defecto producción). El proxy reescribe cookies: les saca `Secure` y el dominio.

**Variables de entorno del frontend** (solo nombres):

| Variable | Para qué |
|---|---|
| `VITE_API_URL` | Base de la API (por defecto `/api/v1`, que pasa por el proxy en dev) |
| `VITE_API_URL_PREVIEW` | API cuando el host es `preview.fiestasreligiosas.com` |
| `VITE_CLOUDINARY_CLOUD_NAME`, `VITE_CLOUDINARY_CLOUD_NAME_PREVIEW` | Arman URLs de imágenes de Cloudinary (`utils/cloudinary.js`) |
| `VITE_USE_MOCKS` | `true` = tienda simulada en el navegador |
| `VITE_COMMUNITY_MOCKS` | `true` = Comunidad simulada (también cambia reglas de validación, ver §8) |
| `VITE_NOVEDADES_MOCKS`, `VITE_CONFERENCIAS_MOCKS` | Novedades / Conferencias simuladas |
| `VITE_NOVEDADES_BOOK_ID` | Libro de las novedades (si falta, usa el primero de `/public/books`) |
| `VITE_TURNSTILE_SITE_KEY` | Clave pública de Cloudflare Turnstile (captcha) |
| `VITE_COMMUNITY_TERMS_VERSION` | Versión de normas que se manda al registrarse (por defecto `v1`) |
| `API_PROXY_TARGET` (sin `VITE_`) | Destino del proxy de `npm run dev` |

**Modo simulación.** Cada módulo tiene un `*Mock.js` y un `*Api.js` con las mismas firmas, y `src/services/index.js` elige uno según el flag. Las simulaciones guardan datos en `localStorage` (`services/*/mockDb.js`). Los `*Api.js` del backend real exportan `capacidades`, que las pantallas leen para esconder lo que el backend todavía no tiene: `SHOP_CAPS`, `COMMUNITY_CAPS`, `NOVEDADES_CAPS`.

---

## 2. Árbol de `frontend/src`

```
src/
├── App.jsx                 Rutas (lazy por página) y layout
├── main.jsx                Entrada: Provider de Redux + App
├── admin/                  Panel de administración (chunk "admin")
│   ├── components/         Kit del panel: AdminForm (tabla, campos, paginación, badges), AdminModal,
│   │   │                   AdminConfirm, AdminToast, AdminButton, AdminSortableList, AdminLayout, RequireAuth
│   │   ├── community/      CommunityTabs.jsx: pestañas de moderación
│   │   └── shop/           ProductoForm, ProductoLibroForm, ConfiguracionTienda
│   ├── hooks/              useAdminPagination (paginación en memoria, 10 por página)
│   ├── pages/              Una página por sección del panel (14)
│   └── utils/              Helpers del panel
├── assets/                 Imágenes importadas desde el código
├── components/
│   ├── blog/               BlogUI.jsx: piezas compartidas de Novedades y Conferencias
│   ├── calendar/           Calendario de fiestas
│   ├── comunidad/          UI de Comunidad (tarjetas, formularios, comentarios, captcha, guardas de sesión)
│   ├── gallery/            Galería de fotos
│   ├── layout/             Header, Footer, Layout, ícono del carrito
│   ├── map/                MapaFiestas.jsx (MapLibre)
│   ├── tienda/             TiendaUI.jsx (campos, tarjetas de producto, estados de pedido)
│   ├── timeline/           Cronologías
│   └── ui/                 Boton, Logo, SoftImage, SectionLoader, etc.
├── data/                   Datos estáticos de respaldo (fiestas.json, bergoglio.js…)
├── features/               Páginas públicas por sección
│   ├── autor, escritores, francisco, galeria, home, libro, santos, pendientes
│   ├── checkout/           Checkout, resultado del pago, página de pedido, simulador de pago
│   ├── comunidad/          Feed, publicación, perfil, publicar
│   │   └── cuenta/         Ingreso único, registro, verificación, recuperar contraseña, mi cuenta
│   ├── conferencias/       Listado y detalle de conferencias
│   ├── legales/            Términos, cambios y devoluciones, arrepentimiento, privacidad, normas
│   └── tienda/             Catálogo, producto, carrito
├── hooks/                  useComunidad (opciones, debounce, listas), useMetaPagina (title/meta)
├── pages/                  Páginas sueltas (NO DETERMINADO si queda alguna en uso fuera de App.jsx)
├── redux/                  store.js, stale.js (cache de datos públicos) y slices/ (17)
├── services/               apiClient.js, index.js (servicios y selección mock/api)
│   ├── community/          communityApi.js (adaptador real), communityMock.js, mockDb.js
│   ├── conferencias/       conferenciasApi.js, conferenciasMock.js, mockDb.js
│   ├── novedades/          novedadesApi.js (adaptador real), novedadesMock.js, mockDb.js
│   └── shop/               shopApi.js (adaptador real), shopMock.js, mockDb.js
├── styles/                 index.css: tokens de Tailwind 4 y estilos globales
└── utils/                  Adaptadores de datos, cloudinary, comunidad, tienda, slugify, geo, etc.
```

---

## 3. Rutas (`src/App.jsx`)

Guardas:

- `RequireAuth` (`admin/components/RequireAuth.jsx`) protege `/admin/*`. Deja pasar si hay sesión de admin (`/auth/me`) o un usuario de Comunidad con `role === "ADMIN"`. Si no hay ninguna, redirige a `/ingresar` con `state.from`.
- `RequiereUsuario` (`components/comunidad/Cuenta.jsx`) pide sesión de Comunidad (`/users/auth/me`).

La protección es solo de interfaz: el control real tiene que estar en el backend. Ahí, `authenticate` exige un usuario con `role: "ADMIN"` y `status: "ACTIVE"`.

| Ruta | Página | Login | Rol | Protección |
|---|---|---|---|---|
| `/` | Inicio | No | — | — |
| `/mapa`, `/galeria`, `/francisco`, `/tres-argentinos`, `/escritores`, `/santos`, `/autor`, `/video`, `/creditos` | Secciones editoriales | No | — | — |
| `/el-libro` | Redirige a `/creditos` | No | — | — |
| `/novedades`, `/novedades/:slug` | PaginaNovedades / PaginaNovedad | No | — | — |
| `/conferencias`, `/conferencias/:slug` | PaginaConferencias / PaginaConferencia | No | — | — |
| `/tienda`, `/tienda/:slug` | Catálogo / Producto | No | — | — |
| `/carrito` | Carrito | No | — | — |
| `/checkout` | PaginaCheckout | No (compra como invitado) | — | — |
| `/checkout/resultado`, `/compra/resultado` | PaginaResultado (vuelta de Mercado Pago) | No | — | — |
| `/pedido/:publicToken` | PaginaPedido | No | — | El token es el id del pedido (UUID) |
| `/simulacion/pago` | SimuladorPago | No | — | Solo existe con `VITE_USE_MOCKS=true` |
| `/terminos`, `/cambios-y-devoluciones`, `/arrepentimiento`, `/privacidad`, `/comunidad/normas` | Legales | No | — | — |
| `/comunidad` | Feed | No | — | — |
| `/comunidad/p/:slug` | Publicación | No | — | — |
| `/comunidad/u/:username` | Perfil público | No | — | — |
| `/ingresar`, `/comunidad/ingresar` | Ingreso único (usuario o admin) | No | — | — |
| `/admin/login` | Redirige al ingreso único | No | — | — |
| `/comunidad/registro`, `/comunidad/verificar`, `/comunidad/recuperar`, `/comunidad/restablecer` | Cuenta | No | — | — |
| `/comunidad/publicar` | PaginaPublicar | Sí | USER | `RequiereUsuario` |
| `/comunidad/p/:slug/editar` | PaginaPublicar (edición) | Sí | Autor | `RequiereUsuario`, y la página comprueba `post.isMine` |
| `/comunidad/mi-cuenta` | PaginaMiCuenta | Sí | USER | `RequiereUsuario` |
| `/admin` | AdminHomePage | Sí | ADMIN | `RequireAuth` |
| `/admin/celebraciones`, `/personas`, `/cronologias`, `/videos`, `/libros`, `/redes`, `/media`, `/pedidos`, `/tienda`, `/comunidad`, `/novedades`, `/conferencias` | Páginas del panel (§6) | Sí | ADMIN | `RequireAuth` |
| `*` | Redirige a `/` | — | — | — |

---

## 4. Autenticación y roles

Hay **dos sesiones separadas**, cada una en una cookie httpOnly que pone el backend. El frontend no guarda tokens: `fetch` va siempre con `credentials: "include"`.

| | Admin | Comunidad |
|---|---|---|
| Endpoints | `POST /auth/login`, `GET /auth/me`, `POST /auth/logout` | `POST /users/auth/login`, `GET /users/auth/me`, `POST /users/auth/logout` |
| Cookie | Nombre en `SESSION_COOKIE_NAME` (env del backend) | `fiestas_user_session` |
| Slice | `redux/slices/authSlice.js` (`state.auth.admin`) | `redux/slices/userAuthSlice.js` (`state.userAuth.user`) |
| Guarda | `RequireAuth` | `RequiereUsuario` |

**Ingreso único** (`features/comunidad/cuenta/PaginasAcceso.jsx`, `PaginaIngresar`):

1. Intenta `POST /users/auth/login`.
2. Si la cuenta tiene `role === "ADMIN"`, va a `/admin`.
3. Si responde `INVALID_CREDENTIALS`, 404 o 405, prueba `POST /auth/login` (admin) y, si sale bien, va a `/admin`.

En el backend real, el perfil de Comunidad **no** devuelve `role`, y el login de Comunidad solo acepta usuarios `USER`. Por eso, en la práctica los admins entran por el segundo paso.

**Roles** (`UserRole` en `prisma/schema.prisma` de preview): `USER` y `ADMIN`. Estados del usuario: `ACTIVE` y `SUSPENDED` (con `suspendedUntil`). No hay roles intermedios (editor, moderador).

**Datos en el navegador:**

- `localStorage`: carrito (`cartSlice`), borrador de publicación (`fr-borrador-publicacion`) y datos de las simulaciones.
- `sessionStorage`: el email usado al registrarse (`fr-comunidad-email-registro`), para reenviar la confirmación.

---

## 5. Consumo del backend

### 5.1 Cliente HTTP

Archivo: `src/services/apiClient.js`.

- **Base URL:** `VITE_API_URL` (por defecto `/api/v1`). Si `window.location.hostname === "preview.fiestasreligiosas.com"`, usa `VITE_API_URL_PREVIEW` (por defecto `https://api-preview.fiestasreligiosas.com/api/v1`).
- **`api(path, { raw, ...fetchOptions })`:**
  - pone `Content-Type: application/json` salvo con `FormData`, y siempre `credentials: "include"`;
  - 204 devuelve `null`;
  - si la respuesta no es OK, lanza `ApiError { code, message, details, status }` armado con `body.error`;
  - si es OK, devuelve `body.data ?? body`; con `raw: true` devuelve el body entero (se usa para `{ data, pagination }`).
- **`uploadWithProgress(path, formData, onProgress)`:** `XMLHttpRequest` con progreso, mismo formato de error; `NETWORK_ERROR` si no hay conexión.
- **`uploadImages(files, metadata)`:** `POST /admin/media` (multipart, campo `images`).
- **Interceptores:** no hay.
- **401/403:** no hay manejo global.
  - Comunidad: los adaptadores traducen `AUTHENTICATION_REQUIRED` a `UNAUTHENTICATED`, y un matcher de `userAuthSlice` borra el usuario ante cualquier thunk rechazado con ese código.
  - Panel: si la sesión de admin vence, las pantallas muestran el error de la llamada, pero **no redirigen** al login.
- **Reintentos:** no hay, salvo los fallbacks 404 de los `reorder` (§5.3). La idempotencia del checkout se hace con el header `Idempotency-Key`.

**Formato de error del backend** (`src/shared/http/error-handler.ts`): `{ error: { code, message, details } }`. Los mensajes vienen en inglés. Los adaptadores `communityApi.js`, `shopApi.js` y `novedadesApi.js` traducen códigos y mensajes al castellano. Con Zod, `details` es la lista de issues (`path`, `message`).

### 5.2 Endpoints que llama el frontend

Columna "Auth": **P** = público, **U** = sesión de Comunidad, **A** = sesión de admin. Todas las rutas cuelgan de `/api/v1`. "Existe en back" se refiere a `origin/preview`.

#### Contenido editorial (`services/index.js`, slices en `redux/slices/*`)

| Método | Path | Función | Pantalla | Body | Respuesta | Auth | Existe en back |
|---|---|---|---|---|---|---|---|
| GET | `/public/celebrations?locale=es` | `celebrationsService.publicList` | Mapa, calendario, inicio, selector de fiestas de Comunidad | — | `[celebration + translation + province + schedules]` | P | Sí |
| GET | `/public/celebrations/{id}/images?locale=es` | `celebrationsService.publicImages` | Galería | — | `[image]` | P | Sí |
| GET | `/public/people` | `peopleService.publicList` | Santos, Francisco | — | `[person]` | P | Sí |
| GET | `/public/people/holiness?locale=es` | `peopleService.publicHoliness` | Santos, selector de santos de Comunidad | — | `[person + translation]` | P | Sí |
| GET | `/public/people/featured?locale=es` | `peopleService.publicFeatured` | Inicio | — | `[person]` | P | Sí |
| GET | `/public/timelines` | `timelinesService.publicList` | Cronologías | — | `[timeline]` | P | Sí |
| GET | `/public/videos?locale=es` | `videosService.publicList` | Video | — | `[video]` | P | Sí |
| GET | `/public/books?locale=es` | `booksService.publicList`, `novedadesApi.libroId()` | Créditos, Novedades | — | `[book]` | P | Sí |
| GET | `/public/social-links` | `socialService.publicList` | Footer | — | `[link]` | P | Sí |
| GET | `/public/provinces` | `provincesService.list` | Mapa, Comunidad | — | `[{id,name,slug}]` | P | Sí |
| POST/GET/POST | `/auth/login`, `/auth/me`, `/auth/logout` | `authService` | Ingreso, `RequireAuth` | `{email,password}` | admin | P/A | Sí |
| GET | `/admin/celebrations` | `celebrationsService.adminList` | Admin › Celebraciones | — | `[celebration]` | A | Sí |
| GET | `/admin/celebrations/{id}` | `adminGet` | Admin › Celebraciones | — | detalle | A | Sí |
| POST | `/admin/celebrations` | `create` | Admin › Celebraciones | celebración con traducciones y horarios | creada | A | Sí |
| PATCH | `/admin/celebrations/{id}` | `update` | Admin › Celebraciones | parcial | actualizada | A | Sí |
| DELETE | `/admin/celebrations/{id}` | `archive` | Admin › Celebraciones | — | — | A | Sí |
| PUT | `/admin/celebrations/reorder` | `reorder` | Admin › Celebraciones (modo ordenar) | `{ids}` | — | A | **No**: el front cae a N × PATCH `displayOrder` |
| POST | `/admin/celebrations/{id}/images` | `addImage` | Admin › Celebraciones | `{mediaId,…}` | imagen | A | Sí |
| PATCH | `/admin/celebrations/{id}/images/{imageId}` | `updateImage` | Admin › Celebraciones | parcial | imagen | A | Sí |
| PUT | `/admin/celebrations/{id}/images/reorder` | `reorderImages` | Admin › Celebraciones | `{ids}` | — | A | **No**: fallback a PATCH |
| DELETE | `/admin/celebrations/{id}/images/{imageId}` | `removeImage` | Admin › Celebraciones | — | — | A | Sí |
| POST | `/admin/celebrations/{id}/books` | `addBook` | Admin › Celebraciones | `{bookId,…}` | — | A | Sí |
| DELETE | `/admin/celebrations/{id}/books/{bookId}` | `removeBook` | Admin › Celebraciones | — | — | A | Sí |
| GET/POST | `/admin/people` | `adminList`, `create` | Admin › Personas | persona | — | A | Sí |
| GET/PATCH/DELETE | `/admin/people/{id}` | `adminGet`, `update`, `archive` | Admin › Personas | parcial | — | A | Sí |
| GET/POST | `/admin/timelines` | `adminList`, `create` | Admin › Cronologías | cronología con eventos | — | A | Sí |
| GET/PATCH/DELETE | `/admin/timelines/{id}` | `adminGet`, `update`, `archive` | Admin › Cronologías | parcial | — | A | Sí |
| PUT | `/admin/timelines/reorder` | `reorder` | Admin › Cronologías | `{ids}` | — | A | **No**: fallback a PATCH |
| GET/POST | `/admin/videos` | `adminList`, `create` | Admin › Videos | video | — | A | Sí |
| PATCH/DELETE | `/admin/videos/{id}` | `update`, `archive` | Admin › Videos | parcial | — | A | Sí |
| PUT | `/admin/videos/reorder` | `reorder` | Admin › Videos | `{ids}` | — | A | **No**: fallback en dos fases (orden 10000+i y luego i) por un UNIQUE |
| GET/POST | `/admin/books` | `adminList`, `create` | Admin › Libros | libro con colaboradores, imágenes y vínculos | — | A | Sí |
| GET/PATCH/DELETE | `/admin/books/{id}` | `adminGet`, `update`, `archive` | Admin › Libros | parcial | — | A | Sí |
| POST | `/admin/books/{bookId}/people` | `addPerson` | Admin › Personas | `{personId,…}` | — | A | Sí |
| DELETE | `/admin/books/{bookId}/people/{personId}` | `removePerson` | Admin › Personas | — | — | A | Sí |
| GET | `/admin/social-links` | `socialService.adminList` | Admin › Redes | — | `[link]` | A | **No**: cae a `/public/social-links` |
| POST | `/admin/social-links` | `upsert` | Admin › Redes | `{platform,url,displayOrder}` | link | A | Sí (upsert por plataforma) |
| DELETE | `/admin/social-links/{id}` | `remove` | Admin › Redes | — | — | A | Sí |
| PUT | `/admin/social-links/reorder` | `reorder` | Admin › Redes | `{ids}` | — | A | **No**: fallback con upserts en dos fases |
| GET/POST | `/admin/media` | `mediaService.list`, `upload` | Admin › Media y cargadores de fotos | multipart `images` + metadatos | `[media]` | A | Sí |
| PATCH/DELETE | `/admin/media/{id}` | `update`, `remove` | Admin › Media | parcial | — | A | Sí |

#### Novedades del libro (`services/novedades/novedadesApi.js`)

| Método | Path | Función | Pantalla | Body | Respuesta | Auth |
|---|---|---|---|---|---|---|
| GET | `/public/books/{bookId}/news?locale=es` | `novedadesService.list` | `/novedades` | — | `[{id,title,slug,publishedAt,coverImage}]` | P |
| GET | `/public/books/{bookId}/news/{slug}?locale=es` | `novedadesService.get` | `/novedades/:slug` | — | `{…,body,images[{mediaId,url,displayOrder,isCover}]}` | P |
| GET | `/admin/books/{bookId}/news` | `adminNovedadesService.list` | Admin › Novedades | — | lista (sin imágenes) | A |
| GET | `/admin/books/{bookId}/news/{newsId}` | `get` | Admin › Novedades (al abrir) | — | detalle | A |
| POST | `/admin/books/{bookId}/news` | `create` | Admin › Novedades | `{title,body,status,gallery:{mediaIds,coverMediaId}}` | detalle | A |
| PATCH | `/admin/books/{bookId}/news/{newsId}` | `update`, `archive` | Admin › Novedades | mismo body, o `{status:"DRAFT"}` para despublicar | detalle | A |
| POST | `/admin/media` | `uploadImage` | Admin › Novedades | multipart `images` | `[media]` | A |

Todos existen en el back.

#### Conferencias y recorridos (`services/conferencias/conferenciasApi.js`)

Ninguno existe en el back; la sección funciona solo en simulación (`VITE_CONFERENCIAS_MOCKS=true`).

| Método | Path | Función | Pantalla | Auth |
|---|---|---|---|---|
| GET | `/public/conferences?locale=es` | `conferenciasService.list` | `/conferencias` | P |
| GET | `/public/conferences/{slug}?locale=es` | `conferenciasService.get` | `/conferencias/:slug` | P |
| GET/POST | `/admin/conferences` | `adminConferenciasService.list/create` | Admin › Conferencias | A |
| PATCH/DELETE | `/admin/conferences/{id}` | `update/archive` | Admin › Conferencias | A |
| POST | `/admin/media` | `uploadImage` | Admin › Conferencias | A |

#### Tienda y pedidos (`services/shop/shopApi.js`)

| Método | Path | Función | Pantalla | Body | Respuesta | Auth |
|---|---|---|---|---|---|---|
| GET | `/public/products?locale=es` | `shopService.listProducts` / `getProduct` / `validateCart` | `/tienda`, `/tienda/:slug`, carrito | — | `[{id,sku,price,stock,isActive,weightGrams,currency,book{…}}]` | P |
| POST | `/public/checkout` | `ordersService.create` | `/checkout` | `{items:[{productId,quantity}], customer:{email,firstName,lastName,phone}}` + header `Idempotency-Key` | `{orderId,orderNumber,checkoutUrl,expiresAt}` | P |
| GET | `/public/orders/{orderId}/status` | `ordersService.get` | `/compra/resultado`, `/pedido/:token` | — | `{id,orderNumber,status,total,currency,expiresAt,updatedAt,payment}` | P |
| GET | `/admin/products` | `adminShopService.listProducts` | Admin › Tienda | — | `[product]` | A |
| POST | `/admin/products` | `createProduct` | Admin › Tienda | `{bookId,sku,price,stock,weightGrams,isActive}` (precio en string decimal) | product | A |
| PATCH | `/admin/products/{id}` | `updateProduct`, `archiveProduct` | Admin › Tienda | parcial, o `{isActive:false}` | product | A |
| POST | `/admin/products/{id}/inventory-adjustments` | `adjustStock` | Admin › Tienda (Stock) | `{quantityDelta,reason}` | product | A |
| GET | `/admin/products/{id}/inventory-movements?page=1&pageSize=100` | `stockMovements` | Admin › Tienda (Stock) | — | `[movement]` | A |
| GET | `/admin/orders?page=1&pageSize=100&status=&orderNumber=` o `customerEmail=` | `adminOrdersService.list` | Admin › Pedidos | — | `[order]` | A |
| GET | `/admin/orders/{id}` | `get` | Admin › Pedidos | — | detalle con items, payment y refunds | A |
| POST | `/admin/orders/{id}/cancel` | `cancel` | Admin › Pedidos | `{}` + `Idempotency-Key` | order | A |
| POST | `/admin/orders/{id}/refunds` | `refund` | Admin › Pedidos | `{amount?,reason?}` + `Idempotency-Key` | refund | A |

Todos existen en el back.

#### Comunidad (`services/community/communityApi.js`)

Usuario:

| Método | Path | Función | Pantalla | Body | Respuesta | Auth |
|---|---|---|---|---|---|---|
| POST | `/users/auth/register` | `userAuthService.register` | `/comunidad/registro` | `{email,username,displayName,password,termsVersion,ageConfirmed:true,antiBotToken}` | 201 `{emailVerificationRequired:true}` (no abre sesión) | P |
| POST | `/users/auth/verify-email` | `verifyEmail` | `/comunidad/verificar?token=` | `{token}` (43 caracteres) | 204 | P |
| POST | `/users/auth/resend-verification` | `resendVerification` | `/comunidad/verificar` | `{email,antiBotToken}` | 204 | P |
| POST | `/users/auth/login` | `login` | `/ingresar` | `{email,password}` | perfil `{id,email,username,displayName,emailVerifiedAt,bio,province,avatarUrl,hasPassword}` | P |
| GET | `/users/auth/me` | `me` | Toda la app | — | perfil o `null` | U |
| POST | `/users/auth/logout` | `logout` | Menú de cuenta | — | 204 | U |
| POST | `/users/auth/forgot-password` | `forgotPassword` | `/comunidad/recuperar` | `{email,antiBotToken}` | 204 | P |
| POST | `/users/auth/reset-password` | `resetPassword` | `/comunidad/restablecer` | `{token,password}` | 204 | P |
| GET | `/public/community/users/{username}` | `getUser`, `checkUsername` (404 = libre) | Perfil, registro | — | `{username,displayName,avatarUrl,bio,province}` | P |
| PATCH | `/me` | `meService.update` | Mi cuenta | `{displayName?,username?,bio?,provinceSlug?}` | perfil | U |
| POST/DELETE | `/me/avatar` | `uploadAvatar` / `deleteAvatar` | Mi cuenta | multipart `image` | perfil | U |
| POST | `/me/password` | `changePassword` | Mi cuenta | `{currentPassword,newPassword}` | 204 | U |
| POST | `/me/delete-account` | `deleteAccount` | Mi cuenta | `{currentPassword}` | 204 | U |
| GET | `/me/posts?status=&cursor=&limit=` | `myPosts` y búsqueda del borrador | Mi cuenta, publicar | — | `{items,nextCursor}` | U |

Publicaciones:

| Método | Path | Función | Pantalla | Body | Respuesta | Auth |
|---|---|---|---|---|---|---|
| GET | `/public/community/posts?sort=&search=&author=&celebrationId=&provinceId=&personId=&cursor=&limit=` | `listPosts`, `celebrationSummary` | Feed, perfil, bloque en la ficha de cada fiesta | — | `{items:[{id,slug,title,celebrationId,provinceId,publishedAt,author,coverImage,likesCount}],nextCursor}` | P |
| GET | `/public/community/posts/{slug}` | `getPost` | `/comunidad/p/:slug` | — | detalle con `body,yearAttended,personIds,images` | P |
| POST | `/community/posts` | `uploadImage` (borrador) | Publicar | `{}` | borrador `{id,status:"DRAFT"}` | U |
| GET | `/community/posts/{id}` | `getPost` (fallback para las propias en revisión), `guardarGaleria` | Publicar, detalle | — | detalle propio + `moderationNote` | U |
| PATCH | `/community/posts/{id}` | `createPost` / `updatePost` | Publicar | `{title,body,celebrationId,provinceId,personIds,yearAttended}` | detalle | U |
| POST | `/community/posts/{id}/images` | `uploadImage` | Publicar | multipart `image` (máx. 6, 4 MB) | `{id,url,caption,displayOrder,isCover}` | U |
| PATCH | `/community/posts/{id}/images` | `guardarGaleria` | Publicar | `{images:[{id,caption}],coverImageId}` | — | U |
| DELETE | `/community/posts/{id}/images/{imageId}` | `guardarGaleria` | Publicar | — | — | U |
| POST | `/community/posts/{id}/submit` | `createPost` / `updatePost` | Publicar | — | detalle con `status` PENDING o PUBLISHED | U |
| DELETE | `/community/posts/{id}` | `deletePost` | Mi cuenta | — | — | U |
| GET/PUT/DELETE | `/community/posts/{id}/like` | `getPost`, `like`, `unlike` | Detalle, tarjetas | — | `{likedByMe,likesCount}` | U |

Comentarios y denuncias:

| Método | Path | Función | Pantalla | Body | Respuesta | Auth |
|---|---|---|---|---|---|---|
| GET | `/public/community/posts/{id}/comments?parentId=&cursor=&limit=` | `listComments` (con las 3 primeras respuestas de cada uno), `listReplies` | Detalle | — | `{items:[{id,postId,parentId,body,createdAt,updatedAt,removedAt,author,repliesCount,likesCount}],nextCursor}` | P |
| POST | `/community/posts/{id}/comments` | `createComment` | Detalle | `{body,parentId?}` | comentario | U |
| PATCH | `/community/posts/{id}/comments/{commentId}` | `editComment` | Detalle | `{body}` | comentario | U |
| POST | `/community/posts/{id}/reports` | `report` (POST) | Detalle | `{reason}` (texto libre ≤500: "Motivo: detalle") | `{reported:true}`; 409 si ya denunció | U |
| POST | `/community/posts/{id}/comments/{commentId}/reports` | `report` (COMMENT) | Detalle | `{reason}` | ídem | U |

Moderación (sesión de admin):

| Método | Path | Función | Pantalla | Body | Respuesta | Auth |
|---|---|---|---|---|---|---|
| GET | `/admin/community/posts?page=&pageSize=` | `communityAdminService.listPosts`, `stats` | Admin › Comunidad › Cola | — | `{data:[post+author],pagination:{page,pageSize,total}}` (solo PENDING) | A |
| GET | `/admin/community/posts/{id}` | `getPost` | Cola (detalle) | — | detalle + `moderationActions` | A |
| POST | `/admin/community/posts/{id}/approve` | `approve` | Cola | — | post | A |
| POST | `/admin/community/posts/{id}/reject` | `reject` | Cola | `{note}` (1–500) | post | A |
| GET | `/admin/community/reports?page=&pageSize=` | `listReports`, `stats` | Denuncias | — | `{data:[{postId,postTitle,commentId,commentExcerpt,reportCount,latestReportAt}],pagination:{hasMore}}` | A |
| GET | `/admin/community/reports/{postId}?commentId=&pageSize=` | `listReports` (una llamada por grupo) | Denuncias | — | `{data:[{id,reason,createdAt,reporter}]}` | A |
| POST | `/admin/community/reports/{postId}/dismiss?commentId=` | `resolveReport(DISMISS)` | Denuncias | — | resultado | A |
| POST | `/admin/community/reports/{postId}/remove-content?commentId=` | `resolveReport(REMOVE_CONTENT)` | Denuncias | — | resultado | A |
| GET | `/admin/community/users?search=&page=&pageSize=` | `listUsers`, `stats`, `getUser` | Usuarios | — | `{data:[{id,email,username,displayName,emailVerifiedAt,status,suspendedUntil,canPublishDirectly,createdAt}],pagination:{total}}` | A |
| PATCH | `/admin/community/users/{id}` | `updateUser` | Usuarios | `{canPublishDirectly}` | usuario | A |
| POST | `/admin/community/users/{id}/suspend` | `suspend` | Usuarios | `{until}` (ISO futuro o `null` = sin fin) | usuario | A |
| POST | `/admin/community/users/{id}/reactivate` | `reactivate` | Usuarios | — | usuario | A |

Todos existen en el back.

### 5.3 Funciones preparadas u ocultas que esperan endpoints

Se esconden por `capacidades`, o el front usa un fallback.

| Funcionalidad | Dónde | Endpoint que esperaría | Estado hoy |
|---|---|---|---|
| Reordenar en un paso | celebraciones, imágenes, cronologías, videos, redes | `PUT /admin/{recurso}/reorder {ids}` | Fallback a N × PATCH |
| Listado admin de redes | Admin › Redes | `GET /admin/social-links` | Fallback a público |
| Conferencias | `/conferencias`, Admin › Conferencias | `/public/conferences`, `/admin/conferences` (CRUD) | Solo simulación |
| Categorías de tienda | Admin › Tienda, catálogo | `GET/POST /admin/shop/categories` (NO DETERMINADO el path definitivo) | `SHOP_CAPS.categorias=false` |
| Producto genérico con opciones, variantes y combos | `ProductoForm.jsx` | CRUD de productos con `options`, `variants`, `bundle` | Oculto: el back solo tiene "producto = libro" (`ProductoLibroForm.jsx`) |
| Configuración de la tienda (remitente, medios de pago) | `ConfiguracionTienda.jsx` | `GET/PUT /admin/shop/settings` (NO DETERMINADO) | `configuracion=false` |
| Cotizar envío, sucursales, dirección en el checkout | `PasoEnvio`, `shippingService` | `POST /public/shipping/quote`, `GET /public/shipping/branches`; dirección en `/public/checkout` | `envio=false`, se muestra "A coordinar" |
| DNI del comprador | `PasoComprador.jsx` | campo en `/public/checkout` | `dni=false` |
| Detalle público del pedido con artículos | `PaginaPedido.jsx` | `GET /public/orders/{token}` completo | Solo resumen de estado |
| Cambiar estado del pedido (preparando, enviado, entregado) | Admin › Pedidos | `PATCH /admin/orders/{id}/status` | `cambioDeEstado=false` |
| Generar envío y etiqueta (Andreani / Correo) | Admin › Pedidos | `POST /admin/orders/{id}/shipment`, `GET …/label` | `enviosAndreani=false` |
| Botón de arrepentimiento (Ley 24.240) | `/arrepentimiento`, Admin › Pedidos | `POST /public/orders/{token}/withdrawal`, `GET /admin/withdrawals` | `arrepentimiento=false` |
| Novedades: tipo, fecha y lugar del evento, resumen, link externo, descripción por foto | Admin › Novedades | campos en `/admin/books/{id}/news` | Ocultos por `NOVEDADES_CAPS` |
| Borrar comentario propio | Detalle de publicación | `DELETE /community/posts/{id}/comments/{commentId}` | `borrarComentario=false` |
| Descargar mis datos (Ley 25.326) | Mi cuenta | `GET /me/export` | `exportarDatos=false` |
| Denunciar un perfil | Perfil público | `POST /public/community/users/{username}/reports` (o similar) | `denunciarUsuarios=false` |
| Estadísticas del perfil, contador de comentarios | Perfil, tarjetas | `stats`, `commentCount` en las respuestas | Ocultos |
| Editar una publicación en revisión o rechazada | Publicar | permitir PATCH en PENDING y REJECTED | El back solo edita DRAFT y PUBLISHED |
| Moderación por estado (publicadas, rechazadas, dadas de baja) | Admin › Comunidad › Cola | `GET /admin/community/posts?status=` | Solo PENDING |
| Dar de baja o restaurar una publicación | Cola | `POST /admin/community/posts/{id}/remove`, `/restore` | Ocultos |
| Borrar o restaurar un comentario desde el panel | Usuarios | `DELETE /admin/community/comments/{id}`, `/restore` | Ocultos |
| Historial de denuncias resueltas | Denuncias | `GET /admin/community/reports?status=` | Solo abiertas |
| Suspender desde una denuncia | Denuncias | acción `SUSPEND_USER` o `authorId` en el grupo | Oculto |
| Detalle de usuario (comentarios, denuncias recibidas, aprobadas) | Usuarios | `GET /admin/community/users/{id}` | Se arma con el listado y sus publicaciones públicas |
| Motivo de suspensión | Usuarios | `reason` en `/suspend` | Se pide en la UI pero no se envía |
| Palabras bloqueadas | Admin › Comunidad | `GET/PUT /admin/community/blocked-words` | Pestaña oculta |
| Estadísticas de moderación | Encabezado de Admin › Comunidad | `GET /admin/community/stats` | Se calculan con los listados (hasta 100 elementos) |

### 5.4 Integraciones

**Mercado Pago (Checkout Pro):**

1. El front hace `POST /public/checkout` y redirige con `window.location.assign(checkoutUrl)` (`features/checkout/PaginaCheckout.jsx`).
2. A la vuelta, Mercado Pago lleva a `/compra/resultado`, que configura el backend (`CHECKOUT_FRONTEND_URL`). `PaginaResultado.jsx` toma el id del pedido de `order`, `external_reference` o `localStorage`, lo valida como UUID y consulta `GET /public/orders/{id}/status` cada 3 s durante 30 s.
3. El back recibe el webhook en `POST /webhooks/mercado-pago` y expira pedidos con `GET /internal/jobs/expire-orders`.
4. Desde el panel: cancelar pedidos sin pagar y reintegros totales o parciales, ambos con `Idempotency-Key`.

El front no usa SDK ni clave pública de Mercado Pago.

**Correo Argentino / MiCorreo:**

- El front **no** tiene integración.
- Envío "A coordinar" en checkout y pedidos.
- La simulación de la tienda imita un flujo tipo Andreani (cotizar, sucursal, etiqueta).
- Están pedidas las credenciales de la API MiCorreo (sin respuesta). Andreani rechazó dar API a cuentas no corporativas.
- Contexto en `docs/CONTEXTO_ENVIOS.md`, `docs/correo/`, `docs/andreani/`, `docs/envia/`.
- Lo que el front espera del back está en la fila de envíos de §5.3.

**Cloudflare Turnstile:**

- `components/comunidad/AccesoExterno.jsx` (`Captcha`) carga `challenges.cloudflare.com/turnstile/v0/api.js` con `VITE_TURNSTILE_SITE_KEY` y pasa `action`: `community_register`, `community_resend` o `community_recover`.
- El token viaja como `antiBotToken`.
- El back lo valida con `TURNSTILE_SECRET_KEY`; exige que `hostname` coincida con `COMMUNITY_FRONTEND_URL` y que `action` sea la correcta.
- Para enviar emails el back necesita además `RESEND_API_KEY` y `COMMUNITY_EMAIL_FROM`. Si falta algo, responde 503 `REGISTRATION_UNAVAILABLE`.

**Cloudinary:** el front solo arma URLs (`utils/cloudinary.js`). Las subidas van por el backend (`/admin/media`, imágenes de Comunidad).

### 5.5 Comparación con el backend (`origin/preview`)

**El back expone y el front no usa:**
`GET /public/people/{slug}`; `DELETE /admin/timelines/{id}/permanent`; `PATCH /admin/books/{bookId}/people/{personId}`; `GET /admin/products/{id}`; `GET/PUT/DELETE /community/posts/{id}/comments/{commentId}/like` (me gusta en comentarios); `POST /webhooks/mercado-pago` y `GET /internal/jobs/expire-orders` (son del servidor); `/public/footer-links` y `/admin/footer-links` (solo en `main`).

**El front llama y el back no tiene:**

- Los `PUT …/reorder` (5): tienen fallback.
- `GET /admin/social-links`: tiene fallback.
- Todo `/public/conferences` y `/admin/conferences`: en simulación.

Las funciones de §5.3 que esperan endpoints no se llaman con el backend real.

**Diferencias de forma que resuelven los adaptadores:**
 El backend no tiene ficha de producto por slug: el slug del front es el id; El precio viaja como string decimal; Comunidad maneja fiestas, provincias y santos por id; la UI por slug. Se traducen con el catálogo público; Los listados de admin devuelven `{data, pagination}`; Los mensajes de error vienen en inglés.

---

## 6. Panel de administración

Todas las páginas están en `src/admin/pages/` y usan el kit `admin/components/AdminForm.jsx`, más `AdminModal`, `AdminConfirm` (diálogos de confirmación) y `AdminToast`.

La paginación es **en memoria** (`useAdminPagination`, 10 por página): se pide la lista entera y se filtra y busca en el cliente. Ninguna pantalla pagina contra el servidor. Pedidos, Comunidad y movimientos de stock piden `pageSize=100`, así que **no se ve nada más allá de los primeros 100**.

| Pantalla | Archivo (líneas) | Qué muestra | Acciones | Endpoints |
|---|---|---|---|---|
| Inicio | `AdminHomePage.jsx` (154) | Contadores por sección y accesos | — | Listados admin + estadísticas de Comunidad |
| Celebraciones | `AdminCelebrationsPage.jsx` (1328) | Tabla con filtro de estado y búsqueda; modal de edición | Crear, editar (traducciones, horarios, ubicación), archivar, ordenar, galería (agregar desde Media, editar, ordenar, quitar), vincular libros | `/admin/celebrations*` |
| Personas | `AdminPeoplePage.jsx` (980) | Santos, beatos y destacados | CRUD, imágenes, vínculo con libros | `/admin/people*`, `/admin/books/{id}/people` |
| Cronologías | `AdminTimelinesPage.jsx` (871) | Cronologías con eventos | CRUD, eventos con imágenes, ordenar | `/admin/timelines*` |
| Videos | `AdminVideosPage.jsx` (473) | Videos (proveedor + id) | CRUD, ordenar | `/admin/videos*` |
| Libros | `AdminBooksPage.jsx` (1221) | Libros con colaboradores, imágenes y vínculos con fiestas y personas | CRUD de todo lo anterior | `/admin/books*` |
| Redes | `AdminSocialPage.jsx` (336) | Links del footer | Crear o editar por plataforma, borrar, ordenar | `/admin/social-links*` |
| Media | `AdminMediaPage.jsx` (470) | Biblioteca de imágenes | Subir varias, editar metadatos, borrar | `/admin/media*` |
| Tienda | `AdminShopProductsPage.jsx` (518) + `ProductoLibroForm.jsx` | Productos (libro, SKU, precio, stock, activo) | Crear, editar, archivar (`isActive:false`), ajustar stock con motivo, ver movimientos | `/admin/products*` |
| Pedidos | `AdminOrdersPage.jsx` (542) | Lista con filtro de estado y búsqueda por número o email; detalle con artículos, pago y reintegros | Cancelar pedido sin pagar, reintegro total o parcial. Ocultos: cambiar estado, generar envío y etiqueta | `/admin/orders*` |
| Comunidad | `AdminCommunityPage.jsx` (93) + `components/community/CommunityTabs.jsx` (868) | Estadísticas y pestañas: Cola, Denuncias, Usuarios (Palabras bloqueadas solo en simulación) | Ver abajo | `/admin/community/*` |
| Novedades | `AdminNovedadesPage.jsx` (435) | Novedades del libro | Crear, editar (título, texto, hasta 12 fotos con portada), publicar o pasar a borrador | `/admin/books/{id}/news*`, `/admin/media` |
| Conferencias | `AdminConferenciasPage.jsx` (563) | Conferencias y recorridos | CRUD con fotos y links | Solo simulación |
| Login | `AdminLoginPage.jsx` (11) | Redirige a `/ingresar` | — | — |

### Flujos de moderación de Comunidad (backend real)

**Estados de publicación** (enum del back): `DRAFT → (submit) → PENDING | PUBLISHED`. Después, `PENDING → (approve) PUBLISHED | (reject) REJECTED`. Por denuncias: `PUBLISHED → (remove-content) REMOVED`. `HIDDEN` existe en el enum, pero NO DETERMINADO qué lo activa en `origin/preview`.

- **Cola:**
  - lista solo `PENDING`, ordenada por `updatedAt` ascendente;
  - el detalle muestra texto, fotos y etiquetas (fiesta, provincia, santos, año) y el historial (`moderationActions`: aprobar y rechazar);
  - acciones: **Aprobar y publicar**, o **Rechazar** con motivo obligatorio (el autor lo ve en "Mi cuenta").
- **Publicar directo:** si `canPublishDirectly` del autor es `true`, el submit pasa directo a `PUBLISHED`. Se cambia a mano en Usuarios ("Marcar de confianza"). No hay promoción automática por aprobaciones en el back.
- **Denuncias:**
  - agrupadas por contenido (publicación, o comentario dentro de una publicación), con la cantidad y la lista de motivos y denunciantes;
  - acciones: **Descartar** (cierra todas las denuncias del grupo) o **Quitar contenido** (publicación → `REMOVED`; comentario → `removedAt`, se muestra "Comentario retirado");
  - no se puede suspender al autor desde acá: el grupo no trae `authorId`.
- **Usuarios:**
  - búsqueda (el front la filtra en memoria);
  - filtro Activos o Suspendidos;
  - acciones: suspender 7 días, 30 días o sin fin (`until`), reactivar, marcar o quitar "de confianza";
  - el detalle muestra solo las publicaciones públicas del usuario.

### Limitaciones actuales del panel

- **No se puede ver:**
  - publicaciones publicadas, rechazadas o dadas de baja desde la cola;
  - denuncias ya resueltas;
  - comentarios de un usuario;
  - denuncias recibidas por un usuario;
  - el motivo de una suspensión;
  - quién moderó qué: el historial trae `adminId`, pero no se resuelve el nombre.
- **No se puede deshacer:** un rechazo, una baja por denuncia ni un comentario quitado. No hay "restaurar".
- **No se puede filtrar ni buscar en el servidor:** todo se filtra en el navegador sobre los primeros 100 registros.
- **No se puede paginar contra el servidor:** sin páginas siguientes más allá de 100. En Comunidad el back sí soporta `page` y `pageSize`.
- **Sesión vencida:** no redirige al login; muestra el error de cada llamada.
- **Sin roles finos:** cualquier ADMIN puede todo.
- **Pedidos:** no se puede cambiar el estado (preparando, enviado, entregado), generar un envío ni ver la dirección (no existe en el back).
- **Estadísticas de Comunidad:** se calculan en el cliente (aproximadas, hasta 100).

---

## 7. Tienda

**Catálogo:** `/public/products` (hoy un solo producto: el libro). El detalle usa el id como slug.

**Carrito:**

- `redux/slices/cartSlice.js`, persistido en `localStorage`;
- se valida contra el catálogo público antes de pagar (stock y disponibilidad);
- no hay endpoint de validación propio.

**Checkout** (`features/checkout/PaginaCheckout.jsx`, `PasoComprador.jsx`):

1. Datos del comprador: nombre, apellido, email, teléfono. Con el backend real se saltean el paso de envío y el DNI.
2. `POST /public/checkout` con `Idempotency-Key` (el mismo intento reusa la clave).
3. Redirección a Mercado Pago.
4. Vuelta a `/compra/resultado` (§5.4).
5. Página `/pedido/:token`: solo el estado.

**Pagos:** solo Mercado Pago Checkout Pro. Estados del pedido: `PENDING_PAYMENT, PAID, PREPARING, SHIPPED, DELIVERED, CANCELLED, EXPIRED, REFUNDED`. Los pedidos sin pagar expiran (job interno) y liberan el stock reservado.

**Envíos:** no existen en el back. En la UI figuran como "A coordinar".

**Falta:**
dirección y costo de envío en el checkout y en el pedido; cotizador (Correo Argentino es lo previsto); generación de envíos y etiquetas; cambio de estado del pedido; emails al comprador: NO DETERMINADO si el back los manda; botón de arrepentimiento con endpoint; productos genéricos (variantes y combos); categorías; datos fiscales del vendedor: los textos legales tienen placeholders `[RAZÓN SOCIAL…]`.

---

## 8. Blog y Comunidad

**Novedades y Conferencias** comparten la UI de `components/blog/BlogUI.jsx`: tarjetas, filtros, detalle con galería y compartir.

- Novedades está conectada al back y tiene solo título, texto y fotos.
- Conferencias funciona solo en simulación.

**Comunidad (frontend):**

- **Feed** (`features/comunidad/PaginaComunidad.jsx`):
  - recientes o populares, búsqueda, filtros por fiesta, provincia y santo;
  - scroll por cursor ("Ver más");
  - `communitySlice` normaliza las publicaciones (`postsById`) y guarda las listas por clave de filtros.
- **Publicar** (`PaginaPublicar.jsx`, `components/comunidad/Formulario.jsx`):
  - título (5–120), texto (20–10.000), fiesta opcional (fija la provincia), provincia, año, hasta 3 santos;
  - hasta 6 fotos comprimidas en el navegador (`utils/imagenes.js`), cada una con descripción obligatoria;
  - borrador automático en `localStorage`.
  - En el back real el flujo es: crear borrador vacío → subir fotos al borrador → PATCH de campos → PATCH de galería → submit. Se reusa el último borrador del usuario (`GET /me/posts?status=DRAFT`).
- **Me gusta:** optimista (se revierte si falla).
- **Comentarios:** un nivel de respuestas; editar dentro de 15 minutos; borrar no está disponible en el back.
- **Denuncias:** motivo de una lista + detalle, enviados como texto libre.
- **Registro:**
  - usuario `^[a-z0-9_]{3,30}$` y contraseña de 12 o más (en simulación: guion y 10);
  - captcha y confirmación por email obligatoria antes del primer ingreso.
  - Las reglas dependen de `VITE_COMMUNITY_MOCKS` en `utils/comunidad.js`.
- **Moderación:** ver §6.

**Meta tags al compartir:** `useMetaPagina` cambia `title` y meta en el cliente. WhatsApp y Facebook no ejecutan JS, así que las vistas previas `og:*` necesitan que el servidor las sirva: **no resuelto**.

---

## 9. UI

**Estilos:** Tailwind 4 con tokens en `src/styles/index.css` (`@theme`):

- colores: `azul-petroleo #033e60`, `celeste-cielo #0098d4`, `azul-logo`, `texto`, `papel #f7f3ec`, `naranja-libro`;
- además, clases globales (`titulo-seccion`, `campo-input`, `boton-sitio`…).

El panel usa variables propias (`--admin-*`) y su kit.

**Componentes reutilizables:**

- `components/ui/Boton.jsx` (link o botón);
- `components/tienda/TiendaUI.jsx`: `Campo` (input, select y textarea con label, error y hint, usado en todo el sitio), `MensajeTienda`, `EncabezadoTienda`, `TarjetaProducto`;
- `components/comunidad/ComunidadUI.jsx`: `Dialogo` (modal accesible), `Avatar`, `TarjetaPublicacion`, `BotonMeGusta`, `ContadorCaracteres`;
- `components/blog/BlogUI.jsx`;
- `admin/components/AdminForm.jsx`: tabla, campos, badges, paginación, búsqueda, toolbar.

**Responsive:** mobile first con breakpoints de Tailwind (`sm`, `md`, `lg`). El mapa tiene vista de lista en mobile: NO DETERMINADO el detalle.

**Accesibilidad (lo verificable en el código):**
labels asociados en `Campo`; `aria-invalid` y `aria-describedby` en errores; foco al primer error; `role="status"` y `aria-live` en avisos; `aria-pressed` en "me gusta"; `role="tablist"` con navegación por flechas en Admin › Comunidad; texto alternativo obligatorio en las fotos de Comunidad; respeto de `prefers-reduced-motion`: NO DETERMINADO.

No hay auditoría formal (axe o Lighthouse) en el repo.

---

## 10. Deuda técnica

**Archivos de más de 300 líneas** (`wc -l`):

- services/community/communityMock.js (1357) · admin/pages/AdminCelebrationsPage.jsx (1328) · styles/index.css (1252)
- admin/pages/AdminBooksPage.jsx (1221) · services/shop/shopMock.js (1036) · admin/pages/AdminPeoplePage.jsx (980)
- admin/pages/AdminTimelinesPage.jsx (871) · admin/components/community/CommunityTabs.jsx (868) · services/community/communityApi.js (844)
- components/map/MapaFiestas.jsx (710) · features/comunidad/cuenta/PaginasAcceso.jsx (643) · admin/components/shop/ProductoForm.jsx (632)
- admin/pages/AdminConferenciasPage.jsx (563) · admin/pages/AdminOrdersPage.jsx (542) · services/community/mockDb.js (528)
- components/blog/BlogUI.jsx (526) · admin/pages/AdminShopProductsPage.jsx (518) · features/comunidad/cuenta/PaginaMiCuenta.jsx (513)
- features/galeria/SeccionGaleria.jsx (506) · components/comunidad/Interaccion.jsx (482) · admin/pages/AdminVideosPage.jsx (473)
- admin/pages/AdminMediaPage.jsx (470) · redux/slices/communitySlice.js (456) · admin/pages/AdminNovedadesPage.jsx (435)
- features/conferencias/PaginaConferencias.jsx (400) · features/comunidad/PaginaPublicar.jsx (381) · services/shop/shopApi.js (371)
- data/bergoglio.js (359) · components/comunidad/Formulario.jsx (348) · features/checkout/PaginaCheckout.jsx (343)
- admin/pages/AdminSocialPage.jsx (336) · components/comunidad/ComunidadUI.jsx (326) · features/tienda/PaginaProducto.jsx (315)
- features/francisco/SeccionBergoglio.jsx (307)

**Duplicación:**

- Las páginas del panel de contenido (Celebraciones, Personas, Cronologías, Videos, Libros) repiten el mismo patrón: modal, formulario, `dirty`, "modo ordenar", galería desde Media. Candidatas a un hook o componente común.
- `uploadImage` está copiado en `novedadesApi.js` y `conferenciasApi.js`.
- Los helpers `json`, `qs`, `llamar` y `traducir` se repiten en cada adaptador.
- Las tres capas mock (`*Mock.js` + `mockDb.js`) son mucho código que no va al build de producción, pero hay que mantenerlo alineado con los adaptadores.
- Los fallbacks de `reorder` se repiten cuatro veces en `services/index.js`.

**TODOs:** no hay `TODO` ni `FIXME` en el código. Quedan placeholders de datos legales (`[RAZÓN SOCIAL O NOMBRE]`, `CUIT [XX-…]`) en:

- `components/layout/Footer.jsx`
- `features/legales/PaginasLegales.jsx`
- `features/legales/PaginasComunidad.jsx`

**Lint** (`npm run lint`): 0 errores, 2 warnings en `admin/components/AdminConfirm.jsx` (líneas 82 y 87, `react-hooks/exhaustive-deps`, falta `state` en `useCallback`).

**Otros:**

- Sin tests automatizados ni CI de tests (el workflow solo buildea y sube).
- ESLint no tiene `eslint-plugin-react`: no detecta componentes sin importar. Pasó una vez con `AdminField` y se corrigió.
- No hay manejo global de sesión vencida en el panel.
- Paginación solo en memoria (tope de 100 en varios listados).
- Las reglas de validación de Comunidad cambian según un flag de entorno.
- `frontend/` incluye un `Dockerfile` y un `nginx.conf` cuyo uso real es NO DETERMINADO.
