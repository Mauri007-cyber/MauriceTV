/*
 * La cuenta del inicio: ¿cabe la rejilla debajo del título?
 *
 * No dibuja nada: con las medidas del CSS y el tamaño de la ventana dice
 * cuánto ocupa la cabecera y si las ocho tarjetas caben sin que el título
 * las apriete. Va en .mjs para poder probarlo sin navegador.
 */

// Lo que la ventana deja alrededor de la rejilla: el `.shell` (22 px por lado
// y 20 de hueco) y el `.stage` (6 arriba y 18 a los lados). En vertical
// escala con la tele (`--u`); en horizontal se queda fijo.
export const MARGEN_HORIZONTAL = 22 * 2 + 12 + 6
export const MARGEN_VERTICAL = 22 * 2 + 20 + 6
export const COLUMNAS = 4
export const FILAS = 2
// Forma de la tarjeta (aspect-ratio en mundos.css).
export const RELACION = 1.12
// Hueco entre tarjetas a 1080p; escala con --u.
export const HUECO = 24

function bloque(css, selector) {
  const desde = css.indexOf(`${selector} {`)
  if (desde < 0) return ''
  const hasta = css.indexOf('}', desde)
  return css.slice(desde, hasta)
}

// Tamaño real de un `font-size: clamp(min, vw|vh, max)` en esta ventana.
export function tamano(css, selector, ancho, alto) {
  const texto = bloque(css, selector)
  const m = /font-size: clamp\(([\d.]+)px, ([\d.]+)(vw|vh), ([\d.]+)px\)/.exec(texto)
  if (!m) return NaN
  const medida = (Number(m[2]) * (m[3] === 'vh' ? alto : ancho)) / 100
  return Math.min(Math.max(medida, Number(m[1])), Number(m[4]))
}

// Alto de la cabecera: título (con su raya), reloj y fecha, con sus márgenes.
export function cabecera(css, ancho, alto) {
  const titulo = tamano(css, '.lema', ancho, alto)
  const reloj = tamano(css, '.shell--diseno .reloj', ancho, alto)
  const fecha = tamano(css, '.shell--diseno .fecha', ancho, alto)
  return titulo * 1.02 + 13 + (reloj + 10) + (fecha * 1.2 + 8)
}

// ¿Cabe la rejilla con aire? `aire` en px: negativo es que se sale.
export function medirInicio(css, ancho, alto) {
  const u = alto / 1080
  const entre = HUECO * u
  const altoCabecera = cabecera(css, ancho, alto)
  const disponible = alto - MARGEN_VERTICAL * u - altoCabecera
  const celda = (ancho - MARGEN_HORIZONTAL - (COLUMNAS - 1) * entre) / COLUMNAS
  const necesita = FILAS * (celda / RELACION) + (FILAS - 1) * entre
  return {
    cabecera: altoCabecera,
    disponible,
    necesita,
    aire: disponible - necesita,
    cabe: disponible >= necesita,
  }
}
