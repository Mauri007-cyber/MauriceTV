/*
 * El vigilante de fps, aparte del pulso.
 *
 * Cuenta **todos** los frames que llegan y dice cuándo toca bajar de nivel
 * (varias ventanas seguidas por debajo del mínimo). Vive en su propio módulo
 * para poder probarlo con frames de mentira: si contara solo los frames que
 * pasan el tope de 30 por segundo del pulso, estaría midiendo ese tope y no la
 * tele, y el inicio caería a Póster a los dos segundos.
 */

export const VENTANA_MS = 2000
export const FPS_MINIMO = 38

/**
 * @param {number} [minimo] fps por debajo de los cuales la ventana cuenta como floja
 * @param {number} [ventanas] ventanas flojas seguidas antes de avisar
 * @returns {(ahora: number) => boolean} true = hay que bajar de nivel
 */
export function crearMedidorFps(minimo = FPS_MINIMO, ventanas = 2) {
  let inicio = 0
  let frames = 0
  let faltas = 0
  return (ahora) => {
    if (!inicio) inicio = ahora
    frames += 1
    const transcurrido = ahora - inicio
    if (transcurrido < VENTANA_MS) return false
    const fps = (frames * 1000) / transcurrido
    inicio = ahora
    frames = 0
    if (fps < minimo) faltas += 1
    else faltas = 0
    if (faltas < ventanas) return false
    faltas = 0
    return true
  }
}
