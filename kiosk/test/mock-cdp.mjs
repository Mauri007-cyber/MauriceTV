// CDP falso para probar el kiosco sin navegador: habla el protocolo del
// navegador (Target.*, Input.*, Runtime.evaluate) y ejecuta de verdad el
// JavaScript que el agente inyecta (el de moverse entre títulos) contra un DOM
// mínimo. Así una flecha mueve el foco de un título a otro y el OK lo pulsa;
// apuntar solo que llegó la tecla no habría visto el fallo.
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { createContext, runInContext } from 'node:vm'

const PORT = Number(process.env.MOCK_CDP_PORT ?? 9222)
const PANEL_PORT = Number(process.env.MOCK_PANEL_PORT ?? 8787)
const log = []
let appUrl = ''

// --- DOM mínimo -------------------------------------------------------------
// Solo lo que usan los scripts del agente: buscarse por selector, medirse,
// coger el foco, desplazarse a la vista y pulsarse.

function nombre(el) {
  return el.getAttribute('aria-label') || el.getAttribute('href') || el.id || el.tagName.toLowerCase()
}

// Los selectores que usa el agente: etiqueta, [atributo], [atributo="valor"] y
// :not(...). Con eso basta para sus candidatos y para [data-mtv-nav].
function coincide(el, selector) {
  for (const [, dentro] of selector.matchAll(/:not\(([^)]*)\)/g)) {
    if (coincide(el, dentro)) return false
  }
  const limpio = selector.replace(/:not\([^)]*\)/g, '')
  const etiqueta = /^[a-z]*/i.exec(limpio)[0]
  if (etiqueta && el.tagName !== etiqueta.toUpperCase()) return false
  for (const [, atributo, valor] of limpio.matchAll(/\[([\w-]+)(?:="([^"]*)")?\]/g)) {
    if (valor === undefined) {
      if (!el.hasAttribute(atributo)) return false
    } else if (el.getAttribute(atributo) !== valor) {
      return false
    }
  }
  return true
}

function crearEl(pagina, etiqueta, { atributos = {}, caja = [0, 0, 0, 0], padre = null } = {}) {
  const el = {
    tagName: String(etiqueta).toUpperCase(),
    id: '',
    isConnected: true,
    style: {},
    padre: null,
    atributos: new Map(Object.entries(atributos).map(([clave, valor]) => [clave, String(valor)])),
    caja: { x: caja[0], y: caja[1], w: caja[2], h: caja[3] },
  }
  el.getAttribute = (clave) => (el.atributos.has(clave) ? el.atributos.get(clave) : null)
  el.setAttribute = (clave, valor) => el.atributos.set(clave, String(valor))
  el.removeAttribute = (clave) => el.atributos.delete(clave)
  el.hasAttribute = (clave) => el.atributos.has(clave)
  el.contains = (otro) => {
    for (let p = otro; p; p = p.padre) if (p === el) return true
    return false
  }
  el.getBoundingClientRect = () => ({
    left: el.caja.x,
    top: el.caja.y,
    width: el.caja.w,
    height: el.caja.h,
    right: el.caja.x + el.caja.w,
    bottom: el.caja.y + el.caja.h,
  })
  el.focus = () => {
    pagina.document.activeElement = el
    pagina.foco = nombre(el)
  }
  el.scrollIntoView = () => pagina.scrolls.push(nombre(el))
  el.click = () => pagina.clics.push(nombre(el))
  el.appendChild = (hijo) => {
    hijo.padre = el
    return hijo
  }
  el.addEventListener = () => {}
  if (padre) el.padre = padre
  pagina.nodos.push(el)
  return el
}

