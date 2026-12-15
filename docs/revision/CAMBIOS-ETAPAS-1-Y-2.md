# Revisión Fiestas Religiosas: etapas 1 y 2 en la rama `revision-claude`

Todo queda en una **rama nueva, `revision-claude`**, que sale de `fase-2`. `fase-2` y `main` no se tocan: si algo no te convence, borrás la rama y queda todo como estaba.

## Qué hay acá

| Archivo | Qué es |
|---|---|
| `parches/01-etapa-1.patch` | Seguridad del deploy, proxy de desarrollo, sesión vencida, reintegros sin duplicar, borrador por usuario y seguimiento del pago. |
| `parches/02-etapa-2.patch` | Panel: paginación en el servidor, denuncias más rápidas, motivo de suspensión, Comunidad partida en archivos, errores en castellano y aviso de cambios sin guardar. |
| `archivos-modificados.zip` | Los 28 archivos ya modificados, por si los parches no entran. |
| `PEDIDOS-AL-BACKEND.md` | Lo que tiene que hacer tu socio, con prioridades y contratos. |
| `PROMPTS-CURSOR.md` | El prompt de la etapa 3 (refactor) y uno para revisar todo. |

## Cómo crear la rama

**Opción 1: que lo haga Claude Code en Cursor.** Copiá la carpeta `parches` dentro de `frontend/` y pegale esto:

```
Creá una rama nueva para revisar cambios sin tocar fase-2:
1. git status: si hay cambios sin commitear, pará y avisame (no los descartes).
2. git checkout fase-2
3. git checkout -b revision-claude
4. git am --keep-cr parches/01-etapa-1.patch parches/02-etapa-2.patch
   Si hay conflictos porque fase-2 cambió después del commit 3e4349a, resolvelos conservando
   lo mío y lo del parche, y seguí con `git am --continue`.
5. Borrá la carpeta parches/ (no la commitees).
6. npm run lint y npm run build. Mostrame el resultado y `git log --oneline -3`.
No hagas push ni merge.
```

**Opción 2: a mano**, en la terminal, desde `frontend/`:

```
git checkout fase-2
git checkout -b revision-claude
git am --keep-cr parches/01-etapa-1.patch parches/02-etapa-2.patch
```

**Para volver atrás:** `git checkout fase-2` y `git branch -D revision-claude`.

## Qué se comprobó

- `npm run lint`: sin errores ni warnings. `npm run build`: OK.
- Los parches aplican limpio sobre `fase-2` (`3e4349a`) y el resultado es idéntico a lo que probé.
- Lo abrí en un navegador real, en simulación y con un backend falso que responde como el de preview:
  - **Sesión vencida:** un 401 en el panel lleva a `/ingresar` con "Tu sesión venció" y, al volver a entrar, a la misma pantalla.
  - **Usuarios:** con 45 usuarios muestra "1–20 de 45", "Siguiente" pide la página 2 y la búsqueda va al servidor.
  - **Pedidos:** con 57 pedidos muestra "1–20 de 57", y las tarjetas de arriba cuentan sobre el total, no solo sobre la página.
  - **Denuncias:** la lista se carga sin pedir el detalle de cada grupo. Al expandir uno se hace una sola consulta.
  - Sin errores de JavaScript en la consola.

No lo probé contra el backend real de preview, porque desde acá no tengo acceso a internet fuera de npm. Es lo primero que conviene hacer (ver "Cómo probarlo").

## Qué cambió

### Etapa 1

1. **Deploy** (`.github/workflows/deploy-donweb.yml`): verifica el certificado TLS y corta si no puede cifrar la sesión.
2. **`npm run dev`** apunta a preview. Para usar producción hay que pedirlo con `API_PROXY_TARGET`, y en ese caso el panel muestra una franja roja.
3. **Sesión vencida:** cualquier 401 en `/admin` lleva a `/ingresar` con el aviso, y después vuelve a la misma pantalla.
4. **Reintegros y cancelaciones:** una `Idempotency-Key` por intención, no por clic. Mientras hay un reintegro en proceso, el botón no aparece.
5. **Borrador de publicación por usuario:** en una compu compartida, una cuenta no ve el de otra.
6. **Resultado del pago:** espera hasta 2 minutos, muestra "Seguir mi pedido" y no promete un email que todavía no existe.
7. **Lint:** corregidos los 2 warnings de `AdminConfirm.jsx`.

### Etapa 2

1. **Paginación en el servidor** (hook nuevo `useServerPagination`):
   - **Cola de Comunidad:** página de 20 y total real. Antes se cortaba en 100. La búsqueda filtra la página, porque el backend no busca en la cola.
   - **Usuarios:** búsqueda y páginas en el servidor. El filtro Activos/Suspendidos se aplica sobre la página y lo avisa, porque el backend no filtra por estado.
   - **Pedidos:** páginas, búsqueda por número o email y filtro por estado en el servidor. Las tarjetas cuentan sobre el total.
2. **Denuncias:** antes cada carga hacía hasta 100 consultas en paralelo. Ahora el detalle (motivos y denunciantes) se pide al expandir el grupo.
3. **Motivo de suspensión:** se dejó de pedir, porque el backend no lo guarda y el admin creía que quedaba registrado. El modal lo aclara. Cuando tu socio lo agregue (B8), se activa con `motivoSuspension: true`.
4. **Comunidad del panel partida:** `CommunityTabs.jsx` pasó de 868 líneas a 12. Ahora hay `TabCola`, `TabDenuncias`, `TabUsuarios`, `TabPalabras` y `compartido`.
5. **Errores en castellano en todo el sitio** (`services/errores.js`). Nunca más un mensaje del backend en inglés. Sin conexión ya no sale "Failed to fetch".
6. **Cambios sin guardar:** si hay un modal con cambios, cerrar la pestaña o recargar pide confirmación.

La simulación (`VITE_USE_MOCKS`, `VITE_COMMUNITY_MOCKS`) sigue andando: actualicé los mocks con las mismas firmas.

## Cómo probarlo

Con `npm run dev`, que ahora apunta a preview:

1. Entrá al panel y recorré Comunidad (Cola, Denuncias, Usuarios) y Pedidos. Mirá que pagine y busque.
2. **Sesión vencida:** abrí DevTools → Application → Cookies, borrá la cookie de sesión y tocá cualquier sección. Te tiene que llevar a `/ingresar` con el aviso.
3. **Deploy:** mergealo primero a una rama de prueba. Si falla con "Certificado TLS inválido", poné en el secreto `FTP_SERVER` el host que figura en el certificado de DonWeb (preguntale a su soporte). **No vuelvas a desactivar la verificación.**

## Antes de hacer merge a `fase-2`

- Los cambios del deploy y del proxy (etapa 1, puntos 1 y 2) conviene llevarlos también a `main`, que es lo que está publicado.
- Pasale `PEDIDOS-AL-BACKEND.md` a tu socio. Lo más urgente es B1 (reintegro duplicado) y B4 (Swagger público).

## Lo que falta

- **Etapa 3 (refactor del panel de contenido):** el prompt está en `PROMPTS-CURSOR.md`. No la hice porque toca 5 páginas grandes que funcionan, y conviene que primero pruebes y apruebes lo de esta rama.
- **Todo lo que depende del backend** está en `PEDIDOS-AL-BACKEND.md`. Cuando tu socio lo agregue, el frontend ya tiene la UI escondida detrás de `COMMUNITY_CAPS` y `SHOP_CAPS`.
- **Antes de abrir la tienda:** los datos del vendedor en los textos legales (placeholders `[RAZÓN SOCIAL]` y `CUIT`) y el botón de arrepentimiento.
