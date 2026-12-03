// Canarios: no prueban estilo, prueban que no vuelva a faltar lo que ya se
// rompio una vez (el aviso de segunda instancia se quedo fuera de una release y
// no lo vio nadie hasta abrir el zip).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const servidor = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8')
const instalador = readFileSync(new URL('../installer/MauriceTV.iss', import.meta.url), 'utf8')

test('el kiosco avisa de una segunda instancia (no se cae con EADDRINUSE)', () => {
  assert.match(servidor, /server\.on\('error'/)
  assert.match(servidor, /EADDRINUSE/)
})

test('actualizar: se cierra antes de instalar y lanza el setup en silencio', () => {
  assert.match(servidor, /MauriceTV-actualizar\.cmd/)
  assert.match(servidor, /\/VERYSILENT/)
  assert.match(servidor, /\/SUPPRESSMSGBOXES/)
  assert.match(servidor, /navegador\?\.kill\(\)/)
})

test('el .cmd no lleva rutas dentro (perfiles con acentos) y se borra solo', () => {
  assert.match(servidor, /start "" \/wait %1 \/VERYSILENT/)
  assert.match(servidor, /del "%~f0"/)
})

test('portable: el kiosco mira instalado.txt y no se instala solo', () => {
  assert.match(servidor, /instalado\.txt/)
  assert.match(servidor, /PORTABLE/)
})

test('/version con cache y aviso cuando no pudo mirar', () => {
  assert.match(servidor, /cacheVersion/)
  assert.match(servidor, /sinMirar/)
})

test('el instalador escribe instalado.txt y reabre la tele tras instalar en silencio', () => {
  assert.match(instalador, /instalado\.txt/)
  assert.match(instalador, /Check: WizardSilent/)
})

test('las rutas que actuan solo se sirven a este PC', () => {
  // Cualquier web abierta en el navegador de la tele podia hacer POST a
  // 127.0.0.1 y cerrar MauriceTV para lanzar el instalador.
  assert.match(servidor, /function esDelPropioPC\(req\)/)
  assert.match(servidor, /!esDelPropioPC\(req\)/)
  assert.match(servidor, /'127\.0\.0\.1', 'localhost'/)
  assert.match(servidor, /405/)
  assert.match(servidor, /413/)
})
