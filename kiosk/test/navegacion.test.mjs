// Recorrido de la navegación con teclas, de verdad y sin navegador: el kiosco
// se levanta contra el CDP de mentira, que ejecuta el script que el agente
// inyecta sobre un DOM mínimo. Así se comprueba que una flecha enfoca el título
// siguiente, que el OK lo abre y que en YouTube la tecla sigue siendo del vídeo;
// no que el código lo diga.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { connect, createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const aqui = fileURLToPath(new URL('.', import.meta.url))

let kiosco = null
let falso = null
let puerto = 0
let cdpPuerto = 0
let carpeta = ''
let salida = ''
let cliente = null

function puertoLibre() {
  return new Promise((listo) => {
    const s = createServer()
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address()
      s.close(() => listo(port))
    })
  })
}

async function esperarHttp(url, ms = 10000) {
  const fin = Date.now() + ms
  for (;;) {
    try {
      const respuesta = await fetch(url)
      if (respuesta.ok) return respuesta
    } catch {
      /* aun no escucha */
    }
    if (Date.now() > fin) throw new Error(`no responde ${url}: ${salida}`)
    await new Promise((r) => setTimeout(r, 100))
  }
}

async function arrancar() {
  puerto = await puertoLibre()
  cdpPuerto = await puertoLibre()
  carpeta = mkdtempSync(join(tmpdir(), 'mtv-nav-'))
  const dist = join(carpeta, 'dist')
  mkdirSync(dist, { recursive: true })
  writeFileSync(join(dist, 'index.html'), '<!doctype html><html><body>panel</body></html>')
  falso = spawn(process.execPath, [join(aqui, 'mock-cdp.mjs')], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, MOCK_CDP_PORT: String(cdpPuerto), MOCK_PANEL_PORT: String(puerto) },
  })
  falso.stdout.on('data', (trozo) => {
    salida += trozo.toString()
  })
  falso.stderr.on('data', (trozo) => {
    salida += trozo.toString()
  })
  await esperarHttp(`http://127.0.0.1:${cdpPuerto}/json/version`)

  kiosco = spawn(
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
  kiosco.stdout.on('data', (trozo) => {
    salida += trozo.toString()
  })
  kiosco.stderr.on('data', (trozo) => {
    salida += trozo.toString()
  })
  await new Promise((listo, fallo) => {
    const t = setTimeout(() => fallo(new Error(`el kiosco no arranco: ${salida}`)), 15000)
    kiosco.on('exit', (code) => {
      clearTimeout(t)
      fallo(new Error(`el kiosco salio ${code}: ${salida}`))
    })
    const mirar = () => {
      if (!salida.includes('panel en')) return
      clearTimeout(t)
      kiosco.stdout.off('data', mirar)
      listo()
    }
    kiosco.stdout.on('data', mirar)
    mirar()
  })
  // «panel en» sale antes de engancharse al navegador: sin esperar a /health
  // el primer `open` llega cuando aun no hay CDP y se pierde.
  const fin = Date.now() + 15000
  for (;;) {
    const salud = await fetch(`http://127.0.0.1:${puerto}/health`).then((r) => r.json())
    if (salud.cdp) break
    if (Date.now() > fin) throw new Error(`el kiosco no engancho al CDP: ${salida}`)
    await new Promise((r) => setTimeout(r, 100))
  }
}

after(() => {
  cliente?.cerrar()
  kiosco?.kill('SIGKILL')
  falso?.kill('SIGKILL')
  if (carpeta) rmSync(carpeta, { recursive: true, force: true })
})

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

function conectar(cookie) {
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
            mal(new Error(`el kiosco no mando "${tipo}": ${salida}`))
          }, ms)
          oyentes.push(mirar)
        })
      },
      cerrar: () => socket.destroy(),
    }
    socket.setTimeout(5000, () => acabar(new Error(`el kiosco no contesto al /agent: ${salida}`)))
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

async function estado() {
  return (await (await fetch(`http://127.0.0.1:${cdpPuerto}/estado`)).json())
}

async function registro() {
  return (await (await fetch(`http://127.0.0.1:${cdpPuerto}/log`)).json())
}

