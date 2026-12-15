/**
 * Precarga una lista de URLs de imagen. Resuelve cuando todas cargaron o fallaron, con la lista
 * de las que fallaron (para descartarlas de una vez en lugar de una por una).
 * @param {string[]} urls
 * @param {{ timeoutMs?: number }} [opts]
 * @returns {Promise<string[]>} URLs que no se pudieron cargar
 */
export function preloadUrls(urls, { timeoutMs = 15000 } = {}) {
  return new Promise((resolve) => {
    const list = [...new Set((urls || []).filter(Boolean))];
    const fallidas = [];
    if (list.length === 0) {
      resolve(fallidas);
      return;
    }

    let pending = list.length;
    let settled = false;

    const finish = () => {
      if (settled) return;
      settled = true;
      resolve(fallidas);
    };

    const failsafe = setTimeout(finish, timeoutMs);

    list.forEach((url) => {
      const img = new Image();
      const done = () => {
        pending -= 1;
        if (pending <= 0) {
          clearTimeout(failsafe);
          finish();
        }
      };
      img.onload = done;
      img.onerror = () => {
        fallidas.push(url);
        done();
      };
      img.src = url;
    });
  });
}

/** true mientras el slice aún no terminó el primer fetch público */
export function isPublicLoading(status) {
  return status === "idle" || status === "loading";
}