function montar(pagina) {
  const html = crearEl(pagina, 'html', { caja: [0, 0, 1280, 720] })
  const head = crearEl(pagina, 'head', { padre: html })
  const body = crearEl(pagina, 'body', { caja: [0, 0, 1280, 720], padre: html })
  const documento = {
    activeElement: body,
    head,
    body,
    documentElement: html,
    getElementById: (id) => pagina.nodos.find((el) => el.id === id || el.getAttribute('id') === id) ?? null,
    querySelectorAll: (selector) => {
      const lista = String(selector)
        .split(',')
        .map((uno) => uno.trim())
        .filter(Boolean)
      return pagina.nodos.filter((el) => lista.some((uno) => coincide(el, uno)))
    },
    querySelector: (selector) => documento.querySelectorAll(selector)[0] ?? null,
    createElement: (etiqueta) => crearEl(pagina, etiqueta),
    addEventListener: () => {},
  }
  pagina.document = documento
  const arena = {
    document: documento,
    getComputedStyle: (el) => ({
      display: el.style.display || 'block',
      visibility: el.style.visibility || 'visible',
      opacity: el.style.opacity || '1',
    }),
    innerWidth: 1280,
    innerHeight: 720,
    devicePixelRatio: 1,
    screen: { width: 1280, height: 720 },
    setTimeout,
    clearTimeout,
    console,
  }
  // `window` es el propio global de la página, como en el navegador: los
  // scripts escriben `window.__mtvNav` y luego se llama suelto.
  arena.window = arena
  pagina.contexto = createContext(arena)
  return pagina
}

function paginaVacia(url) {
  return montar({ url, nodos: [], clics: [], scrolls: [], foco: '', document: null })
}

// Catálogo con dos filas de títulos y un botón que no es enlace (ese lo pulsa
// el script con un clic, no la tecla Enter de la web).
function paginaNetflix(url) {
  const pagina = paginaVacia(url)
  const body = pagina.document.body
  const fila = (y, rotulos) => {
    const carril = crearEl(pagina, 'div', { caja: [40, y - 20, 1200, 160], padre: body })
    rotulos.forEach((rotulo, i) =>
      crearEl(pagina, 'a', {
        atributos: { href: `https://www.netflix.com/title/${rotulo.replace(/\s+/g, '-')}`, 'aria-label': rotulo },
        caja: [60 + i * 260, y, 220, 120],
        padre: carril,
      }),
    )
  }
  fila(160, ['Título 1', 'Título 2', 'Título 3'])
  fila(320, ['Título 4', 'Título 5', 'Título 6'])
  crearEl(pagina, 'div', {
    atributos: { role: 'button', 'aria-label': 'Añadir a la lista' },
    caja: [840, 160, 220, 120],
    padre: body,
  })
  return pagina
}

// Reproductor: el vídeo manda (avanzar, volumen), así que las flechas son suyas
// aunque al lado haya una lista de recomendaciones.
function paginaYouTube(url) {
  const pagina = paginaVacia(url)
  const body = pagina.document.body
  crearEl(pagina, 'video', { caja: [40, 80, 800, 450], padre: body })
  ;['Vídeo 1', 'Vídeo 2'].forEach((rotulo, i) =>
    crearEl(pagina, 'a', {
      atributos: { href: `https://www.youtube.com/watch?v=${i}`, 'aria-label': rotulo },
      caja: [900, 80 + i * 160, 300, 140],
      padre: body,
    }),
  )
  return pagina
}

function paginaDe(url) {
  if (/netflix\.com/.test(url)) return paginaNetflix(url)
  if (/youtube\.com/.test(url)) return paginaYouTube(url)
  return paginaVacia(url)
}

let pagina = paginaDe(`http://127.0.0.1:${PANEL_PORT}/?kiosk=1`)

function cambiarA(url) {
  appUrl = url
  pagina = paginaDe(url)
}

function apuntar(method, params) {
  const copia = params ? JSON.parse(JSON.stringify(params)) : {}
  // El script de navegación entero no cabe en el registro y no aporta: se
  // recorta, pero las llamadas cortas (__mtvNav, __mtvEnter) se ven enteras.
  for (const clave of ['expression', 'source']) {
    if (typeof copia[clave] === 'string' && copia[clave].length > 300) copia[clave] = `${copia[clave].slice(0, 300)}…`
  }
  log.push({ method, params: copia })
}

