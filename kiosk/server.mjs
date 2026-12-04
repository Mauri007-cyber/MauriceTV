#!/usr/bin/env node
// salon-kiosk: abre el navegador en kiosco en la pantalla de la tele, sirve el
// panel y deja que el mando del movil conduzca la web de verdad (Netflix y
// compania) por CDP: raton, teclas, texto y scroll dentro de la pagina.
//
// Sin dependencias: solo Node 22+ (trae WebSocket global) y Edge o Chrome.
//
//   node server.mjs --tv-x 1920 --browser "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
//
// Mensajes que manda el panel por /agent:
//   {t:'open', url}  abre la web en una pestaña nueva y le pasa el control
//   {t:'close'}      cierra esa pestaña y vuelve al panel
//   {t:'move', dx, dy}
//   {t:'click'}      {t:'key', v}      {t:'text', v}      {t:'scroll', dy}
//   {t:'vol', v}     sube, baja o silencia el volumen del sistema (up/down/mute)
// El agente contesta {t:'ready'}, {t:'state', open} y {t:'focus', f} cada vez
// que cambia el campo de texto que tiene el foco en la web abierta.

import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { createReadStream, readFileSync, writeFileSync } from 'node:fs'
import { existsSync, mkdirSync } from 'node:fs'
import { extname, isAbsolute, join, relative, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  elegirPantalla,
  firmaVale,
  hashEnSumas,
  leerPantallas,
  masNueva,
  permitirMando,
  sha256Hex,
  teclaCdp,
  versionInstalada,
} from './lib.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const argv = process.argv.slice(2)
const arg = (name, fallback) => {
  const at = argv.indexOf(`--${name}`)
  return at >= 0 && argv[at + 1] ? argv[at + 1] : fallback
}

const PORT = Number(arg('port', 8787))
const CDP_PORT = Number(arg('cdp', 9222))
const TV_X = Number(arg('tv-x', 0))
const TV_Y = Number(arg('tv-y', 0))
// En el repo el panel esta en ../panel/dist; en el instalador, junto al agente.
const DIST = resolve(
  arg('dist', existsSync(join(here, 'dist')) ? join(here, 'dist') : join(here, '..', 'dist')),
)
const PROFILE = resolve(arg('profile', join(here, '.profile')))

// Token de sesion del panel: se genera al arrancar y solo llega en la cookie
// HttpOnly de la pagina que sirve el propio kiosco. Sin el, el /agent da 403.
const TOKEN = randomBytes(24).toString('base64url')
function mandoPermitido(req) {
  return permitirMando(
    { origin: req.headers.origin, host: req.headers.host, cookie: req.headers.cookie },
    { token: TOKEN, port: PORT },
  )
}

// --- pantallas --------------------------------------------------------------

