# Tarea para la noche: panel de administración más intuitivo

Este documento es el encargo completo. Leelo entero antes de empezar.
Llevá el avance en `docs/revision/PROGRESO.md`: creálo al empezar y marcá cada tarea al terminarla. Si la sesión se corta, al retomar leé ese archivo y seguí desde donde quedó.

---

## Contexto

- Proyecto: sitio del libro *Peregrinos. 80 fiestas populares argentinas* (Fiestas Religiosas).
- Estás en `frontend/`, rama **`revision-claude`**. Esa rama sale de `fase-2` y ya tiene las etapas 1 y 2 de una revisión anterior:
  - sesión vencida;
  - paginación en el servidor;
  - denuncias;
  - errores en castellano;
  - reintegros idempotentes, etc.
- Stack: React 18, Vite, Redux Toolkit, Tailwind 4, react-router 6 (`BrowserRouter`). Sin librería de componentes: el kit del panel está en `src/admin/components/` (`AdminForm.jsx`, `AdminModal.jsx`, `AdminConfirm.jsx`, `AdminToast.jsx`, `AdminButton.jsx`, `AdminSortableList.jsx`).
- Documentación:
  - `docs/revision/CONTEXTO-REVISION.md` describe rutas, endpoints, panel y deuda técnica. **Leé las secciones 5, 6 y 10.**
  - `docs/revision/PEDIDOS-AL-BACKEND.md` lista lo que le falta al backend. No es tu tarea.
- Backend de referencia (solo lectura): `../referencia-backend-fase2/`. Ahí están los esquemas Zod que dicen qué campos son obligatorios y con qué formato, por ejemplo `src/modules/celebrations/celebration.schemas.ts`, `people/people.schemas.ts`, `timelines/…`, `videos/…`, `books/…`, `commerce/commerce.schemas.ts`. **Antes de cambiar un formulario, mirá el esquema de su recurso.**
- Quien usa el panel no es programador: carga fiestas, personas, fotos y libros, y modera la comunidad. Todo tiene que poder entenderse sin saber qué es un "slug", un "ID" o un "displayOrder".

---

## Objetivo principal

**Primero: todo lo que existe en el backend tiene que funcionar de punta a punta** contra el backend de preview (`https://api-preview.fiestasreligiosas.com`, que es al que apunta `npm run dev`). Se trabaja **solo con los endpoints que ya existen**: son los que figuran como existentes en `CONTEXTO-REVISION.md` §5.2, y la verdad final está en `../referencia-backend-fase2/src/app.ts` y sus `*.routes.ts`. Lo que necesita un endpoint que no existe queda oculto (con los flags `*_CAPS`, como ya se hace) y anotado. No se inventan endpoints.

Después: que cargar y editar contenido en el panel sea rápido y obvio:
- el panel completa solo todo lo que se puede deducir;
- muestra solo lo necesario;
- explica los errores en castellano y en el lugar donde están.

---

## Reglas (no negociables)

1. Trabajá **solo en `frontend/`** y en la rama `revision-claude`. **No hagas push, merge ni rebase.** No toques `../referencia-backend-fase2/`, `../backend/` ni ningún `.env`.
2. **Usá solo los endpoints que existen hoy.** Si un botón o una pantalla llama a un endpoint que no existe, escondelo con su flag de capacidades y anotalo en la lista "Falta en el backend" de `PROGRESO.md`. **No cambies el contrato con el backend:** mismos endpoints y mismos nombres de campos en lo que se envía. Lo que se autocompleta se calcula en el front antes de enviar. Si algo necesita un cambio de backend, anotalo en `PROGRESO.md` y seguí con otra cosa.
3. **No agregues dependencias** salvo que sea imprescindible, y justificalo en el informe. Nada de cambiar de router, de estado ni de estilos.
4. **El modo simulación tiene que seguir andando** (`VITE_USE_MOCKS=true`, `VITE_COMMUNITY_MOCKS=true`). Si cambiás un servicio, mantené la misma firma en su `*Mock.js`.
5. **Un commit por tarea**, con un mensaje en castellano que diga qué cambió. Antes de cada commit: `npm run lint` (0 errores y 0 warnings) y `npm run build` OK. Si alguno falla, arreglalo antes de seguir. Nunca hagas commit de algo que no compila.
6. **No preguntes: decidí.** Elegí la opción más simple y segura, y anotá la decisión en `PROGRESO.md`. Si algo es riesgoso o ambiguo (borrar datos, cambiar comportamiento visible del sitio público), no lo hagas y anotalo como pendiente.
7. Todo texto visible va en **castellano rioplatense**, corto y claro. Nada de jerga técnica en labels ni hints.
8. El sitio público (`src/features/`, `src/components/` fuera de `admin`) no se toca, salvo que un cambio compartido lo requiera, y en ese caso no puede cambiar cómo se ve.
9. Si una tarea te lleva demasiado o se complica, dejala prolija (sin código a medio hacer), anotala y pasá a la siguiente.

