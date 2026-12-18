import { useCallback, useEffect, useRef, useState } from "react";
import { useDispatch } from "react-redux";
import { useSearchParams } from "react-router-dom";
import { clearCart } from "../../redux/slices/cartSlice";
import { SHOP_CAPS, ordersService } from "../../services";
import { Boton } from "../../components/ui/Boton";
import { EncabezadoTienda, EstadoPedido, MensajeTienda } from "../../components/tienda/TiendaUI";
import { ULTIMO_PEDIDO_KEY, formatPrecio } from "../../utils/tienda";

/*
 * Vuelta desde Mercado Pago: /compra/resultado (la que usa el backend) y /checkout/resultado
 * (la de la simulación). La redirección y el aviso de pago (webhook) pueden llegar en distinto
 * orden: lo que dice la URL es solo un indicio, el estado real lo da el backend.
 */

/* Cada 3 s los primeros 30 s, después cada 10 s hasta los 2 minutos: el aviso de Mercado Pago
   a veces tarda más de medio minuto y antes el comprador quedaba viendo "pendiente". */
const POLL_RAPIDO_MS = 3000;
const POLL_LENTO_MS = 10000;
const POLL_RAPIDO_HASTA_MS = 30000;
const POLL_MAX_MS = 120000;
const esperaSiguiente = (transcurrido) => (transcurrido < POLL_RAPIDO_HASTA_MS ? POLL_RAPIDO_MS : POLL_LENTO_MS);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Lo que dice la URL antes de confirmar con el backend. */
const INICIAL = {
  approved: { titulo: "¡Gracias por tu compra!", texto: "Estamos confirmando tu pago…" },
  pending: { titulo: "Estamos confirmando tu pago", texto: "Esto puede tardar unos segundos." },
  rejected: { titulo: "El pago no se pudo completar", texto: "Estamos revisando el estado…" },
};

const ESTADO_URL = {
  aprobado: "approved",
  approved: "approved",
  pendiente: "pending",
  pending: "pending",
  in_process: "pending",
  rechazado: "rejected",
  rejected: "rejected",
  failure: "rejected",
};

const PAGADOS = ["paid", "preparing", "shipped", "delivered"];
const CERRADOS = ["cancelled", "expired"];

function leerUltimoPedido() {
  try {
    return localStorage.getItem(ULTIMO_PEDIDO_KEY);
  } catch {
    return null;
  }
}

/** Nuestro id de pedido: de la URL (order o external_reference) o el guardado al iniciar el pago. */
function idDelPedido(params) {
  const candidato = params.get("order") || params.get("external_reference") || leerUltimoPedido();
  if (!candidato) return null;
  /* El backend real usa UUID: si no lo es, ni se consulta. */
  if (!SHOP_CAPS.detallePedidoPublico && !UUID.test(candidato)) return null;
  return candidato;
}