async function hasta(condicion, que, ms = 4000) {
  const fin = Date.now() + ms
  for (;;) {
    const ahora = await estado()
    if (condicion(ahora)) return ahora
    if (Date.now() > fin) throw new Error(`no llego ${que}: ${JSON.stringify(ahora)}\n${salida.slice(-3000)}`)
    await new Promise((r) => setTimeout(r, 40))
  }
}

const flecha = (v) => cliente.mandar({ t: 'key', v })

async function abrir(url, app) {
  const marca = cliente.marcar()
  cliente.mandar({ t: 'open', url, app })
  assert.equal((await cliente.esperar('state', marca)).open, true)
}

before(async () => {
  await arrancar()
  const pagina = await fetch(`http://127.0.0.1:${puerto}/`)
  const galletas = pagina.headers.getSetCookie?.() ?? [pagina.headers.get('set-cookie') ?? '']
  cliente = await conectar(String(galletas[0]).split(';')[0])
  await cliente.esperar('ready')
})

test(
  'en Netflix la flecha enfoca el título siguiente y el OK lo abre',
  { timeout: 30000 },
  async () => {
    await abrir('https://www.netflix.com/browse', 'netflix')

    // Primera flecha: enciende el primer título y le pone el aro.
    let antes = (await registro()).length
    await flecha('ArrowRight')
    let visto = await hasta((x) => x.foco === 'Título 1', 'el primer título')
    assert.deepEqual(visto.marcados, ['Título 1'], 'el aro no esta en el título enfocado')

    // Segunda: pasa al de al lado, no a una fila de abajo.
    await flecha('ArrowRight')
    visto = await hasta((x) => x.foco === 'Título 2', 'el título de al lado')
    assert.deepEqual(visto.marcados, ['Título 2'], 'el aro se quedo en el título anterior')
    assert.ok(visto.scrolls.includes('Título 2'), 'el título enfocado no se lleva a la vista')

    // Las flechas de un catálogo no se mandan a la web (Netflix no las usa).
    const dado = (await registro()).slice(antes)
    assert.ok(
      dado.some((m) => m.method === 'Runtime.evaluate' && String(m.params.expression).includes('__mtvNav(')),
      'la flecha no la recibio el script de titulos',
    )
    assert.equal(
      dado.some((m) => m.method === 'Input.dispatchKeyEvent' && m.params.key === 'ArrowRight'),
      false,
      'la flecha se mando a la pagina en vez de mover el foco',
    )

    // Bajar, cruzar y abrir: el recorrido que se hace con el mando.
    await flecha('ArrowDown')
    await hasta((x) => x.foco === 'Título 5', 'el título de abajo')
    await flecha('ArrowRight')
    await hasta((x) => x.foco === 'Título 6', 'el título de la derecha')

    // Un título que es enlace lo abre la propia web con su Enter (el script no
    // lo pulsa a mano): el navegador activa el enlace enfocado.
    antes = (await registro()).length
    await flecha('Enter')
    await hasta((x) => x.clics.includes('Título 6'), 'el OK sobre el título')
    const trasEnter = (await registro()).slice(antes)
    assert.ok(
      trasEnter.some((m) => m.method === 'Input.dispatchKeyEvent' && m.params.key === 'Enter' && m.params.type === 'keyDown'),
      'el OK no llego a la pagina para abrir el enlace enfocado',
    )

    // Y un botón de la ficha («Añadir a la lista» no es enlace ni botón, es un
    // div con role=button): ese sí lo pulsa el script.
    await flecha('ArrowUp')
    await hasta((x) => x.foco === 'Título 3', 'el título de arriba')
    await flecha('ArrowRight')
    await hasta((x) => x.foco === 'Añadir a la lista', 'el boton de la ficha')
    antes = (await registro()).length
    await flecha('Enter')
    await hasta((x) => x.clics.includes('Añadir a la lista'), 'el OK sobre el boton')
    const trasBoton = (await registro()).slice(antes)
    assert.ok(
      trasBoton.some((m) => m.method === 'Runtime.evaluate' && String(m.params.expression).includes('__mtvEnter(')),
      'el OK no lo intento el script de titulos',
    )
    assert.equal(
      trasBoton.some((m) => m.method === 'Input.dispatchKeyEvent' && m.params.key === 'Enter'),
      false,
      'el boton se mando a la pagina en vez de pulsarse',
    )
  },
)

