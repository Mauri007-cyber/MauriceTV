/*
 * Paleta de cada mundo (diseño «Mundos», §7.2): cuatro paradas por app.
 *
 * --marca (el color de la marca) ya viene de apps.ts y es lo único que tiñe la
 * luz ambiental; estas cuatro paradas son el material del mundo: el fondo, la
 * segunda luz, el acento y el brillo. Están sacadas de la vista previa que
 * quedó aprobada, para que el panel y la preview no se separen.
 */
export type Paleta = { m1: string; m2: string; m3: string; m4: string }

export const PALETAS: Record<string, Paleta> = {
  netflix: { m1: '#0B0204', m2: '#3A0A0F', m3: '#E50914', m4: '#FF6A5E' },
  prime: { m1: '#04101C', m2: '#0A2A47', m3: '#0F9BD7', m4: '#8BE0FF' },
  disney: { m1: '#060B24', m2: '#2B1B6B', m3: '#1B6CF5', m4: '#9DBBFF' },
  max: { m1: '#0B0620', m2: '#2A1A66', m3: '#7C5CFF', m4: '#C2ADFF' },
  appletv: { m1: '#07080B', m2: '#20232B', m3: '#D8D8DC', m4: '#FFFFFF' },
  youtube: { m1: '#170506', m2: '#3B0B0E', m3: '#FF3D3D', m4: '#FF8A8A' },
  twitch: { m1: '#0D0618', m2: '#2B1359', m3: '#9146FF', m4: '#C9A8FF' },
  spotify: { m1: '#04120A', m2: '#0B3B1E', m3: '#1ED760', m4: '#8FF5B5' },
}
