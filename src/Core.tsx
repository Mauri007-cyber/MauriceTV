import './Core.css'

// El Núcleo del diseño: anillos + punto. Aislado y sin estado propio: recibe
// el estado que ya sabe el panel y solo cambia color/animación.
export type CoreState =
  | 'inicio'
  | 'sin-mando'
  | 'en-linea'
  | 'conectando'
  | 'emparejando'
  | 'sin-conexion'

const NOMBRE: Record<CoreState, string> = {
  inicio: 'Inicio',
  'sin-mando': 'Sin mando',
  'en-linea': 'En línea',
  conectando: 'Conectando',
  emparejando: 'Emparejando el mando',
  'sin-conexion': 'Sin conexión',
}

type CoreProps = {
  estado?: CoreState
  mini?: boolean
}

export default function Core({ estado = 'inicio', mini = false }: CoreProps) {
  return (
    <span
      className={`nucleo${mini ? ' nucleo--mini' : ''}`}
      data-estado={estado}
      role="img"
      aria-label={`Núcleo: ${NOMBRE[estado]}`}
    >
      <span className="nucleo__giro" aria-hidden="true">
        <span className="nucleo__anillo nucleo__anillo--1" />
        <span className="nucleo__anillo nucleo__anillo--2" />
        <span className="nucleo__anillo nucleo__anillo--3" />
      </span>
      <span className="nucleo__punto" aria-hidden="true" />
    </span>
  )
}
