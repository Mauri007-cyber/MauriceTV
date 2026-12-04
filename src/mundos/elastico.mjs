/*
 * El estiramiento del borde, como el de las Dynamic Island: si se intenta
 * desplazar la pared hacia un lado donde no hay nada, se estira un poco con
 * resistencia y vuelve sola al soltar.
 *
 * La cuenta es la del UIScrollView de Apple: f(x) = x·T·C / (T + C·x), con
 * C = 0,55: al principio estira casi recta (el 55 % del empujón), se frena
 * suave y nunca pasa del tope. El desplazamiento se sigue con signo, así volver
 * sobre lo andado deshace el estiramiento al momento.
 *
 * La ventana que se estira es el panel entero (`.shell`): la de dentro (el
 * `stage`) recorta a sus hijos, así que si se escala ella el contenido sale
 * cortado por sus bordes en vez de estirarse. Y con una lista que se desplaza
 * delante (Ajustes) no se estira nada: el scroll manda.
 *
 * La cuenta va aparte, en .mjs, para poder probarla sin navegador.
 */

// Lo máximo que se estira, en píxeles de tele.
export const TOPE = 72
// La constante de Apple: el primer empujón mueve el 55 %.
const C = 0.55
// Cuánto se puede arrastrar contando; más que esto no hace falta.
const MAXIMO = 6000
// Sin gestos durante esto, vuelve a su sitio.
const SOLTAR_MS = 120
const VUELTA_MS = 420
// Un fotograma de 60 por segundo.
const MS_FOTO = 1000 / 60

// En cada fotograma se recorre el 28 % de lo que queda hasta el objetivo: el
// estiramiento se desliza suave en vez de saltar con el empujón y no se queda
// una cola por detrás de la rueda. A 60 por segundo se asienta en unos quince
// fotogramas, y el paso sale del tiempo de cada fotograma, así a 30 o a 144 por
// segundo se ve igual.
export const SUAVE = 0.28

/**
 * Desde qué borde se estira: el del lado hacia el que tira el gesto. Un scroll
 * hacia arriba (dy negativo) tira del contenido hacia abajo, colgado del borde
 * de arriba; antes se estiraba desde el de abajo y parecía ir al revés.
 */
export function origenDe(x, y) {
  return `${x < 0 ? 'left' : 'right'} ${y < 0 ? 'top' : 'bottom'}`
}

/**
 * Resistencia del estiramiento, con la curva de Apple. Firmado: a la derecha o
 * abajo positivo, a la izquierda o arriba negativo. Sin desplazamiento no hay
 * estiramiento.
 */
export function estirar(exceso, tope = TOPE) {
  if (!exceso || !tope) return 0
  const x = Math.min(Math.abs(exceso), MAXIMO)
  const recorrido = (x * tope * C) / (tope + C * x)
  return exceso < 0 ? -recorrido : recorrido
}

/**
 * El paso de un fotograma que dura `ms`: a 60 por segundo, SUAVE. Dos
 * fotogramas de 8,3 ms avanzan lo mismo que uno de 16,7, así que a 30 o a 144
 * por segundo el estiramiento se ve igual de suave y no depende de los fps.
 */
export function paso(ms = MS_FOTO) {
  if (!(ms > 0)) return 1
  return 1 - Math.pow(1 - SUAVE, ms / MS_FOTO)
}

/**
 * Un fotograma: desde + (hasta - desde)·avance. Nunca se pasa del objetivo:
 * se acerca desde un lado hasta llegar y se queda ahí.
 */
export function acercar(desde, hasta, avance = 1) {
  return desde + (hasta - desde) * avance
}

/**
 * Ata el estiramiento a la pared: la rueda o el trackpad la empujan y al soltar
 * vuelve sola. Se estira desde el borde de enfrente al empujón (el borde del
 * gesto se queda quieto) y el contenido no se desplaza: no aparece un hueco en
 * el lado contrario, como en la Dynamic Island.
 */