// La tele puede estar a la derecha, a la izquierda o arriba, y el HDMI se puede
// conectar antes o despues de abrir MauriceTV. Windows sabe donde esta cada
// monitor: se lo preguntamos a .NET y el kiosco se coloca en la tele.
function pantallasWindows() {
  return new Promise((resolveList) => {
    if (process.platform !== 'win32') return resolveList([])
    const script = [
      'Add-Type -AssemblyName System.Windows.Forms',
      '[System.Windows.Forms.Screen]::AllScreens | ForEach-Object { "{0},{1},{2},{3},{4}" -f $_.Bounds.X, $_.Bounds.Y, $_.Bounds.Width, $_.Bounds.Height, [int]$_.Primary }',
    ].join('; ')
    let salida = ''
    const child = spawn('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    child.on('error', () => resolveList([]))
    child.stdout.on('data', (trozo) => {
      salida += trozo
    })
    child.on('exit', () => resolveList(leerPantallas(salida)))
  })
}

let vigia = null

// Lo ultimo que sabe el kiosco de las pantallas: el diagnostico lo cuenta sin
// abrir una consola.
const estado = { pantallas: [], tele: null, ventana: null, actualizacion: null }

function cerrarVigia() {
  if (!vigia) return
  try {
    vigia.kill()
  } catch {
    /* ya cerrado */
  }
  vigia = null
}

// Diagnostico para probar en el PC: que monitores ve el kiosco y donde acaba la
// ventana. Se pide en /diagnostico y el panel lo muestra en Ajustes.
async function diagnosticoPantalla() {
  let ventana = estado.ventana
  try {
    if (panelTarget) {
      const { windowId, bounds } = await cdp('Browser.getWindowForTarget', { targetId: panelTarget }, false)
      ventana = { ...bounds, windowId }
      estado.ventana = ventana
    }
  } catch {
    /* sin CDP se cuenta lo ultimo que se supo */
  }
  return {
    plataforma: process.platform,
    pantallas: estado.pantallas,
    tele: estado.tele,
    ventana,
    vigilante: Boolean(vigia),
    cdp: Boolean(browserWs),
    panel: Boolean(panelTarget),
  }
}

// Mueve la ventana del kiosco a la pantalla de la tele por CDP: primero en
// normal sobre la tele y despues a pantalla completa, que es lo que hace que el
// navegador cambie de monitor en vez de quedarse en el principal.
async function ponerEnLaTele(tele) {
  if (!tele || EXTERNAL) return
  try {
    if (!panelTarget) await findPanel()
    if (!panelTarget) return
    const { windowId, bounds } = await cdp('Browser.getWindowForTarget', { targetId: panelTarget }, false)
    estado.ventana = { ...bounds, windowId }
    const dentro =
      bounds.left >= tele.x - 2 &&
      bounds.top >= tele.y - 2 &&
      bounds.left + bounds.width <= tele.x + tele.ancho + 2 &&
      bounds.top + bounds.height <= tele.y + tele.alto + 2
    if (dentro && bounds.windowState === 'fullscreen') return
    await cdp(
      'Browser.setWindowBounds',
      {
        windowId,
        bounds: {
          windowState: 'normal',
          left: tele.x,
          top: tele.y,
          width: tele.ancho,
          height: tele.alto,
        },
      },
      false,
    )
    await cdp('Browser.setWindowBounds', { windowId, bounds: { windowState: 'fullscreen' } }, false)
    estado.ventana = {
      windowId,
      windowState: 'fullscreen',
      left: tele.x,
      top: tele.y,
      width: tele.ancho,
      height: tele.alto,
    }
    console.log(`kiosco en la pantalla ${tele.x},${tele.y} (${tele.ancho}x${tele.alto})`)
  } catch (error) {
    console.error('no pude poner el kiosco en la tele:', String(error))
  }
}

// Vigila si se conecta o se quita el HDMI con MauriceTV ya abierto: cuando
// cambian las pantallas, se lleva el kiosco a la tele sin reiniciar nada.
function vigilarPantallas() {
  if (process.platform !== 'win32' || EXTERNAL || vigia) return
  const script = [
    'Add-Type -AssemblyName System.Windows.Forms',
    '$antes = ""',
    'while ($true) {',
    '$ahora = ([System.Windows.Forms.Screen]::AllScreens | ForEach-Object { "{0},{1},{2},{3},{4}" -f $_.Bounds.X, $_.Bounds.Y, $_.Bounds.Width, $_.Bounds.Height, [int]$_.Primary }) -join ";"',
    'if ($ahora -ne $antes) { Write-Output $ahora; [Console]::Out.Flush(); $antes = $ahora }',
    'Start-Sleep -Seconds 2',
    '}',
  ].join('; ')
  const child = spawn('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  vigia = child
  let pendiente = ''
  child.stdout.on('data', (trozo) => {
    pendiente += trozo
    const lineas = pendiente.split(/\r?\n/)
    pendiente = lineas.pop() ?? ''
    for (const linea of lineas) {
      const pantallas = leerPantallas(linea.replace(/;/g, '\n'))
      const tele = elegirPantalla(pantallas, TV_X, TV_Y)
      if (!tele) continue
      estado.pantallas = pantallas
      estado.tele = tele
      void ponerEnLaTele(tele)
    }
  })
  child.on('error', () => {})
  child.on('exit', () => {
    if (vigia === child) vigia = null
  })
}

// CSP del panel: scripts propios y los tres reproductores que ya usa. Si un
// reproductor cambia de dominio se ve en la consola y se anade aqui.
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://www.youtube.com https://s.ytimg.com https://player.twitch.tv https://open.spotify.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "connect-src 'self' ws: wss: https:",
  "frame-src https://www.youtube.com https://www.youtube-nocookie.com https://player.twitch.tv https://open.spotify.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ')

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
}

// Pagina de comprobacion: se abre como una app mas del kiosco, asi que el
// cursor, el clic y las teclas pasan por el mismo camino que en Netflix.
const CHECK_PAGE = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>Comprobación del mando</title>
<style>
  html, body { height: 100%; margin: 0; background: #04050c; color: #eef2f8; font-family: 'Segoe UI', system-ui, sans-serif; }
  .wrap { display: grid; grid-template-columns: repeat(4, 1fr); gap: 18px; height: 100%; padding: 32px; box-sizing: border-box; align-content: start; }
  .card { border: 1px solid rgba(255, 255, 255, .12); border-radius: 18px; padding: 22px; background: rgba(255, 255, 255, .03); }
  h2 { margin: 0; font-size: 15px; letter-spacing: .18em; text-transform: uppercase; color: #5ee7ff; }
  .n { font-size: 84px; font-weight: 700; line-height: 1; margin: 10px 0 6px; }
  .lbl { color: #97a3b6; font-size: 14px; }
  .wide { grid-column: 1 / -1; }
  .last { font-size: 26px; min-height: 34px; }
  .hint { color: #7a879c; font-size: 14px; line-height: 1.6; margin: 10px 0 0; }
  input { width: 100%; margin-top: 14px; padding: 16px; border-radius: 12px; border: 1px solid rgba(255, 255, 255, .25); background: rgba(255, 255, 255, .06); color: inherit; font-size: 22px; box-sizing: border-box; }
</style>
</head>
<body>
<div class="wrap">
  <div class="card"><h2>Cursor</h2><div class="n" id="moves">0</div><div class="lbl">movimientos</div></div>
  <div class="card"><h2>Clic</h2><div class="n" id="clicks">0</div><div class="lbl">clics</div></div>
  <div class="card"><h2>Teclas</h2><div class="n" id="keys">0</div><div class="lbl">teclas</div></div>
  <div class="card"><h2>Texto</h2><div class="n" id="chars">0</div><div class="lbl">letras</div></div>
  <div class="card wide">
    <h2>Último evento</h2>
    <div class="last" id="last">todavía nada</div>
    <p class="hint">Mueve el puntero del móvil: el contador tiene que subir. Toca para hacer clic. Escribe abajo y envía desde el mando: las letras tienen que llegar. Si los cuatro números suben, la tele recibe el mando de verdad y Netflix también lo recibirá.</p>
    <input id="field" placeholder="Pulsa aquí y escribe desde el mando" autocomplete="off">
  </div>
</div>
<script>
  var moves = 0, clicks = 0, keys = 0
  var el = function (id) { return document.getElementById(id) }
  var last = el('last')
  var field = el('field')
  function show(text) { last.textContent = text }
  document.addEventListener('mousemove', function (event) {
    moves++
    el('moves').textContent = moves
    show('cursor en ' + Math.round(event.clientX) + ', ' + Math.round(event.clientY))
  }, true)
  document.addEventListener('mousedown', function () {
    clicks++
    el('clicks').textContent = clicks
    show('clic número ' + clicks)
  }, true)
  document.addEventListener('keydown', function (event) {
    keys++
    el('keys').textContent = keys
    show('tecla ' + event.key)
  }, true)
  document.addEventListener('input', function (event) {
    if (event.target !== field) return
    el('chars').textContent = field.value.length
    show('texto: ' + field.value)
  }, true)
</script>
</body>
</html>`

function pickBrowser() {
  const custom = arg('browser', '')
  if (custom) return custom
  const candidates =
    process.platform === 'win32'
      ? [
          'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
          'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
          'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        ]
      : process.platform === 'darwin'
        ? [
            '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
            '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          ]
        : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']
  return candidates.find((path) => existsSync(path)) ?? ''
}

// --- autoactualizacion ------------------------------------------------------

// Version instalada. El instalador la apunta en instalado.txt como INI:
//   [MauriceTV]
//   version=1.1.30
// ...y el setup y el zip llevan tambien version.txt (texto plano). Antes el
// kiosco solo leia version.txt, que no escribia nadie: decia siempre 1.1.3,
// Ajustes ensenaba una version que no era y volvia a instalar la misma
// release en cada arranque. Se leen los dos y se quitan los nulos (un INI en
// UTF-16 se leeria como "v\0e\0r\0...") y el BOM.
function leerTexto(ruta) {
  try {
    return readFileSync(ruta, 'utf8').replace(/\0/g, '').replace(/^\uFEFF/, '')
  } catch {
    return ''
  }
}

// De donde salio la version: Ajustes lo ensena y sirve para saber si la tele
// esta leyendo el INI del instalador o el version.txt del setup.
let ORIGEN_VERSION = ''
function leerVersion() {
  const ini = versionInstalada(leerTexto(join(here, 'instalado.txt')), '')
  const texto = versionInstalada('', leerTexto(join(here, 'version.txt')))
  ORIGEN_VERSION = ini ? 'instalado.txt' : texto ? 'version.txt' : 'sin archivo'
  return ini || texto || '1.1.3'
}
const VERSION = leerVersion()
// Queda en el log: si la tele no se actualiza, ahi se ve que version cree
// que tiene y si esta instalada o es portable.
console.log(`MauriceTV ${VERSION}${existsSync(join(here, 'instalado.txt')) ? '' : ' (portable)'}`)
// Navegador que abrimos (para cerrarlo al actualizar).
let navegador = null
// El instalador escribe instalado.txt; el zip portable no lo lleva y entonces
// no se instala sola (solo avisa con el enlace).
const PORTABLE = !existsSync(join(here, 'instalado.txt'))
const ULTIMA_URL = 'https://api.github.com/repos/Mauri007-cyber/MauriceTV/releases/latest'
// Clave publica (Ed25519) de la firma de las actualizaciones: la privada solo
// vive en el secreto UPDATES_KEY de Actions. Si un setup no la valida, no se
// instala (ni se escribe): el fallo se ve en /version y Ajustes.
const CLAVE_PUBLICA = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAihI6cMEFs8/JYcXe205PaykeiF4PAspIB/5KFKITDPs=
-----END PUBLIC KEY-----`

// La API sin token da 60 consultas por hora por IP: se guarda el resultado
// 6 h y, si la consulta falla, se reintenta antes (5 min) pero se avisa en vez
// de dejarlo en null sin decir nada.
const CACHE_MS = 6 * 60 * 60 * 1000
const FALLO_MS = 5 * 60 * 1000
const cacheVersion = { cuando: 0, datos: null, fallo: false }

async function ultimaVersion(fuerza = false) {
  const edad = Date.now() - cacheVersion.cuando
  const vale = cacheVersion.cuando > 0 && edad < (cacheVersion.fallo ? FALLO_MS : CACHE_MS)
  if (!fuerza && vale) return cacheVersion.datos
  try {
    const respuesta = await fetch(ULTIMA_URL, {
      headers: { accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(8000),
    })
    if (!respuesta.ok) throw new Error(`GitHub ${respuesta.status}`)
    const release = await respuesta.json()
    const version = String(release.tag_name ?? '').replace(/^v/, '')
    const setup = (release.assets ?? []).find((asset) => /setup\.exe$/.test(asset.name))
    const sumas = (release.assets ?? []).find((asset) => asset.name === 'SHA256SUMS')
    const firma = (release.assets ?? []).find((asset) => asset.name === 'SHA256SUMS.sig')
    if (!version || !setup) throw new Error('la release no trae instalador')
    cacheVersion.cuando = Date.now()
    cacheVersion.datos = {
      version,
      url: setup.browser_download_url,
      sumas: sumas?.browser_download_url ?? null,
      firma: firma?.browser_download_url ?? null,
    }
    cacheVersion.fallo = false
    return cacheVersion.datos
  } catch (error) {
    console.error('no pude mirar la ultima version:', String(error))
    cacheVersion.cuando = Date.now()
    cacheVersion.datos = null
    cacheVersion.fallo = true
    return null
  }
}

// Lanza el .cmd y espera a saber si arranco: null si salio y el error si no.
// El 'error' del spawn no puede quedar sin capturar o el kiosco se cae solo.
function lanzarInstalador(lanzador, destino) {
  // Ojo: el parametro se llama terminar porque 'resolve' es el de node:path
  // (taparlo lanzaba el .cmd sin rutas y apuntaba un error falso).
  return new Promise((terminar) => {
    let hijo
    try {
      hijo = spawn('cmd', ['/c', resolve(lanzador), resolve(destino)], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      })
    } catch (error) {
      terminar(String(error))
      return
    }
    hijo.once('error', (error) => terminar(String(error)))
    hijo.once('spawn', () => {
      hijo.unref()
      terminar(null)
    })
  })
}

// El .cmd se escribe en ASCII y la ruta le llega como %1: si el usuario tiene
// acentos en el perfil (C:\Users\Jose), un .cmd en UTF-8 se lee mal y el
// instalador no arranca. Se borra solo al terminar. Si el antivirus bloquea el
// setup al ejecutarlo, el primer start falla y se reintenta una vez.
// El setup va entre comillas: si el perfil tiene espacios en TEMP, sin comillas
function escribirLanzador(lanzador) {
  writeFileSync(
    lanzador,
    [
      '@echo off',
      'ping -n 4 127.0.0.1 >nul',
      'start "" /wait "%~1" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART',
      'if errorlevel 1 (',
      '  ping -n 6 127.0.0.1 >nul',
      '  start "" /wait "%~1" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART',
      ')',
      'del "%~f0"',
    ].join('\r\n') + '\r\n',
  )
}

// El antivirus (Defender) puede retener el .cmd recien escrito y el spawn falla
// con EACCES/EPERM. Se rehace el .cmd, se espera a que lo suelte y se prueba
// una segunda vez; si tambien falla, el error queda para /version.
async function lanzarConReintento(lanzador, destino) {
  const primero = await lanzarInstalador(lanzador, destino)
  if (!primero) return null
  console.error('no pude lanzar el instalador, reintento una vez:', primero)
  await new Promise((listo) => setTimeout(listo, 3000))
  try {
    escribirLanzador(lanzador)
  } catch (error) {
    return `${primero} (al reintentar no pude escribir el .cmd: ${String(error)})`
  }
  const segundo = await lanzarInstalador(lanzador, destino)
  return segundo ? `${segundo} (dos intentos; el primero: ${primero})` : null
}

// Se instala solo (Inno silencioso): se baja el setup, se lanza sin ventanas y
// el kiosco se cierra para que el instalador pueda pisar node.exe. El propio
// instalador vuelve a abrir MauriceTV al acabar ([Run] con Check: WizardSilent).
async function instalar(url, version, sumasUrl, firmaUrl) {
  if (PORTABLE) {
    console.log('portable: no me instalo sola; hay una version nueva para bajar a mano')
    return false
  }
  const destino = join(process.env.TEMP || process.env.TMP || '.', 'MauriceTV-setup.exe')
  const respuesta = await fetch(url, { signal: AbortSignal.timeout(180000) })
  if (!respuesta.ok) {
    estado.actualizacion = {
      paso: 'bajar',
      mensaje: `la descarga respondio ${respuesta.status}`,
      version,
      cuando: Date.now(),
    }
    console.error('la descarga del setup respondio', respuesta.status)
    return false
  }
  const datos = Buffer.from(await respuesta.arrayBuffer())
  // Sin SHA256SUMS y SHA256SUMS.sig validos no se instala nada: si alguien
  // cambia el setup de la release, la firma no cuadra y el kiosco no lo abre.
  if (!sumasUrl || !firmaUrl) {
    estado.actualizacion = {
      paso: 'firma',
      mensaje: 'la release no trae firma',
      version,
      cuando: Date.now(),
    }
    console.error('la release no trae firma; no instalo')
    return false
  }
  let sumas, firma
  try {
    const [rSumas, rFirma] = await Promise.all([
      fetch(sumasUrl, { signal: AbortSignal.timeout(30000) }),
      fetch(firmaUrl, { signal: AbortSignal.timeout(30000) }),
    ])
    if (!rSumas.ok || !rFirma.ok) throw new Error(`GitHub ${rSumas.status}/${rFirma.status}`)
    sumas = Buffer.from(await rSumas.arrayBuffer())
    firma = Buffer.from(await rFirma.arrayBuffer())
  } catch (error) {
    estado.actualizacion = {
      paso: 'bajar',
      mensaje: `no pude bajar la firma: ${String(error)}`,
      version,
      cuando: Date.now(),
    }
    console.error('no pude bajar la firma:', String(error))
    return false
  }
  if (!firmaVale(sumas, firma, CLAVE_PUBLICA)) {
    estado.actualizacion = {
      paso: 'firma',
      mensaje: 'la firma de la actualizacion no vale',
      version,
      cuando: Date.now(),
    }
    console.error('la firma de la actualizacion no vale')
    return false
  }
  const nombre = String(url).split('/').pop()
  const esperado = hashEnSumas(sumas, nombre)
  if (!esperado || esperado !== sha256Hex(datos)) {
    estado.actualizacion = {
      paso: 'sha256',
      mensaje: 'el sha256 del setup no coincide',
      version,
      cuando: Date.now(),
    }
    console.error('el sha256 del setup no coincide')
    return false
  }
  // Si el antivirus tiene el setup cogido, escribir lanzaba y se llevaba por
  // delante el kiosco: se apunta el fallo y se queda vivo.
  try {
    writeFileSync(destino, datos)
  } catch (error) {
    estado.actualizacion = {
      paso: 'guardar',
      mensaje: String(error),
      version,
      cuando: Date.now(),
    }
    console.error('no pude escribir el setup:', String(error))
    return false
  }
  console.log(`actualizando: ${url} (${datos.length} bytes)`)
  // resolve: Windows busca un .exe suelto en el PATH, no en el directorio; y el
  // 'error' del spawn no puede quedar sin capturar o el kiosco se cae solo.
  // El kiosco se cierra ANTES de instalar: si sigue vivo, el instalador no
  // puede pisar node.exe y falla. Un .cmd espera unos segundos y lanza el
  // setup en silencio; al acabar, el [Run] del instalador vuelve a abrir la
  // tele (Check: WizardSilent).
  const lanzador = join(process.env.TEMP || process.env.TMP || '.', 'MauriceTV-actualizar.cmd')
  try {
    escribirLanzador(lanzador)
  } catch (error) {
    estado.actualizacion = {
      paso: 'lanzar',
      mensaje: String(error),
      version,
      cuando: Date.now(),
    }
    console.error('no pude escribir el .cmd:', String(error))
    return false
  }
  // Si el .cmd no arranca, el kiosco se queda vivo y apunta el fallo: antes salia
  // igual y la tele se quedaba sin navegador y sin decir por que. El antivirus
  // puede retener el .cmd recien escrito, asi que se reintenta una vez.
  const fallo = await lanzarConReintento(lanzador, destino)
  if (fallo) {
    estado.actualizacion = { paso: 'lanzar', mensaje: fallo, version, cuando: Date.now() }
    console.error('no pude lanzar el instalador:', fallo)
    return false
  }
  estado.actualizacion = null
  // Con el .cmd ya lanzado (espera unos segundos antes de abrir el setup) se
  // cierra el navegador: si no, queda una ventana con el panel muerto y el
  // instalador abre una segunda al acabar. El kiosco se cierra para que el
  // instalador pueda pisar node.exe.
  try {
    navegador?.kill()
  } catch {
    /* ya cerrado */
  }
  setTimeout(() => {
    cerrarVigia()
    process.exit(0)
  }, 500)
  return true
}

async function buscarActualizacion() {
  const ultima = await ultimaVersion()
  if (!ultima || !masNueva(ultima.version, VERSION)) return
  console.log(`hay ${ultima.version} (instalada ${VERSION})`)
  await instalar(ultima.url, ultima.version, ultima.sumas, ultima.firma)
}

// --- servidor estatico del panel -------------------------------------------

// Solo el propio PC puede tocar el kiosco: cualquier web abierta en el navegador
// de la tele podia hacer POST a 127.0.0.1 y cerrar MauriceTV para lanzar el
// instalador (CSRF contra localhost). Un formulario de otra web tampoco puede
// mandar content-type JSON sin preflight, asi que cerrar por ahi no se puede.
function esDelPropioPC(req) {
  const origen = req.headers.origin
  if (origen) {
    try {
      const { hostname } = new URL(origen)
      if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(hostname)) return false
    } catch {
      return false
    }
  }
  const tipo = String(req.headers['content-type'] ?? '')
  return !tipo || tipo.includes('application/json')
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`)
  const soloLocal = url.pathname === '/actualizar' || url.pathname === '/pantalla' || url.pathname === '/diagnostico'
  if (soloLocal && !esDelPropioPC(req)) {
    res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('solo desde este PC')
    return
  }
  if ((url.pathname === '/actualizar' || url.pathname === '/pantalla') && req.method !== 'POST') {
    res.writeHead(405, { allow: 'POST', 'content-type': 'text/plain; charset=utf-8' })
    res.end('solo POST')
    return
  }
  if (url.pathname === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: true, cdp: Boolean(browserWs), app: Boolean(appTarget) }))
    return
  }
  if (url.pathname === '/check') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    res.end(CHECK_PAGE)
    return
  }
  if (url.pathname === '/diagnostico') {
    void diagnosticoPantalla().then((datos) => {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
      res.end(JSON.stringify(datos, null, 2))
    })
    return
  }
  if (url.pathname === '/version') {
    const ultima = await ultimaVersion(url.searchParams.get('forzar') === '1')
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(
      JSON.stringify({
        actual: VERSION,
        origen: ORIGEN_VERSION,
        ultima: ultima?.version ?? null,
        url: ultima?.url ?? null,
        nueva: Boolean(ultima && masNueva(ultima.version, VERSION)),
        mirado: cacheVersion.cuando > 0,
        sinMirar: cacheVersion.cuando > 0 && !ultima,
        portable: PORTABLE,
        // Si la ultima actualizacion no pudo ni lanzarse (permisos, antivirus),
        // aqui va el motivo: Ajustes lo ensena y el kiosco sigue vivo.
        falloActualizar: estado.actualizacion,
      }),
    )
    return
  }
  if (url.pathname === '/actualizar' && req.method === 'POST') {
    const ultima = await ultimaVersion(true)
    const hecha = Boolean(
      ultima &&
        masNueva(ultima.version, VERSION) &&
        (await instalar(ultima.url, ultima.version, ultima.sumas, ultima.firma)),
    )
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ ok: hecha, version: ultima?.version ?? null, portable: PORTABLE, url: ultima?.url ?? null }))
    return
  }
  // El panel elige en qué monitor se ve: el kiosco mueve la ventana allí.
  if (url.pathname === '/pantalla' && req.method === 'POST') {
    let cuerpo = ''
    for await (const trozo of req) {
      cuerpo += trozo
      // 1 KB sobra para {x,y}: mas que eso no lo manda el panel.
      if (cuerpo.length > 1024) {
        res.writeHead(413, { 'content-type': 'text/plain; charset=utf-8' })
        res.end('cuerpo demasiado grande')
        req.destroy()
        return
      }
    }
    let pedido = {}
    try {
      pedido = JSON.parse(cuerpo || '{}')
    } catch {
      pedido = {}
    }
    const pantallas = await pantallasWindows()
    const tele = pantallas.find(
      (pantalla) => pantalla.x === Number(pedido.x) && pantalla.y === Number(pedido.y),
    )
    if (tele) await ponerEnLaTele(tele)
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(JSON.stringify({ ok: Boolean(tele), pantallas }))
    return
  }

  let ruta
  try {
    ruta = decodeURIComponent(url.pathname)
  } catch {
    // Una URL mal formada (/%E0%A4%A) lanzaba y se llevaba el kiosco entero.
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('ruta mala')
    return
  }
  let file = resolve(DIST, '.' + ruta)
  const rel = relative(DIST, file)
  if (rel.startsWith('..') || isAbsolute(rel)) {
    res.writeHead(403).end('no')
    return
  }
  if (!existsSync(file) || url.pathname.endsWith('/')) file = join(DIST, 'index.html')
  if (!existsSync(file)) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
    res.end(`Falta el build del panel en ${DIST}\nEjecuta antes: cd ../panel && npm run build`)
    return
  }
  const tipo = TYPES[extname(file)] ?? 'application/octet-stream'
  const cabeceras = { 'content-type': tipo }
  if (tipo.startsWith('text/html')) {
    // El panel es el unico que recibe la cookie de sesion: las demas webs no
    // la pueden leer (HttpOnly/SameSite) y sin ella el /agent da 403.
    cabeceras['set-cookie'] = `mtv=${TOKEN}; Path=/; HttpOnly; SameSite=Strict`
    cabeceras['cache-control'] = 'no-store'
    cabeceras['content-security-policy'] = CSP
  }
  res.writeHead(200, cabeceras)
  createReadStream(file).pipe(res)
})

// --- WebSocket minimo (sin dependencias) -----------------------------------

function acceptKey(key) {
  return createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')
}

function frame(text) {
  const body = Buffer.from(text)
  const header =
    body.length < 126
      ? Buffer.from([0x81, body.length])
      : body.length < 65536
        ? Buffer.from([0x81, 126, body.length >> 8, body.length & 255])
        : (() => {
            const head = Buffer.alloc(10)
            head[0] = 0x81
            head[1] = 127
            head.writeBigUInt64BE(BigInt(body.length), 2)
            return head
          })()
  return Buffer.concat([header, body])
}

function readFrame(buffer) {
  if (buffer.length < 2) return null
  const opcode = buffer[0] & 0x0f
  const masked = (buffer[1] & 0x80) !== 0
  let length = buffer[1] & 0x7f
  let offset = 2
  if (length === 126) {
    if (buffer.length < 4) return null
    length = buffer.readUInt16BE(2)
    offset = 4
  } else if (length === 127) {
    if (buffer.length < 10) return null
    length = Number(buffer.readBigUInt64BE(2))
    offset = 10
  }
  const maskAt = offset
  if (masked) offset += 4
  if (buffer.length < offset + length) return null
  let payload = buffer.subarray(offset, offset + length)
  if (masked) {
    const mask = buffer.subarray(maskAt, maskAt + 4)
    payload = Buffer.from(payload.map((byte, index) => byte ^ mask[index % 4]))
  }
  return { opcode, payload, size: offset + length }
}

const clients = []

server.on('upgrade', (req, socket) => {
  if (!req.url?.startsWith('/agent')) {
    socket.destroy()
    return
  }
  // Solo el panel: Host de este PC, Origin del panel y la cookie de sesion.
  // Asi una web ajena abierta en el navegador de la tele no puede mandar
  // `open`, `key`, `text` ni `click` por el WebSocket.
  if (!mandoPermitido(req)) {
    console.error('rechazo el mando: Origin/Host/cookie no valen')
    socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
    socket.destroy()
    return
  }
  const key = req.headers['sec-websocket-key']
  if (typeof key !== 'string') {
    socket.destroy()
    return
  }
  socket.write(
    [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${acceptKey(key)}`,
      '',
      '',
    ].join('\r\n'),
  )
  const client = { socket, alive: true }
  clients.push(client)
  send(client, { t: 'ready', app: Boolean(appTarget) })
  let pending = Buffer.alloc(0)
  socket.on('data', (chunk) => {
    pending = Buffer.concat([pending, chunk])
    for (;;) {
      const parsed = readFrame(pending)
      if (!parsed) break
      pending = pending.subarray(parsed.size)
      if (parsed.opcode === 8) {
        client.alive = false
        socket.end()
        return
      }
      if (parsed.opcode === 9) {
        socket.write(Buffer.concat([Buffer.from([0x8a, parsed.payload.length]), parsed.payload]))
        continue
      }
      if (parsed.opcode !== 1) continue
      try {
        // Un mensaje que falla (un clic con el navegador aun arrancando) no
        // puede tumbar al agente: se apunta y se sigue.
        void handle(JSON.parse(parsed.payload.toString('utf8'))).catch((error) => {
          console.error('mando:', String(error))
        })
      } catch {
        /* mensaje roto: se ignora */
      }
    }
  })
  const drop = () => {
    client.alive = false
    const at = clients.indexOf(client)
    if (at >= 0) clients.splice(at, 1)
  }
  socket.on('close', drop)
  socket.on('error', drop)
})

function send(client, message) {
  if (!client.alive) return
  try {
    client.socket.write(frame(JSON.stringify(message)))
  } catch {
    /* socket cerrado */
  }
}

function broadcast(message) {
  for (const client of [...clients]) send(client, message)
}

// --- cliente CDP -----------------------------------------------------------

let browserWs = null
let cdpId = 0
const cdpPending = new Map()
let panelTarget = ''
let appTarget = ''
let session = ''
const point = { x: 0, y: 0 }
let moveAt = 0

function cdp(method, params = {}, useSession = true) {
  if (!browserWs) return Promise.reject(new Error('sin CDP'))
  const id = ++cdpId
  const payload = { id, method, params }
  if (useSession && session) payload.sessionId = session
  browserWs.send(JSON.stringify(payload))
  return new Promise((resolveCall, reject) => {
    cdpPending.set(id, { resolveCall, reject })
    setTimeout(() => {
      if (!cdpPending.has(id)) return
      cdpPending.delete(id)
      reject(new Error(`CDP timeout ${method}`))
    }, 8000)
  })
}

async function connectCdp() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const info = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`).then((res) => res.json())
      const socket = new WebSocket(info.webSocketDebuggerUrl)
      await new Promise((resolveOpen, reject) => {
        socket.addEventListener('open', resolveOpen, { once: true })
        socket.addEventListener('error', reject, { once: true })
      })
      socket.addEventListener('message', (event) => {
        const message = JSON.parse(String(event.data))
        if (message.method === 'Runtime.bindingCalled') {
          onBinding(message.params)
          return
        }
        if (message.method === 'Target.targetDestroyed') {
          // La pestana de la app se cerro por fuera (Ctrl+W, crash, login de
          // terceros): el panel se entera y el mando vuelve a «inicio».
          if (message.params?.targetId === appTarget) {
            appTarget = ''
            session = ''
            broadcast({ t: 'state', open: false })
            broadcast({ t: 'focus', f: null })
          }
          return
        }
        if (message.id && cdpPending.has(message.id)) {
          const { resolveCall, reject } = cdpPending.get(message.id)
          cdpPending.delete(message.id)
          if (message.error) reject(new Error(message.error.message))
          else resolveCall(message.result)
        }
      })
      browserWs = socket
      // Sin esto, cerrar la pestaña de la app por fuera no avisa a nadie.
      await cdp('Target.setDiscoverTargets', { discover: true }, false).catch(() => {})
      console.log(`CDP listo en :${CDP_PORT}`)
      return
    } catch {
      await new Promise((r) => setTimeout(r, 500))
    }
  }
  throw new Error(`no pude hablar con el navegador en :${CDP_PORT}`)
}

async function targets() {
  const list = await cdp('Target.getTargets', {}, false)
  return (list.targetInfos ?? []).filter((info) => info.type === 'page')
}

async function findPanel() {
  const list = await targets()
  const found = list.find((info) => info.url.startsWith(`http://127.0.0.1:${PORT}`))
  if (found) panelTarget = found.targetId
  return panelTarget
}

