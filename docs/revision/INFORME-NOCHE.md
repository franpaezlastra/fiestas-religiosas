# Informe de la noche

Rama `revision-claude` (sale de `fase-2`). **No se hizo push, merge ni rebase.** `main` y `fase-2` no se tocaron.
Todos los commits pasaron `npm run lint` (0 errores, 0 warnings) y `npm run build`.

**Resumen corto.** Todos los formularios del panel están hechos de nuevo con las mismas piezas:
los errores salen en castellano al lado del campo, lo técnico se completa solo y no se ve, y
hay "Ver en el sitio". En el camino aparecieron **11 errores que hacían perder datos o fallar
guardados** (lista en la sección 1.1). Ninguno se veía porque el panel de contenido no tiene
simulación y no hay usuario admin de preview. Para encontrarlos armé un **backend falso** que
valida con los esquemas reales del socio, y un **recorrido automático**: 22 pasos de contenido
y 5 de las pantallas simuladas, todos OK.

---

## 1. Qué se hizo, por fase

### 1.1 Errores encontrados y arreglados (los más importantes)

| # | Pantalla | Qué pasaba | Arreglo |
|---|---|---|---|
| 1 | Todas las de contenido | Guardar **borraba el inglés**: el PATCH con `translations` reemplaza todos los idiomas y el panel mandaba solo `es`. | Se reenvían los otros idiomas tal como estaban (`utils/traducciones.js`). |
| 2 | Redes | **Editar una red fallaba siempre** (400: faltaba `displayOrder`). | Se manda el orden que ya tenía. |
| 3 | Libros | Las **personas del libro se perdían** al editar: el esquema de update las saca del PATCH sin avisar. | Van por `POST/PATCH/DELETE /admin/books/:id/people`. |
| 4 | Libros | Al abrir un libro llamaba a `GET /admin/books/:id`, **que no existe**. | Usa el listado, que ya trae todo. |
| 5 | Libros | Se borraban los **epígrafes de las fotos** y el orden de fotos/autores chocaba con el único por rol. | Se conservan y el orden se cuenta por rol. |
| 6 | Fiestas | La **descripción** se escribía pero el backend no tiene ese campo: se perdía. | Campo quitado (pedido al backend, abajo). |
| 7 | Fiestas, Cronologías | **Reordenar** (fotos de una fiesta, cronologías) chocaba con el orden único de la base. | Dos pasadas: primero a números provisorios y después a los finales. |
| 8 | Personas, Cronologías | Se podían guardar **dos fotos principales**. | Siempre una sola. |
| 9 | Personas | Cada guardado **borraba y recreaba** el vínculo con el libro. | PATCH si es el mismo libro. |
| 10 | Videos | Editar **perdía la hora** de publicación en YouTube. | Se manda la original si no se cambió la fecha. |
| 11 | Imágenes | **No se podía borrar un texto** (fotógrafo, título…); un año mal escrito viajaba como NaN. | Se manda vacío; el año se valida. |

También: los errores del backend con código propio (`MAP_COORDINATES_REQUIRED`, `BOOK_COVERS_REQUIRED`,
`MEDIA_IN_USE`, etc.) ahora tienen mensaje en castellano, y van al campo que los causó.

### 1.2 Fase 0 y 0.5: recorrido y flujos

La tabla completa de flujos (✅/🔧) está en `PROGRESO.md`. Resumen:
- Contenido (fiestas, personas, cronologías, videos, libros, imágenes, redes): todo 🔧 o ✅ contra el **backend falso** (valida con los Zod reales). No hay ⛔: todo lo que el panel usa existe en el backend.
- Novedades, Conferencias, Tienda, Pedidos y Comunidad: ✅ en simulación.
- Tienda con el backend real (producto de libro): **sin probar en pantalla** (no hay admin de preview y el backend falso no tiene tienda). Se probó el código que convierte el precio.
- No se canceló ni devolvió ningún pedido, ni simulado. Todo lo creado en las pruebas empieza con `[PRUEBA]`.

