# Auditoría de punta a punta — 18/12/2026

Alcance: frontend `revision-claude` contra el backend `preview` (`bdb02c9`).
Probado en preview y en un build local que apunta a la API de preview.
También se revisó qué pasaría hoy en producción.
Todo lo creado lleva el prefijo [PRUEBA] o es un pedido de prueba sin pagar.

## 1. Resumen

| Área | Estado | Bloquea salir a producción |
|---|---|---|
| Comunidad (registro, login, publicar, perfil) | Funciona en preview | Sí: el backend de producción no la tiene |
| Tienda: cotización y checkout con envío Andreani | Funciona hasta el pago | Sí: el backend de producción no tiene envíos |
| Tienda: pago con Mercado Pago (TEST) | **Sin probar**: hace falta un comprador de prueba de MP | No |
| Panel: generar etiqueta, email de seguimiento, despachar | **Sin probar**: hace falta un pedido pagado | No |
| Comunidad: comentarios, me gusta, denuncias | **Sin probar**: hace falta una publicación aprobada | No |
| Datos del vendedor en el pie (razón social, CUIT) | **Faltan** | Sí (exigencia legal) |

## 2. Qué se probó y funciona

### Comunidad (usuario real en preview)
- Registro con captcha y verificación por email (Resend con DNS propio).
- Login, perfil, avatar, cambio de contraseña, filtros y vista en celular.
- Publicar: validaciones, envío a revisión, borradores.

Errores encontrados y ya corregidos:
- El selector de santos mostraba personas que no son santos ni beatos.
- Se ofrecía Editar y Borrar en publicaciones que el backend no deja tocar.
- La pantalla prometía un aviso por email que el backend no envía.
- Una publicación pendiente abierta por enlace daba 404.
- Se aceptaban nombres de usuario como «admin».

### Tienda: envío a domicilio (API de preview, sandbox de Envia)
- Se cotiza con la dirección completa y la opción única queda elegida sola.
- Los totales coinciden: $1.000 + $75,63 = $1.075,63.
- El código postal se valida contra la provincia (la letra del CPA).
- Si cambian los datos del comprador, la cotización se borra.
- Reglas del checkout verificadas una por una:
  - sin cotización → la pide;
  - cotización de otro email → inválida;
  - misma clave y misma cotización → mismo pedido;
  - cotización ya usada → inválida;
  - cotización trucha → inválida.
- Errores por campo («falta el número»), sin stock con enlace al carrito, cotización vencida → vuelve al paso Envío.
- La página de resultado muestra el pedido pendiente con el total correcto.
- Escritorio (1280 px) y celular (375 px) sin desbordes.

### Panel de administración
- El pedido muestra la dirección de envío.
- «Generar envío Andreani» queda deshabilitado hasta que se pague.
- Mensajes para envío en curso, a revisar y fallido.

### Infraestructura
- El deploy sube los HTML al final y saltea los assets que ya están, para no dejar la página en blanco a mitad de un deploy.
- Si falta un archivo después de un deploy, la página se recarga sola una vez; si sigue fallando, muestra «Recargar».
- El contrato de la API está al día: 0 diferencias.

## 3. Lo que falta, y quién lo hace

### Vos (dueño)
1. **Pago de prueba**: en preview, comprar con una cuenta *compradora de prueba* de Mercado Pago y una tarjeta de prueba. Tefan puede tener una. Yo no puedo iniciar sesión en Mercado Pago.
2. Con ese pedido pagado, pedime que siga. Voy a generar la etiqueta, abrir el PDF, revisar que llegue el email de seguimiento y marcarlo como despachado.
3. **Datos del vendedor**: completar razón social, CUIT y domicilio. Hoy en el pie dice `[RAZÓN SOCIAL…] CUIT [XX-…]`.
4. **Captcha en producción**: crear en GitHub la variable `VITE_TURNSTILE_SITE_KEY` (Settings → Secrets and variables → Actions → Variables). Tiene que ser una clave de Turnstile que permita `fiestasreligiosas.com`. El workflow ya la lee y avisa si falta.
5. Decidir si se aprueba una publicación [PRUEBA] para probar comentarios, me gusta y denuncias. Si se aprueba, queda pública hasta que un admin la rechace.

### Tefan (backend)
Detalle en `FALTA-EN-BACKEND.md`.
- **E1** Piso o departamento: hoy va pegado a la calle. Envia acepta `reference`.
- **E2** Los pedidos viejos sin datos de envío no se pueden despachar.
- **E3** Nada marca un pedido como ENTREGADO.
- **C1–C6** Comunidad:
  - C1: no se pueden borrar publicaciones enviadas.
  - C2: no se pueden editar publicaciones rechazadas ni pendientes.
  - C3: no hay email de moderación.
  - C4: no hay nombres de usuario reservados.
  - C5: `/me/posts` no trae la portada.
  - C6: se ignora el filtro de santidad.
- Producción: desplegar el backend nuevo con:
  - las migraciones;
  - `ENVIA_ENVIRONMENT=production` y la clave real de Envia;
  - `TURNSTILE_SECRET`;
  - Resend con el dominio de producción;
  - Mercado Pago en modo real.
- Dato a tener en cuenta: el sandbox de Envia devuelve el mismo precio para cualquier dirección. Los precios reales recién se van a ver con la clave de producción.

## 4. Orden para salir a producción

Hoy `api.fiestasreligiosas.com` responde 404 en envíos y en el login de Comunidad.
Si el frontend se pasa a `main` antes que el backend, se rompen el checkout y la Comunidad.

1. Tefan despliega el backend en producción con la configuración de arriba.
2. Se verifica `POST /public/checkout/shipping-quotes` y `POST /users/auth/login` en producción.
3. Se carga `VITE_TURNSTILE_SITE_KEY` y se completan los datos del vendedor.
4. Recién ahí se pasa `revision-claude` a `main` (hoy son unos 100 commits).
5. Se hace una compra real chica de punta a punta y se anula.

## 5. Mejoras no bloqueantes
- Cada deploy de preview tarda unos 15 minutos porque vuelve a subir las imágenes. Se puede saltear lo que ya está, como se hizo con `assets/`.
- Hay dos pedidos de prueba sin pagar (`FR-2026-D83AF11E`, `FR-2026-F540E273`) que vencen solos.
- Queda una publicación [PRUEBA] pendiente (`bae648b3-…`), que solo un admin puede rechazar.