async function attach(targetId) {
  const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true }, false)
  session = sessionId
  return sessionId
}

const CURSOR = (x, y) => `(() => {
  let c = document.getElementById('__salon_cursor')
  if (!c) {
    c = document.createElement('div')
    c.id = '__salon_cursor'
    c.style.cssText = 'position:fixed;left:0;top:0;width:20px;height:20px;margin:0;padding:0;border-radius:50%;border:2px solid #5ee7ff;box-shadow:0 0 14px rgba(94,231,255,.8);background:rgba(94,231,255,.18);pointer-events:none;z-index:2147483647;transition:transform 40ms linear, opacity 240ms ease'
    ;(document.body || document.documentElement).appendChild(c)
  }
  // El puntero dibujado se queda dentro de la pantalla aunque el raton real
  // siga hacia un lado: fuera de la vista no sirve de nada.
  const left = Math.min(Math.max(${Math.round(x)} - 10, 0), Math.max(0, window.innerWidth - 20))
  const top = Math.min(Math.max(${Math.round(y)} - 10, 0), Math.max(0, window.innerHeight - 20))
  c.style.transform = 'translate(' + left + 'px, ' + top + 'px)'
  c.style.opacity = '1'
  // Sin usar el mando, el circulo se va: encima del contenido molesta.
  clearTimeout(window.__salon_cursor_hide)
  window.__salon_cursor_hide = setTimeout(() => {
    const punto = document.getElementById('__salon_cursor')
    if (punto) punto.style.opacity = '0'
  }, 2200)
})()`

