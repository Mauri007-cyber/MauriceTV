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
// Cada empujón se pinta en 3,57 fotogramas en vez de saltar de golpe: 257 %
// más pasos de movimiento, así la pared se desliza aunque la rueda vaya a
// tirones. Va en centésimas para que 100 empujones den exactamente 357 pasos,
// sin que el error de la coma flotante se vaya sumando.
export const FLUIDEZ = 3.57
const PASOS_PCT = 357
// Si la rueda corre más que la pantalla, la cola no crece sin freno.
export const TOPE_COLA = 12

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
 * Reparte un empujón en los fotogramas que le tocan: 3 o 4 trozos, con la media
 * de 3,57 (257 % más pasos que el salto único de antes). El `resto` sobrante
 * pasa al empujón siguiente, en centésimas, y la suma de todos los trozos es el
 * empujón entero: no se pierde ni un píxel.
 */
export function repartir(dx, dy, resto = 0) {
  const total = PASOS_PCT + resto
  const cuantos = Math.floor(total / 100)
  const restoNuevo = total - cuantos * 100
  const trozos = []
  for (let i = 0; i < cuantos; i += 1) trozos.push({ x: dx / cuantos, y: dy / cuantos })
  return { trozos, resto: restoNuevo }
}

/**
 * La cola no crece sin freno si la rueda corre más que la pantalla: se funde
 * entera en un trozo, así el borde no se queda atrás del dedo.
 */
export function acortar(cola, tope = TOPE_COLA) {
  if (cola.length <= tope) return cola
  const x = cola.reduce((suma, trozo) => suma + trozo.x, 0)
  const y = cola.reduce((suma, trozo) => suma + trozo.y, 0)
  return [{ x, y }]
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
  // Lo que ya se está pintando; la cola lleva lo que falta por pintar.
  let vistoX = 0
  let vistoY = 0
  let resto = 0
  let cola = []
  let raf = 0
  let soltar = 0
  // La vuelta tiene su propio temporizador: si llega un gesto nuevo antes de
  // que termine, no puede borrarle el origen a mitad del estiramiento.
  let vuelta = 0
  // Sin fotogramas (las pruebas corren sin navegador) se pinta al momento.
  const planear = typeof requestAnimationFrame === 'function'
    ? (fn) => requestAnimationFrame(fn)
    : (fn) => {
        while (cola.length) fn()
        return 0
      }
  const parar = typeof cancelAnimationFrame === 'function' ? (id) => cancelAnimationFrame(id) : () => {}

  const aplicar = (x, y) => {
    const ancho = Math.max(1, marco.clientWidth)
    const alto = Math.max(1, marco.clientHeight)
    const sx = 1 + Math.abs(x) / ancho
    const sy = 1 + Math.abs(y) / alto
    marco.style.transformOrigin = origenDe(x, y)
    marco.style.transform = `scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`
  }

  // Un fotograma, un trozo: el empujón se desliza en vez de saltar de golpe.
  const frame = () => {
    raf = 0
    const trozo = cola.shift()
    if (!trozo) return
    vistoX = Math.max(-MAXIMO, Math.min(MAXIMO, vistoX + trozo.x))
    vistoY = Math.max(-MAXIMO, Math.min(MAXIMO, vistoY + trozo.y))
    aplicar(estirar(vistoX), estirar(vistoY))
    if (cola.length) raf = planear(frame)
  }

  const volver = () => {
    vistoX = 0
    vistoY = 0
    resto = 0
    cola = []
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
    const reparto = repartir(dx, dy, resto)
    resto = reparto.resto
    cola = acortar(cola.concat(reparto.trozos))
    if (!raf) raf = planear(frame)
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
