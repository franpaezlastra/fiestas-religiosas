/**
 * useAdminFormulario: valores, cambios sin guardar, errores por campo y validación.
 *
 * Uso:
 *   const f = useAdminFormulario({
 *     inicial: vacio,
 *     validar: (v) => ({ nombre: !v.nombre.trim() ? MSJ_FALTA : null }),
 *   });
 *   <form ref={f.formRef} onSubmit={…}>
 *     <AdminField campo="nombre" error={f.errores.nombre} …>
 *       <AdminInput value={f.valores.nombre} onChange={(e) => f.set("nombre", e.target.value)} />
 *     …
 *   async function onSubmit(e) {
 *     e.preventDefault();
 *     if (!f.validarTodo()) return;        // marca errores, resumen arriba y foco al primero
 *     try { … } catch (err) { f.erroresDelServidor(err, rutaACampo); }
 *   }
 *
 * `rutaACampo` traduce el `path` de Zod que manda el backend a un campo del formulario:
 *   { "translations.*.name": "nombre", provinceId: "provincia" }  (el * vale cualquier índice)
 * o una función (pathArray) => campo.
 */
import { useCallback, useRef, useState } from "react";
import { MSJ_FALTA } from "../components/AdminForm";
import { MSJ_SLUG_REPETIDO } from "../components/AdminSlugField";

function limpiarErrores(errores) {
  const out = {};
  for (const [k, v] of Object.entries(errores || {})) if (v) out[k] = v;
  return out;
}

/** Lleva el foco y el scroll al primer campo con error, en el orden en que aparecen. */
export function enfocarPrimerError(form, errores) {
  if (!form) return;
  const nodos = [...form.querySelectorAll("[data-campo]")];
  const primero = nodos.find((n) => errores[n.getAttribute("data-campo")]);
  const destino = primero || form.querySelector("[role='alert']");
  if (!destino) return;
  destino.scrollIntoView?.({ block: "center", behavior: "smooth" });
  const input = destino.matches("input, textarea, select, button")
    ? destino
    : destino.querySelector("input:not([type='hidden']), textarea, select, button");
  window.setTimeout(() => input?.focus?.({ preventScroll: true }), 0);
}

const MENSAJES_CUSTOM = {
  "A fixed annual schedule requires month and day": "Para una fecha fija hacen falta el día y el mes.",
  "An annual range requires start and end month/day":
    "Para un período hacen falta el día y el mes de inicio y de fin.",
  "A dated schedule requires startDate": "Falta la fecha.",
  "endDate cannot be before startDate": "La fecha de fin no puede ser anterior a la de inicio.",
  "Latitude and longitude must be provided together":
    "Para ubicar en el mapa hacen falta la latitud y la longitud juntas.",
  "At least one field is required": "No hay cambios para guardar.",
};

/** Un issue de Zod (en inglés) → mensaje corto en castellano. */
export function mensajeDeIssue(issue) {
  if (!issue) return "Revisá este dato.";
  const { code, minimum, maximum, origin, input, format } = issue;
  if (code === "too_small") {
    if (origin === "string" && Number(minimum) <= 1) return MSJ_FALTA;
    if (origin === "string") return `Tiene que tener al menos ${minimum} caracteres.`;
    if (origin === "array") return minimum <= 1 ? "Agregá al menos uno." : `Agregá al menos ${minimum}.`;
    return `Tiene que ser ${minimum} o más.`;
  }
  if (code === "too_big") {
    if (origin === "string") return `Puede tener hasta ${maximum} caracteres.`;
    if (origin === "array") return `Puede haber hasta ${maximum}.`;
    return `Tiene que ser ${maximum} o menos.`;
  }
  if (code === "invalid_format") {
    if (format === "regex") return "Usá solo letras, números y guiones.";
    if (format === "url") return "Tiene que ser una dirección web completa (https://…).";
    if (format === "email") return "El email no es válido.";
    if (format === "date" || format === "datetime") return "La fecha no es válida.";
    return "El formato no es válido.";
  }
  if (code === "invalid_type") return input === undefined || input === null ? MSJ_FALTA : "El valor no es válido.";
  if (code === "invalid_value") return "Elegí una de las opciones.";
  if (code === "custom") return MENSAJES_CUSTOM[issue.message] || "Revisá este dato.";
  return "Revisá este dato.";
}

