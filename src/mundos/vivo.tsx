import { useEffect, useMemo, useRef } from 'react'
import { suscribir } from './ritmo'
import { azarDe } from './escenas'

/*
 * Los dos mundos que no se pueden dibujar con CSS: la noche de Disney (estrellas
 * y cometa) y el plasma de Max. Van en `canvas` 2D, no en WebGL: es el mismo
 * dibujo, sin riesgo de shader en la tele, y cabe en un solo pulso.
 *
 * Solo existen cuando su mundo es el que vive: el pool los monta y los desmonta,
 * y al desmontarse se dan de baja del pulso. Sin foco no hay lienzo.
 */

type Pintar = (
  ctx: CanvasRenderingContext2D,
  ancho: number,
  alto: number,
  t: number,
  dt: number,
) => void

function Lienzo({ pintar, onListo }: { pintar: Pintar; onListo?: () => void }) {
  const ref = useRef<HTMLCanvasElement | null>(null)
  const pintarRef = useRef(pintar)
  pintarRef.current = pintar
  const alListo = useRef(onListo)
  alListo.current = onListo

  useEffect(() => {
    const lienzo = ref.current
    if (!lienzo) return
    const ctx = lienzo.getContext('2d')
    if (!ctx) return
    let t = 0
    let pintado = false
    return suscribir((_, dt) => {
      const caja = lienzo.getBoundingClientRect()
      if (caja.width < 1 || caja.height < 1) return
      // La tele no necesita 3x: con 2 se ve igual y cuesta la mitad.
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const ancho = Math.round(caja.width * dpr)
      const alto = Math.round(caja.height * dpr)
      if (lienzo.width !== ancho || lienzo.height !== alto) {
        lienzo.width = ancho
        lienzo.height = alto
      }
      t += dt / 1000
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, caja.width, caja.height)
      pintarRef.current(ctx, caja.width, caja.height, t, dt)
      // Primer frame pintado: ya hay imagen, el esqueleto se puede ir.
      if (!pintado) {
        pintado = true
        alListo.current?.()
      }
    })
  }, [])

  return <canvas ref={ref} className="esc__lienzo" aria-hidden="true" />
}

/** La noche de Disney: se entra en las estrellas y se cruzan al pasar. */
export function EstrellasVivas({ id = 'disney', onListo }: { id?: string; onListo?: () => void }) {
  const estrellas = useMemo(() => {
    const azar = azarDe(id)
    return Array.from({ length: 92 }, () => ({
      x: (azar() - 0.5) * 2.2,
      y: (azar() - 0.5) * 2.2,
      z: 0.05 + azar() * 0.95,
      v: 0.05 + azar() * 0.1,
      r: 0.5 + azar() * 1.5,
      f: azar() * Math.PI * 2,
    }))
  }, [id])

  return (
    <Lienzo
      pintar={(ctx, ancho, alto, t, dt) => {
        const paso = dt / 1000
        const cx = ancho / 2
        const cy = alto / 2
        const base = Math.min(ancho, alto) / 540
        // Campo de estrellas: cada una sale del fondo, crece al acercarse y se
        // va de largo por una esquina; al salir vuelve al fondo, en otro sitio.
        ctx.fillStyle = '#eaf1ff'
        for (const estrella of estrellas) {
          estrella.z -= estrella.v * paso
          const px = cx + (estrella.x / estrella.z) * (ancho / 2)
          const py = cy + (estrella.y / estrella.z) * (alto / 2)
          if (
            estrella.z <= 0.02 ||
            px < -60 ||
            px > ancho + 60 ||
            py < -60 ||
            py > alto + 60
          ) {
            estrella.z = 1
            estrella.x = (Math.random() - 0.5) * 2.2
            estrella.y = (Math.random() - 0.5) * 2.2
            continue
          }
          // Cerca (z chico) brilla más y es más gorda; lejos casi no se ve.
          const cerca = 1 - estrella.z
          const titileo = 0.6 + 0.4 * Math.sin(t * 3 + estrella.f)
          const brillo = (0.12 + cerca * 0.88) * titileo
          const radio = Math.max(0.4, estrella.r * (0.35 + cerca * 2.4) * base)
          ctx.globalAlpha = Math.min(1, brillo)
          ctx.beginPath()
          ctx.arc(px, py, radio, 0, Math.PI * 2)
          ctx.fill()
          // El halo: un círculo más ancho y transparente, sin shadowBlur.
          ctx.globalAlpha = Math.min(0.35, brillo * 0.3)
          ctx.beginPath()
          ctx.arc(px, py, radio * 2.6, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.globalAlpha = 1
      }}
      onListo={onListo}
    />
  )
}

/** El plasma de Max: tres focos de luz que se mecen sin parar. */
export function PlasmaVivo({ onListo }: { onListo?: () => void }) {
  const focos = [
    { x: 0.32, y: 0.42, r: 0.62, color: 'rgba(124, 92, 255, 0.55)', v: 0.11 },
    { x: 0.72, y: 0.62, r: 0.5, color: 'rgba(56, 30, 140, 0.7)', v: -0.16 },
    { x: 0.5, y: 0.82, r: 0.72, color: 'rgba(168, 138, 255, 0.28)', v: 0.07 },
  ]

  return (
    <Lienzo
      pintar={(ctx, ancho, alto, t) => {
        ctx.globalCompositeOperation = 'lighter'
        for (const foco of focos) {
          const cx = (foco.x + Math.sin(t * foco.v) * 0.16) * ancho
          const cy = (foco.y + Math.cos(t * foco.v * 1.35) * 0.13) * alto
          const gradiente = ctx.createRadialGradient(cx, cy, 0, cx, cy, foco.r * ancho)
          gradiente.addColorStop(0, foco.color)
          gradiente.addColorStop(1, 'rgba(0, 0, 0, 0)')
          ctx.fillStyle = gradiente
          ctx.fillRect(0, 0, ancho, alto)
        }
        ctx.globalCompositeOperation = 'source-over'
      }}
      onListo={onListo}
    />
  )
}
