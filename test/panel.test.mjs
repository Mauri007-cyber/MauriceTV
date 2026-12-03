// Pruebas del panel sin navegador: se leen el CSS y el codigo y se comparan
// entre si. Asi un selector muerto (el .wrap que no existia) sale en CI.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const src = fileURLToPath(new URL('../src/', import.meta.url))
const css = readFileSync(join(src, 'styles.css'), 'utf8')
// Sin comentarios: un .wrap escrito en un comentario no es un selector.
const cssSinComentarios = css.replace(/\/\*[\s\S]*?\*\//g, '')
const codigo = readdirSync(src)
  .filter((fichero) => fichero.endsWith('.tsx') || fichero.endsWith('.ts'))
  .map((fichero) => readFileSync(join(src, fichero), 'utf8'))
  .join('\n')

// Clases que no aparecen en el codigo a proposito (las pone una libreria, etc).
const PERMITIDAS = new Set([])

test('cada clase del CSS se usa de verdad en el codigo', () => {
  const clases = new Set([...cssSinComentarios.matchAll(/\.([a-zA-Z_][\w-]*)/g)].map((m) => m[1]))
  const huerfanas = [...clases].filter(
    (clase) => !PERMITIDAS.has(clase) && !new RegExp(`(^|[^\\w-])${clase}([^\\w-]|$)`).test(codigo),
  )
  assert.deepEqual(huerfanas, [], `clases del CSS que no usa nadie: ${huerfanas.join(', ')}`)
})

test('el QR no depende de un temporizador: con mando fuera, se ve', () => {
  assert.doesNotMatch(codigo, /quiet/)
  assert.match(codigo, /remotes === 0/)
})

test('Ajustes habla con el kiosco para version y pantallas', () => {
  assert.match(codigo, /'\/version/)
  assert.match(codigo, /'\/pantalla'/)
  assert.match(codigo, /'\/diagnostico'/)
})

test('el QR va por encima del intro y el puntero por encima del QR', () => {
  const encimaDelIntro = /\.pair\s*\{[^}]*z-index:\s*(\d+)/.exec(css)
  const puntero = /\.cursor\s*\{[^}]*z-index:\s*(\d+)/.exec(css)
  assert.ok(encimaDelIntro && Number(encimaDelIntro[1]) > 50, 'el QR tiene que ir por encima del intro')
  assert.ok(puntero && Number(puntero[1]) > Number(encimaDelIntro[1]), 'el puntero tiene que ir por encima del QR')
})

test('olvidar mandos pide confirmacion y cambia la sala', () => {
  const app = readFileSync(join(src, 'App.tsx'), 'utf8')
  assert.match(app, /Olvidar mandos/)
  assert.match(app, /¿Seguro\? Pulsa otra vez/)
  assert.match(app, /setRoom\(newRoom\(\)\)/)
  assert.match(app, /Mandos olvidados/)
})

test('el diseno es el del panel: no queda interruptor que lo cambie', () => {
  const app = readFileSync(join(src, 'App.tsx'), 'utf8')
  assert.doesNotMatch(app, /Probar el diseño/)
  assert.doesNotMatch(app, /role="switch"/)
  assert.doesNotMatch(app, /DISENO_KEY|readFlag|writeFlag/)
  assert.doesNotMatch(app, /get\('diseno'\)/)
  assert.match(app, /className="shell shell--diseno"/)
  assert.match(app, /className="intro intro--diseno"/)
})

test('el inicio lleva el diseno fijo y el puntero sigue igual', () => {
  const app = readFileSync(join(src, 'App.tsx'), 'utf8')
  assert.match(app, /shell--diseno/)
  assert.match(app, /className="reloj"/)
  assert.match(app, /className="wordmark">MauriceTV/)
  assert.match(app, /className="hud hud--tl"/)
  assert.match(css, /\.hud--br\s*\{/)
  // La cabecera no se aprieta y en 720p las dos filas caben sin scroll.
  assert.match(css, /\.shell--diseno \.top-actions\s*\{[^}]*flex-shrink: 0/)
  assert.match(css, /min-height: min\(228px, 26vh\)/)
  // El reproductor va con el mismo diseno, sin tocar el puntero.
  assert.match(css, /\.shell--diseno \.overlay \{/)
  assert.match(css, /\.shell--diseno \.player-box \{/)
  assert.doesNotMatch(css, /\.shell--diseno \.cursor/)
  assert.match(css, /@media \(max-height: 820px\)/)
  // El puntero sigue igual: el diseno solo pinta, no mueve el foco.
  assert.match(app, /node\.style\.transform = `translate3d\(\$\{point\.current\.x\}px/)
})

test('el panel manda la piel del mando por el canal, siempre', () => {
  const cloud = readFileSync(join(src, 'cloud.ts'), 'utf8')
  const app = readFileSync(join(src, 'App.tsx'), 'utf8')
  assert.match(cloud, /t: 'skin', on: true/)
  assert.doesNotMatch(app, /\.skin\(/)
})

test('el volumen deja un aviso en la tele', () => {
  const app = readFileSync(join(src, 'App.tsx'), 'utf8')
  assert.match(app, /setVolumen/)
  assert.match(app, /className="volumen"/)
  assert.match(css, /\.volumen\s*\{/)
})

test('Ajustes ensena el fallo si la actualizacion no pudo ni lanzarse', () => {
  const app = readFileSync(join(src, 'App.tsx'), 'utf8')
  assert.match(app, /falloActualizar/)
  assert.match(app, /no pude lanzar la actualización a/)
})
