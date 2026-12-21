import { useEffect, useRef, useState } from "react";
import { ProtectedImage } from "./ProtectedImage";

export function GaleriaModal({ titulo, fotos, abierta, onCerrar, indiceInicial = 0 }) {
  const [i, setI] = useState(0);
  const cerrar = useRef(null);
  const toque = useRef(null);
  const miniaturas = useRef(null);

  useEffect(() => {
    if (abierta) setI(Math.min(Math.max(0, indiceInicial), Math.max(0, fotos.length - 1)));
  }, [abierta, fotos, indiceInicial]);

  useEffect(() => {
    if (!abierta) return;

    function onKey(e) {
      if (e.key === "Escape") onCerrar();
      if (e.key === "ArrowRight") setI((n) => (n + 1) % fotos.length);
      if (e.key === "ArrowLeft") setI((n) => (n - 1 + fotos.length) % fotos.length);
    }

    function blockKeys(e) {
      if ((e.ctrlKey || e.metaKey) && ["s", "S", "p", "P"].includes(e.key)) {
        e.preventDefault();
      }
    }

    window.addEventListener("keydown", onKey);
    window.addEventListener("keydown", blockKeys);
    const prev = document.body.style.overflow;
    const previo = document.activeElement;
    document.body.style.overflow = "hidden";
    cerrar.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keydown", blockKeys);
      document.body.style.overflow = prev;
      previo?.focus?.();
    };
  }, [abierta, fotos.length, onCerrar]);

  /* La miniatura de la foto actual siempre a la vista */
  useEffect(() => {
    miniaturas.current?.querySelector("[aria-current='true']")?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [i, abierta]);

  if (!abierta || fotos.length === 0) return null;

  const actual = fotos[i];

  return (
    <div
      className="galeria-modal"
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
      onContextMenu={(e) => e.preventDefault()}
      onTouchStart={(e) => {
        toque.current = e.touches[0].clientX;
      }}
      onTouchEnd={(e) => {
        if (toque.current == null) return;
        const dx = e.changedTouches[0].clientX - toque.current;
        toque.current = null;
        if (Math.abs(dx) < 45 || fotos.length < 2) return;
        setI((n) => (dx < 0 ? (n + 1) % fotos.length : (n - 1 + fotos.length) % fotos.length));
      }}
    >
      <button
        type="button"
        className="galeria-modal-fondo"
        aria-label="Cerrar galería"
        tabIndex={-1}
        onClick={onCerrar}
      />
      <button ref={cerrar} type="button" className="galeria-modal-cerrar" onClick={onCerrar} aria-label="Cerrar">
        ×
      </button>
      {fotos.length > 1 ? (
        <button
          type="button"
          className="galeria-modal-flecha is-izq"
          aria-label="Foto anterior"
          onClick={() => setI((n) => (n - 1 + fotos.length) % fotos.length)}
        >
          ‹
        </button>
      ) : null}
      <figure className={`galeria-modal-foto ${fotos.length > 1 ? "con-miniaturas" : ""}`}>
        <ProtectedImage
          src={actual}
          alt={`${titulo} — foto ${i + 1} de ${fotos.length}`}
          fit="contain"
          className="galeria-modal-protected"
        />
        <figcaption>
          {titulo}
          <span aria-live="polite">
            {i + 1} / {fotos.length}
          </span>
        </figcaption>
        {fotos.length > 1 ? (
          <div ref={miniaturas} className="galeria-modal-miniaturas">
            {fotos.map((url, k) => (
              <button
                key={url}
                type="button"
                aria-current={k === i ? "true" : undefined}
                aria-label={`Ver la foto ${k + 1}`}
                onClick={() => setI(k)}
              >
                <img src={url} alt="" loading="lazy" draggable={false} />
              </button>
            ))}
          </div>
        ) : null}
      </figure>
      {fotos.length > 1 ? (
        <button
          type="button"
          className="galeria-modal-flecha is-der"
          aria-label="Foto siguiente"
          onClick={() => setI((n) => (n + 1) % fotos.length)}
        >
          ›
        </button>
      ) : null}
    </div>
  );
}