function campoDeRuta(path, rutaACampo) {
  if (!Array.isArray(path) || !path.length) return null;
  if (typeof rutaACampo === "function") return rutaACampo(path) || null;
  const exacta = path.join(".");
  const comodin = path.map((p) => (typeof p === "number" ? "*" : p)).join(".");
  const mapa = rutaACampo || {};
  if (mapa[exacta]) return mapa[exacta];
  if (mapa[comodin]) return mapa[comodin];
  /* Prefijos: "schedules.*" atrapa "schedules.0.startDay" */
  for (let i = path.length - 1; i > 0; i -= 1) {
    const pref = path
      .slice(0, i)
      .map((p) => (typeof p === "number" ? "*" : p))
      .join(".");
    if (mapa[pref]) return mapa[pref];
  }
  return null;
}

/**
 * Traduce un error del backend a errores por campo.
 * Devuelve { errores, general }: `general` es el texto para el aviso de arriba si algo no se pudo
 * ubicar en un campo. UNIQUE_CONSTRAINT (409) se asume que es la dirección web (`campoSlug`).
 * `codigos` = { CODIGO_DEL_BACKEND: "campo" } para errores que no traen `details`.
 */
export function erroresDeApi(err, rutaACampo, { campoSlug = "slug", codigos = {} } = {}) {
  const errores = {};
  let general = null;
  const status = err?.status;
  const code = err?.code;
  /* Reglas del backend con código propio (MAP_COORDINATES_REQUIRED, …): al campo que corresponde. */
  if (code && codigos[code]) {
    errores[codigos[code]] = err.message;
    return { errores, general: null };
  }
  /* Solo el UNIQUE genérico es "dato repetido": los otros 409 (MEDIA_IN_USE, BOOK_*) tienen su mensaje. */
  if (code === "UNIQUE_CONSTRAINT") {
    if (campoSlug) {
      errores[campoSlug] = MSJ_SLUG_REPETIDO;
      return { errores, general: null };
    }
    return { errores, general: err?.message || "Ese dato ya existe." };
  }
  const issues = Array.isArray(err?.details) ? err.details : [];
  if (status === 400 && issues.length) {
    const sinCampo = [];
    for (const issue of issues) {
      const campo = campoDeRuta(issue.path, rutaACampo);
      if (campo && !errores[campo]) errores[campo] = mensajeDeIssue(issue);
      else if (!campo) sinCampo.push(mensajeDeIssue(issue));
    }
    if (sinCampo.length) general = `Revisá los datos: ${[...new Set(sinCampo)].join(" ")}`;
    return { errores, general };
  }
  return { errores, general: err?.message || "No se pudo guardar. Probá de nuevo." };
}

export function useAdminFormulario({ inicial, validar } = {}) {
  const [valores, setValoresState] = useState(inicial || {});
  const [errores, setErroresState] = useState({});
  const [errorGeneral, setErrorGeneral] = useState("");
  const [dirty, setDirty] = useState(false);
  const formRef = useRef(null);
  const validarRef = useRef(validar);
  validarRef.current = validar;

  const set = useCallback((campo, valor) => {
    setDirty(true);
    setValoresState((v) => ({ ...v, [campo]: valor }));
    /* Al corregir un campo, su error se va */
    setErroresState((e) => (e[campo] ? { ...e, [campo]: null } : e));
  }, []);

  const setValores = useCallback((updater) => {
    setDirty(true);
    setValoresState(updater);
  }, []);

  const reset = useCallback((nuevos) => {
    setValoresState(nuevos || inicial || {});
    setErroresState({});
    setErrorGeneral("");
    setDirty(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- inicial es el valor de arranque
  }, []);

  const mostrarErrores = useCallback((nuevos, general = "") => {
    const limpios = limpiarErrores(nuevos);
    setErroresState(limpios);
    setErrorGeneral(general || "");
    window.setTimeout(() => enfocarPrimerError(formRef.current, limpios), 0);
  }, []);

  /** Valida todo con `validar`. Si hay errores, los muestra y enfoca el primero. */
  const validarTodo = useCallback(
    (vals) => {
      const encontrados = limpiarErrores(validarRef.current?.(vals ?? valores) || {});
      if (Object.keys(encontrados).length) {
        mostrarErrores(encontrados);
        return false;
      }
      setErroresState({});
      setErrorGeneral("");
      return true;
    },
    [valores, mostrarErrores],
  );

  const erroresDelServidor = useCallback(
    (err, rutaACampo, opciones) => {
      const { errores: e, general } = erroresDeApi(err, rutaACampo, opciones);
      mostrarErrores(e, general);
    },
    [mostrarErrores],
  );

  return {
    valores,
    set,
    setValores,
    reset,
    dirty,
    setDirty,
    errores,
    setErrores: mostrarErrores,
    errorGeneral,
    setErrorGeneral,
    validarTodo,
    erroresDelServidor,
    formRef,
  };
}