async function paintCursor() {
  try {
    await cdp('Runtime.evaluate', { expression: CURSOR(point.x, point.y) })
  } catch {
    /* la pagina aun no tiene body */
  }
}

async function openApp(url) {
  await findPanel()
  // Una sola pestaña para las apps: si ya hay una abierta, se navega esa. Antes
  // cada app abria una pestaña nueva y Netflix seguia sonando por detras al
  // cambiar a otra app desde el mando.
  if (appTarget) {
    try {
      const abierta = (await targets()).some((info) => info.targetId === appTarget)
      if (abierta) {
        if (!session) await attach(appTarget)
        await cdp('Page.navigate', { url })
        await cdp('Target.activateTarget', { targetId: appTarget }, false)
        await hookFocus()
        await new Promise((r) => setTimeout(r, 900))
        point.x = 400
        point.y = 300
        await paintCursor()
        broadcast({ t: 'state', open: true })
        console.log('app cambiada', url)
        return
      }
    } catch {
      /* la pestaña se cerro por fuera: se abre una nueva */
    }
    appTarget = ''
    session = ''
  }
  const { targetId } = await cdp('Target.createTarget', { url, background: false, newWindow: false }, false)
  appTarget = targetId
  await cdp('Target.activateTarget', { targetId }, false)
  await attach(targetId)
  await hookFocus()
  // Deja que cargue antes de pintar el cursor y avisar.
  await new Promise((r) => setTimeout(r, 900))
  point.x = 400
  point.y = 300
  await paintCursor()
  broadcast({ t: 'state', open: true })
  console.log('app abierta', url)
}