---

## Fase 0: preparación

- [ ] `git status` limpio y rama `revision-claude`. Si no, pará y anotalo.
- [ ] `npm install`, `npm run lint`, `npm run build`. Anotá el resultado inicial en `PROGRESO.md`.
- [ ] Recorré el panel en simulación (`VITE_USE_MOCKS=true VITE_COMMUNITY_MOCKS=true npm run dev`; admin de prueba `admin@prueba.com` / `peregrina2026`) y en preview (`npm run dev` sin flags). Anotá en `PROGRESO.md` cada cosa confusa que veas en los formularios. Esa lista guía la fase 2.

## Fase 0.5: que todo ande con los endpoints que existen (prioridad 1)

Probalo **contra preview** (`npm run dev`, sin flags de simulación), con un navegador. Podés usar Playwright, que ya está en `devDependencies`: escribí los scripts en `scripts/e2e/` y no los agregues al build. Ingresá con el usuario admin de preview que te pasan en el mensaje. **Nunca escribas la contraseña en un archivo ni en un commit.**

Recorré cada flujo del panel y arreglá en el frontend todo lo que falle (errores, datos que no se ven, campos que el backend rechaza, adaptadores con la forma equivocada).

**Contenido:**
- **Celebraciones:** listar, crear, editar (traducción, horarios, ubicación), galería (agregar desde Media, editar, ordenar, quitar), vincular libro, archivar, reordenar.
- **Personas:** crear, editar, imágenes, vincular libro, archivar.
- **Cronologías:** crear con eventos e imágenes, editar, reordenar, archivar.
- **Videos:** crear desde una URL de YouTube, editar, reordenar, archivar.
- **Libros:** crear, editar colaboradores, imágenes y vínculos, archivar.
- **Media:** subir varias, editar metadatos, borrar.
- **Redes:** crear o editar por plataforma, borrar, reordenar.
- **Novedades:** crear con fotos y portada, publicar, pasar a borrador.

**Tienda:**
- **Productos:** crear, editar, ajustar stock con motivo, ver movimientos, archivar.
- **Pedidos:** listar, filtrar, buscar, ver detalle. **No canceles ni reintegres pedidos que no hayas creado vos.**

**Comunidad:**
- **Cola:** listar, abrir el detalle, aprobar y rechazar (solo publicaciones de prueba).
- **Denuncias:** listar, expandir, descartar y quitar contenido (solo de prueba).
- **Usuarios:** buscar, paginar, marcar de confianza, suspender y reactivar (solo usuarios de prueba).

**Cuidado con los datos de preview:**
- Todo lo que crees ponele el prefijo **`[PRUEBA]`** en el nombre o título. Al terminar, archivalo.
- No modifiques ni borres contenido que no creaste vos.
- No hagas acciones de plata reales.
- Si un flujo necesita datos que no podés crear (por ejemplo, un pedido pagado), probalo **en simulación** y anotalo.

**Cada bug arreglado** va en un commit propio: "Arreglo: <qué>".

**En `PROGRESO.md`, una tabla:** flujo | ✅ anda / 🔧 arreglado / ⛔ falta backend | nota.

