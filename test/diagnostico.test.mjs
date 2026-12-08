// El diagnóstico de Ajustes, sin navegador: se prueban las cuentas que lo
// montan (resolución, eventos y el cuadro entero).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { textoDiagnostico, textoEvento, textoResolucion } from '../src/diagnostico.mjs'

const leer = (ruta) => readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), 'utf8')

test('la resolución se cuenta con la escala y el monitor en píxeles', () => {
  assert.equal(
    textoResolucion({ ancho: 1920, alto: 1080, dpr: 1, pantallaAncho: 1920, pantallaAlto: 1080 }),
    '1920×1080 · monitor 1920×1080 px',
  )
  // Windows al 150 %: 1280×720 CSS sobre una tele de 1920×1080.
  assert.equal(
    textoResolucion({ ancho: 1280, alto: 720, dpr: 1.5, pantallaAncho: 1280, pantallaAlto: 720 }),
    '1280×720 (x1.5) · monitor 1920×1080 px',
  )
  assert.equal(textoResolucion({ ancho: 1920, alto: 1080 }), '1920×1080')
  assert.equal(textoResolucion(null), 'sin medida')
  assert.equal(textoResolucion({ ancho: 0, alto: 0 }), 'sin medida')
})

test('cada evento dice cuánto hace y qué pasó', () => {
  const ahora = 10_000_000
  assert.equal(textoEvento({ cuando: ahora - 3000, que: 'open', detalle: 'netflix' }, ahora), 'hace 3 s · open · netflix')
  assert.equal(textoEvento({ cuando: ahora - 125_000, que: 'key' }, ahora), 'hace 2 min · key')
  assert.equal(textoEvento({ cuando: ahora - 7_200_000, que: 'error' }, ahora), 'hace 2 h · error')
  assert.equal(textoEvento({}, ahora), 'sin hora · ?')
})

test('el cuadro del diagnóstico: versiones, resolución, CDP y eventos', () => {
  const ahora = 10_000_000
  const texto = textoDiagnostico(
    {
      version: '1.1.36',
      origen: 'instalado.txt',
      portable: false,
      cdp: true,
      app: { abierta: true, tipo: 'netflix' },
      ventana: { left: 1920, top: 0, width: 1920, height: 1080 },
      resolucion: { ancho: 1920, alto: 1080, dpr: 1, pantallaAncho: 1920, pantallaAlto: 1080 },
      eventos: [
        { cuando: ahora - 1000, que: 'key', detalle: 'Enter · pagina' },
        { cuando: ahora - 5000, que: 'open', detalle: 'netflix https://www.netflix.com/browse' },
      ],
    },
    { ahora, commit: 'b9ff47a', build: '2026-12-08 12:40 UTC', fps: 60, lienzos: true },
  )
  for (const trozo of [
    'Panel: build b9ff47a · 2026-12-08 12:40 UTC',
    'Kiosco: 1.1.36 (instalado.txt)',
    'Resolución: 1920×1080 · monitor 1920×1080 px',
    'FPS: 60 · lienzos montados',
    'CDP: sí · app netflix · ventana 1920×1080 en 1920,0',
    'Últimos 2 eventos:',
    'hace 1 s · key · Enter · pagina',
    'hace 5 s · open · netflix https://www.netflix.com/browse',
  ]) {
    assert.ok(texto.includes(trozo), `falta "${trozo}":\n${texto}`)
  }
})

test('Ajustes lo pide al kiosco y el kiosco lo sirve', () => {
  // Canario de los dos lados: si alguien renombra el campo o deja de pintarlo,
  // Ajustes vuelve a decir «sin kiosco» sin que nadie se entere.
  const app = leer('../src/App.tsx')
  assert.match(app, /fetch\(\'\/diagnostico\', \{ cache: 'no-store' \}\)/)
  assert.match(app, /<pre className="diag-box">/)
  assert.match(app, /textoDiagnostico\(kioscoDiag/)
  assert.match(app, /__BUILD__/)
  const servidor = leer('../kiosk/server.mjs')
  assert.match(servidor, /resolucion: await resolucionApp\(\)/)
  assert.match(servidor, /eventos: eventos\.slice\(0, 20\)/)
  assert.match(servidor, /version: VERSION/)
  assert.match(servidor, /origen: ORIGEN_VERSION/)
})

test('sin kiosco y sin app también dice algo', () => {
  assert.equal(textoDiagnostico(null), 'Sin kiosco: esto es el panel en un navegador normal.')
  const texto = textoDiagnostico(
    { version: '1.1.36', cdp: false, app: { abierta: false, tipo: '' }, eventos: [] },
    { commit: 'abc', fps: 0, panel: { ancho: 1280, alto: 720, dpr: 1 } },
  )
  assert.ok(texto.includes('Resolución: 1280×720'), texto)
  assert.ok(texto.includes('CDP: no · sin app'), texto)
  assert.ok(texto.includes('Sin eventos todavía.'), texto)
  assert.ok(texto.includes('FPS: sin medida'), texto)
})