async function closeApp() {
  if (appTarget) {
    try {
      await cdp('Target.closeTarget', { targetId: appTarget }, false)
    } catch {
      /* ya cerrada */
    }
  }
  appTarget = ''
  session = ''
  await findPanel()
  if (panelTarget) {
    try {
      await cdp('Target.activateTarget', { targetId: panelTarget }, false)
    } catch {
      /* la pestaña del panel puede haberse cerrado */
    }
  }
  broadcast({ t: 'state', open: false })
  broadcast({ t: 'focus', f: null })
}

// --- foco del texto ---------------------------------------------------------

// Se cuela en la pagina abierta y avisa que campo tiene el foco, para que el
// mando sepa donde escribe y vacie su caja al cambiar de campo (un PIN a
// medias en el campo siguiente es el peor error posible).
const FOCUS_SCRIPT = `(() => {
  if (window.__mtvFocusHook) return
  window.__mtvFocusHook = true
  const clean = (text) => String(text || '').replace(/\\s+/g, ' ').trim().slice(0, 40)
  const nameOf = (el) => {
    const own = el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.getAttribute('name') || el.getAttribute('title')
    if (own && clean(own)) return clean(own)
    const id = el.getAttribute('id')
    if (id) {
      const byFor = document.querySelector('label[for="' + id + '"]')
      if (byFor && clean(byFor.textContent)) return clean(byFor.textContent)
    }
    const around = el.closest('label')
    if (around && clean(around.textContent)) return clean(around.textContent)
    return el.tagName.toLowerCase() === 'textarea' ? 'texto' : 'campo'
  }
  const emit = (focus) => {
    try {
      window.mtvFoco(JSON.stringify(focus))
    } catch {
      /* el agente aun no engancho el aviso */
    }
  }
  const report = () => {
    const el = document.activeElement
    if (!el || el === document.body || el === document.documentElement) return emit(null)
    const tag = el.tagName.toLowerCase()
    const type = String(el.getAttribute('type') || '').toLowerCase()
    const writable = tag === 'input' || tag === 'textarea' || el.isContentEditable
    if (!writable) return emit(null)
    if (type === 'button' || type === 'submit' || type === 'checkbox' || type === 'radio' || type === 'range') return emit(null)
    emit({
      label: nameOf(el),
      kind: type === 'password' ? 'password' : 'text',
      max: Number(el.maxLength) > 0 ? Number(el.maxLength) : 0,
    })
  }
  document.addEventListener('focusin', report, true)
  document.addEventListener('focusout', () => setTimeout(report, 0), true)
  report()
})()`

