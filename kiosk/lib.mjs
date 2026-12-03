// Funciones puras del kiosco: sin servidor, sin Windows y sin estado, para
// poder probarlas con `node --test` (kiosk/test) y que un fallo salga en CI en
// vez de en la tele.

// Salida de PowerShell: una linea por monitor "x,y,ancho,alto,principal".
export function leerPantallas(texto) {
  return String(texto || '')
    .split(/\r?\n/)
    .map((linea) => linea.trim())
    .filter(Boolean)
    .map((linea) => {
      const [x, y, ancho, alto, principal] = linea.split(',').map(Number)
      return { x, y, ancho, alto, principal: Boolean(principal) }
    })
    .filter((pantalla) => pantalla.ancho > 0 && pantalla.alto > 0)
}

// Cual es la tele: si tv.txt fija una posicion, esa; si no, el monitor
// secundario mas grande; y si solo hay uno, ese.
export function elegirPantalla(pantallas, tvX = 0, tvY = 0) {
  if (!pantallas.length) return null
  if (tvX !== 0 || tvY !== 0) {
    const aMano = pantallas.find(
      (p) => tvX >= p.x - 1 && tvX < p.x + p.ancho && tvY >= p.y - 1 && tvY < p.y + p.alto,
    )
    if (aMano) return aMano
  }
  const otras = pantallas.filter((p) => !p.principal)
  const candidatas = otras.length ? otras : pantallas
  return candidatas.sort((a, b) => b.ancho * b.alto - a.ancho * a.alto)[0]
}

// El WebSocket del kiosco (/agent) lo puede abrir cualquier web abierta en el
// navegador de la tele (Origin) o cualquier nombre que resuelva a 127.0.0.1
// (DNS rebinding): solo se acepta si el Host es este PC, el Origin es el panel
// y trae la cookie de sesion que reparte el propio kiosco.
export function permitirMando({ origin, host, cookie }, { token, port }) {
  const propios = [`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`]
  if (!propios.includes(String(host ?? ''))) return false
  if (origin && !propios.map((uno) => `http://${uno}`).includes(String(origin))) return false
  const partes = String(cookie ?? '').split(';').map((parte) => parte.trim())
  return partes.includes(`mtv=${token}`)
}

// Version nueva vs instalada, numero a numero (1.1.10 es mas nueva que 1.1.9).
export function masNueva(a, b) {
  const pa = String(a).split('.').map(Number)
  const pb = String(b).split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const x = Number.isFinite(pa[i]) ? pa[i] : 0
    const y = Number.isFinite(pb[i]) ? pb[i] : 0
    if (x !== y) return x > y
  }
  return false
}
