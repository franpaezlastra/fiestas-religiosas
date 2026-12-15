# Traspaso para el próximo agente — 15/12/2026

Escrito para que otro agente siga sin haber visto la conversación. Repo del frontend:
`franpaezlastra/fiestas-religiosas` (carpeta `frontend/`). Backend del socio: repositorio aparte
`teraclitos96/fiestas-religiosas-backend`, rama `preview`; hay un clon local en `../backend`.

Antes de esta sesión hubo una revisión nocturna del panel, con commits hasta `67f78b9`. Está
documentada en [revision/INFORME-NOCHE.md](revision/INFORME-NOCHE.md), que incluye bugs, decisiones,
pedidos al backend B21–B23 y cómo probar. Este archivo cubre lo de hoy.

---

## 1. Qué se hizo hoy y en qué estado quedó

### Rama y commits

- Rama de trabajo: **`revision-claude`**, con 33 commits por delante de `fase-2`. `main` y `fase-2` no se tocaron.
- **Subida a GitHub hoy** (`origin/revision-claude`), hasta `4f0f6d1`.
- Commits de hoy:
  | Commit | Qué |
  |---|---|
  | `75ab8fd` | Workflow nuevo `.github/workflows/deploy-preview.yml`: publica `revision-claude` en la subcarpeta `preview/` de DonWeb |
  | `222942b` | Registro: el nombre de usuario ya no se consulta mientras se escribe; se valida al crear la cuenta (`USERNAME_TAKEN`) |
  | `4f0f6d1` | Panel: `/auth/me` una sola vez, Redes por ruta pública, cada sección carga solo su listado, movimientos de stock en castellano |
  | (este) | Este archivo. **Commit local, sin push**: hacer push publica preview |

### Publicación

- **Preview (`https://preview.fiestasreligiosas.com`) tiene `4f0f6d1`.**
  - Corrida de GitHub Actions `49637661282`, exitosa. El build sirve `assets/index-BU7JnS5r.js`.
  - Antes, en Ferozo (DonWeb), el subdominio `preview` estaba en "Sin redirección", así que compartía `public_html` con producción.
  - Hoy el usuario lo cambió a "Redireccionar a una carpeta del sitio" → `public_html/preview`.
- **Producción (`fiestasreligiosas.com`) no se tocó.** Sigue con `assets/index-jwdReV89.js`, publicada desde `main` por `deploy-donweb.yml` el 28/09.
- `deploy-preview.yml` corre con cada push a `revision-claude`. Usa los mismos secretos FTP que producción, con `FTP_SERVER_DIR + "preview/"`. No borra nada en el servidor: el script solo sube archivos.
- **Cualquier push a `revision-claude` publica preview.** Tenerlo en cuenta.

### Datos tocados en el backend de preview

- Se ingresó al panel de preview con un usuario admin que pasó el usuario. **No anotar la contraseña.**
- Producto `CHECKOUT-PRUEBA-LOCAL` ("Peregrinos", $1000): se le hizo un ajuste de stock **+5** con el motivo `[PRUEBA] sandbox Mercado Pago`.
- Después hubo 3 intentos de checkout fallidos, que reservaron 1 unidad cada uno. La última lectura del stock disponible fue **2**.
- No se canceló ni se devolvió nada. No hubo pagos.

### Servidores locales

Quedó corriendo un Vite en `localhost:5174` apuntando a preview, levantado en esta sesión. Los demás servidores (backend falso en 8787 y Vite en 5175) se apagaron.

---

## 2. Problemas reportados en este chat y qué se sabe de cada uno

