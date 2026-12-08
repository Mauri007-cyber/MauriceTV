// Funciones puras del kiosco: sin servidor, sin Windows y sin estado, para
// poder probarlas con `node --test` (kiosk/test) y que un fallo salga en CI en
// vez de en la tele.

import { createHash, verify } from 'node:crypto'

// --- firma de las actualizaciones ------------------------------------------

// sha256 del setup descargado, en hex, para compararlo con SHA256SUMS.
export function sha256Hex(datos) {
  return createHash('sha256').update(datos).digest('hex')
}

// SHA256SUMS: una linea por fichero, "hash  nombre" (o "hash *nombre").
export function hashEnSumas(sumas, nombre) {
  for (const linea of String(sumas).split(/\r?\n/)) {
    const limpia = linea.trim()
    if (!limpia) continue
    const partes = limpia.split(/\s+/)
    if (partes.length < 2) continue
    const fichero = partes.slice(1).join(' ').replace(/^\*/, '')
    if (fichero === nombre) return partes[0].toLowerCase()
  }
  return null
}

// Firma Ed25519 de SHA256SUMS con la clave publica que lleva el kiosco.
export function firmaVale(sumas, firma, publica) {
  try {
    return verify(null, Buffer.from(sumas), publica, Buffer.from(firma))
  } catch {
    return false
  }
}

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

// Tecla del mando a eventos de CDP, como el teclado de verdad: las flechas y
// el OK llevan su codigo, el Espacio su `code` (Space, no `Key `), Enter su
// retorno de carro (que es lo que activa un boton o manda el formulario) y un
// digito `Digit7`. Asi las flechas mueven entre titulos dentro de la app y el
// OK abre el que este elegido.
export function teclaCdp(key) {
  const codigos = {
    Enter: 13,
    Backspace: 8,
    Tab: 9,
    Escape: 27,
    ArrowLeft: 37,
    ArrowUp: 38,
    ArrowRight: 39,
    ArrowDown: 40,
  }
  const codigo = codigos[key] ?? (key?.length === 1 ? key.toUpperCase().charCodeAt(0) : 0)
  if (!codigo) return null
  const code =
    key === ' '
      ? 'Space'
      : /^[a-z]$/i.test(key)
        ? `Key${key.toUpperCase()}`
        : /^[0-9]$/.test(key)
          ? `Digit${key}`
          : key
  // Enter manda el retorno de carro y el Espacio el espacio: sin ellos la app
  // se queda con la tecla pulsada sin abrir el titulo que estaba elegido.
  const text = key === 'Enter' ? '\r' : key.length === 1 ? key : undefined
  return { code, windowsVirtualKeyCode: codigo, nativeVirtualKeyCode: codigo, text }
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

// Version instalada: el instalador la apunta como INI (instalado.txt:
// [MauriceTV] / version=1.1.30) y el setup y el zip llevan version.txt. Antes
// el kiosco solo leia version.txt, que no escribia nadie: decia siempre
// 1.1.3, volvia a instalar la misma release en cada arranque y Ajustes
// ensenaba una version que no era.
export function versionInstalada(ini, texto) {
  const linea = /^\s*version\s*=\s*(.+)$/im.exec(String(ini || ''))?.[1]
  return (linea ?? '').trim() || String(texto || '').trim()
}

// --- eventos recientes ------------------------------------------------------

// Los últimos eventos del kiosco (abrir, teclas, errores): Ajustes los enseña
// para saber qué pasó en la tele sin abrir una consola. Los nuevos van delante
// y los viejos se tiran; de lo que se escribe solo se apunta cuánto, nunca el
// texto (un PIN o una contraseña acabarían en Ajustes).
export function apuntarEvento(eventos, evento, tope = 60) {
  const lista = Array.isArray(eventos) ? eventos : []
  return [evento, ...lista].slice(0, Math.max(1, tope))
}