### 1.3 Fase 1: piezas compartidas (`src/admin/`)

| Pieza | Qué hace |
|---|---|
| `components/AdminSlugField` + `hooks/useSlugAutomatico` | "Dirección web" que se arma sola con el nombre. Al editar algo existente no cambia; "Cambiar" avisa que el link viejo deja de andar. Si está repetida, botón "Usar «…-2»". |
| `AdminField` (en `AdminForm.jsx`) | Etiqueta con solo el nombre del campo; error en rojo debajo; contador de caracteres; `aria-invalid`/`aria-describedby`. |
| `AdminResumenErrores` | Arriba del formulario: "Faltan 2 datos: Nombre y Provincia." |
| `AdminOpcionesAvanzadas` | Sección plegada "Más opciones" para lo que casi nunca se toca. Se abre sola si adentro hay un error. |
| `hooks/useAdminFormulario` | `erroresDeApi` (error del backend → campo), `enfocarPrimerError`. |
| `AdminModal` | Ctrl/Cmd+S guarda. El foco vuelve al botón que lo abrió. |
| `AdminSelectorMedia` | Elegir fotos **viéndolas** (antes era una lista de nombres de archivo), con búsqueda y subida ahí mismo. |
| `AdminSubirImagenes` | Arrastrar y soltar, vista previa, barra de progreso y los límites reales (5 fotos, 4 MB por subida). |
| `AdminEstadoPublicacion` | "Borrador / Publicado" como dos opciones explicadas. |
| `AdminSelectBuscable` | Desplegable donde se escribe para buscar (personas y fiestas en Libros). |
| `AdminListado` | Columna "Actualizado" ("hoy", "hace 3 días") y "↗ Ver en el sitio". |
| `AdminToast` | Aviso con link ("Ver en el sitio"). |

### 1.4 Fase 2: cómo quedó cada formulario

- **Fiestas.** Secciones: Lo básico (nombre, provincia, localidad, texto de la ficha, estado) · Fecha (tipo de fecha en palabras, día y mes; el texto "31 de agosto" o "Del 3 al 8 de mayo" se arma solo) · Lugar y mapa (un solo campo para pegar las coordenadas o el link de Google Maps, con botón para buscar el lugar) · Fotos · En el libro · Más opciones. **Con nombre, provincia y fecha alcanza para crearla.** Publicar sin foto o sin ubicación marca esos campos antes de mandar.
- **Personas.** Lo básico · Biografía · Fechas y lugar (país en lista, no "código ISO") · Fotos (se guardan con "Guardar", "Hacer principal") · En el libro (número en el mapa de santos) · Más opciones.
- **Cronologías.** Sin el "código" técnico (se arma solo). Cada hito con su fecha en palabras, foto elegida viéndola y "Se ve en el sitio". Los errores de un hito salen en ese hito.
- **Videos.** Se pega el link de YouTube: se ve el video y el **título se completa solo**. La duración se escribe como 4:05.
- **Libros.** Lo básico (título, subtítulo, ISBN con ayuda de dónde encontrarlo, editorial, descripción, estado) · Tapa y fotos (tapa y contratapa viéndolas; otras fotos con "qué muestra") · Autores y colaboradores (buscador + "qué hizo") · Personas del libro (buscador, número siguiente automático) · Fiestas del libro (número en el mapa) · Datos de la edición (plegado).
- **Imágenes.** Subir arrastrando; si es una sola foto, se abre para ponerle título y "Qué se ve en la foto" (antes "Texto alt"). Buscador por título, fotógrafo o año.
- **Novedades y Conferencias.** Ya estaban bien armadas; ahora los errores salen en rojo en el campo (antes reemplazaban la ayuda en gris), con resumen y foco. Novedades avisa antes que no se puede publicar sin texto (el backend real lo rechaza).
- **Tienda (producto de libro).** Precio como se escribe acá (15.000 o 15.000,50) y muestra cómo queda cobrado; medidas con coma (21,5); código del producto automático `LIBRO-<TÍTULO>`.
- **Redes.** Acepta @usuario o el link; solo ofrece las redes que faltan.

