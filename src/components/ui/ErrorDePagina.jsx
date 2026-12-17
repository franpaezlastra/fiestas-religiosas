import { Component } from "react";
import { Boton } from "./Boton";

/**
 * Si una página falla al cargar o al dibujarse, muestra un aviso con "Recargar"
 * en vez de dejar la pantalla en blanco. El encabezado y el pie siguen visibles.
 */
export class ErrorDePagina extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error) {
    console.error("[página]", error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center" role="alert">
        <h1 className="titulo-seccion">No pudimos mostrar esta página</h1>
        <p className="mt-4">Puede que hayamos publicado una versión nueva del sitio. Recargá la página para seguir.</p>
        <div className="mt-6 flex justify-center">
          <Boton onClick={() => window.location.reload()}>Recargar</Boton>
        </div>
      </div>
    );
  }
}
