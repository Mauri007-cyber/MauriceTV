/*
 * Esqueleto de carga: un hueco que brilla mientras llega lo de verdad (el QR
 * del mando, el primer frame de un lienzo). Solo decora: `aria-hidden` para
 * que el lector de la tele no anuncie nada.
 */

type Props = {
  clase?: string
  ancho?: string
  alto?: string
}

export default function Esqueleto({ clase = '', ancho, alto }: Props) {
  const estilo = ancho || alto ? { width: ancho, height: alto } : undefined
  return (
    <span
      className={`esqueleto${clase ? ` ${clase}` : ''}`}
      style={estilo}
      aria-hidden="true"
    />
  )
}
