/*
 * El reloj de los mundos.
 *
 * Ni las escenas ni los lienzos corren por su cuenta: hay un solo pulso, el que
 * se suscribe, y un solo mundo vivo, el que tiene el foco. Cuando la pestaña se
 * oculta el pulso se para, así la tele no gasta si nadie mira.
 *
 * Solo hay un efecto, «vivo»: el mundo enfocado corre a velocidad normal. Si
 * la tele no llega a los fps del vigilante, el panel suelta los lienzos (lo
 * caro) y deja las escenas CSS; el pulso se lo avisa por `vigilarFps`.
 */

import { crearVigilanteFps } from './medidor.mjs'

// Lo que dice el vigilante: soltar los lienzos o volver a montarlos.
type Aviso = 'justa' | 'bien'

type Latido = (ahora: number, dt: number) => void

const latidos = new Set<Latido>()
let marco = 0
let ultimo = 0
let alBajar: ((aviso: Aviso) => void) | null = null

// Lo que Ajustes enseña en la tele: los fps medidos de verdad y si los lienzos
// están montados o sueltos. Vive aquí porque el vigilante es uno solo.
export type Medida = { fps: number; montados: boolean }

const oyentes = new Set<(medida: Medida) => void>()
let medida: Medida = { fps: 0, montados: true }

function avisarMedida(): void {
  for (const oyente of oyentes) oyente(medida)
}

/** Lo que mide el vigilante, para enseñarlo en Ajustes; devuelve cómo salir. */
export function observarLienzos(oyente: (medida: Medida) => void): () => void {
  oyentes.add(oyente)
  oyente(medida)
  return () => {
    oyentes.delete(oyente)
  }
}

function anotarFps(fps: number): void {
  medida = { ...medida, fps }
  avisarMedida()
}

// Respirar no necesita 60 por segundo: con 30 el ojo no lo nota y la tele
// respira. Un lienzo que pide más se queda sin latidos. Ojo: este tope es del
// pulso, no del vigilante (ver crearMedidorFps).
const MS_MINIMO = 32

// Uno solo para toda la app: cada reinicio del pulso empieza ventana nueva.
let medidor = crearVigilanteFps(undefined, undefined, anotarFps)

// El pulso también late cuando solo hace falta medir: un mundo de CSS enfocado
// no monta lienzo y, sin esto, el vigilante no medía nada.
const hayConQuien = () => latidos.size > 0 || alBajar !== null

export function vigilarFps(aviso: ((indicacion: Aviso) => void) | null): void {
  alBajar = aviso
  if (aviso) arrancar()
  else if (!hayConQuien()) parar()
}

function latir(ahora: number): void {
  marco = requestAnimationFrame(latir)
  if (document.visibilityState === 'hidden' || !hayConQuien()) {
    parar()
    return
  }
  // El vigilante va antes del tope: mide los frames reales, no los que el
  // pulso deja pasar.
  const aviso = medidor(ahora)
  if (aviso) {
    medida = { ...medida, montados: aviso === 'bien' }
    avisarMedida()
    alBajar?.(aviso)
  }

  if (!ultimo) ultimo = ahora
  const dt = ahora - ultimo
  if (dt < MS_MINIMO) return
  ultimo = ahora

  for (const latido of latidos) latido(ahora, dt)
}

function arrancar(): void {
  if (marco || !hayConQuien()) return
  ultimo = 0
  medidor = crearVigilanteFps(undefined, undefined, anotarFps)
  // Un pulso nuevo abre ventana nueva: Ajustes no se queda con el número de
  // la tele de antes de la pausa.
  medida = { ...medida, fps: 0 }
  avisarMedida()
  marco = requestAnimationFrame(latir)
}

function parar(): void {
  if (!marco) return
  cancelAnimationFrame(marco)
  marco = 0
}

/** Un latido más para el pulso compartido; devuelve cómo darse de baja. */
export function suscribir(latido: Latido): () => void {
  latidos.add(latido)
  arrancar()
  return () => {
    latidos.delete(latido)
    if (!hayConQuien()) parar()
  }
}

// Con la pestaña oculta no late nada; al volver, sigue donde estaba.
export function atarVisibilidad(): () => void {
  const mirar = () => {
    if (document.visibilityState === 'hidden') parar()
    else arrancar()
  }
  document.addEventListener('visibilitychange', mirar)
  return () => document.removeEventListener('visibilitychange', mirar)
}
