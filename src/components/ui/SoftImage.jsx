import { useEffect, useRef, useState } from "react";
import { alternateCloudinaryUrl } from "../../utils/cloudinary";

/**
 * Imagen con fondo placeholder hasta onLoad (evita cajas vacías).
 * Si Cloudinary responde 404 en una cuenta, reintenta UNA vez en la otra. Si tampoco está ahí,
 * se da por rota: antes volvía a la primera y alternaba sin fin (cientos de GET 404 por segundo
 * con una foto borrada de las dos cuentas).
 */
export function SoftImage({
  src,
  alt = "",
  className = "",
  imgClassName = "",
  eager = false,
  onError,
}) {
  const imgRef = useRef(null);
  const [currentSrc, setCurrentSrc] = useState(src);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [yaProboOtraCuenta, setYaProboOtraCuenta] = useState(false);

  useEffect(() => {
    setCurrentSrc(src);
    setLoaded(false);
    setFailed(false);
    setYaProboOtraCuenta(false);
  }, [src]);

  useEffect(() => {
    const el = imgRef.current;
    if (el?.complete && el.naturalWidth > 0) setLoaded(true);
  }, [currentSrc]);

  if (!currentSrc || failed) return null;

  return (
    <span className={`soft-image${loaded ? " is-loaded" : ""} ${className}`.trim()}>
      <img
        ref={imgRef}
        src={currentSrc}
        alt={alt}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        className={imgClassName}
        onLoad={() => setLoaded(true)}
        onError={(e) => {
          const next = yaProboOtraCuenta ? null : alternateCloudinaryUrl(currentSrc);
          if (next && next !== currentSrc) {
            setYaProboOtraCuenta(true);
            setCurrentSrc(next);
            setLoaded(false);
            return;
          }
          if (onError) {
            onError(e);
            return;
          }
          setFailed(true);
        }}
      />
    </span>
  );
}