### 1.5 Fase 3: listados y navegación

- **Inicio**: "+ Cargar una fiesta" (abre el formulario vacío), "Moderar comunidad (N pendientes)", "Pedidos para preparar (N)" (abre Pedidos filtrado). Sin "Dashboard", "docs API" ni "Cloudinary". Si no se puede leer el contenido, lo dice en vez de mostrar todo en 0.
- **Listados**: búsqueda y filtro por estado en todos; "Actualizado"; "↗ Ver en el sitio" en lo publicado que tiene página.
- **Celular**: los formularios se abren como hoja de abajo con los botones siempre visibles; en las tablas, la columna de botones queda fija a la derecha.
- **Accesibilidad**: "Saltar al contenido", etiquetas bien asociadas, botones de fila con nombre ("Editar Gauchito Gil"), foco al primer error y de vuelta al cerrar.

### 1.6 Fase 4: refactor (piloto)

- `hooks/useAdminCrud` (abrir/cerrar, cambios sin guardar, errores con foco, archivar con "Deshacer") y `components/ModoOrdenar`. **Videos** usa los dos; **Fiestas** y **Cronologías** usan `ModoOrdenar`. Mismo comportamiento (probado).

---

## 2. Decisiones

- **Backend falso para probar el contenido** (`scripts/e2e/backend-falso.mjs`), porque no hay admin de preview y el panel de contenido no tiene simulación. Carga los esquemas Zod del socio, así que si el front manda algo que el real rechaza, el falso también.
- Las fotos de Personas e hitos se guardan con "Guardar" (antes, agregar una foto guardaba toda la ficha sin preguntar).
- El código interno de una cronología sale de la dirección web.
- El título de los videos viene de YouTube (oEmbed público, sin clave ni backend).
- Libros no tiene dirección web (el backend no tiene slug): no hay campo de dirección ni "Ver en el sitio". Cronologías tampoco tiene "Ver en el sitio" por fila (no hay una página por cronología).
- Publicar un libro sin tapa ahora marca los campos; antes ofrecía pasarlo a borrador y no quedaba claro.
- No se cambió ningún contrato: mismos endpoints y nombres de campo. Las firmas de los `*Mock.js` siguen iguales.
- `git am` de los parches sin `--keep-cr` (con `--keep-cr` fallaba por los finales de línea; el resultado es idéntico a los archivos del revisor).

## 3. Pendiente y por qué

- **`useAdminCrud` en Fiestas, Personas, Cronologías y Libros**: el guardado de esas páginas mezcla galería, libro y traducciones; migrarlo de noche era más riesgo que beneficio. Videos queda de ejemplo.
- **`GaleriaDesdeMedia`**: no se hizo. Las galerías ya usan `AdminSelectorMedia`, que resuelve lo principal (elegir viendo).
- **Probar Tienda con el backend real**: hace falta un usuario admin de preview.
- **"Ver en el sitio" con la página exacta** para personas y cronologías: hoy lleva a la sección (Santos), no a la persona.
- Las tarjetas de números del inicio ocupan mucho en el celular (una debajo de otra). Es cosmético.

---

## 4. Lo que falta en el backend (para pasarle al socio)

Mismo formato que `PEDIDOS-AL-BACKEND.md`, numerados a continuación (B21 en adelante). Ninguno bloquea: el front ya funciona sin ellos.

### B21. Descripción de la fiesta

**Qué pasa:** `CelebrationTranslation` no tiene `description`. El panel la pedía y se perdía sin aviso. Hoy el campo está escondido.