// Aviso de volumen dentro de la pagina abierta: el nivel real no se puede
// leer, asi que se dice la accion (subir, bajar, silenciar), no un numero.
const VOLUME_SCRIPT = `(() => {
  if (window.__mtvVolumen) return
  const box = document.createElement('div')
  box.id = '__mtv_volumen'
  box.setAttribute('aria-hidden', 'true')
  box.style.cssText = [
    'position:fixed',
    'top:28px',
    'right:28px',
    'z-index:2147483647',
    'padding:12px 18px',
    'border-radius:14px',
    'background:rgba(8,12,22,.88)',
    'color:#eef2f8',
    'font:600 16px/1.2 system-ui,Segoe UI,sans-serif',
    'border:1px solid rgba(94,231,255,.45)',
    'box-shadow:0 10px 30px rgba(0,0,0,.5)',
    'opacity:0',
    'transition:opacity 160ms ease',
    'pointer-events:none',
  ].join(';')
  document.documentElement.appendChild(box)
  let timer = 0
  window.__mtvVolumen = (dir) => {
    box.textContent = dir === 'up' ? 'Volumen +' : dir === 'down' ? 'Volumen -' : 'Silencio'
    box.style.opacity = '1'
    clearTimeout(timer)
    timer = setTimeout(() => { box.style.opacity = '0' }, 1200)
  }
})()`

