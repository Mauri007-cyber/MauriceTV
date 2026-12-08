// El panel puede pedir una app antes de que el kiosco termine de engancharse al
// navegador: el kiosco sirve su página y solo después conecta por CDP. Antes ese
// `open` se descartaba con «sin CDP» y el mando no se enteraba; ahora espera.
import { after, test } from 'node:test'
import assert from 'node:assert/strict'

import { arrancarMock, conectar, hasta as hastaKiosco, limpiar, montarKiosco } from './arnes.mjs'

const caja = { texto: '' }
let kiosco = null
let falso = null
let cliente = null

after(() => {
  cliente?.cerrar()
  if (kiosco) limpiar(kiosco)
  if (falso) limpiar({ proceso: falso })
})

test(
  'la app pedida antes de que haya CDP espera y se abre',
  { timeout: 60000 },
  async () => {
    kiosco = await montarKiosco(caja)
    cliente = await conectar(caja, kiosco)
    await cliente.esperar('ready')

    // Todavía no hay navegador: el kiosco sigue reintentando la conexión.
    const marca = cliente.marcar()
    cliente.mandar({ t: 'open', url: 'https://www.netflix.com/browse', app: 'netflix' })
    await new Promise((r) => setTimeout(r, 800))
    assert.equal(
      cliente.mensajes(marca).some((m) => m.t === 'state'),
      false,
      'el kiosco contesto antes de tener navegador (o se perdio el mensaje)',
    )

    // Aparece el navegador, como cuando el de verdad tarda en arrancar.
    falso = await arrancarMock(caja, kiosco)

    // Y la app se abre sola, sin volver a pedirla desde el mando.
    const aviso = await cliente.esperar('state', marca, 30000)
    assert.equal(aviso.open, true, 'la app no se abrio al aparecer el navegador')

    // De verdad: la pestaña es la de Netflix y las flechas ya mueven títulos.
    const visto = await hastaKiosco({
      caja,
      cdpPuerto: kiosco.cdpPuerto,
      condicion: (x) => x.url.includes('netflix'),
      que: 'la pagina de Netflix',
    })
    assert.match(visto.url, /netflix/, 'la app abierta no es la que pidio el panel')

    cliente.mandar({ t: 'key', v: 'ArrowRight' })
    await hastaKiosco({
      caja,
      cdpPuerto: kiosco.cdpPuerto,
      condicion: (x) => x.foco === 'Título 1',
      que: 'el primer titulo',
    })
  },
)
