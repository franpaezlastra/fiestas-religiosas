/**
 * AdminSelectBuscable: un desplegable donde se escribe para buscar.
 * Para listas largas (personas, fiestas) en las que un <select> obliga a bajar por cientos de nombres.
 *
 * Uso (adentro de AdminField, que le pasa id y aria):
 *   <AdminSelectBuscable
 *     opciones={[{ value: id, label: "San Martín de Porres", detalle: "Perú" }]}
 *     valor={personId}
 *     onChange={(id) => …}
 *     placeholder="Escribí un nombre…"
 *   />
 * Teclado: flechas para moverse, Enter para elegir, Escape para cerrar.
 */
import { useId, useMemo, useRef, useState } from "react";

const MAX_VISIBLES = 8;

function sinTildes(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

export function AdminSelectBuscable({
  opciones = [],
  valor,
  onChange,
  placeholder = "Escribí para buscar…",
  vacio = "No hay coincidencias.",
  className = "",
  disabled = false,
  ...aria
}) {
  const listaId = useId();
  const inputRef = useRef(null);
  /* null = no se está escribiendo: se muestra el nombre elegido */
  const [texto, setTexto] = useState(null);
  const [activo, setActivo] = useState(0);
  const elegida = opciones.find((o) => o.value === valor);
  const abierto = texto !== null;

  const filtradas = useMemo(() => {
    const q = sinTildes(texto || "").trim();
    const todas = q
      ? opciones.filter((o) => sinTildes(`${o.label} ${o.detalle || ""}`).includes(q))
      : opciones;
    return todas.slice(0, MAX_VISIBLES);
  }, [opciones, texto]);

  function elegir(opcion) {
    onChange?.(opcion.value);
    setTexto(null);
  }

  function onKeyDown(e) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!abierto) setTexto("");
      setActivo((i) => Math.min(i + 1, Math.max(filtradas.length - 1, 0)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActivo((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && abierto) {
      /* Enter elige; no manda el formulario */
      e.preventDefault();
      if (filtradas[activo]) elegir(filtradas[activo]);
    } else if (e.key === "Escape" && abierto) {
      e.stopPropagation();
      setTexto(null);
    }
  }

  const activoId = abierto && filtradas[activo] ? `${listaId}-${activo}` : undefined;

  return (
    <div className={`relative ${className}`}>
      <input
        {...aria}
        ref={inputRef}
        type="text"
        role="combobox"
        autoComplete="off"
        aria-expanded={abierto}
        aria-controls={listaId}
        aria-autocomplete="list"
        aria-activedescendant={activoId}
        disabled={disabled}
        placeholder={elegida ? undefined : placeholder}
        value={abierto ? texto : elegida?.label || ""}
        onFocus={() => {
          setTexto("");
          setActivo(0);
        }}
        onChange={(e) => {
          setTexto(e.target.value);
          setActivo(0);
        }}
        onBlur={() => window.setTimeout(() => setTexto(null), 120)}
        onKeyDown={onKeyDown}
        className="admin-input"
      />
      {abierto ? (
        <ul
          id={listaId}
          role="listbox"
          className="absolute left-0 right-0 z-30 mt-1 max-h-72 overflow-auto border border-[var(--admin-border)] bg-[var(--admin-surface)] py-1 shadow-lg"
          style={{ borderRadius: "var(--radius-sm)" }}
        >
          {filtradas.length === 0 ? (
            <li className="px-3 py-2 text-sm text-[var(--admin-text-muted)]">{vacio}</li>
          ) : (
            filtradas.map((o, i) => (
              <li
                key={o.value}
                id={`${listaId}-${i}`}
                role="option"
                aria-selected={o.value === valor}
                className={`cursor-pointer px-3 py-2 text-sm ${
                  i === activo ? "bg-[var(--admin-bg)]" : ""
                }`}
                /* mousedown para que gane al blur del input */
                onMouseDown={(e) => {
                  e.preventDefault();
                  elegir(o);
                }}
                onMouseEnter={() => setActivo(i)}
              >
                <span className="text-[var(--admin-text)]">{o.label}</span>
                {o.detalle ? (
                  <span className="ml-2 text-xs text-[var(--admin-text-muted)]">{o.detalle}</span>
                ) : null}
              </li>
            ))
          )}
          {!texto && opciones.length > MAX_VISIBLES ? (
            <li className="px-3 py-1 text-[11px] text-[var(--admin-text-muted)]">
              Hay {opciones.length}. Escribí para encontrar la que buscás.
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}
