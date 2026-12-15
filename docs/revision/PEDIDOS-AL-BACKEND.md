# Pedidos al backend (fase 2)

Revisión del 14/12/2026 sobre `backend-fase2` (rama `origin/preview`, commit `b81eb7f`).
Cada punto dice qué pasa hoy, por qué importa y qué contrato espera el frontend.
El frontend ya tiene casi toda la interfaz hecha y escondida detrás de `COMMUNITY_CAPS` y `SHOP_CAPS`:
cuando el endpoint exista, se prende el flag y listo.

Formato de respuesta en todos los casos: el de siempre, `{ data }` o `{ data, pagination }`, y errores `{ error: { code, message, details } }`.

---

## Lo que está bien (para que quede registrado)

- Webhook de Mercado Pago: valida `x-signature` con HMAC y `timingSafeEqual`, vuelve a consultar el pedido en MP y no procesa dos veces el mismo evento.
- Precio calculado en el servidor, no en el cliente.
- `/public/orders`, `/public/checkout`, Comunidad y `/admin` con `Cache-Control: private, no-store`.
- `authenticate` exige `role: ADMIN` y `status: ACTIVE`; la sesión de Comunidad se corta si el usuario está suspendido.

---

## 🔴 Crítico

### B1. Reintegro duplicado

**Dónde:** `src/modules/commerce/commerce.service.ts`, `refund()` (líneas 381-385).

**Qué pasa:** el saldo reintegrable se calcula restando solo los reintegros `PROCESSED`. Mientras el primero está `PENDING` o `PROCESSING`, un segundo pedido con otra `Idempotency-Key` vuelve a pedir el total a Mercado Pago.

**Qué cambiar (cualquiera de las dos):**
- restar también los reintegros `PENDING` y `PROCESSING` al calcular `remaining`; o
- si hay un reintegro en curso para ese pago, responder `409 { code: "REFUND_IN_PROGRESS" }`.

El frontend ya reusa la misma clave por intención y esconde el botón mientras hay un reintegro en curso, pero el backend tiene que ser la defensa real.

### B2. Moderar contenido que ya está publicado

**Qué pasa:** la cola (`GET /admin/community/posts`) solo devuelve `PENDING` (`moderationQueueQuery` acepta solo `page` y `pageSize`). Si un usuario de confianza (`canPublishDirectly`) publica algo ofensivo, o alguien comenta algo grave, el admin no lo puede bajar salvo que alguien lo denuncie. Tampoco se puede deshacer un rechazo ni una baja.

**Contrato que espera el frontend:**

| Método | Path | Body | Respuesta |
|---|---|---|---|
| GET | `/admin/community/posts?status=PENDING\|PUBLISHED\|REJECTED\|REMOVED&search=&authorId=&page=&pageSize=` | — | `{ data: [post + author], pagination: { page, pageSize, total } }` |
| POST | `/admin/community/posts/{id}/remove` | `{ note }` (1–500, obligatorio) | post con `status: "REMOVED"` |
| POST | `/admin/community/posts/{id}/restore` | — | post con `status: "PUBLISHED"` |
| DELETE | `/admin/community/comments/{commentId}` | `{ note? }` | 204 (marca `removedAt`) |
| POST | `/admin/community/comments/{commentId}/restore` | — | comentario |

Cada acción tiene que quedar en `moderationActions` (ver B6).

---

## 🟠 Importante

### B3. Rate limit compartido

**Dónde:** `modules/auth/auth.routes.ts` y `modules/community/community-rate-limit.ts`.

**Qué pasa:** `express-rate-limit` usa el store en memoria. En Vercel cada instancia lleva su propio contador, así que el límite de login (y el de comentarios y denuncias) casi no protege contra fuerza bruta.

**Qué cambiar:** un store compartido. Opciones: `rate-limit-postgresql` (usa la base que ya tienen) o Upstash Redis (`@upstash/ratelimit`, tiene plan gratis).

### B4. Swagger público

**Dónde:** `src/app.ts`, líneas 100-106 (también en `main`, o sea en producción).

**Qué pasa:** `/docs` muestra el mapa completo de la API de admin a cualquiera.

**Qué cambiar:** deshabilitarlo cuando `NODE_ENV === "production"` o protegerlo con `authenticate`.

### B5. Email de confirmación de compra

**Qué pasa:** no hay envío de mails en `modules/commerce/`. El comprador solo recibe el comprobante de Mercado Pago, sin número de pedido ni link de seguimiento. Si cierra la pestaña antes de volver al sitio, no tiene cómo seguir su compra.

**Qué cambiar:** al pasar a `PAID`, mandar un mail con Resend (ya está configurado para Comunidad) con el número de pedido, el detalle y el link `https://fiestasreligiosas.com/pedido/{orderId}`. Lo mismo al reintegrar y al cancelar.

### B6. Historial de moderación legible

**Qué pasa:** `moderationActions` trae `adminId`, pero no quién es.