| # | Problema | Estado | Detalle |
|---|---|---|---|
| 1 | **Checkout de Mercado Pago falla con "La tienda todavía no está configurada para cobrar"** | **Abierto (backend)** | Ver detalle debajo de la tabla. |
| 2 | **409 "El pago venció"** al reintentar | Entendido, comportamiento correcto | Ver detalle debajo de la tabla. |
| 3 | **Registro: GET al perfil público mientras se escribe el nombre** (`/public/community/users/:username` → 404) | **Arreglado** en `222942b` | Ver detalle debajo de la tabla. |
| 4 | **`me` llamado 3 veces** al entrar a Imágenes (y al panel en general) | **Arreglado** en `4f0f6d1` | Ver detalle debajo de la tabla. |
| 5 | **Redes: `GET /admin/social-links` da 404** | **Arreglado** en `4f0f6d1` | El backend solo tiene POST y DELETE en `/admin/social-links` y GET en `/public/social-links`. Antes el frontend probaba la ruta de admin y caía a la pública. Ahora lee directo la pública. También se sacó el intento a `PUT /admin/social-links/reorder`, que no existe: se reordena en dos fases con POST (upsert). |
| 6 | **Secciones del panel piden datos que no usan** (Personas pedía libros, fotos, etc.) | **Arreglado** en `4f0f6d1` | Personas, Libros, Fiestas y Cronologías piden solo su listado al entrar. Fotos, libros, personas, fiestas y provincias se piden la primera vez que se abre el formulario (hook `src/admin/hooks/useCargarAlAbrir.js`). Imágenes, Videos, Redes, Novedades y Conferencias ya pedían solo lo suyo. |
| 7 | **Historial de stock**: columna "Variante" siempre "Única"; textos en inglés del backend | **Arreglado** en `4f0f6d1` | Ver detalle debajo de la tabla. |
| 8 | **Fotos rotas** en Imágenes | **No es del frontend** | El socio borró esas fotos de Cloudinary, pero siguen como registros de media en preview. Hay que borrarlas desde el panel. El frontend no muestra nada de reemplazo cuando una imagen no carga: queda el ícono roto. |
| 9 | **Login en `localhost` con la cuenta de Federico falla** | Entendido | Esa cuenta existe en **producción**, no en preview: son bases de datos separadas. |
| 10 | Confusión por el botón **"Modo simulación"** en localhost | Entendido | Aparece porque `.env.development.local` tiene `VITE_COMMUNITY_MOCKS=true`. La tienda iba contra preview (`VITE_USE_MOCKS=false`). En el build de preview no aparece, porque `.env.production` tiene todos los mocks en false. |

**Detalle del #1 (checkout).**
- El backend devuelve 502 con `CHECKOUT_FRONTEND_NOT_CONFIGURED`. Sale de `src/modules/commerce/mercado-pago.client.ts`, función `createOrder`, cuando falta `CHECKOUT_FRONTEND_URL`.
- Confirmado por los encabezados que pegó el usuario: `server: Vercel` y `content-length: 105`, que coincide con el JSON del error.
- El socio dijo el 4/12 que había cargado las variables en Vercel. A las 13:19 cargó `CHECKOUT_FRONTEND_URL=http://localhost:5174`, pero el error siguió (último intento visto: 16:23 UTC, `x-vercel-id gru1::gru1::6622w-1797351778481-81e2cdb08423`).
- Probables causas: falta el redeploy, o la variable quedó en otro ambiente de Vercel.
- Lo que sigue: que el socio ponga `CHECKOUT_FRONTEND_URL=https://preview.fiestasreligiosas.com`, haga redeploy y confirme que el token de Mercado Pago es de prueba.
- Nunca se llegó a la página de Mercado Pago.

**Detalle del #2 (409 al reintentar).**
- Después de un error 5xx el frontend reusa la `Idempotency-Key`, como pide la guía del socio.
- La orden de esa clave ya había vencido, así que el backend respondió `CHECKOUT_EXPIRED`. Con ese error el frontend descarta la clave ([PaginaCheckout.jsx](../src/features/checkout/PaginaCheckout.jsx), línea ~132), y el próximo clic arranca un intento nuevo.
- Mejora anotada y **no hecha**: reintentar solo con una clave nueva en vez de mostrar el error.

