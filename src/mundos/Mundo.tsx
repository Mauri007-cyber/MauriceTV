import type { AppDef } from '../apps'
import Escena, { poseDe } from './escenas'
import { PALETAS } from './paletas'

/*
 * Una tarjeta = un mundo. El botón es el mundo entero (el marco, las capas y el
 * cristal) y la estrella va fuera, hermana suya, porque dentro de un botón no
 * cabe otro.
 *
 * Todo lo que cambia con el foco cuelga de `.is-foco`: la clase la pone el
 * panel según el índice de foco, así el teclado y el ratón mandan lo mismo.
 */
type Props = {
  app: AppDef
  index: number
  foco: boolean
  // El mundo que vive: solo ese monta su lienzo y corre su escena.
  viva: boolean
  pinFoco: boolean
  marcada: boolean
  onFoco: () => void
  onAbrir: () => void
  onPin: () => void
}

export default function Mundo({
  app,
  index,
  foco,
  viva,
  pinFoco,
  marcada,
  onFoco,
  onAbrir,
  onPin,
}: Props) {
  const paleta = PALETAS[app.id]

  return (
    <div
      className="mundo-celda"
      style={{
        ['--marca' as string]: app.color,
        ['--m1' as string]: paleta.m1,
        ['--m2' as string]: paleta.m2,
        ['--m3' as string]: paleta.m3,
        ['--m4' as string]: paleta.m4,
        ['--pose' as string]: poseDe(app.id),
        ['--i' as string]: index,
      }}
    >
      <button
        type="button"
        data-app={app.id}
        className={`mundo${foco ? ' is-foco' : ''}${marcada ? ' is-pin' : ''}`}
        aria-label={app.name}
        onMouseEnter={onFoco}
        onClick={onAbrir}
      >
        <span className="mundo__marco">
          <span className="mundo__capa mundo__fondo">
            <Escena id={app.id} viva={viva} />
          </span>
          <span className="mundo__capa mundo__aire" aria-hidden="true" />
          <span className="mundo__capa mundo__logo" aria-hidden="true">
            <i className="mundo__bloom" />
            {/* Dos copias de la máscara del logo solo para Twitch: al
                glitchear la marca, el propio SVG se parte en magenta y cian. */}
            <i className="mundo__eco mundo__eco--a" />
            <i className="mundo__eco mundo__eco--b" />
            <i className="mundo__marca" />
          </span>
          <span className="mundo__texto">
            <b className="mundo__nombre">{app.name}</b>
          </span>
          <span className="mundo__vela" aria-hidden="true" />
          <span className="mundo__cristal" aria-hidden="true" />
          {foco && <span className="mundo__reticula" aria-hidden="true" />}
        </span>
      </button>
      <button
        type="button"
        data-pin={app.id}
        className={`pin-btn${marcada ? ' is-on' : ''}${pinFoco ? ' is-focus' : ''}`}
        aria-pressed={marcada}
        aria-label={marcada ? `Quitar ${app.name} de inicio` : `Fijar ${app.name} en inicio`}
        title={marcada ? 'Quitar de inicio' : 'Fijar en inicio'}
        onClick={(event) => {
          event.stopPropagation()
          onPin()
        }}
      >
        ★
      </button>
    </div>
  )
}
