# Cómo actualizar el contrato con el backend

El frontend se verifica contra `docs/revision/contrato-api.json`, que se genera desde el backend
del socio (`teraclitos96/fiestas-religiosas-backend`, rama `preview`). El JSON está commiteado:
el CI (`.github/workflows/contrato.yml`) lo usa sin necesitar el backend.

## Cuando el socio cambia el backend

Desde `FiestasReligiosas/` en Git Bash:

```bash
# 1. Traer la última versión de preview (backend-preview es solo lectura: push deshabilitado)
cd backend-preview
git pull                  # rama preview
git log --oneline -1      # anotá el commit

# 2. Regenerar el contrato
cd ../frontend
node scripts/contrato/generar.mjs
#   → docs/revision/contrato-api.json y la tabla de docs/revision/CONTRATO-API.md
#   Si avisa que falta o sobra una entrada en scripts/contrato/respuestas.json
#   (forma de respuestas y errores, mantenido a mano), completala leyendo el
#   repository/servicio del endpoint nuevo y volvé a correr.

# 3. Verificar el frontend contra el contrato nuevo
npm run contrato:verificar
#   exit 0 = todo bien. exit 1 = el detalle está en docs/revision/DIFERENCIAS-CONTRATO.md

# 4. Commitear contrato y diferencias juntos
git add docs/revision/contrato-api.json docs/revision/CONTRATO-API.md \
        docs/revision/inventario-front.json docs/revision/DIFERENCIAS-CONTRATO.md \
        scripts/contrato/respuestas.json
git commit -m "Contrato: actualizar a backend preview <commit>"
```

Si `backend-preview/` no existe todavía:

```bash
git clone --branch preview https://github.com/teraclitos96/fiestas-religiosas-backend.git backend-preview
cd backend-preview && git remote set-url --push origin NO_PUSH
```

Para generar desde otra copia: `BACKEND_REF=../otra-carpeta node scripts/contrato/generar.mjs`.

## Qué hacer si `contrato:verificar` falla

| Tipo | Qué significa | Qué hacer |
|---|---|---|
| `PATH_INEXISTENTE` | El front llama una ruta que el backend no tiene | Corregir la ruta, o esconder la función con su `capacidades`/`*_CAPS` y anotarla en `FALTA-EN-BACKEND.md`. No inventar endpoints. |
| `METODO_DISTINTO` | Existe la ruta con otro método | Usar el método del contrato. |
| `CAMPO_RECHAZADO` / `CAMPO_IGNORADO` | El body manda un campo que el esquema rechaza (400) o descarta en silencio (se pierde el dato) | Sacar el campo o mandarlo por el endpoint correcto. |
| `FALTA_OBLIGATORIO` | Falta un campo obligatorio | Agregarlo. |
| `CAMPO_RESPUESTA_INEXISTENTE` | Se lee de la respuesta un campo que no viene | Leer el campo correcto o derivarlo. |

`scripts/contrato/excepciones.json` es solo para falsos positivos del extractor, cada uno con su
motivo. No se usa para tapar diferencias reales.

## Requisitos

- Node 22.13 o más (los scripts usan el type stripping de Node para importar los esquemas Zod).
- `generar.mjs` instala `zod` (la misma versión que el backend) en `scripts/e2e/.deps/`, que está
  en `.gitignore`. Hace falta red la primera vez.
- Los scripts usan `acorn`, que llega como dependencia de ESLint (no está declarado en
  `package.json`). Si alguna vez falta, agregarlo como devDependency.
