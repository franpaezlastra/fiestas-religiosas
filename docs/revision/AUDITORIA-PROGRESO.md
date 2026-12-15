# Auditoría de integración — avance

Si la sesión se corta: leer este archivo y seguir desde el primer casillero sin marcar.

## Reglas vigentes
- Solo se modifica `frontend/` (rama `revision-claude`). `backend-preview/` es solo lectura (push bloqueado: `NO_PUSH`). `backend/` y `referencia-backend-fase2/` no se usan.
- Sin push, merge, rebase ni despliegues. Contra `api-preview` solo GET públicos.
- Un commit por cambio; antes, `npm run lint` (0/0) y `npm run build`.
- Handoff vigente: `frontend/docs/AGENT_HANDOFF.md` (el de `docs/` en la raíz es histórico).

## Fase 0 — preparación (hecha 15/12/2026)
- [x] `backend-preview/` clonado de `teraclitos96/fiestas-religiosas-backend`, rama `preview`, commit **`d08cc28`** ("Trigger preview deployment", commit vacío: mismo código que `b81eb7f`). Push deshabilitado.
- [x] Verificado: `referencia-backend-fase2/` es idéntico a `b81eb7f` salvo `.env.example`. O sea, la revisión nocturna validó contra el código correcto.
- [x] `frontend/`: sin cambios pendientes (no hizo falta el commit "Guardado antes de la auditoría"). Rama `revision-claude` en `9f22834`, 34 commits por delante de `fase-2`. `npm install` OK, `npm run lint` 0 errores / 0 warnings, `npm run build` OK.
- [x] Disco: 14 GB libres en C: (más de 2 GB).
- [x] Base local: **no disponible.** Docker Desktop instalado pero el motor no corre; no hay servidor Postgres (la carpeta `C:\Program Files\PostgreSQL\17` solo tiene `data`). Se intentó Postgres embebido por npm y la instalación fue rechazada por el control de permisos. Decisión: lo que depende de una base real (reemplazo de listas anidadas, órdenes únicos, upsert de redes) se verifica leyendo services/repositories de Prisma y se marca "sin probar en vivo".
- [x] El backend falso (`scripts/e2e/backend-falso.mjs`) ahora toma los esquemas de `../backend-preview` (variable `BACKEND_REF` para cambiarlo).

## Fase 1 — contrato real
- [ ] `docs/revision/CONTRATO-API.md`
- [ ] `scripts/contrato/generar.mjs` → `docs/revision/contrato-api.json`

## Fase 2 — inventario y verificación
- [ ] `scripts/contrato/inventario.mjs`
- [ ] `scripts/contrato/verificar.mjs` + `npm run contrato:verificar`
- [ ] `docs/revision/DIFERENCIAS-CONTRATO.md`

## Fase 3 — pedidos repetidos
- [ ] Medición con Playwright sobre build de producción (antes)
- [ ] `docs/revision/PEDIDOS-REPETIDOS.md`

## Fase 4 — correcciones
- [ ] Diferencias de contrato
- [ ] Pedidos repetidos
- [ ] `docs/revision/FALTA-EN-BACKEND.md`
- [ ] `contrato:verificar` limpio y sin repeticiones

## Fase 5 — revisión de commits anteriores (revisor independiente)
- [ ] `docs/revision/REVISION-COMMITS.md`

## Fase 6 — que no vuelva a pasar
- [ ] `.github/workflows/contrato.yml`
- [ ] `docs/revision/COMO-ACTUALIZAR-CONTRATO.md`

## Fase 7 — informe
- [ ] `docs/revision/INFORME-AUDITORIA.md` + commit "Informe de la auditoría"

## Decisiones
- Los subagentes no hacen commits: dejan los archivos y el coordinador hace lint, build y commit (evita choques en el índice de git trabajando en paralelo).
