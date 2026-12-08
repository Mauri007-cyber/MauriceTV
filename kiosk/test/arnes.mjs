// Arnés de las pruebas del kiosco: un CDP de mentira, un kiosco de verdad y un
// cliente que hace de panel por el WebSocket /agent. Lo comparten
// navegacion.test.mjs y espera-cdp.test.mjs.
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { connect, createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const aqui = fileURLToPath(new URL('.', import.meta.url))

export function puertoLibre() {
  return new Promise((listo) => {
    const s = createServer()
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address()
      s.close(() => listo(port))
    })
  })
}

function anotar(proceso, caja) {
  proceso.stdout.on('data', (trozo) => {
    caja.texto += trozo.toString()
  })
  proceso.stderr.on('data', (trozo) => {
    caja.texto += trozo.toString()
  })
}

export async function esperarHttp(url, caja, ms = 15000) {
  const fin = Date.now() + ms
  for (;;) {
    try {
      const respuesta = await fetch(url)
      if (respuesta.ok) return respuesta
    } catch {
      /* aun no escucha */
    }
    if (Date.now() > fin) throw new Error(`no responde ${url}: ${caja.texto}`)
    await new Promise((r) => setTimeout(r, 100))
  }
}

// El kiosco, sin navegador de verdad y sirviendo un panel de mentira. Se
// engancha al CDP en cuanto aparezca: el de mentira puede arrancar después.
export async function montarKiosco(caja) {
  const puerto = await puertoLibre()
  const cdpPuerto = await puertoLibre()
  const carpeta = mkdtempSync(join(tmpdir(), 'mtv-kiosco-'))
  const dist = join(carpeta, 'dist')
  mkdirSync(dist, { recursive: true })
  writeFileSync(join(dist, 'index.html'), '<!doctype html><html><body>panel</body></html>')
  const proceso = spawn(
    process.execPath,
    [
      join(aqui, '..', 'server.mjs'),
      '--port',
      String(puerto),
      '--cdp',
      String(cdpPuerto),
      '--no-browser',
      '--dist',
      dist,
      '--profile',
      join(carpeta, 'perfil'),
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  )
  anotar(proceso, caja)
  await new Promise((listo, fallo) => {
    const t = setTimeout(() => fallo(new Error(`el kiosco no arranco: ${caja.texto}`)), 15000)
    proceso.on('exit', (code) => {
      clearTimeout(t)
      fallo(new Error(`el kiosco salio ${code}: ${caja.texto}`))
    })
    const mirar = () => {
      if (!caja.texto.includes('panel en')) return
      clearTimeout(t)
      proceso.stdout.off('data', mirar)
      listo()
    }
    proceso.stdout.on('data', mirar)
    mirar()
  })
  return { puerto, cdpPuerto, carpeta, proceso }
}

export async function arrancarMock(caja, { puerto, cdpPuerto }) {
  const proceso = spawn(process.execPath, [join(aqui, 'mock-cdp.mjs')], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, MOCK_CDP_PORT: String(cdpPuerto), MOCK_PANEL_PORT: String(puerto) },
  })
  anotar(proceso, caja)
  await esperarHttp(`http://127.0.0.1:${cdpPuerto}/json/version`, caja)
  return proceso
}

// «panel en» sale antes de engancharse al navegador: sin esperar a /health el
// primer `open` llegaria cuando aun no hay CDP.
export async function esperarCdp(caja, { puerto }) {
  const fin = Date.now() + 15000
  for (;;) {
    const salud = await fetch(`http://127.0.0.1:${puerto}/health`).then((r) => r.json())
    if (salud.cdp) return
    if (Date.now() > fin) throw new Error(`el kiosco no engancho al CDP: ${caja.texto}`)
    await new Promise((r) => setTimeout(r, 100))
  }
}

export function limpiar({ carpeta, proceso }) {
  try {
    proceso?.kill('SIGKILL')
  } catch {
    /* ya cerrado */
  }
  if (carpeta) rmSync(carpeta, { recursive: true, force: true })
}

// --- cliente que hace de panel ---------------------------------------------

function leerTrama(buf) {
  if (buf.length < 2) return null
  const opcode = buf[0] & 0x0f
  let largo = buf[1] & 0x7f
  let offset = 2
  if (largo === 126) {
    if (buf.length < 4) return null
    largo = buf.readUInt16BE(2)
    offset = 4
  } else if (largo === 127) {
    if (buf.length < 10) return null
    largo = Number(buf.readBigUInt64BE(2))
    offset = 10
  }
  if (buf.length < offset + largo) return null
  return { opcode, payload: buf.subarray(offset, offset + largo), size: offset + largo }
}

