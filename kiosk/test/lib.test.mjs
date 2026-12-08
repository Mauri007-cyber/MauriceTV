import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import {
  apuntarEvento,
  elegirPantalla,
  firmaVale,
  hashEnSumas,
  leerPantallas,
  masNueva,
  permitirMando,
  sha256Hex,
  teclaCdp,
  versionInstalada,
} from '../lib.mjs'

test('leerPantallas entiende la salida de PowerShell', () => {
  const pantallas = leerPantallas('0,0,1920,1080,1\r\n1920,0,1366,768,0\r\n')
  assert.equal(pantallas.length, 2)
  assert.deepEqual(pantallas[0], { x: 0, y: 0, ancho: 1920, alto: 1080, principal: true })
  assert.equal(pantallas[1].principal, false)
})

test('leerPantallas se salta basura y pantallas de tamano cero', () => {
  assert.deepEqual(leerPantallas(''), [])
  assert.deepEqual(leerPantallas('no es una linea'), [])
  assert.deepEqual(leerPantallas('0,0,0,0,1'), [])
  assert.equal(leerPantallas('\n\n0,0,800,600,1\n\n').length, 1)
})

test('elegirPantalla: con una sola pantalla, esa', () => {
  const una = [{ x: 0, y: 0, ancho: 1920, alto: 1080, principal: true }]
  assert.deepEqual(elegirPantalla(una), una[0])
})

test('elegirPantalla: sin tv.txt gana el secundario mas grande', () => {
  const pantallas = [
    { x: 0, y: 0, ancho: 1920, alto: 1080, principal: true },
    { x: 1920, y: 0, ancho: 1366, alto: 768, principal: false },
    { x: 1920, y: 768, ancho: 1280, alto: 720, principal: false },
  ]
  assert.deepEqual(elegirPantalla(pantallas), pantallas[1])
})

test('elegirPantalla: la posicion de tv.txt manda si cae dentro de un monitor', () => {
  const pantallas = [
    { x: 0, y: 0, ancho: 1920, alto: 1080, principal: true },
    { x: 1920, y: 0, ancho: 1366, alto: 768, principal: false },
  ]
  assert.deepEqual(elegirPantalla(pantallas, 1920, 0), pantallas[1])
  assert.deepEqual(elegirPantalla(pantallas, 100, 100), pantallas[0])
})

test('elegirPantalla: sin pantallas, null', () => {
  assert.equal(elegirPantalla([]), null)
})

test('permitirMando: solo el panel con Host, Origin y cookie de este PC', () => {
  const token = 'secreto'
  const bien = {
    origin: 'http://127.0.0.1:8787',
    host: '127.0.0.1:8787',
    cookie: 'otra=1; mtv=secreto',
  }
  const opciones = { token, port: 8787 }
  assert.equal(permitirMando(bien, opciones), true)
  // localhost y ::1 son el mismo PC.
  assert.equal(
    permitirMando({ ...bien, origin: 'http://localhost:8787', host: 'localhost:8787' }, opciones),
    true,
  )
  // Una web ajena en la tele manda su Origin y no vale.
  assert.equal(permitirMando({ ...bien, origin: 'https://evil.example' }, opciones), false)
  // DNS rebinding: el Host no es este PC aunque resuelva a 127.0.0.1.
  assert.equal(permitirMando({ ...bien, host: 'evil.example:8787' }, opciones), false)
  // Sin cookie o con otra cookie no vale.
  assert.equal(permitirMando({ ...bien, cookie: '' }, opciones), false)
  assert.equal(permitirMando({ ...bien, cookie: 'mtv=otro' }, opciones), false)
  // Un cliente que no es un navegador no manda Origin, pero si la cookie.
  assert.equal(permitirMando({ ...bien, origin: undefined }, opciones), true)
})

test('firma del setup: la release se comprueba antes de instalar', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const sumas = Buffer.from('abc123  MauriceTV-1.1.18-setup.exe\n', 'utf8')
  const firma = sign(null, sumas, privateKey)
  assert.equal(firmaVale(sumas, firma, publicKey), true)
  // Un setup cambiado (o una lista de sumas cambiada) ya no vale.
  assert.equal(firmaVale(Buffer.from('abc123  otro.exe\n', 'utf8'), firma, publicKey), false)
  assert.equal(firmaVale(sumas, Buffer.from('firma falsa'), publicKey), false)
  // El sha256 de SHA256SUMS se saca por nombre de fichero.
  assert.equal(hashEnSumas(sumas, 'MauriceTV-1.1.18-setup.exe'), 'abc123')
  assert.equal(hashEnSumas(sumas, 'MauriceTV-1.1.17-setup.exe'), null)
  assert.equal(hashEnSumas('abc123 *con-asterisco.exe\n', 'con-asterisco.exe'), 'abc123')
  assert.equal(hashEnSumas('', 'lo-que-sea.exe'), null)
  // Y el sha256 del setup descargado es el que se compara.
  assert.match(sha256Hex(Buffer.from('hola')), /^[0-9a-f]{64}$/)
})