function onBinding(params) {
  if (params?.name !== 'mtvFoco') return
  try {
    broadcast({ t: 'focus', f: params.payload ? JSON.parse(params.payload) : null })
  } catch {
    /* aviso roto: se ignora */
  }
}

async function hookFocus() {
  try {
    await cdp('Runtime.enable')
    await cdp('Runtime.addBinding', { name: 'mtvFoco' })
    await cdp('Page.addScriptToEvaluateOnNewDocument', { source: FOCUS_SCRIPT })
    await cdp('Runtime.evaluate', { expression: FOCUS_SCRIPT })
    await cdp('Page.addScriptToEvaluateOnNewDocument', { source: VOLUME_SCRIPT })
    await cdp('Runtime.evaluate', { expression: VOLUME_SCRIPT })
  } catch {
    /* sin foco el mando sigue funcionando */
  }
}

// --- volumen del sistema ----------------------------------------------------

const VOLUME_KEYS = { up: 175, down: 174, mute: 173 }

async function volume(direction) {
  const code = VOLUME_KEYS[direction]
  if (!code) return
  // El aviso va antes de pulsar: si el antivirus tarda, ya se ve el OSD.
  try {
    await cdp('Runtime.evaluate', {
      expression: `window.__mtvVolumen && window.__mtvVolumen(${JSON.stringify(direction)})`,
    })
  } catch {
    /* sin OSD el volumen sigue */
  }
  if (process.platform === 'win32') {
    // En Windows el volumen es del sistema. WScript.Shell no manda las teclas
    // multimedia (no hacen nada): se pulsan con keybd_event de user32, que si
    // llega al volumen aunque el kiosco tenga el foco.
    const script = [
      'Add-Type -Namespace MTV -Name Teclas -MemberDefinition \'[DllImport("user32.dll")] public static extern void keybd_event(byte tecla, byte scan, uint flags, System.UIntPtr extra);\'',
      `[MTV.Teclas]::keybd_event(${code}, 0, 0, [UIntPtr]::Zero)`,
      'Start-Sleep -Milliseconds 30',
      `[MTV.Teclas]::keybd_event(${code}, 0, 2, [UIntPtr]::Zero)`,
    ].join('; ')
    spawn(
      'powershell',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script],
      { stdio: 'ignore', windowsHide: true },
    )
    return
  }
  // Fuera de Windows se la manda al navegador y que decida el sistema.
  const key = `AudioVolume${direction === 'up' ? 'Up' : direction === 'down' ? 'Down' : 'Mute'}`
  const base = { key, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code }
  await cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base }).catch(() => {})
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...base }).catch(() => {})
}

