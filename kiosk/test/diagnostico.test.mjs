// /diagnostico es lo que Ajustes enseña en la tele: versiones, resolución de
// verdad, estado del CDP y los últimos eventos. Se prueba con el kiosco en
// marcha y el CDP de mentira, que es el único sitio donde esto se puede mirar.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'

import { arrancarMock, conectar, esperarCdp, limpiar, montarKiosco } from './arnes.mjs'

const caja = { texto: '' }
let kiosco = null
let falso = null
let cliente = null

const diagnostico = async () => (await fetch(`http://127.0.0.1:${kiosco.puerto}/diagnostico`)).json()

before(async () => {
  kiosco = await montarKiosco(caja)
  falso = await arrancarMock(caja, kiosco)
  await esperarCdp(caja, kiosco)
  cliente = await conectar(caja, kiosco)
  await cliente.esperar('ready')
})

after(() => {
  cliente?.cerrar()
  if (kiosco) limpiar(kiosco)
  if (falso) limpiar({ proceso: falso })
})

test(
  'el diagnóstico cuenta versiones, resolución, CDP y los últimos eventos',
  { timeout: 30000 },
  async () => {
    const antes = await diagnostico()
    assert.equal(antes.cdp, true, 'no dice que el CDP esta enganchado')
    assert.match(String(antes.version), /^\d+\.\d+\.\d+$/, 'sin version del kiosco')
    assert.ok(String(antes.origen).length > 0, 'sin decir de donde sale la version')
    assert.deepEqual(antes.app, { abierta: false, tipo: '' })
    assert.equal(antes.resolucion, null, 'mide una resolucion sin app abierta')

    const marca = cliente.marcar()
    cliente.mandar({ t: 'open', url: 'https://www.netflix.com/browse', app: 'netflix' })
    await cliente.esperar('state', marca)
    cliente.mandar({ t: 'key', v: 'ArrowRight' })
    // La tecla se atiende en la pagina: se espera a que quede apuntada.
    const fin = Date.now() + 4000
    let despues = await diagnostico()
    while (!despues.eventos.some((evento) => evento.que === 'key') && Date.now() < fin) {
      await new Promise((r) => setTimeout(r, 50))
      despues = await diagnostico()
    }

    assert.deepEqual(despues.app, { abierta: true, tipo: 'netflix' })
    // La resolucion la mide la pagina abierta, con su escala y el monitor.
    assert.deepEqual(despues.resolucion, {
      ancho: 1280,
      alto: 720,
      dpr: 1,
      pantallaAncho: 1280,
      pantallaAlto: 720,
    })
    // El evento nuevo va delante y el de abrir la app sigue ahi.
    assert.equal(despues.eventos[0].que, 'key')
    assert.match(String(despues.eventos[0].detalle), /ArrowRight · titulos/)
    assert.ok(
      despues.eventos.some((evento) => evento.que === 'open' && String(evento.detalle).includes('netflix')),
      'no apunto que se abrio Netflix',
    )
    assert.ok(despues.eventos.every((evento) => Number(evento.cuando) > 0), 'hay eventos sin hora')

    // Y al cerrar la app se apunta, con la app ya cerrada.
    const cierre = cliente.marcar()
    cliente.mandar({ t: 'close' })
    await cliente.esperar('state', cierre)
    const cerrado = await diagnostico()
    assert.deepEqual(cerrado.app, { abierta: false, tipo: '' })
    assert.equal(cerrado.eventos[0].que, 'close')
  },
)