export function atarElastico(elemento, { activo = true } = {}) {
  // El interruptor de Ajustes: apagado no se engancha nada y el borde va con el
  // scroll de siempre.
  if (!activo) return () => {}

  // La ventana que no recorta: el panel de fuera. Si no la hay, el propio.
  const marco = elemento.closest('.shell') ?? elemento
  // Lo que ya se está pintando y a dónde va: cada fotograma acorta la
  // distancia que queda en vez de encolar trozos sueltos.
  let vistoX = 0
  let vistoY = 0
  let objetivoX = 0
  let objetivoY = 0
  let raf = 0
  let soltar = 0
  // La vuelta tiene su propio temporizador: si llega un gesto nuevo antes de
  // que termine, no puede borrarle el origen a mitad del estiramiento.
  let vuelta = 0
  // Cuándo se pintó el último fotograma: el paso sale de lo que tardó.
  let ultimo = 0
  // Sin fotogramas (las pruebas corren sin navegador) se pinta hasta llegar.
  const conFotogramas = typeof requestAnimationFrame === 'function'
  const planear = conFotogramas ? (fn) => requestAnimationFrame(fn) : () => 0
  const parar = typeof cancelAnimationFrame === 'function' ? (id) => cancelAnimationFrame(id) : () => {}

  const aplicar = (x, y) => {
    const ancho = Math.max(1, marco.clientWidth)
    const alto = Math.max(1, marco.clientHeight)
    const sx = 1 + Math.abs(x) / ancho
    const sy = 1 + Math.abs(y) / alto
    marco.style.transformOrigin = origenDe(x, y)
    marco.style.transform = `scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`
  }

  // Un fotograma: acerca lo pintado al objetivo y dice si queda camino.
  const avanzar = (ms) => {
    const avance = paso(ms)
    vistoX = acercar(vistoX, objetivoX, avance)
    vistoY = acercar(vistoY, objetivoY, avance)
    // A menos de medio píxel se da por llegado: no se queda temblando.
    if (Math.abs(objetivoX - vistoX) < 0.5) vistoX = objetivoX
    if (Math.abs(objetivoY - vistoY) < 0.5) vistoY = objetivoY
    aplicar(estirar(vistoX), estirar(vistoY))
    return vistoX !== objetivoX || vistoY !== objetivoY
  }

  const correr = () => {
    raf = 0
    const ahora = performance.now()
    const ms = ultimo ? Math.max(1, ahora - ultimo) : MS_FOTO
    ultimo = ahora
    if (avanzar(ms)) arrancar()
  }

  const arrancar = () => {
    if (raf) return
    if (conFotogramas) {
      raf = planear(correr)
      return
    }
    // Sin navegador: se pinta fotograma a fotograma hasta llegar, así las
    // pruebas ven el mismo dibujo que la tele.
    for (let i = 0; i < 240 && avanzar(MS_FOTO); i += 1);
  }

  const volver = () => {
    vistoX = 0
    vistoY = 0
    objetivoX = 0
    objetivoY = 0
    ultimo = 0
    if (raf) parar(raf)
    raf = 0
    marco.style.transition = `transform ${VUELTA_MS}ms cubic-bezier(.22, 1, .36, 1)`
    marco.style.transform = ''
    clearTimeout(vuelta)
    vuelta = setTimeout(() => {
      marco.style.transition = ''
      marco.style.transformOrigin = ''
    }, VUELTA_MS)
  }

  const empujar = (evento) => {
    // Solo la pared de inicio se estira: con Ajustes (una lista que se
    // desplaza) delante, el scroll manda y no se toca nada.
    if (!elemento.querySelector('.rejilla')) return
    if (elemento.scrollHeight - elemento.clientHeight > 24) return
    const dx = evento.deltaX
    const dy = evento.deltaY
    if (!dx && !dy) return
    clearTimeout(vuelta)
    marco.style.transition = ''
    // Con signo: volver sobre lo andado deshace el estiramiento al momento.
    objetivoX = Math.max(-MAXIMO, Math.min(MAXIMO, objetivoX + dx))
    objetivoY = Math.max(-MAXIMO, Math.min(MAXIMO, objetivoY + dy))
    if (!raf) {
      ultimo = 0
      arrancar()
    }
    clearTimeout(soltar)
    soltar = setTimeout(volver, SOLTAR_MS)
  }

  elemento.addEventListener('wheel', empujar, { passive: true })
  return () => {
    elemento.removeEventListener('wheel', empujar)
    clearTimeout(soltar)
    clearTimeout(vuelta)
    if (raf) parar(raf)
    raf = 0
    marco.style.transition = ''
    marco.style.transform = ''
    marco.style.transformOrigin = ''
  }
}