function evaluar(expression) {
  try {
    const bruto = runInContext(String(expression), pagina.contexto, { timeout: 2000 })
    return { result: { result: { value: bruto === undefined ? null : JSON.parse(JSON.stringify(bruto)) } } }
  } catch (error) {
    // Como el navegador: la excepción viaja en el resultado, no como error CDP.
    return { result: { result: { type: 'object', subtype: 'error' }, exceptionDetails: { text: String(error) } } }
  }
}

const server = createServer((req, res) => {
  if (req.url === '/json/version') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ webSocketDebuggerUrl: `ws://127.0.0.1:${PORT}/devtools/browser/mock` }))
    return
  }
  if (req.url === '/log') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify(log))
    return
  }
  // Lo que ve la prueba: qué título tiene el foco, dónde está el aro y qué se
  // ha pulsado. Sin esto solo se podría mirar el registro de CDP.
  if (req.url === '/estado') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(
      JSON.stringify({
        url: appUrl,
        foco: pagina.foco,
        marcados: pagina.nodos.filter((el) => el.hasAttribute('data-mtv-nav')).map(nombre),
        clics: pagina.clics,
        scrolls: pagina.scrolls,
      }),
    )
    return
  }
  res.writeHead(404).end('no')
})

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key']
  const accept = createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')
  socket.write(
    `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
  )
  const send = (obj) => {
    const body = Buffer.from(JSON.stringify(obj))
    const head = body.length < 126 ? Buffer.from([0x81, body.length]) : Buffer.from([0x81, 126, body.length >> 8, body.length & 255])
    socket.write(Buffer.concat([head, body]))
  }
  let pending = Buffer.alloc(0)
  socket.on('data', (chunk) => {
    pending = Buffer.concat([pending, chunk])
    for (;;) {
      if (pending.length < 2) break
      let length = pending[1] & 0x7f
      let offset = 2
      if (length === 126) {
        if (pending.length < 4) break
        length = pending.readUInt16BE(2)
        offset = 4
      }
      const maskAt = offset
      offset += 4
      if (pending.length < offset + length) break
      const mask = pending.subarray(maskAt, maskAt + 4)
      const payload = Buffer.from(pending.subarray(offset, offset + length).map((b, i) => b ^ mask[i % 4]))
      pending = pending.subarray(offset + length)
      const message = JSON.parse(payload.toString('utf8'))
      apuntar(message.method, message.params)

      if (message.method === 'Target.getTargets') {
        const infos = [{ targetId: 'panel', type: 'page', url: `http://127.0.0.1:${PANEL_PORT}/?kiosk=1` }]
        if (appUrl) infos.push({ targetId: 'app', type: 'page', url: appUrl })
        send({ id: message.id, result: { targetInfos: infos } })
      } else if (message.method === 'Target.attachToTarget') {
        // Sin sesión el kiosco no manda teclas.
        send({ id: message.id, result: { sessionId: 's1' } })
      } else if (message.method === 'Target.createTarget') {
        cambiarA(message.params.url)
        send({ id: message.id, result: { targetId: 'app' } })
      } else if (message.method === 'Page.navigate') {
        // Cambiar de app reusa la pestaña: la página de antes desaparece.
        cambiarA(message.params.url)
        send({ id: message.id, result: {} })
      } else if (message.method === 'Target.closeTarget') {
        appUrl = ''
        send({ id: message.id, result: {} })
      } else if (message.method === 'Runtime.evaluate') {
        send({ id: message.id, ...evaluar(message.params.expression) })
      } else {
        // Enter sobre un enlace lo pulsa el navegador, como en la tele: activa
        // el que tiene el foco.
        const { type, key } = message.params ?? {}
        const activo = pagina.document.activeElement
        if (message.method === 'Input.dispatchKeyEvent' && type === 'keyDown' && key === 'Enter' && activo?.getAttribute('href')) {
          activo.click()
        }
        send({ id: message.id, result: {} })
      }
    }
  })
})

server.listen(PORT, '127.0.0.1', () => console.log(`mock cdp en ${PORT}`))