**Detalle del #3 (registro).**
- El socio pidió validar al enviar. Ahora el formato se valida en el navegador, y si el nombre está tomado el backend responde `USERNAME_TAKEN` y el campo se marca.
- El 404 **no bloqueaba** el registro: el chequeo fallaba en silencio.
- El reporte decía que "limitaba la creación de cuenta". No se encontró otra causa, y no se vio una respuesta de `register` que falle.
- `checkUsername` sigue en `communityApi.js` y en el mock, sin usar: no se cambiaron las firmas.

**Detalle del #4 (`me` repetido).**
- `RequireAuth` volvía a disparar `fetchMe` (`/auth/me`) cuando cambiaba `userChecked` y el primer pedido seguía en curso.
- Se agregó `condition` + `comprobando` en `authSlice.js`.
- Sigue habiendo **un** `/users/auth/me` además del `/auth/me`. Es a propósito: al panel se entra por dos logins (ver punto 3).
- **No se verificó en preview con DevTools** después del deploy.

**Detalle del #7 (historial de stock).**
- La columna se oculta si el producto tiene una sola variante.
- Para los tipos automáticos (`INITIAL_STOCK`, `RESERVATION`, `RELEASE`, `RETURN`) se muestra el tipo en castellano con el número de pedido, que se extrae del texto con `/FR-\d{4}-[A-Z0-9]+/`. Ejemplo: "Reserva liberada (FR-2026-…)".
- Para `RESTOCK` y `MANUAL_ADJUSTMENT` se muestra el motivo que escribió el admin.
- Enum según el usuario: `INITIAL_STOCK, RESTOCK, RESERVATION, RELEASE, MANUAL_ADJUSTMENT, RETURN`.

**Lo que no figura en este chat.** El pedido menciona "Novedades" y "métodos equivocados". **En los mensajes de esta sesión que tengo a la vista no hay reportes sobre Novedades ni sobre métodos HTTP equivocados.** Si existieron, fueron en otra conversación o en la parte resumida, y no tengo el detalle. Lo único relacionado:
- el intento a `PUT /admin/social-links/reorder`, que no existe (punto 5);
- en Novedades, el `GET /admin/book-news/:id` que ya se usaba en la revisión nocturna.

Conviene preguntarle al usuario.

---

## 3. Decisiones y por qué

- **Probar Mercado Pago en preview, nunca en producción.** En producción el cobro sería real.
- **El agente no crea pedidos ni pagos en preview.** El usuario hace la compra y el pago con un comprador y una tarjeta de prueba. El agente solo carga stock desde el panel y verifica el resultado.
- **El agente no ingresó con la cuenta de producción de Federico** (contraseña real de otra persona). Sí ingresó al admin de preview con credenciales de prueba que dio el usuario.
- **Publicar `revision-claude` solo en preview**, con una carpeta separada en DonWeb. El build es único: `apiClient.js` elige la API según el hostname. Publicar desde `main` habría cambiado también producción. El usuario aprobó crear el workflow y hacer push.
- **Validar el nombre de usuario al enviar**, como pidió el socio, aunque se pierde el aviso de "Disponible" mientras se escribe.
- **Los datos auxiliares se cargan al abrir el formulario**, como pidió el socio. Se cargan una sola vez por visita a la sección.
- **Envíos (tema postergado, nada implementado):**
  - Andreani no da API sin cuenta corriente de más de 350 envíos por mes (respuesta por mail).
  - Recomendación dada: arrancar con **Envia.com** (Andreani vía Envia; ya hay cuenta y guía en `../docs/envia/`), porque Federico no se maneja bien con lo técnico. Plan B: envío manual desde pymes.andreani.com, con tabla de precios por zona.
  - Correo Argentino (API MiCorreo): las credenciales se pidieron el 11/12 y no hay respuesta.
  - **El usuario no tomó una decisión final:** dijo "lo dejamos para después".
  - En cualquier caso, el backend tiene que sumar la **dirección de envío** al checkout, que hoy no la pide.