Si no tenés el usuario de preview, o preview no responde, hacé esta fase en simulación y anotalo bien visible en el informe.

## Fase 1: componentes compartidos (base para todo lo demás)

Creá en `src/admin/components/` y `src/admin/hooks/`:

1. **`AdminSlugField` + `useSlugAutomatico`:**
   - Al **crear**, el slug se genera solo desde el nombre o título con `utils/slugify.js`. No se muestra como campo, sino como una línea de vista previa: "Dirección: `fiestasreligiosas.com/fiestas/<slug>`" (usá la ruta pública real de cada recurso; si no hay, "Identificador: `<slug>`"). Al lado, un botón chico "Cambiar".
   - Si la persona lo edita a mano, deja de seguir al nombre. Un "Volver a automático" lo restablece.
   - Al **editar** un elemento existente, el slug queda fijo. "Cambiar" muestra un aviso: "Si cambiás la dirección, los links compartidos dejan de funcionar".
   - Valida en vivo el formato del backend (`^[a-z0-9]+(?:-[a-z0-9]+)*$`) y lo corrige solo mientras se escribe: minúsculas, sin tildes, espacios a guiones.
   - Si el backend responde que el slug ya existe (409 / `UNIQUE_CONSTRAINT`), se marca ese campo con "Ya existe otra con esa dirección" y se propone `<slug>-2`.
2. **`AdminField` mejorado** (o un componente nuevo si no conviene tocarlo):
   - asterisco y `aria-required` en los obligatorios;
   - error inline debajo del campo (`aria-invalid`, `aria-describedby`);
   - hint opcional;
   - contador de caracteres cuando hay un máximo.
3. **`useAdminFormulario`** (o similar): valores, `dirty`, errores por campo y `validar()`. Al enviar: foco y scroll al primer error, y un resumen arriba ("Faltan 2 datos: Nombre y Provincia"). Mapeo de errores 400 del backend (`details` de Zod con `path`) al campo correspondiente.
4. **`AdminOpcionesAvanzadas`:** sección colapsable ("Más opciones") para lo que casi nunca se toca.
5. **Guardar con Ctrl/Cmd+S** dentro de un modal de formulario. Enter no envía desde un `textarea`.

Cada componente en su archivo, con un comentario arriba que explique cómo se usa.

## Fase 2: aplicar a cada formulario del panel

Una página por commit, en este orden: **Celebraciones → Personas → Cronologías → Videos → Libros → Media → Novedades → Tienda (producto) → Redes → Conferencias.**

Para cada una:
- **Slug** con `AdminSlugField`.
- **Orden (`displayOrder`):** nunca se pide al crear. Lo nuevo va al final: calculalo como el máximo + 1 de la lista cargada. Se cambia solo con "Reordenar". Al editar se muestra como texto, no como input.
- **Autocompletar lo deducible** (revisá el esquema del backend de cada recurso):
  - **Fechas:** la fecha de fin arranca igual a la de inicio; el año, en el actual cuando tenga sentido.
  - **Provincia:** si se elige una fiesta o celebración, se completa la provincia.
  - **Texto alternativo de fotos:** arranca con el título o el nombre del elemento ("Foto de <nombre>"). La persona lo puede editar, y se marca si quedó el texto por defecto.
  - **Videos:** de una URL de YouTube se saca el ID (ya existe) y también el título, si el backend lo acepta. Vista previa del video embebido.
  - **Tienda:** SKU generado desde el libro (por ejemplo, `LIBRO-<slug>`) y editable. Precio con formato `$ 15.000` al escribir y enviado como el backend espera (string decimal). Peso y medidas con la unidad al lado.
  - **Idioma (`locale`), moneda y campos técnicos** que siempre valen lo mismo: no se muestran.
  - **Estado:** "Borrador" o "Publicado" como selector claro, con una frase de qué significa cada uno.
