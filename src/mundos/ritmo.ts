/*
 * El reloj de los mundos (fase 2 del rediseño).
 *
 * Ni las escenas ni los lienzos corren por su cuenta: hay un solo pulso, el que
 * se suscribe, y un solo mundo vivo, el que tiene el foco. Cuando la pestaña se
 * oculta el pulso se para, así la tele no gasta si nadie mira.
 *
 * El «reloj lento» es el `playbackRate` de las animaciones CSS del mundo
 * enfocado: el guion sigue siendo el de siempre, pero respira al 60 %. El nivel
 * «póster» no corre nada (la clase `.rejilla--poster` lo pausa en CSS).
 */

/** Niveles de Efectos de Ajustes. */
import { crearMedidorFps } from './medidor.mjs'

export type Efectos = 'poster' | 'suave' | 'vivo'

export const EFECTOS: { id: Efectos; nombre: string; pista: string }[] = [
  { id: 'poster', nombre: 'Póster', pista: 'Nada se mueve' },
  { id: 'suave', nombre: 'Suave', pista: 'El mundo enfocado respira al 60 %' },
  { id: 'vivo', nombre: 'Vivo', pista: 'El mundo enfocado a velocidad normal' },
]

const CLAVE = 'mundos.efectos'

// Cuánto corre lo que se mueve, por nivel.
const RITMO: Record<Efectos, number> = { poster: 0, suave: 0.6, vivo: 1 }

export function leerEfectos(): Efectos {
  const guardado = localStorage.getItem(CLAVE)
  return guardado === 'poster' || guardado === 'suave' || guardado === 'vivo'
    ? guardado
    : 'suave'
}

export function guardarEfectos(nivel: Efectos): void {
  localStorage.setItem(CLAVE, nivel)
}

export function correAlgo(nivel: Efectos): boolean {
  return RITMO[nivel] > 0
}

/**
 * El único mundo que corre es el enfocado, y al ritmo del nivel. Los demás ya
 * están en pausa por CSS (`animation-play-state: paused`), así que aquí solo se
 * toca el ritmo del que vive.
 */
export function gobernar(
  raiz: HTMLElement | null,
  vivo: HTMLElement | null,
  nivel: Efectos,
): void {
  if (!raiz) return
  const ritmo = RITMO[nivel] || 1
  for (const mundo of raiz.querySelectorAll<HTMLElement>('.mundo')) {
    const esElVivo = mundo === vivo
    for (const animacion of mundo.getAnimations({ subtree: true })) {
      animacion.playbackRate = esElVivo ? ritmo : 1
    }
  }
}

type Latido = (ahora: number, dt: number) => void

const latidos = new Set<Latido>()
let marco = 0
let ultimo = 0
let alBajar: (() => void) | null = null

// Respirar no necesita 60 por segundo: con 30 el ojo no lo nota y la tele
// respira. Un lienzo que pide más se queda sin latidos. Ojo: este tope es del
// pulso, no del vigilante (ver crearMedidorFps).
const MS_MINIMO = 32

// Uno solo para toda la app: cada reinicio del pulso empieza ventana nueva.
let medidor = crearMedidorFps()

// El pulso también late cuando solo hace falta medir. Sin esto, un mundo de
// CSS enfocado (Netflix, Prime) no monta lienzo, no hay a quién latir, el pulso
// se paraba y el vigilante no medía nada.
const hayConQuien = () => latidos.size > 0 || alBajar !== null

export function vigilarFps(aviso: (() => void) | null): void {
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
  if (medidor(ahora)) alBajar?.()

  if (!ultimo) ultimo = ahora
  const dt = ahora - ultimo
  if (dt < MS_MINIMO) return
  ultimo = ahora

  for (const latido of latidos) latido(ahora, dt)
}

function arrancar(): void {
  if (marco || !hayConQuien()) return
  ultimo = 0
  medidor = crearMedidorFps()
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