---

## 4. Lo que quedó a medias o sin probar

- **Checkout de Mercado Pago de punta a punta: nunca probado.** Bloqueado por el problema #1. Falta además:
  - confirmar que el token es de prueba;
  - confirmar que el webhook está configurado en Mercado Pago apuntando a preview;
  - probar la vuelta a `/compra/resultado` y el paso de `PENDING_PAYMENT` a `PAID`.
- **Lo de hoy probado solo contra el backend falso** (`scripts/e2e/backend-falso.mjs`):
  - `panel-contenido.mjs`: 22/22, sin errores de consola, incluye Redes (editar y reordenar);
  - **no** se recorrió en preview real después del deploy.
- **Sin verificar en preview:**
  - que se ve una sola llamada `/auth/me`;
  - que Redes lee y reordena bien contra el backend real (el reordenar en dos fases con POST nunca corrió contra el backend real);
  - que el historial de stock muestra los textos nuevos con datos reales;
  - el registro de una cuenta nueva de punta a punta.
- **Tienda real:** el formulario "producto de libro" del panel solo se usó para ajustar stock. No se creó ni editó ningún producto contra preview.
- **Mejora pendiente:** reintento automático con clave nueva ante `CHECKOUT_EXPIRED` / `CHECKOUT_NOT_ACTIVE`.
- **Fotos rotas:** los registros de media cuyas fotos se borraron de Cloudinary siguen en preview.
- **Credenciales expuestas en el chat:** se pegaron credenciales (admin de preview, la cuenta de producción de Federico) y una cookie de sesión de admin de preview. Se recomendó cambiarlas y cerrar sesión. **No se sabe si se hizo.**
- **Pendiente de la revisión nocturna:**
  - `useAdminCrud` solo está aplicado en Videos;
  - `GaleriaDesdeMedia` no se hizo;
  - pedidos al backend B21–B23.
- **Nada de esto está mergeado a `fase-2` ni a `main`.** El usuario tiene que revisarlo.

---

## 5. Suposiciones sobre el backend NO verificadas (revisar contra el código real)

**El código del backend se leyó de un clon local que no se actualizó hoy** (`../backend`, ref `origin/preview` = `b81eb7f`, "Expose published book news", 14/12). No se hizo `git fetch`. El remoto puede estar más adelante: el usuario mencionó un deploy de preview de hoy. Además, el clon tiene cambios locales sin commitear (en `src/app.ts`, `celebration.routes.ts`, etc.) que no son del agente; no se tocaron ni se usaron. Todo lo que sigue se apoya en `b81eb7f` o en inferencias.

1. **Configuración de Vercel en preview:** nada verificado. No se sabe qué variables hay ni en qué ambiente: `CHECKOUT_FRONTEND_URL`, `MERCADO_PAGO_ACCESS_TOKEN`, `MERCADO_PAGO_WEBHOOK_SECRET`. Que falta `CHECKOUT_FRONTEND_URL` se deduce del código de error. Que el token sea de prueba es una suposición.
2. **Que la variable no se toma por falta de redeploy o por el ambiente equivocado** es una hipótesis, no un hecho.
3. **Cron de `expire-orders`:**
   - Se dijo al usuario que "no estaba corriendo", porque el stock reservado de intentos vencidos no volvía (5 → 2).
   - **Matiz:** el backend tiene `.github/workflows/expire-orders.yml` y en el historial apareció un movimiento "Released reservation…". Probablemente corre, pero con una frecuencia que no se conoce.
   - Tampoco se verificó cuánto dura la reserva (`ORDER_EXPIRATION_MINUTES`).
   - Si una orden falla con `ExternalSourceError` (como `CHECKOUT_FRONTEND_NOT_CONFIGURED`), el código de `createProviderOrder` **no libera** la reserva en el momento: solo lo hace con `MercadoPagoRequestError` con `definite`. Se dedujo de una lectura rápida.