test(
  'en YouTube la flecha sigue siendo del vídeo (no mueve títulos)',
  { timeout: 30000 },
  async () => {
    await abrir('https://www.youtube.com/', 'youtube')

    const antes = (await registro()).length
    await flecha('ArrowRight')
    // Sin espera activa: la tecla tiene que irse a la página y no tocar títulos.
    await new Promise((r) => setTimeout(r, 500))
    const visto = await estado()
    assert.equal(visto.foco, '', 'la flecha movio el foco en YouTube')
    assert.deepEqual(visto.marcados, [], 'el aro de titulos aparecio en YouTube')

    const dado = (await registro()).slice(antes)
    assert.equal(
      dado.some((m) => m.method === 'Runtime.evaluate' && String(m.params.expression).includes('__mtvNav(')),
      false,
      'YouTube paso por el script de titulos',
    )
    assert.ok(
      dado.some((m) => m.method === 'Input.dispatchKeyEvent' && m.params.key === 'ArrowRight' && m.params.type === 'keyDown'),
      'la flecha no llego a la pagina (era del video)',
    )
  },
)

test(
  'al volver a Netflix desde YouTube las flechas vuelven a mover títulos',
  { timeout: 30000 },
  async () => {
    await abrir('https://www.netflix.com/browse', 'netflix')
    // Cambiar de app reusa la pestaña: el script de títulos tiene que estar
    // también en la página nueva (si se quedara fuera, la flecha no navega).
    await flecha('ArrowRight')
    const visto = await hasta((x) => x.foco === 'Título 1', 'el primer título al volver')
    assert.deepEqual(visto.marcados, ['Título 1'])
  },
)

test(
  'los scripts se registran una vez por pestaña y no en cada cambio de app',
  { timeout: 30000 },
  async () => {
    // Tres apps abiertas en la misma pestaña: Netflix, YouTube y otra vez
    // Netflix. El navegador reaplica lo registrado en cada documento, así que
    // apuntarlo en cada cambio dejaba una copia más del mismo script por
    // navegación.
    const apuntado = await registro()
    const puestos = apuntado.filter((m) => m.method === 'Page.addScriptToEvaluateOnNewDocument')
    assert.equal(puestos.length, 3, 'los scripts se volvieron a registrar al cambiar de app')
    const fuentes = puestos.map((m) => String(m.params.source))
    for (const marca of ['__mtvFocusHook', '__mtvVolumen', '__mtvNav']) {
      assert.equal(
        fuentes.filter((s) => s.includes(marca)).length,
        1,
        `el script ${marca} quedo registrado mas de una vez`,
      )
      // Pero en cada página abierta se ejecuta: si no, la app nueva se queda
      // sin navegación entre títulos hasta la siguiente navegación.
      const corridas = apuntado.filter(
        (m) => m.method === 'Runtime.evaluate' && String(m.params.expression).includes(marca),
      )
      assert.ok(corridas.length >= 3, `no se ejecuto ${marca} en cada app abierta`)
    }
    assert.equal(
      apuntado.filter((m) => m.method === 'Runtime.addBinding').length,
      1,
      'el aviso de foco se engancho mas de una vez',
    )
  },
)

test(
  'al cerrar y volver a abrir, la pestaña nueva se engancha otra vez',
  { timeout: 30000 },
  async () => {
    // Si el «ya enganchada» no se olvidara al cerrar, la pestaña nueva se
    // quedaría sin los scripts para sus próximos documentos.
    const antes = (await registro()).length
    const marca = cliente.marcar()
    cliente.mandar({ t: 'close' })
    assert.equal((await cliente.esperar('state', marca)).open, false)

    await abrir('https://www.netflix.com/browse', 'netflix')
    const nuevos = (await registro()).slice(antes).filter((m) => m.method === 'Page.addScriptToEvaluateOnNewDocument')
    assert.equal(nuevos.length, 3, 'la pestaña nueva no se engancho')
    await flecha('ArrowRight')
    const visto = await hasta((x) => x.foco === 'Título 1', 'el primer título tras reabrir')
    assert.deepEqual(visto.marcados, ['Título 1'])
  },
)