- **Ordenar los campos** en grupos con título: "Lo básico", "Fechas y lugar", "Fotos", "Más opciones". Lo obligatorio, arriba.
- **Labels y hints sin jerga.** Ejemplos a corregir: "Texto largo (translations.description)" → "Texto que se ve en la ficha de la fiesta"; "No uses legacySantosId…" → explicación en criollo; "Slug" → "Dirección web".
- **Validación antes de enviar**, con los mismos límites que el backend (largos máximos, formatos, obligatorios), y mensajes en castellano en cada campo.
- **Selectores largos** (fiestas, personas, libros): con búsqueda por texto si hay más de ~15 opciones. Si ya existe un selector con búsqueda en el proyecto, reusalo.
- **Imágenes:** arrastrar y soltar para subir; vista previa inmediata; progreso; error claro si pesa mucho (mirá el límite del backend en `media`).
- **Estados vacíos con acción:** "Todavía no cargaste fiestas. [Crear la primera]".
- **Confirmaciones de archivar o borrar con el nombre:** "¿Archivar *Fiesta de la Virgen de Copacabana*? Deja de verse en el sitio. Podés recuperarla desde Archivadas". Ojo: usá el texto que sea verdad según el backend (archivar ≠ borrar).
- **Toasts** que digan qué pasó y, si aplica, un link: "Fiesta guardada. Ver en el sitio".

## Fase 3: listados y navegación del panel

- En cada listado: búsqueda visible, filtro por estado, la columna "Actualizado" con fecha relativa y, si el recurso tiene página pública, un botón "Ver en el sitio".
- Inicio del panel (`AdminHomePage.jsx`): accesos directos a lo frecuente ("Cargar una fiesta", "Moderar comunidad (N pendientes)", "Pedidos para preparar (N)").
- **Mobile:** los modales tienen que poder usarse en pantalla chica (scroll interno y botones siempre visibles).
- **Accesibilidad básica:**
  - foco visible;
  - modales con `role="dialog"` y foco atrapado (ya existe: verificá);
  - botones de solo ícono con `aria-label`;
  - contraste de los badges.

## Fase 4: refactor (solo si las fases 1 a 3 están terminadas)

Bajar la duplicación de las páginas grandes (`AdminCelebrationsPage` 1328 líneas, `AdminBooksPage` 1221, `AdminPeoplePage` 980, `AdminTimelinesPage` 871):
- `useAdminCrud`, que maneja lista, edición, guardar, archivar y toasts;
- `ModoOrdenar`;
- `GaleriaDesdeMedia`.

Arrancá por Videos como piloto y después seguí por las demás, una por commit. **Comportamiento idéntico.** Si alguna se complica, dejala como está.

## Fase 5: cierre

- [ ] `npm run lint` y `npm run build` OK.
- [ ] Recorrido completo del panel en simulación. Crear, editar, archivar y reordenar en cada sección, y comprobar que nada se rompió.
- [ ] Escribí `docs/revision/INFORME-NOCHE.md` con:
  1. lo que se hizo, por fase y página;
  2. capturas o descripción de cómo quedó cada formulario;
  3. decisiones que tomaste;
  4. lo que quedó pendiente y por qué;
  5. **lo que falta en el backend**: endpoint, para qué sirve y qué pantalla lo espera, en el formato de `PEDIDOS-AL-BACKEND.md`, para pasárselo al socio;
  6. cómo probarlo mañana, paso a paso.
- [ ] Último commit: "Informe de la noche".

---

## Criterios de aceptación

- **Cada flujo de la fase 0.5** queda marcado ✅ o 🔧 contra preview. Los ⛔ están ocultos en la UI y listados en el informe con el endpoint que falta.
- **Crear una fiesta** solo con nombre, provincia y fechas funciona: la dirección web, el orden y los campos técnicos se completan solos.
- **Ningún formulario del panel** muestra "slug", "displayOrder", "locale", "translations" ni IDs como texto visible.
- **Todo error** del backend o de validación aparece en castellano, junto al campo que lo causó.
- **Editar el nombre** de algo existente no cambia su dirección web sin aviso.
- `npm run lint` con 0 errores y 0 warnings, y `npm run build` OK en cada commit.
- **La simulación sigue andando.**
- **No hay cambios** fuera de `frontend/` ni contratos de API distintos.
