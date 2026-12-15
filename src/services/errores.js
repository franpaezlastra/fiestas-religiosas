/**
 * Mensajes de error en castellano para todo el sitio y el panel.
 *
 * El backend responde `{ error: { code, message } }` con mensajes en inglés. apiClient.js usa
 * `mensajeDeError` para que todo ApiError salga ya en castellano. Los adaptadores
 * (communityApi, shopApi, novedadesApi) pueden seguir poniendo mensajes más específicos por
 * código encima de estos: lo de acá es la base común, para que nunca se vea un mensaje en inglés.
 */

export const MENSAJES_POR_CODIGO = {
  NETWORK_ERROR: "No hay conexión con el servidor. Revisá tu internet y probá de nuevo.",
  INVALID_REQUEST: "Revisá los datos: hay algo que no es válido.",
  VALIDATION_ERROR: "Revisá los datos: hay algo que no es válido.",
  AUTHENTICATION_REQUIRED: "Tu sesión venció. Volvé a ingresar.",
  UNAUTHENTICATED: "Tu sesión venció. Volvé a ingresar.",
  INVALID_CREDENTIALS: "El email o la contraseña no son correctos.",
  FORBIDDEN: "No tenés permiso para hacer esto.",
  NOT_FOUND: "No lo encontramos: puede que se haya borrado.",
  CONFLICT: "Ese dato ya existe o cambió mientras lo editabas. Recargá y probá de nuevo.",
  UNIQUE_CONSTRAINT: "Ya existe otro elemento con ese dato (nombre, slug o código).",
  RATE_LIMIT_EXCEEDED: "Demasiados intentos seguidos. Esperá un momento y probá de nuevo.",
  MEDIA_UPLOAD_TOO_LARGE: "La imagen es demasiado pesada. Probá con una más chica.",
  MEDIA_UPLOAD_LIMIT: "Subiste demasiadas imágenes juntas. Probá con menos.",
  PAYLOAD_TOO_LARGE: "Lo que intentás guardar es demasiado grande.",
  INTERNAL_ERROR: "Hubo un problema en el servidor. Probá de nuevo en un rato.",
  DATABASE_ERROR: "Hubo un problema en el servidor. Probá de nuevo en un rato.",
  /* Contenido del panel: reglas del backend */
  ROUTE_NOT_FOUND: "Esta función todavía no está disponible en el servidor.",
  SPANISH_TRANSLATION_REQUIRED: "Falta el texto en castellano.",
  SCHEDULE_REQUIRED: "Para publicar hace falta la fecha de la fiesta.",
  PRIMARY_IMAGE_REQUIRED: "Para publicar hace falta una foto principal. Si está publicada, no se puede quitar la principal.",
  MAP_COORDINATES_REQUIRED: "Para mostrarla en el mapa hace falta la ubicación (latitud y longitud).",
  COORDINATES_INCOMPLETE: "La ubicación necesita latitud y longitud juntas.",
  BOOK_MAP_NUMBER_IN_USE: "Ese número de mapa ya lo tiene otra fiesta en ese libro.",
  BOOK_DISPLAY_NUMBER_IN_USE: "Ese número ya está usado en ese libro.",
  BOOK_ASSOCIATION_EXISTS: "Ya está vinculada a ese libro.",
  BOOK_ASSOCIATION_DUPLICATED: "Elegiste el mismo libro dos veces.",
  BOOK_ASSOCIATIONS_DUPLICATED: "Hay vínculos repetidos con el mismo libro o el mismo número.",
  FEATURED_ORDER_INVALID: "No se pudo ubicar a la persona entre las destacadas. Probá de nuevo.",
  BOOK_PERSON_EXISTS: "Esa persona ya está en ese libro.",
  BOOK_COVERS_REQUIRED: "Para publicar el libro hacen falta la tapa y la contratapa.",
  BOOK_NEWS_BODY_REQUIRED: "Para publicar hace falta el texto de la novedad.",
  MEDIA_IN_USE: "Esa imagen se está usando en el sitio. Quitala primero de donde aparece.",
  MEDIA_FILES_REQUIRED: "Elegí al menos una imagen.",
  MEDIA_FILE_REQUIRED: "Elegí una imagen.",
  MEDIA_UPLOAD_FAILED: "No se pudo subir la imagen. Probá de nuevo.",
  MEDIA_DELETE_FAILED: "No se pudo borrar la imagen. Probá de nuevo.",
  MEDIA_STORAGE_NOT_CONFIGURED: "El servidor no tiene configurado dónde guardar imágenes.",
  INSUFFICIENT_STOCK: "No hay stock suficiente.",
  INVALID_STOCK_ADJUSTMENT: "Ese ajuste dejaría el stock en negativo.",
  PRODUCT_NOT_ACTIVE: "Ese producto no está a la venta.",
  ORDER_NOT_CANCELLABLE: "Ese pedido ya no se puede cancelar.",
  PAYMENT_NOT_REFUNDABLE: "Ese pago no se puede reintegrar.",
  INVALID_REFUND_AMOUNT: "El monto del reintegro no es válido.",
  EXTERNAL_SOURCE_ERROR: "Un servicio externo no respondió. Probá de nuevo en un rato.",
};

function mensajePorEstado(status) {
  if (status === 0) return MENSAJES_POR_CODIGO.NETWORK_ERROR;
  if (status === 400) return MENSAJES_POR_CODIGO.INVALID_REQUEST;
  if (status === 401) return MENSAJES_POR_CODIGO.AUTHENTICATION_REQUIRED;
  if (status === 403) return MENSAJES_POR_CODIGO.FORBIDDEN;
  if (status === 404) return MENSAJES_POR_CODIGO.NOT_FOUND;
  if (status === 409) return MENSAJES_POR_CODIGO.CONFLICT;
  if (status === 413) return MENSAJES_POR_CODIGO.PAYLOAD_TOO_LARGE;
  if (status === 429) return MENSAJES_POR_CODIGO.RATE_LIMIT_EXCEEDED;
  if (status >= 500) return MENSAJES_POR_CODIGO.INTERNAL_ERROR;
  return null;
}

/** Mensaje en castellano para un error del backend: por código, si no por estado HTTP. */
export function mensajeDeError(code, status, mensajeOriginal) {
  return (
    MENSAJES_POR_CODIGO[code] ||
    mensajePorEstado(status) ||
    mensajeOriginal ||
    "Algo salió mal. Probá de nuevo."
  );
}

/**
 * Lo que guardan los thunks de Redux al fallar: además del mensaje, el código, el estado HTTP y
 * los `details` del backend, para que el panel marque cada error en su campo.
 */
export function payloadDeError(error) {
  return {
    message: error?.message,
    code: error?.code,
    status: error?.status,
    details: error?.details,
  };
}