async function pressKey(key) {
  if (!appTarget || !session) return
  // La tecla la prepara lib.mjs (con prueba): el Espacio es Space, un digito
  // es Digit7 y Enter lleva el retorno de carro.
  const tecla = teclaCdp(key)
  if (!tecla) return
  const base = {
    key,
    code: tecla.code,
    windowsVirtualKeyCode: tecla.windowsVirtualKeyCode,
    nativeVirtualKeyCode: tecla.nativeVirtualKeyCode,
  }
  // keyDown con texto genera tambien la pulsacion (keypress): asi el Enter
  // activa el boton o manda el formulario de la app, no solo baja una fila.
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', ...base, text: tecla.text })
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
}

// dx/dy llegan del mando: si un NaN o un Infinity se cuela, el puntero se
// queda roto hasta reiniciar; se acotan y un valor raro cuenta como cero.
function numero(valor, tope) {
  const n = Number(valor)
  return Number.isFinite(n) ? Math.max(-tope, Math.min(tope, n)) : 0
}

async function handle(message) {
  if (message.t === 'open' && typeof message.url === 'string') {
    await openApp(message.url)
    return
  }
  if (message.t === 'close') {
    await closeApp()
    return
  }
  if (message.t === 'back') {
    // Atrás dentro de la app abierta: vuelve una página, no cierra la web.
    if (!appTarget || !session) return
    try {
      await cdp('Runtime.evaluate', { expression: 'history.back()' })
    } catch {
      /* la pagina puede no tener historial */
    }
    return
  }
  if (message.t === 'vol' && typeof message.v === 'string') {
    await volume(message.v)
    return
  }
  if (!appTarget || !session) return
  if (message.t === 'move') {
    point.x = Math.max(0, point.x + numero(message.dx, 2000))
    point.y = Math.max(0, point.y + numero(message.dy, 2000))
    const now = Date.now()
    if (now - moveAt < 28) return
    moveAt = now
    await paintCursor()
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y, button: 'none' })
    return
  }
  if (message.t === 'click') {
    await paintCursor()
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y, button: 'none' })
    await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', clickCount: 1 })
    await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', clickCount: 1 })
    return
  }
  if (message.t === 'scroll') {
    await cdp('Input.dispatchMouseEvent', {
      type: 'mouseWheel',
      x: point.x,
      y: point.y,
      deltaX: 0,
      deltaY: numero(message.dy, 4000),
    })
    return
  }
  if (message.t === 'text' && typeof message.v === 'string') {
    // insertText escribe en el campo que tenga el foco, como el teclado real.
    await cdp('Input.insertText', { text: message.v })
    return
  }
  if (message.t === 'key' && typeof message.v === 'string') {
    await pressKey(message.v)
  }
}

// --- arranque --------------------------------------------------------------

// --no-browser se engancha a un navegador ya abierto con --remote-debugging-port
// (util para probar el agente sin abrir la tele).
const EXTERNAL = argv.includes('--no-browser')
const browser = EXTERNAL ? 'externo' : pickBrowser()
if (!EXTERNAL && !browser) {
  console.error('No encuentro Edge ni Chrome. Pasa la ruta con --browser "C:\\...\\msedge.exe"')
  process.exit(1)
}
mkdirSync(PROFILE, { recursive: true })

// Segunda instancia: Node se cae con EADDRINUSE; se avisa y se sale limpio.
server.on('error', (error) => {
  if (error?.code === 'EADDRINUSE') {
    console.error(`ya hay otra MauriceTV abierta (puerto ${PORT}); cierra la otra y vuelve a abrir`)
  } else {
    console.error('el servidor no arranco:', String(error))
  }
  process.exit(1)
})

server.listen(PORT, '127.0.0.1', async () => {
  setTimeout(() => void buscarActualizacion(), 15000)
  // La tele se queda encendida dias: se vuelve a mirar cada 6 h (lo mismo que
  // dura el cache de la API), no solo al arrancar.
  setInterval(() => void buscarActualizacion(), CACHE_MS)
  const panelUrl = `http://127.0.0.1:${PORT}/?kiosk=1`
  console.log(`panel en ${panelUrl}`)
  // Windows sabe donde esta cada monitor: asi el kiosco abre ya en la tele.
  const pantallas = EXTERNAL ? [] : await pantallasWindows()
  const tele = elegirPantalla(pantallas, TV_X, TV_Y) ?? { x: TV_X, y: TV_Y, ancho: 0, alto: 0 }
  estado.pantallas = pantallas
  estado.tele = tele
  const args = [
    `--user-data-dir=${PROFILE}`,
    '--kiosk',
    '--no-first-run',
    '--no-default-browser-check',
    `--remote-debugging-port=${CDP_PORT}`,
    `--window-position=${tele.x},${tele.y}`,
    ...(tele.ancho ? [`--window-size=${tele.ancho},${tele.alto}`] : []),
    // La pestaña del panel sigue viva detras de Netflix: sin estos flags el
    // navegador frena sus temporizadores y el mando pierde el enlace.
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--autoplay-policy=no-user-gesture-required',
    panelUrl,
  ]
  const child = EXTERNAL ? null : spawn(browser, args, { detached: false, stdio: 'ignore' })
  navegador = child
  child?.on('exit', (code) => {
    console.log('navegador cerrado', code)
    cerrarVigia()
    process.exit(0)
  })
  try {
    await connectCdp()
    await findPanel()
    console.log(`panel detectado: ${panelTarget || 'aun cargando'}`)
    await ponerEnLaTele(tele)
    vigilarPantallas()
  } catch (error) {
    console.error(String(error))
  }
})

process.on('SIGINT', () => {
  cerrarVigia()
  appTarget = ''
  process.exit(0)
})

// Al cerrar MauriceTV no se queda ningun PowerShell de mas mirando pantallas.
process.on('SIGTERM', cerrarVigia)
process.on('SIGBREAK', cerrarVigia)
process.on('exit', cerrarVigia)