// El navegador enmascara lo que manda: el kiosco espera tramas de cliente.
function trama(texto) {
  const cuerpo = Buffer.from(texto)
  const mascara = Buffer.from([0x12, 0x34, 0x56, 0x78])
  const cabeza =
    cuerpo.length < 126
      ? Buffer.from([0x81, 0x80 | cuerpo.length])
      : (() => {
          const head = Buffer.from([0x81, 0x80 | 126, 0, 0])
          head.writeUInt16BE(cuerpo.length, 2)
          return head
        })()
  return Buffer.concat([cabeza, mascara, Buffer.from(cuerpo.map((b, i) => b ^ mascara[i % 4]))])
}

export async function conectar(caja, { puerto }) {
  const pagina = await fetch(`http://127.0.0.1:${puerto}/`)
  const galletas = pagina.headers.getSetCookie?.() ?? [pagina.headers.get('set-cookie') ?? '']
  const cookie = String(galletas[0]).split(';')[0]
  return new Promise((listo, fallo) => {
    let resuelto = false
    const recibidos = []
    const oyentes = []
    let buffer = Buffer.alloc(0)
    let cabecera = ''
    const acabar = (error) => {
      if (resuelto) return
      resuelto = true
      fallo(error)
    }
    const socket = connect(puerto, '127.0.0.1')
    const api = {
      mandar: (mensaje) => socket.write(trama(JSON.stringify(mensaje))),
      marcar: () => recibidos.length,
      mensajes: (desde = 0) => recibidos.slice(desde),
      esperar: (tipo, desde = 0, ms = 5000) => {
        const ya = recibidos.slice(desde).find((m) => m.t === tipo)
        if (ya) return Promise.resolve(ya)
        return new Promise((ok, mal) => {
          let t = 0
          const mirar = (m) => {
            if (m.t !== tipo) return
            clearTimeout(t)
            oyentes.splice(oyentes.indexOf(mirar), 1)
            ok(m)
          }
          t = setTimeout(() => {
            oyentes.splice(oyentes.indexOf(mirar), 1)
            mal(new Error(`el kiosco no mando "${tipo}": ${caja.texto}`))
          }, ms)
          oyentes.push(mirar)
        })
      },
      cerrar: () => socket.destroy(),
    }
    socket.setTimeout(5000, () => acabar(new Error(`el kiosco no contesto al /agent: ${caja.texto}`)))
    socket.on('connect', () => {
      socket.write(
        [
          'GET /agent HTTP/1.1',
          `Host: 127.0.0.1:${puerto}`,
          'Connection: Upgrade',
          'Upgrade: websocket',
          'Sec-WebSocket-Version: 13',
          `Sec-WebSocket-Key: ${Buffer.alloc(16, 9).toString('base64')}`,
          `Origin: http://127.0.0.1:${puerto}`,
          `Cookie: ${cookie}`,
          '',
          '',
        ].join('\r\n'),
      )
    })
    socket.on('error', acabar)
    socket.on('data', (trozo) => {
      buffer = Buffer.concat([buffer, trozo])
      if (!cabecera) {
        const texto = buffer.toString('latin1')
        const fin = texto.indexOf('\r\n\r\n')
        if (fin < 0) return
        cabecera = texto.slice(0, fin)
        buffer = buffer.subarray(fin + 4)
        if (!cabecera.startsWith('HTTP/1.1 101')) {
          acabar(new Error(cabecera.split('\r\n')[0]))
          return
        }
        resuelto = true
        listo(api)
      }
      for (;;) {
        const t = leerTrama(buffer)
        if (!t) break
        buffer = buffer.subarray(t.size)
        if (t.opcode !== 1) continue
        const mensaje = JSON.parse(t.payload.toString('utf8'))
        recibidos.push(mensaje)
        for (const oyente of [...oyentes]) oyente(mensaje)
      }
    })
  })
}

// --- lo que ve el CDP de mentira -------------------------------------------

export async function estadoDe(cdpPuerto) {
  return (await fetch(`http://127.0.0.1:${cdpPuerto}/estado`)).json()
}

export async function registroDe(cdpPuerto) {
  return (await fetch(`http://127.0.0.1:${cdpPuerto}/log`)).json()
}

export async function hasta({ caja, cdpPuerto, condicion, que, ms = 4000 }) {
  const fin = Date.now() + ms
  for (;;) {
    const ahora = await estadoDe(cdpPuerto)
    if (condicion(ahora)) return ahora
    if (Date.now() > fin) throw new Error(`no llego ${que}: ${JSON.stringify(ahora)}\n${caja.texto.slice(-3000)}`)
    await new Promise((r) => setTimeout(r, 40))
  }
}