test('teclaCdp: las teclas van como un teclado de verdad dentro de la app', () => {
  // Enter lleva el retorno de carro: es lo que activa el boton o manda el
  // formulario de la app, no solo el codigo de la tecla.
  assert.deepEqual(teclaCdp('Enter'), {
    code: 'Enter',
    windowsVirtualKeyCode: 13,
    nativeVirtualKeyCode: 13,
    text: '\r',
  })
  // El Espacio es Space (antes salia `Key ` y no llegaba a la app).
  assert.equal(teclaCdp(' ').code, 'Space')
  assert.equal(teclaCdp(' ').text, ' ')
  assert.equal(teclaCdp(' ').windowsVirtualKeyCode, 32)
  // Letras y digitos llevan su `code` de teclado.
  assert.equal(teclaCdp('a').code, 'KeyA')
  assert.equal(teclaCdp('a').text, 'a')
  assert.equal(teclaCdp('7').code, 'Digit7')
  // Las flechas mueven entre titulos y no escriben texto.
  assert.equal(teclaCdp('ArrowDown').code, 'ArrowDown')
  assert.equal(teclaCdp('ArrowDown').windowsVirtualKeyCode, 40)
  assert.equal(teclaCdp('ArrowDown').text, undefined)
  // Una tecla que no existe no manda nada roto a la app.
  assert.equal(teclaCdp(''), null)
  assert.equal(teclaCdp(undefined), null)
})

test('masNueva compara numero a numero (1.1.10 es mas nueva que 1.1.9)', () => {
  assert.equal(masNueva('1.1.5', '1.1.4'), true)
  assert.equal(masNueva('1.1.4', '1.1.4'), false)
  assert.equal(masNueva('1.1.10', '1.1.9'), true)
  assert.equal(masNueva('1.1.9', '1.1.10'), false)
  assert.equal(masNueva('1.2', '1.1.99'), true)
  assert.equal(masNueva('2.0.0', '1.99.99'), true)
  assert.equal(masNueva('', '1.0.0'), false)
  assert.equal(masNueva('1.0.0', ''), true)
})

test('los eventos recientes: el nuevo delante y el viejo se tira', () => {
  // Ajustes enseña los últimos 60; sin tope, la tele encendida días se queda
  // con una lista que no para de crecer.
  const uno = apuntarEvento([], { que: 'open' })
  assert.deepEqual(uno, [{ que: 'open' }])
  const dos = apuntarEvento(uno, { que: 'key' })
  assert.deepEqual(dos.map((evento) => evento.que), ['key', 'open'])
  const corta = apuntarEvento([1, 2, 3], 0, 2)
  assert.deepEqual(corta, [0, 1])
  // Sin lista buena no revienta (el kiosco arranca con undefined).
  assert.deepEqual(apuntarEvento(null, { que: 'close' }), [{ que: 'close' }])
  // No muta la que le pasan: Ajustes puede estar leyéndola.
  const original = [{ que: 'open' }]
  apuntarEvento(original, { que: 'key' })
  assert.equal(original.length, 1)
})

test('la version instalada se lee del INI y del version.txt', () => {
  // El instalador la escribe como INI; el setup y el zip, como texto. Antes
  // solo se miraba version.txt y siempre decia 1.1.3.
  assert.equal(versionInstalada('[MauriceTV]\r\nversion=1.1.30\r\n', ''), '1.1.30')
  // Con BOM delante no se pierde la linea de la version.
  assert.equal(versionInstalada('\uFEFF[MauriceTV]\nversion=1.1.31\n', ''), '1.1.31')
  assert.equal(versionInstalada('', ' 1.1.29\n'), '1.1.29')
  // El INI manda: es lo que escribe el instalador de verdad.
  assert.equal(versionInstalada('[MauriceTV]\nversion=1.1.32\n', '1.1.3'), '1.1.32')
  assert.equal(versionInstalada('', ''), '')
})
