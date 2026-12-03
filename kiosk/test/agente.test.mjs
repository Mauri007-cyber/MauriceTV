// Handshake real del WebSocket /agent: el kiosco se levanta en un puerto libre,
// sin navegador y sirviendo un panel de mentira, y se prueba lo que contesta de
// verdad a un cliente: 403 sin Host/Origin/cookie y 101 con ellos.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { connect, createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))

let hijo = null
let puerto = 0
let salida = ''
let carpeta = ''

function puertoLibre() {
  return new Promise((listo) => {
    const s = createServer()
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address()
      s.close(() => listo(port))
    })
  })
}

async function arrancar() {
  puerto = await puertoLibre()
  const cdp = await puertoLibre()
  carpeta = mkdtempSync(join(tmpdir(), 'mtv-kiosco-'))
  const dist = join(carpeta, 'dist')
  mkdirSync(dist, { recursive: true })
  writeFileSync(join(dist, 'index.html'), '<!doctype html><html><body>panel</body></html>')
  hijo = spawn(
    process.execPath,
    [
      join(here, '..', 'server.mjs'),
      '--port',
      String(puerto),
      '--cdp',
      String(cdp),
      '--no-browser',
      '--dist',
      dist,
      '--profile',
      join(carpeta, 'perfil'),
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  )
  hijo.stdout.on('data', (trozo) => {
    salida += trozo.toString()
  })
  hijo.stderr.on('data', (trozo) => {
    salida += trozo.toString()
  })
  await new Promise((listo, fallo) => {
    const t = setTimeout(() => fallo(new Error(`el kiosco no arranco: ${salida}`)), 15000)
    const mirar = () => {
      if (!salida.includes('panel en')) return
      clearTimeout(t)
      hijo.stdout.off('data', mirar)
      listo()
    }
    hijo.stdout.on('data', mirar)
    hijo.on('exit', (code) => {
      clearTimeout(t)
      fallo(new Error(`el kiosco salio ${code}: ${salida}`))
    })
    mirar()
  })
}

after(() => {
  hijo?.kill('SIGKILL')
  if (carpeta) rmSync(carpeta, { recursive: true, force: true })
})

function pedir(ruta, cabeceras = {}) {
  return new Promise((listo, fallo) => {
    const peticion = request(
      { host: '127.0.0.1', port: puerto, path: ruta, method: 'GET', headers: cabeceras },
      (respuesta) => {
        let cuerpo = ''
        respuesta.on('data', (trozo) => {
          cuerpo += trozo
        })
        respuesta.on('end', () =>
          listo({ estado: respuesta.statusCode, cabeceras: respuesta.headers, cuerpo }),
        )
      },
    )
    peticion.on('error', fallo)
    peticion.end()
  })
}

function upgrade(cabeceras = {}) {
  return new Promise((listo) => {
    let datos = ''
    let hecho = false
    let socket = null
    const cerrar = () => {
      if (hecho) return
      hecho = true
      socket?.destroy()
      listo(datos)
    }
    socket = connect(puerto, '127.0.0.1', () => {
      socket.write(
        [
          'GET /agent HTTP/1.1',
          `Host: 127.0.0.1:${puerto}`,
          'Connection: Upgrade',
          'Upgrade: websocket',
          'Sec-WebSocket-Version: 13',
          `Sec-WebSocket-Key: ${Buffer.alloc(16, 7).toString('base64')}`,
          ...Object.entries(cabeceras).map(([clave, valor]) => `${clave}: ${valor}`),
          '',
          '',
        ].join('\r\n'),
      )
    })
    socket.on('data', (trozo) => {
      datos += trozo.toString('latin1')
      if (datos.includes('\r\n\r\n')) cerrar()
    })
    socket.on('error', cerrar)
    socket.on('close', cerrar)
    socket.setTimeout(5000, cerrar)
  })
}

before(arrancar)

test(
  'el handshake real de /agent: 403 sin nada y 101 con cookie y Origin',
  { timeout: 30000 },
  async () => {
    // Sin Origin ni cookie: cualquier web abierta en la tele podia abrirlo.
    const sinNada = await upgrade()
    assert.match(sinNada, /^HTTP\/1\.1 403/)

    // La pagina del panel trae la cookie de sesion (HttpOnly, SameSite=Strict).
    const pagina = await pedir('/')
    const galletas = pagina.cabeceras['set-cookie'] ?? []
    const cookie = String(galletas).split(';')[0]
    assert.match(cookie, /^mtv=/)

    // Cookie buena, pero Origin de otra web: 403.
    const ajeno = await upgrade({ Origin: 'https://evil.example', Cookie: cookie })
    assert.match(ajeno, /^HTTP\/1\.1 403/)

    // Cookie y Origin del panel: 101.
    const bien = await upgrade({ Origin: `http://127.0.0.1:${puerto}`, Cookie: cookie })
    assert.match(bien, /^HTTP\/1\.1 101/)
  },
)
