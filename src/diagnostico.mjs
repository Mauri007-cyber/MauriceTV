// El diagnóstico que Ajustes enseña en la tele: qué versión corre en cada lado,
// a qué resolución pinta, cómo va y qué ha pasado últimamente. Sin JSX y en
// .mjs para poder probarlo con `node --test`, como las demás cuentas del panel.

// Resolución: la ventana en píxeles CSS, su escala y el monitor en píxeles
// físicos (una tele 1080p con Windows al 150 % mide 1280×720 CSS).
export function textoResolucion(datos) {
  if (!datos || !(Number(datos.ancho) > 0) || !(Number(datos.alto) > 0)) return 'sin medida'
  const dpr = Number(datos.dpr) > 0 ? Number(datos.dpr) : 1
  const escala = dpr === 1 ? '' : ` (x${dpr})`
  const monitor =
    Number(datos.pantallaAncho) > 0 && Number(datos.pantallaAlto) > 0
      ? ` · monitor ${Math.round(Number(datos.pantallaAncho) * dpr)}×${Math.round(Number(datos.pantallaAlto) * dpr)} px`
      : ''
  return `${Math.round(Number(datos.ancho))}×${Math.round(Number(datos.alto))}${escala}${monitor}`
}

// Un evento del kiosco en una línea: cuánto hace y qué pasó.
export function textoEvento(evento, ahora = Date.now()) {
  const cuando = Number(evento?.cuando) || 0
  const segundos = cuando ? Math.max(0, Math.round((Number(ahora) - cuando) / 1000)) : 0
  const hace = !cuando
    ? 'sin hora'
    : segundos < 60
      ? `hace ${segundos} s`
      : segundos < 3600
        ? `hace ${Math.floor(segundos / 60)} min`
        : `hace ${Math.floor(segundos / 3600)} h`
  const detalle = evento?.detalle ? ` · ${evento.detalle}` : ''
  return `${hace} · ${evento?.que || '?'}${detalle}`
}

// Todo junto, como sale en el cuadro de Ajustes.
export function textoDiagnostico(diag, opciones = {}) {
  if (!diag) return 'Sin kiosco: esto es el panel en un navegador normal.'
  const { ahora = Date.now(), commit = '', build = '', fps = 0, lienzos = true, panel = null } = opciones
  const ventana = diag.ventana
  const donde =
    ventana && Number(ventana.width) > 0
      ? ` · ventana ${Math.round(Number(ventana.width))}×${Math.round(Number(ventana.height))} en ${Math.round(
          Number(ventana.left) || 0,
        )},${Math.round(Number(ventana.top) || 0)}`
      : ''
  const app = diag.app?.abierta ? `app ${diag.app.tipo || 'web'}` : 'sin app'
  const eventos = Array.isArray(diag.eventos) ? diag.eventos : []
  return [
    `Panel: build ${commit || '?'}${build ? ` · ${build}` : ''}`,
    `Kiosco: ${diag.version || '?'}${diag.origen ? ` (${diag.origen})` : ''}${diag.portable ? ' · portable' : ''}`,
    `Resolución: ${textoResolucion(diag.resolucion || panel)}`,
    `FPS: ${Number(fps) > 0 ? `${fps} · ${lienzos ? 'lienzos montados' : 'lienzos sueltos'}` : 'sin medida'}`,
    `CDP: ${diag.cdp ? 'sí' : 'no'} · ${app}${donde}`,
    eventos.length ? `Últimos ${eventos.length} eventos:` : 'Sin eventos todavía.',
    ...eventos.map((evento) => `  ${textoEvento(evento, ahora)}`),
  ].join('\n')
}