**Contrato que espera el frontend:** `description: string | null` (texto largo) en cada traducción de `POST/PATCH /admin/celebrations` y en `GET /public/celebrations`.

**Pantalla:** Admin → Fiestas (sección "Lo básico") y la ficha de la fiesta.

### B22. Detalle de un libro

**Qué pasa:** no existe `GET /admin/books/:id`. El panel usa el listado, que alcanza mientras haya pocos libros.

**Contrato:** `GET /admin/books/:id` → `{ data: book }` con el mismo `bookInclude` del listado.

**Pantalla:** Admin → Libros (editar).

### B23. Poder borrar el año de una foto

**Qué pasa:** en `PATCH /admin/media/:id`, `takenYear` es `optional` pero no `nullable`: un año mal cargado no se puede borrar.

**Contrato:** aceptar `takenYear: null` (y, por coherencia, `null` en `photographer` y `rightsHolder`).

**Pantalla:** Admin → Imágenes (hoy avisa "se puede cambiar pero no borrar").

### B16 (ya pedido) y B17 (ya pedido)

- `PUT .../reorder` para fiestas, cronologías, videos, redes y fotos de una fiesta: hoy el front manda un PATCH por elemento, en dos pasadas para no chocar con el orden único. Funciona, pero son muchas llamadas.
- `GET /admin/social-links`: hoy Redes lee la lista pública.

### Nota sobre la simulación

El login simulado (`admin@prueba.com`) no crea sesión en ningún backend: en simulación, las pantallas de contenido quedan vacías. El inicio ahora lo avisa. No es un pedido al backend: para probar contenido sin preview está el backend falso.

---

## 5. Cómo probarlo mañana

Desde `frontend/`, en Git Bash:

```bash
git switch revision-claude
npm install

# Terminal 1: backend falso (toma datos de los GET públicos de preview)
node scripts/e2e/backend-falso.mjs

# Terminal 2: el front, con la tienda/comunidad/novedades/conferencias simuladas
API_PROXY_TARGET=http://localhost:8787 VITE_USE_MOCKS=true VITE_COMMUNITY_MOCKS=true \
VITE_NOVEDADES_MOCKS=true VITE_CONFERENCIAS_MOCKS=true npx vite --port 5174
```

Entrá a `http://localhost:5174/admin` con `admin@prueba.com` (cualquier contraseña) y probá, en este orden:

1. **Inicio** → "+ Cargar una fiesta". Escribí solo el nombre, elegí provincia, día y mes → "Crear fiesta". Tiene que guardarse y la dirección web armarse sola.
2. Creá otra con **el mismo nombre**: la dirección se marca en rojo con el botón "Usar «…-2»".
3. Editá una fiesta y cambiá el nombre: **la dirección no cambia**. Tocá "Cambiar" para ver el aviso.
4. Elegí "Publicado" en una fiesta sin foto: se marcan **Foto principal** y **Ubicación** en rojo y el foco va al primero.
5. **Libros** → editá el libro, intercambiá los números de dos personas y guardá (antes fallaba).
6. **Videos** → "+ Nuevo video", pegá un link de YouTube: el título aparece solo.
7. **Redes** → editá Instagram y guardá (antes fallaba siempre).
8. **Imágenes** → arrastrá una foto: se abre para ponerle título.
9. Probá Ctrl+S dentro de cualquier formulario, y Escape para cerrar.
10. Achicá la ventana a celular y abrí un formulario y una tabla.

Recorridos automáticos (con las dos terminales andando):

```bash
CHROME_PATH=... node scripts/e2e/panel-contenido.mjs http://localhost:5174    # 22 pasos
CHROME_PATH=... node scripts/e2e/panel-simulacion.mjs http://localhost:5174   # 5 pasos
```

`CHROME_PATH` solo hace falta si Playwright no tiene su Chromium instalado.

**Para mergear**: revisar los commits uno por uno (`git log fase-2..revision-claude`); cada uno es una tarea y se puede descartar por separado.