4. **Mercado Pago y `localhost`:** se avisó que Mercado Pago "puede rechazar" `http://localhost:5174` como URL de vuelta con `auto_return: "all"`. **No verificado.** Sí está verificado en el código que la URL de vuelta es `new URL("/compra/resultado", CHECKOUT_FRONTEND_URL)`.
5. **Registro de la comunidad:** se afirmó que `/users/auth/register` siempre crea `role USER` y que ningún endpoint crea admins ni cambia roles. Se dedujo de `role: "USER"` en los repositorios y de `UserRole @default(USER)` en el schema. **No se revisó todo** `community-auth.service.ts` ni el schema `updateCommunityUserSchema` completo.
6. **Límite de pedidos en `/public/community/users/:username`:** se afirmó que no tiene. Solo se miró su montaje en `app.ts` (`preventSharedCache` + router). **No se revisaron** middlewares globales ni el router `publicProfileRouter`.
7. **Límite del registro:** "10 intentos cada 15 minutos por IP" sale de `byIp(10, 15 * 60_000)` en `auth.routes.ts`. Sí está en el código, pero no se revisó cómo `loginRateLimitKey` arma la clave.
8. **Dos logins para el panel:** el frontend asume que se puede entrar con `/auth/login` (admin) **o** con una cuenta de `/users/auth/login` cuyo `/users/auth/me` devuelva `role: "ADMIN"`. **No se verificó** que `/users/auth/me` devuelva `role`, ni que una cuenta de la comunidad pueda ser ADMIN. Ver `docs/PROPUESTA_ROLES.md` en el repo raíz. Por eso se dejaron las dos llamadas `me`.
9. **Redes:**
   - Que no existen `GET /admin/social-links` ni `PUT /admin/social-links/reorder` se verificó en `social.routes.ts` y `app.ts` de `b81eb7f`.
   - **No verificado:** que `POST /admin/social-links` haga upsert **por plataforma**. El reordenar en dos fases (`displayOrder` 10000+i y después i) depende de eso, y de que `displayOrder` sea UNIQUE.
10. **Movimientos de stock:**
    - Los textos "Reserved for order …" y "Released reservation for order …" se vieron en `commerce.repository.ts`. "Initial stock" está en `product.repository.ts`.
    - El formato del número de pedido `FR-YYYY-XXXXXXXX` sale de `commerce.service.ts`.
    - **No verificado:** que `RETURN` exista en la base, ni qué `reason` trae. Que `inventory-movements` devuelva `type`, `quantityDelta`, `stockAfter` y `createdAt` se tomó del mapeo que ya existía.
11. **CORS de preview:** que el backend acepta `https://preview.fiestasreligiosas.com` se vio en encabezados de respuesta (`Access-Control-Allow-Origin`). No se revisó la configuración.
12. **Login de Federico en preview:** que su cuenta "no existe en preview" se dedujo de `INVALID_CREDENTIALS`. Podría existir con otra contraseña.
13. **Secreto `FTP_SERVER_DIR`:** se asumió `/public_html/` por el comentario del workflow. El deploy subió a `***preview/` y preview sirve el build nuevo, así que en la práctica funcionó. El valor no se vio.

---

## Cómo retomar

1. `git fetch` en `../backend` y revisar el punto 5 contra el `preview` actual del socio.
2. Preguntar al usuario si el socio ya puso `CHECKOUT_FRONTEND_URL=https://preview.fiestasreligiosas.com` con redeploy.
3. Si sí: el usuario hace **una** compra en preview y paga con comprador y tarjeta de prueba. Verificar `/compra/resultado` y el pedido en `/admin/pedidos`.
4. Verificar en preview con DevTools los arreglos de `4f0f6d1` (ver punto 4).
5. Recordar que hacer push a `revision-claude` publica preview.