export function PaginaResultado() {
  const dispatch = useDispatch();
  const [params] = useSearchParams();
  const estadoUrl = ESTADO_URL[params.get("estado") || params.get("status")] || "pending";
  const token = idDelPedido(params);

  const [order, setOrder] = useState(null);
  const [error, setError] = useState(null);
  const [agotado, setAgotado] = useState(false);
  const [consultando, setConsultando] = useState(false);
  const ronda = useRef(0);

  /* Consulta el estado; mientras siga esperando el pago, reintenta hasta 2 minutos. */
  const consultarEstado = useCallback(() => {
    if (!token) return () => {};
    const miRonda = ++ronda.current;
    let timer = null;
    const inicio = Date.now();
    setAgotado(false);
    setConsultando(true);

    async function consultar() {
      try {
        const data = await ordersService.get(token);
        if (miRonda !== ronda.current) return;
        setOrder(data);
        setError(null);
        if (data.status === "pending_payment") {
          const transcurrido = Date.now() - inicio;
          if (transcurrido < POLL_MAX_MS) timer = window.setTimeout(consultar, esperaSiguiente(transcurrido));
          else {
            setAgotado(true);
            setConsultando(false);
          }
        } else setConsultando(false);
      } catch (err) {
        if (miRonda !== ronda.current) return;
        setError(err);
        const transcurrido = Date.now() - inicio;
        if (err.status !== 404 && transcurrido < POLL_MAX_MS) timer = window.setTimeout(consultar, esperaSiguiente(transcurrido));
        else setConsultando(false);
      }
    }
    consultar();
    return () => {
      ronda.current += 1;
      window.clearTimeout(timer);
    };
  }, [token]);

  useEffect(() => consultarEstado(), [consultarEstado]);

  const pagado = PAGADOS.includes(order?.status);

  useEffect(() => {
    if (pagado) dispatch(clearCart());
  }, [pagado, dispatch]);

  if (!token) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <MensajeTienda
          titulo="No encontramos tu pedido"
          texto="Si ya pagaste, revisá el email de confirmación de Mercado Pago."
          accion={<Boton to="/tienda">Ir a la tienda</Boton>}
        />
      </div>
    );
  }

  let titulo = INICIAL[estadoUrl].titulo;
  let texto = INICIAL[estadoUrl].texto;
  if (order?.status === "payment_rejected") {
    titulo = "El pago fue rechazado";
    texto = "No se hizo ningún cobro. Podés volver a intentarlo con otro medio de pago.";
  } else if (pagado) {
    titulo = "¡Pago confirmado!";
    /* Con envío por Andreani, el backend manda el seguimiento por email al generar la etiqueta. */
    texto = SHOP_CAPS.enviosAndreani && SHOP_CAPS.cotizaConDomicilio
      ? `Gracias por tu compra. Guardá el número de pedido ${order.number}: Mercado Pago te manda el comprobante por email y, cuando despachemos el libro, te llega otro email con el seguimiento de Andreani.`
      : `Gracias por tu compra. Guardá el número de pedido ${order.number}: Mercado Pago te manda el comprobante por email y te vamos a contactar para coordinar la entrega.`;
  } else if (order?.status === "pending_payment") {
    titulo = "Estamos confirmando tu pago";
    texto = agotado
      ? `Mercado Pago todavía no nos confirmó el pago. Puede tardar unos minutos. No vuelvas a pagar: guardá el número de pedido ${order.number} y consultá el estado más tarde con el botón "Seguir mi pedido".`
      : "Esperando la confirmación de Mercado Pago. Esta página se actualiza sola.";
  } else if (order?.status === "expired") {
    titulo = "El pedido venció";
    texto = "No se completó el pago a tiempo y el stock se liberó. Podés volver a comprar cuando quieras.";
  } else if (order?.status === "cancelled") {
    titulo = "El pedido se cerró";
    texto = "Este pedido fue cancelado y no se hizo ningún cobro.";
  } else if (order?.status === "refunded") {
    titulo = "Devolución registrada";
    texto = "El dinero de este pedido se devolvió por completo a través de Mercado Pago.";
  }

  return (
    <section>
      <EncabezadoTienda titulo={titulo} kicker="Resultado de la compra" />
      <div className="mx-auto max-w-3xl px-4 py-8" aria-live="polite">
        <p>{texto}</p>
        {error && !order ? (
          <p className="mt-4 text-[#b42318]" role="alert">
            No pudimos consultar el pedido: {error.message}
          </p>
        ) : null}

        {order ? (
          <div className="mt-6 border border-azul-logo/15 bg-blanco p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="font-medium text-azul-petroleo">Pedido {order.number}</p>
              <EstadoPedido status={order.status} />
            </div>
            {order.items?.length ? (
              <ul className="mt-4 flex flex-col gap-2 text-sm">
                {order.items.map((i) => (
                  <li key={i.variantId} className="flex justify-between gap-3">
                    <span>
                      {i.quantity} × {i.productName}
                      {i.variantName ? ` (${i.variantName})` : ""}
                    </span>
                    <span>{formatPrecio(i.total)}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            {order.total != null ? (
              <p className="mt-3 flex justify-between border-t border-azul-logo/15 pt-3 font-medium text-azul-petroleo">
                <span>Total</span>
                <span>{formatPrecio(order.total)}</span>
              </p>
            ) : null}
          </div>
        ) : (
          <p className="mt-6 text-sm" role="status">
            Consultando el estado del pedido…
          </p>
        )}

        <div className="mt-6 flex flex-wrap gap-3">
          {agotado || (error && !consultando) ? (
            <Boton onClick={consultarEstado} disabled={consultando}>
              {consultando ? "Consultando…" : "Consultar estado"}
            </Boton>
          ) : null}
          {/* /pedido/:token muestra el estado aunque el backend no dé el detalle completo: sirve de link de seguimiento */}
          {order?.publicToken ? (
            <Boton to={`/pedido/${order.publicToken}`}>{SHOP_CAPS.detallePedidoPublico ? "Ver mi pedido" : "Seguir mi pedido"}</Boton>
          ) : null}
          {order?.status === "payment_rejected" ? (
            <Boton to="/checkout" variante="secundario">
              Intentar de nuevo
            </Boton>
          ) : CERRADOS.includes(order?.status) ? (
            <Boton to="/carrito" variante="secundario">
              Volver al carrito
            </Boton>
          ) : (
            <Boton to="/tienda" variante="secundario">
              Volver a la tienda
            </Boton>
          )}
        </div>
      </div>
    </section>
  );
}
