// Recorrido de la navegación con teclas, de verdad y sin navegador: el kiosco
// se levanta contra el CDP de mentira, que ejecuta el script que el agente
// inyecta sobre un DOM mínimo. Así se comprueba que una flecha enfoca el título
// siguiente, que el OK lo abre y que en YouTube la tecla sigue siendo del vídeo;
// no que el código lo diga.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'

import {
  arrancarMock,
  conectar,
  esperarCdp,
  estadoDe,
  hasta as hastaKiosco,
  limpiar,
  montarKiosco,
  registroDe,
} from './arnes.mjs'

const caja = { texto: '' }
let kiosco = null
let falso = null
let cliente = null

const estado = () => estadoDe(kiosco.cdpPuerto)
const registro = () => registroDe(kiosco.cdpPuerto)
const hasta = (condicion, que) => hastaKiosco({ caja, cdpPuerto: kiosco.cdpPuerto, condicion, que })
const flecha = (v) => cliente.mandar({ t: 'key', v })

async function abrir(url, app) {
  const marca = cliente.marcar()
  cliente.mandar({ t: 'open', url, app })
  assert.equal((await cliente.esperar('state', marca)).open, true)
}

before(async () => {
  kiosco = await montarKiosco(caja)
  falso = await arrancarMock(caja, kiosco)
  await esperarCdp(caja, kiosco)
  cliente = await conectar(caja, kiosco)
  await cliente.esperar('ready')
})

after(() => {
  cliente?.cerrar()
  limpiar(kiosco)
  limpiar({ proceso: falso })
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