**Qué cambiar:** incluir `admin: { id, name, email }` en cada acción.

### B7. Ficha de usuario

**Contrato:**

`GET /admin/community/users/{id}` →
```json
{
  "data": {
    "id": "…", "email": "…", "username": "…", "displayName": "…",
    "status": "ACTIVE", "suspendedUntil": null, "suspensionReason": null,
    "canPublishDirectly": false, "createdAt": "…", "emailVerifiedAt": "…",
    "counts": { "posts": 0, "comments": 0, "reportsReceived": 0, "reportsMade": 0 },
    "recentPosts": [ { "id": "…", "slug": "…", "title": "…", "status": "PUBLISHED", "createdAt": "…" } ],
    "recentComments": [ { "id": "…", "postId": "…", "postTitle": "…", "body": "…", "removedAt": null, "createdAt": "…" } ],
    "moderationActions": [ { "action": "SUSPEND", "note": "…", "createdAt": "…", "admin": { "name": "…" } } ]
  }
}
```

### B8. Motivo de la suspensión

**Qué pasa:** el frontend pide el motivo, pero `POST /admin/community/users/{id}/suspend` solo acepta `{ until }`.

**Qué cambiar:** aceptar `{ until, reason }` (reason 1–500), guardarlo y devolverlo en el listado y en la ficha.

### B9. Suspender desde una denuncia

**Qué pasa:** el grupo de denuncias no trae al autor del contenido.

**Qué cambiar:** agregar `authorId` y `authorUsername` a cada grupo de `GET /admin/community/reports`. Con eso el frontend suma el botón "Suspender autor" (usa el `suspend` existente).

### B10. Estadísticas de moderación

**Contrato:** `GET /admin/community/stats` → `{ data: { pendingPosts, openReports, suspendedUsers, publishedToday } }`.
Hoy el frontend las calcula con listados de hasta 100 elementos y salen aproximadas.

### B11. Historial de denuncias

**Contrato:** `GET /admin/community/reports?status=OPEN|RESOLVED&page=&pageSize=`. Para las resueltas, incluir `resolution: "DISMISS" | "REMOVE_CONTENT"`, `resolvedAt` y `resolvedBy: { name }`.

### B12. Pedidos: estado de envío y dirección

**Contrato:**

| Método | Path | Body | Respuesta |
|---|---|---|---|
| PATCH | `/admin/orders/{id}/status` | `{ status: "PREPARING" \| "SHIPPED" \| "DELIVERED", trackingNumber?, note? }` | pedido |
| POST | `/public/checkout` | agregar `shipping: { type: "home" \| "branch" \| "pickup", address?: { street, number, floor?, city, province, postalCode }, branchId? }` y `customer.dni` | igual que hoy |

Sin esto, los pedidos se gestionan por fuera del panel (WhatsApp o email).

### B13. Botón de arrepentimiento

Obligatorio para vender online (Res. 424/2020, confirmarlo con quien lleve lo legal).

**Contrato:**
- `POST /public/orders/{orderId}/withdrawal` con `{ email, reason? }` → `{ data: { code, createdAt } }` (código de trámite para el comprador) y mail al vendedor.
- `GET /admin/withdrawals?page=&pageSize=` → listado para el panel.

---

## 🟢 Mejora

- **B14. Chequeo de `Origin`.** Con `SameSite=lax`, `preview.fiestasreligiosas.com` y `fiestasreligiosas.com` cuentan como el mismo sitio y la cookie viaja entre ellos. Validar `Origin` contra `CORS_ORIGIN` en POST, PATCH y DELETE.
- **B15. Expiración de pedidos.** Depende del cron de GitHub Actions (`expire-orders.yml`, cada 15 min), que GitHub atrasa o saltea con carga. Usar Vercel Cron, o expirar los vencidos también al iniciar un checkout.
- **B16. Endpoints de orden en un paso.** `PUT /admin/{celebrations|timelines|videos|social-links}/reorder` y `PUT /admin/celebrations/{id}/images/reorder` con `{ ids }`. Hoy el frontend hace N PATCH.
- **B17. `GET /admin/social-links`.** Hoy el panel usa el público.
- **B18. Exportar mis datos (Ley 25.326).** `GET /me/export` → JSON con perfil, publicaciones, comentarios y "me gusta".
- **B19. Borrar comentario propio.** `DELETE /community/posts/{id}/comments/{commentId}` (autor).
- **B20. Roles finos.** Un rol `MODERATOR` que pueda moderar Comunidad sin acceso a reintegros ni a la tienda.

---

## Orden sugerido

1. B1 (reintegro) y B4 (Swagger): son cambios chicos y cierran riesgos reales.
2. B2 (moderar lo publicado) y B3 (rate limit).
3. B5 (email de compra), B12 (envío) y B13 (arrepentimiento): necesarios antes de abrir la tienda al público.
4. B6 a B11: completan el panel de moderación.
5. El resto.
