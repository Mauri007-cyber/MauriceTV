/*
 * El vigilante de fps, aparte del pulso.
 *
 * Cuenta **todos** los frames que llegan y dice cuándo la tele va justa y
 * cuándo se ha recuperado. Vive en su propio módulo para poder probarlo con
 * frames de mentira: si contara solo los frames que pasan el tope de 30 por
 * segundo del pulso, estaría midiendo ese tope y no la tele.
 *
 * Para volver no basta con una ventana buena: hacen falta varias seguidas y un
 * tiempo mínimo desde que se soltaron los lienzos. Sin esa histéresis se
 * montaban y se volvían a soltar en bucle.
 */

export const VENTANA_MS = 2000
export const FPS_MINIMO = 38
// Ventanas flojas seguidas antes de soltar los lienzos.
export const VENTANAS_MALAS = 2
// Ventanas buenas seguidas antes de volver a montarlos (8 s a 60 fps).
export const VENTANAS_BUENAS = 4
// Y no antes de esto desde que se soltaron: montarlos cuesta un tirón.
export const ESPERA_MS = 6000

/**
 * @param {number} [minimo] fps por debajo de los cuales la ventana cuenta como floja
 * @param {number} [ventanas] ventanas flojas seguidas antes de soltar los lienzos
 * @param {(fps: number) => void} [alMedir] recibe los fps de cada ventana, vaya
 *   bien o mal: es el número que Ajustes enseña en la tele
 * @returns {(ahora: number) => 'justa' | 'bien' | null}
 *   'justa' = soltar los lienzos, 'bien' = la tele se recuperó, null = nada.
 */
export function crearVigilanteFps(minimo = FPS_MINIMO, ventanas = VENTANAS_MALAS, alMedir = null) {
  // Con `0` como "sin empezar", el primer frame de una tele recién arrancada
  // (ahora = 0) nunca abría ventana y el vigilante no medía.
  let inicio = -1
  let frames = 0
  let malas = 0
  let buenas = 0
  let ligero = false
  let desde = 0
  return (ahora) => {
    if (inicio < 0) inicio = ahora
    frames += 1
    const transcurrido = ahora - inicio
    if (transcurrido < VENTANA_MS) return null
    const fps = (frames * 1000) / transcurrido
    alMedir?.(Math.round(fps))
    inicio = ahora
    frames = 0
    if (fps < minimo) {
      malas += 1
      buenas = 0
    } else {
      buenas += 1
      malas = 0
    }
    if (!ligero) {
      if (malas < ventanas) return null
      ligero = true
      desde = ahora
      malas = 0
      return 'justa'
    }
    if (buenas >= VENTANAS_BUENAS && ahora - desde >= ESPERA_MS) {
      ligero = false
      buenas = 0
      return 'bien'
    }
    return null
  }
}

/**
 * Solo la bajada: true cuando toca soltar los lienzos. Se queda para no romper
 * las pruebas que ya medían ese caso.
 *
 * @param {number} [minimo]
 * @param {number} [ventanas]
 * @returns {(ahora: number) => boolean}
 */
export function crearMedidorFps(minimo = FPS_MINIMO, ventanas = VENTANAS_MALAS) {
  const vigilante = crearVigilanteFps(minimo, ventanas)
  return (ahora) => vigilante(ahora) === 'justa'
}
