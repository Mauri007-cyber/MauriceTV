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
        {/* Las estrellas se reflejan en el mar, más despacio que el horizonte. */}
        <Hoja clase="reflejo-estrellas anda" />
        {Array.from({ length: 3 }, (_, i) => (
          <Hoja key={i} clase="onda anda" estilo={{ '--i': i }} />
        ))}
        <Hoja clase="mar" />
        <Hoja clase="destello" />
        {/* X-Ray: los rótulos tenues que salen al enfocar. */}
        <span className="xray" aria-hidden="true">
          <i>Dir. · Reparto</i>
          <i>4K · HDR</i>
        </span>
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
    return (
      <>
        {/* El plasma de verdad solo cuando Max es el mundo que vive. */}
        {viva ? (
          <PlasmaVivo onListo={onListo} />
        ) : (
          <>
            <Hoja clase="plasma plasma--a anda" />
            <Hoja clase="plasma plasma--b anda" />
            <Hoja clase="estatica" />
          </>
        )}
        {/* Dos orbes de luz giran en sentidos opuestos y una viga barre el
            fondo: Max tiene vida propia, no solo un latido. */}
        {/* Sin `anda`: giran también en el póster, como el telón de Netflix. */}
        {Array.from({ length: 3 }, (_, i) => (
          <Hoja key={i} clase="orbita" estilo={{ '--i': i }} />
        ))}
        {/* El aro que rodea la marca y el grano que sube: más vida todavía. */}
        <Hoja clase="aro-max" />
        <Hoja clase="grano" />
        <Hoja clase="viga" />
        {/* El pulso de la marca y el borde con aberración van también con lienzo. */}
        <Hoja clase="latido anda" />
        <Hoja clase="borde" />
      </>
    )
  }

  if (id === 'appletv') {
    return (
      <>
        <Hoja clase="haz anda" />
        <Hoja clase="reflejo anda" />
        {/* La aguja del reproductor barre el estudio y las chispas suben del
            cristal: la escena sigue viva aunque el foco no cambie. */}
        <Hoja clase="aguja anda" />
        {Array.from({ length: 6 }, (_, i) => (
          <Hoja key={i} clase="chispa anda" estilo={{ '--i': i }} />
        ))}
      </>
    )
  }

  if (id === 'youtube') {
    return (
      <>
        {Array.from({ length: 7 }, (_, i) => (
          <Hoja key={i} clase="prisma anda" estilo={{ '--i': i }} />
        ))}
        {/* El estante de miniaturas se desliza despacio, como en su inicio. */}
        <span className="estante anda" aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <i key={i} className="miniatura" style={{ ['--i' as string]: i }} />
          ))}
        </span>
        {/* Un aro de carga en la esquina: gira más rápido al enfocar. */}
        <Hoja clase="aro anda" />
        <Hoja clase="progreso" />
      </>
    )
  }

  if (id === 'twitch') {
    return (
      <>
        {/* El glitch del artifact de Claude, de fondo y de forma asimétrica. */}
        <Hoja clase="glitch anda" />
        {/* Líneas de glitch repentinas, de tamaños distintos, por todo el fondo. */}
        {Array.from({ length: 6 }, (_, i) => (
          <Hoja key={i} clase="linea anda" estilo={{ '--i': i }} />
        ))}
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
