import { useEffect, useState, type ReactNode } from 'react'
import './escenas.css'
import Esqueleto from './esqueleto'
import { EstrellasVivas, PlasmaVivo } from './vivo'

/*
 * La escena de cada mundo: capas inertes, sin lógica. La luz, el color y el
 * movimiento los pone el CSS (escenas.css). Todo lo que se mueve lleva `anda`:
 * sin foco se queda congelado en su --pose y la tarjeta es un póster.
 *
 * El id de la app es el de la escena (netflix, prime, disney, max, appletv,
 * youtube, twitch, spotify). En la vista previa había un mapa aparte y tres
 * mundos se quedaron planos por un nombre que no coincidía: aquí no hay mapa.
 */

// Azar fijo por app: las estrellas y las barras caen igual en cada arranque.
export function azarDe(id: string): () => number {
  let semilla = 7
  for (const letra of id) semilla = (semilla * 31 + letra.charCodeAt(0)) % 2147483647
  return () => {
    semilla = (semilla * 16807) % 2147483647
    return semilla / 2147483647
  }
}

// Cada tarjeta congela su escena en un instante distinto: ocho pósteres, no
// ocho copias del mismo fotograma.
export function poseDe(id: string): string {
  let semilla = 0
  for (const letra of id) semilla = (semilla * 31 + letra.charCodeAt(0)) % 9973
  return `${(-1 - (semilla % 700) / 100).toFixed(2)}s`
}

function Hoja({ clase, estilo }: { clase: string; estilo?: Record<string, string | number> }) {
  return <i className={clase} style={estilo as never} />
}

function capas(id: string, viva: boolean, onListo: () => void): ReactNode {
  const azar = azarDe(id)

  if (id === 'netflix') {
    return (
      <>
        {Array.from({ length: 7 }, (_, i) => (
          <Hoja key={i} clase="cinta anda" estilo={{ '--i': i }} />
        ))}
        {/* Brasas que suben y un barrido de luz: el telón no se queda parado. */}
        {Array.from({ length: 5 }, (_, i) => (
          <Hoja key={i} clase="brasa anda" estilo={{ '--i': i }} />
        ))}
        <Hoja clase="barrido anda" />
        <Hoja clase="telon telon--i" />
        <Hoja clase="telon telon--d" />
      </>
    )
  }

  if (id === 'prime') {
    return (
      <>
        <Hoja clase="estrellas" />
        {Array.from({ length: 3 }, (_, i) => (
          <Hoja key={i} clase="onda anda" estilo={{ '--i': i }} />
        ))}
        <Hoja clase="mar" />
        <Hoja clase="destello" />
      </>
    )
  }

  if (id === 'disney') {
    // Con el foco, la noche la dibuja el lienzo; sin él, estas estrellas de póster.
    if (viva) return <EstrellasVivas id="disney" onListo={onListo} />
    const estrellas = Array.from({ length: 44 }, (_, i) => ({
      i,
      left: `${(azar() * 96 + 2).toFixed(2)}%`,
      top: `${(azar() * 92 + 3).toFixed(2)}%`,
      d: `${(azar() * 5).toFixed(2)}s`,
    }))
    return (
      <>
        <span className="cielo">
          {estrellas.map((estrella) => (
            <i
              key={estrella.i}
              style={{ left: estrella.left, top: estrella.top, ['--d' as string]: estrella.d }}
            />
          ))}
        </span>
        <Hoja clase="cometa anda" />
      </>
    )
  }

  if (id === 'max') {
    // El plasma de verdad solo cuando Max es el mundo que vive.
    if (viva) return <PlasmaVivo onListo={onListo} />
    return (
      <>
        <Hoja clase="plasma plasma--a anda" />
        <Hoja clase="plasma plasma--b anda" />
        <Hoja clase="estatica" />
      </>
    )
  }

  if (id === 'appletv') {
    return (
      <>
        <Hoja clase="haz anda" />
        <Hoja clase="reflejo anda" />
      </>
    )
  }

  if (id === 'youtube') {
    return (
      <>
        {Array.from({ length: 7 }, (_, i) => (
          <Hoja key={i} clase="prisma anda" estilo={{ '--i': i }} />
        ))}
        <Hoja clase="progreso" />
      </>
    )
  }

  if (id === 'twitch') {
    return (
      <>
        {/* El glitch del artifact de Claude, de fondo y de forma asimétrica. */}
        <Hoja clase="glitch anda" />
        {Array.from({ length: 4 }, (_, i) => (
          <span key={i} className="col anda" style={{ ['--i' as string]: i }}>
            {Array.from({ length: 5 }, (_, j) => (
              <i key={j} className="burbuja anda" style={{ ['--i' as string]: i, ['--j' as string]: j }} />
            ))}
          </span>
        ))}
      </>
    )
  }

  if (id === 'spotify') {
    return (
      <>
        {Array.from({ length: 28 }, (_, i) => (
          <Hoja key={i} clase="barra anda" estilo={{ '--i': i, '--h': 24 + Math.round(azar() * 62) }} />
        ))}
      </>
    )
  }

  return null
}

export default function Escena({ id, viva = false }: { id: string; viva?: boolean }) {
  // El esqueleto de carga se va con el primer frame del lienzo que vive (o al
  // salir del foco): una tele lenta enseña un hueco que brilla, no un vacío.
  const [listo, setListo] = useState(false)
  // Al salir del foco el lienzo se desmonta: al volver, el hueco vuelve a
  // brillar hasta que hay primer frame, en vez de enseñar un vacío.
  useEffect(() => {
    if (!viva) setListo(false)
  }, [viva])
  return (
    <span className={`esc esc--${id}`} aria-hidden="true">
      {viva && !listo && <Esqueleto clase="esc__esqueleto" />}
      {capas(id, viva, () => setListo(true))}
    </span>
  )
}
