// Pruebas del panel sin navegador: se leen el CSS y el codigo y se comparan
// entre si. Asi un selector muerto (el .wrap que no existia) sale en CI.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
// El medidor vive en .mjs justo para poder probarlo así, sin navegador.
import { crearMedidorFps, crearVigilanteFps } from '../src/mundos/medidor.mjs'
import { estirar, origenDe, TOPE } from '../src/mundos/elastico.mjs'
// La cuenta del inicio: ¿cabe la rejilla debajo del título?
import { medirInicio, tamano } from '../src/mundos/rejilla.mjs'

const src = fileURLToPath(new URL('../src/', import.meta.url))
// Todo el CSS que se pinta: el del panel y el del diseño «Mundos».
const css = ['styles.css', 'mundos/mundos.css', 'mundos/escenas.css']
  .map((fichero) => readFileSync(join(src, fichero), 'utf8'))
  .join('\n')
// Sin comentarios: un .wrap escrito en un comentario no es un selector.
const cssSinComentarios = css.replace(/\/\*[\s\S]*?\*\//g, '')
// El codigo, con las carpetas dentro (src/mundos/): si no, sus clases salen huerfanas.
function hojas(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entrada) =>
    entrada.isDirectory() ? hojas(join(dir, entrada.name)) : [join(dir, entrada.name)],
  )
}
const codigo = hojas(src)
  .filter((fichero) => fichero.endsWith('.tsx') || fichero.endsWith('.ts'))
  .map((fichero) => readFileSync(fichero, 'utf8'))
  .join('\n')

const appTexto = () => readFileSync(join(src, 'App.tsx'), 'utf8')

// Clases que no aparecen en el codigo a proposito: `esc esc--${id}` se arma con
// una plantilla, asi que el nombre de cada escena solo vive en el CSS.
const PERMITIDAS = new Set(
  ['netflix', 'prime', 'disney', 'max', 'appletv', 'youtube', 'twitch', 'spotify'].map(
    (id) => `esc--${id}`,
  ),
)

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

test('la ficha del QR es una celda más y no tapa ninguna tarjeta', () => {
  // Antes flotaba sobre la esquina; ahora el mando sin enlazar tiene su columna.
  assert.match(css, /\.rejilla--qr\s*\{[^}]*grid-template-columns: repeat\(4/)
  assert.doesNotMatch(css, /\.pair\s*\{[^}]*position: fixed/)
  assert.match(appTexto(), /rejilla--qr/)
  assert.match(css, /\.cursor\s*\{\s*position: fixed/)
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
  // El inicio es la rejilla de mundos: fuera las tarjetas y las «Últimas».
  assert.match(app, /className=\{`rejilla\$\{sinMando \? ' rejilla--qr' : ''\}`\}/)
  assert.match(app, /ref=\{gridRef\}/)
  assert.doesNotMatch(css, /(^|[^\w-])\.card([^\w-]|$)/)
  assert.doesNotMatch(css, /\.recents?\b/)
  assert.doesNotMatch(css, /\.aura\b/)
  // La cabecera no se aprieta: la pildora no se corta y la rueda queda a la vista.
  assert.match(css, /\.shell--diseno \.top-actions\s*\{[^}]*flex-shrink: 0/)
  // El reproductor va con el mismo diseno, sin tocar el puntero.
  assert.match(css, /\.shell--diseno \.overlay \{/)
  assert.match(css, /\.shell--diseno \.player-box \{/)
  assert.doesNotMatch(css, /\.shell--diseno \.cursor/)
  assert.match(css, /max-height: 820px/)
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

test('el mando sigue dentro de la app aunque el panel se recargue', () => {
  const kiosk = readFileSync(join(src, 'kiosk.ts'), 'utf8')
  // El kiosco ya manda {t:'ready', app} al enlazar: al recargar el panel se
  // volvia a las tarjetas y las teclas dejaban de llegar a la app.
  assert.match(kiosk, /message\.t === 'ready'/)
  assert.match(kiosk, /if \(message\.app\) options\.onOpen\(\)/)
  // Con la app abierta, las teclas del mando son para la app, no para el panel.
  const app = readFileSync(join(src, 'App.tsx'), 'utf8')
  assert.match(app, /if \(kioskOpen\) \{\n\s*kioskRef\.current\?\.key\(command\.v\)/)
})

test('el mando lleva el texto y el borrado a la app abierta', () => {
  const app = readFileSync(join(src, 'App.tsx'), 'utf8')
  assert.match(app, /if \(kioskOpen\) kioskRef\.current\?\.text\(command\.v\)/)
  assert.match(app, /if \(kioskOpen\) kioskRef\.current\?\.erase\(\)/)
})

// --- el diseño «Mundos» (fase 1) -------------------------------------------

const MUNDOS = ['netflix', 'prime', 'disney', 'max', 'appletv', 'youtube', 'twitch', 'spotify']

// El aspecto real de cada marca, medido sobre sus trazados. Prime Video y
// Disney+ son los dos que se perdían: con el viewBox sin recortar se quedaban
// en un tercio del cuadro (una marca de 24x24 con la forma en 7,4 de alto).
const ASPECTO = {
  netflix: 0.5502,
  primevideo: 3.2567,
  disneyplus: 1.8434,
  max: 1,
  appletv: 2.0422,
  youtube: 1.4193,
  twitch: 0.8572,
  spotify: 1,
}

test('los logos van recortados: Prime Video y Disney+ no pierden su forma', () => {
  for (const [id, aspecto] of Object.entries(ASPECTO)) {
    const svg = readFileSync(join(src, '../public/logos/mundos', `${id}.svg`), 'utf8')
    const caja = /viewBox="([^"]+)"/.exec(svg)?.[1].trim().split(/\s+/)
    assert.ok(caja && caja.length === 4, `${id}: sin viewBox de cuatro números`)
    const real = Number(caja[2]) / Number(caja[3])
    assert.ok(
      Math.abs(real - aspecto) < 0.01,
      `${id}: el viewBox mide ${real.toFixed(4)}, se esperaba ${aspecto}`,
    )
  }
})

test('el logo es una mascara en `contain`: se ve entero y no se deforma', () => {
  assert.match(css, /mask: var\(--logo\) center \/ contain no-repeat/)
  for (const id of MUNDOS) {
    assert.match(
      css,
      new RegExp(`\\[data-app='${id}'\\]\\s*\\{\\s*--logo: url\\('/logos/mundos/[a-z]+\\.svg'\\)`),
      `${id}: sin logo propio`,
    )
  }
})

test('cada mundo tiene su paleta de cuatro paradas', () => {
  const paletas = readFileSync(join(src, 'mundos/paletas.ts'), 'utf8')
  for (const id of MUNDOS) {
    const linea = new RegExp(
      `^  ${id}: \\{ m1: '#[0-9A-F]{6}', m2: '#[0-9A-F]{6}', m3: '#[0-9A-F]{6}', m4: '#[0-9A-F]{6}' \\},$`,
      'm',
    )
    assert.match(paletas, linea, `${id}: sin paleta completa`)
  }
})

test('sin foco el mundo es un poster: la escena queda en pausa', () => {
  assert.match(css, /\.mundo:not\(\.is-foco\) \.anda\s*\{\s*animation-play-state: paused/)
  // Cada tarjeta congela su escena en un instante distinto.
  assert.match(css, /animation-delay: calc\(var\(--pose\)/)
})

test('la estrella va fuera del boton y el nombre es la etiqueta del mundo', () => {
  const mundo = readFileSync(join(src, 'mundos/Mundo.tsx'), 'utf8')
  assert.match(mundo, /aria-label=\{app\.name\}/)
  assert.match(mundo, /<\/button>\s*<button\s+type="button"\s+data-pin=/)
  assert.match(css, /\.mundo\.is-foco \.mundo__reticula\s*\{/)
})

test('la pared toma el color del mundo enfocado', () => {
  const app = readFileSync(join(src, 'App.tsx'), 'utf8')
  assert.match(app, /setProperty\('--ambiente', ambiente\)/)
  assert.match(css, /transition: --ambiente 700ms ease/)
})

// --- la ola 2: mundos vivos -------------------------------------------------

test('solo un mundo vive: el que tiene el foco', () => {
  const app = appTexto()
  const escenas = readFileSync(join(src, 'mundos/escenas.tsx'), 'utf8')
  // El pool: el lienzo solo se monta en el mundo enfocado (y si la tele llega).
  assert.match(app, /viva=\{focus === index && !ligero\}/)
  assert.match(escenas, /if \(viva\) return <EstrellasVivas/)
  assert.match(escenas, /viva \? \(/)
  assert.match(escenas, /<PlasmaVivo onListo=\{onListo\} \/>/)
  // Solo hay un efecto, «vivo»: fuera los niveles de Póster y Suave.
  const ritmo = readFileSync(join(src, 'mundos/ritmo.ts'), 'utf8')
  assert.doesNotMatch(ritmo, /EFECTOS|leerEfectos|playbackRate/)
})

test('el reloj es uno y se para con la pestaña oculta', () => {
  const ritmo = readFileSync(join(src, 'mundos/ritmo.ts'), 'utf8')
  assert.match(ritmo, /requestAnimationFrame/)
  assert.doesNotMatch(ritmo, /setInterval/)
  assert.match(
    ritmo,
    /document\.visibilityState === 'hidden' \|\| !hayConQuien\(\)/,
  )
  assert.match(ritmo, /if \(!hayConQuien\(\)\) parar\(\)/)
  assert.match(ritmo, /suscribir\(latido\)|export function suscribir/)
})

test('el vigilante mide los frames reales, no su propio tope de 30', () => {
  // 60 por segundo durante 8 s: el pulso solo despierta 30 veces por segundo,
  // así que si contara sus latidos mediría 30, bajaría de nivel y el inicio se
  // quedaría en Póster. La tele va bien y no se toca nada.
  const medidor = crearMedidorFps()
  let bajo = false
  for (let t = 0; t <= 8000; t += 16.7) if (medidor(t)) bajo = true
  assert.equal(bajo, false)
})

test('y baja a Póster cuando la tele no llega a 38 fps', () => {
  const medidor = crearMedidorFps()
  const bajadas = []
  for (let t = 0; t <= 6000; t += 50) if (medidor(t)) bajadas.push(Math.round(t))
  assert.equal(bajadas.length, 1, `bajadas: ${bajadas.join(', ')} ms`)
})

test('la cuenta de frames va antes del tope de 30 por segundo', () => {
  const ritmo = readFileSync(join(src, 'mundos/ritmo.ts'), 'utf8')
  const desde = ritmo.indexOf('function latir')
  const cuerpo = ritmo.slice(desde, ritmo.indexOf('function arrancar'))
  const mide = cuerpo.indexOf('medidor(ahora)')
  const tope = cuerpo.indexOf('MS_MINIMO')
  assert.ok(mide > -1, 'latir() no llama al medidor')
  assert.ok(tope > -1 && mide < tope, 'el vigilante tiene que contar antes del tope')
})

test('el vigilante de fps suelta los lienzos si la tele va justa', () => {
  const ritmo = readFileSync(join(src, 'mundos/ritmo.ts'), 'utf8')
  assert.match(ritmo, /import \{ crearVigilanteFps \} from '\.\/medidor\.mjs'/)
  assert.match(
    ritmo,
    /const aviso = medidor\(ahora\)\n  if \(aviso\) \{\n    medida = \{ \.\.\.medida, montados: aviso === 'bien' \}\n    avisarMedida\(\)\n    alBajar\?\.\(aviso\)/,
  )
  // Y mide aunque no haya lienzo montado: un mundo de CSS enfocado no suscribe
  // nada, y antes eso paraba el pulso y con él al vigilante.
  assert.match(ritmo, /const hayConQuien = \(\) => latidos\.size > 0 \|\| alBajar !== null/)
  assert.match(ritmo, /if \(aviso\) arrancar\(\)/)
  assert.match(appTexto(), /vigilarFps\(ajustarLienzos\)/)
  assert.match(appTexto(), /suelto los lienzos/)
  // Ya no hay niveles de Efectos que elegir en Ajustes.
  assert.doesNotMatch(appTexto(), /EFECTOS\.map/)
  assert.doesNotMatch(appTexto(), /if \(actual === 'poster'\) return/)
  assert.doesNotMatch(css, /rejilla--poster/)
})

test('un toque sin puntero elige el mundo con el foco', () => {
  // El mando manda un clic; si el dedo no se movió, el panel elige el mundo
  // con el foco en vez de dejar el clic en una esquina sin nada.
  assert.match(
    appTexto(),
    /if \(!cursorOnRef\.current && !overlay && view === 'home' && home\[focus\]\)/,
  )
})

test('el vigilante monta los lienzos otra vez si la tele se recupera', () => {
  const app = appTexto()
  // Se queda armado al soltar los lienzos: si se parara, no habría quien
  // midiera la vuelta.
  assert.match(app, /vigilarFps\(ajustarLienzos\)/)
  assert.match(app, /suelto los lienzos/)
  assert.match(app, /vuelvo con los lienzos/)
  assert.doesNotMatch(app, /suelto los lienzos[\s\S]{0,220}vigilarFps\(null\)/)
})

test('el medidor suelta los lienzos y avisa cuando la tele se recupera', () => {
  const vigilante = crearVigilanteFps()
  const avisos = []
  let t = 0
  // 4 s a 20 fps: dos ventanas flojas seguidas, suelta los lienzos.
  for (; t <= 4000; t += 50) {
    const aviso = vigilante(t)
    if (aviso) avisos.push(aviso)
  }
  assert.deepEqual(avisos, ['justa'])
  // Y no vuelve al momento: hacen falta varias ventanas buenas seguidas.
  for (; t <= 7000; t += 16.7) {
    const aviso = vigilante(t)
    if (aviso) avisos.push(aviso)
  }
  assert.deepEqual(avisos, ['justa'], 'no puede montar los lienzos con una sola ventana buena')
  // 60 fps durante 9 s: vuelve con los lienzos, una sola vez.
  for (; t <= 16000; t += 16.7) {
    const aviso = vigilante(t)
    if (aviso) avisos.push(aviso)
  }
  assert.deepEqual(avisos, ['justa', 'bien'])
})

test('Ajustes enseña los fps medidos y si los lienzos están montados', () => {
  // El vigilante dice el número de cada ventana aunque la tele vaya bien: sin
  // eso Ajustes no podría enseñar la bajada antes de que baje de nivel.
  const medidos = []
  const vigilante = crearVigilanteFps(undefined, undefined, (fps) => medidos.push(fps))
  for (let t = 0; t <= 2100; t += 16.7) vigilante(t)
  assert.deepEqual(medidos, [60])
  const ritmo = readFileSync(join(src, 'mundos/ritmo.ts'), 'utf8')
  assert.match(ritmo, /export function observarLienzos\(/)
  assert.match(ritmo, /montados: aviso === 'bien'/)
  assert.match(ritmo, /medida = \{ \.\.\.medida, fps: 0 \}/)
  const app = appTexto()
  assert.match(app, /observarLienzos\(setMedida\)/)
  assert.match(app, /lienzos montados/)
  assert.match(app, /lienzos sueltos/)
})

test('Apple TV+ tiene vida constante, no solo al enfocar', () => {
  const escenas = readFileSync(join(src, 'mundos/escenas.tsx'), 'utf8')
  assert.match(escenas, /clase="aguja anda"/)
  assert.match(escenas, /clase="chispa anda"/)
  assert.match(css, /@keyframes aguja \{/)
  assert.match(css, /@keyframes chispa \{/)
  assert.match(css, /\.esc--appletv \.chispa \{/)
})

test('el estiramiento se cuelga del borde del gesto, no del contrario', () => {
  // Subir dos dedos (dy negativo) tira del contenido hacia abajo: se estira
  // desde el borde de arriba. Antes lo hacía desde el de abajo y se veía al
  // revés.
  assert.equal(origenDe(0, -10), 'right top')
  assert.equal(origenDe(0, 10), 'right bottom')
  assert.equal(origenDe(-10, 0), 'left bottom')
  assert.equal(origenDe(12, 0), 'right bottom')
})

test('el título no aprieta la rejilla a 1080p ni a 720p', () => {
  const styles = readFileSync(join(src, 'styles.css'), 'utf8')
  const grande = medirInicio(styles, 1920, 1080)
  const baja = medirInicio(styles, 1280, 720)
  assert.ok(grande.cabe, `a 1080p la rejilla se sale: aire ${grande.aire.toFixed(1)} px`)
  assert.ok(baja.cabe, `a 720p la rejilla se sale: aire ${baja.aire.toFixed(1)} px`)
  assert.ok(grande.aire >= 24, `a 1080p solo quedan ${grande.aire.toFixed(1)} px de aire`)
  assert.ok(baja.aire >= 24, `a 720p solo quedan ${baja.aire.toFixed(1)} px de aire`)
  // Y sigue siendo un titular de verdad, no la nota de 10 px de antes.
  assert.ok(tamano(styles, '.lema', 1920, 1080) >= 28)
  assert.ok(tamano(styles, '.lema', 1280, 720) >= 18)
})

test('el aire de la cabecera escala en una ventana baja', () => {
  const styles = readFileSync(join(src, 'styles.css'), 'utf8')
  assert.match(styles, /\.shell \{[\s\S]{0,500}padding: calc\(22 \* var\(--u\)\) 22px;/)
  assert.match(styles, /gap: calc\(20 \* var\(--u\)\);/)
  assert.match(styles, /\.stage \{[\s\S]{0,400}padding: calc\(6 \* var\(--u\)\) 12px 0 6px;/)
})

test('Ajustes dice en qué paso falla la actualización', () => {
  const app = appTexto()
  for (const paso of ['bajar', 'sha256', 'firma', 'lanzar']) {
    assert.match(app, new RegExp(`${paso}: '`), `falta el paso ${paso}`)
  }
  assert.match(app, /la actualización a \{version\.falloActualizar\.version\} falló al\{' '\}/)
  assert.match(app, /PASOS\[version\.falloActualizar\.paso \?\? 'bajar'\]/)
  // Y una app que no se deja incrustar se abre siempre en la misma pestaña:
  // si no, Netflix se quedaba sonando en segundo plano.
  assert.match(app, /window\.open\(app\.url, 'mauricetv-app'\)/)
})

test('Ajustes dice de dónde sale la versión y deja bajarla a mano', () => {
  const app = appTexto()
  // El kiosco manda el origen (instalado.txt o version.txt): si la versión
  // que enseña no es la instalada, se ve por qué.
  assert.match(app, /origen\?: string/)
  assert.match(app, /version\.origen \? ` \(\$\{version\.origen\}\)` : ''/)
  // Y si la actualización sola no arranca, el setup se baja a mano.
  assert.match(app, /Descargar a mano/)
})

test('el lema es el título del panel, con el reloj debajo', () => {
  const app = appTexto()
  // Va primero como h1 y el reloj le sigue: el lema deja de ser una nota en
  // mono de 10 px debajo de la fecha.
  assert.match(app, /<h1 className="lema">Mi tele, mis normas<\/h1>\n              <p className="reloj">/)
  assert.match(css, /\.lema \{\n  margin: 0;\n  font-family: var\(--font\);/)
  assert.match(css, /font-size: clamp\(18px, 3\.15vh, 38px\)/)
  assert.match(css, /\.lema::after \{/)
})

test('Netflix mueve el telón siempre y el resplandor solo es la entrada', () => {
  // El telón se mece sin parar (marea-telon) y la apertura va con una curva
  // sin rebote: con el muelle se pasaba de largo y volvía, y parecía ir al
  // revés. El resplandor ya no se repite: un barrido al entrar y nada más.
  assert.match(css, /@keyframes marea-telon \{/)
  assert.match(css, /transition: transform 1200ms cubic-bezier\(0\.33, 0\.8, 0\.28, 1\)/)
  assert.match(css, /marea-telon calc\(9s \+ var\(--i\) \* 1\.4s\)/)
  // El vaivén es visible de verdad (7 % por lado) y las dos mitades van al
  // revés; una luz cruza el telón para que no parezca quieto.
  assert.match(css, /translate: calc\(var\(--sentido\) \* 7%\) 2%\;/)
  assert.match(css, /--sentido: -1;/)
  assert.match(css, /@keyframes brillo-telon \{/)
  assert.doesNotMatch(css, /animation: barrido 9s ease-in-out infinite/)
  assert.match(css, /\.mundo\.is-foco \.esc--netflix \.barrido \{\n  animation: barrido 1500ms/)
  // La apertura va hacia fuera: el telón de la izquierda se va a la izquierda
  // y el de la derecha a la derecha; nada de cruzarse hacia el centro.
  assert.match(css, /\.telon--i \{[\s\S]{0,200}left: 0;/)
  assert.match(css, /\.mundo\.is-foco \.esc--netflix \.telon--i \{\n  transform: translate3d\(-104%, 0, 0\)/)
  assert.match(css, /\.mundo\.is-foco \.esc--netflix \.telon--d \{\n  transform: translate3d\(104%, 0, 0\)/)
})

test('Twitch tiene líneas de glitch y el logo se parte solo', () => {
  const escenas = readFileSync(join(src, 'mundos/escenas.tsx'), 'utf8')
  const mundo = readFileSync(join(src, 'mundos/Mundo.tsx'), 'utf8')
  const mundos = readFileSync(join(src, 'mundos/mundos.css'), 'utf8')
  // Líneas repentinas de tamaños distintos en el fondo.
  assert.match(escenas, /clase="linea anda"/)
  assert.match(css, /@keyframes linea \{/)
  assert.match(css, /\.esc--twitch \.linea \{[\s\S]{0,300}height: calc\(\(1\.7 \+ var\(--i\) \* 1\.25\) \* var\(--u\)\)/)
  // Y el propio SVG del logo se rompe: dos copias de la máscara y la marca.
  assert.match(mundo, /mundo__eco mundo__eco--a/)
  assert.match(mundo, /mundo__eco mundo__eco--b/)
  assert.match(mundos, /@keyframes eco-a \{/)
  assert.match(mundos, /@keyframes eco-b \{/)
  assert.match(mundos, /animation: marca-glitch 2\.6s steps\(1, end\) infinite/)
  assert.match(mundos, /@keyframes marca-glitch \{/)
})

test('Max tiene órbitas y una viga, no solo el latido', () => {
  const escenas = readFileSync(join(src, 'mundos/escenas.tsx'), 'utf8')
  assert.match(escenas, /clase="orbita"/)
  assert.match(escenas, /clase="viga"/)
  // Y más vida: el aro que rodea la marca y el grano que sube, también
  // sin foco (como el telón de Netflix).
  assert.match(escenas, /clase="aro-max"/)
  assert.match(escenas, /clase="grano"/)
  assert.match(css, /@keyframes aro-max \{/)
  assert.match(css, /@keyframes grano \{/)
  assert.match(css, /animation: aro-max 7\.5s linear infinite;/)
  assert.match(css, /animation: grano 3\.4s linear infinite;/)
  assert.match(escenas, /length: 3 \}, \(_, i\) => \(\n          <Hoja key=\{i\} clase="orbita"/)
  // Van sin `anda`: giran también en el póster, como el telón de Netflix.
  assert.doesNotMatch(escenas, /clase="orbita anda"/)
  assert.doesNotMatch(escenas, /clase="viga anda"/)
  assert.match(css, /@keyframes orbita \{/)
  assert.match(css, /@keyframes viga \{/)
})

test('YouTube, Prime y Max tienen vida propia', () => {
  const escenas = readFileSync(join(src, 'mundos/escenas.tsx'), 'utf8')
  // YouTube: estante de miniaturas que se desliza y aro de carga.
  assert.match(escenas, /className="estante anda"/)
  assert.match(escenas, /clase="aro anda"/)
  assert.match(css, /@keyframes estante \{/)
  assert.match(css, /@keyframes aro \{/)
  // Prime: las estrellas se reflejan en el mar y los rótulos X-Ray.
  assert.match(escenas, /clase="reflejo-estrellas anda"/)
  assert.match(escenas, /className="xray"/)
  assert.match(css, /@keyframes marea \{/)
  // Max: el pulso de la marca y el borde con aberración, también con lienzo.
  assert.match(escenas, /clase="latido anda"/)
  assert.match(escenas, /clase="borde"/)
  assert.match(css, /@keyframes latido \{/)
})

test('el lema del inicio va arriba, junto al reloj', () => {
  assert.match(appTexto(), /className="lema"/)
  assert.match(appTexto(), /Mi tele, mis normas/)
  assert.match(css, /\.lema \{/)
})

test('en Ajustes ya no hay enlaces de YouTube, Twitch ni Spotify', () => {
  const app = appTexto()
  assert.doesNotMatch(app, /app\.embeddable\)\.map/)
  assert.doesNotMatch(app, /vídeo, canal o playlist/)
})

test('Disney se adentra en las estrellas y salen nuevas al fondo', () => {
  const vivo = readFileSync(join(src, 'mundos/vivo.tsx'), 'utf8')
  // Cada estrella se acerca, pasa de largo por una esquina y vuelve al fondo.
  assert.match(vivo, /estrella\.z -= estrella\.v \* paso/)
  assert.match(vivo, /estrella\.z = 1/)
  assert.match(vivo, /const px = cx \+ \(estrella\.x \/ estrella\.z\)/)
})

test('Netflix, Twitch y Spotify tienen vida además de la entrada', () => {
  const escenas = readFileSync(join(src, 'mundos/escenas.tsx'), 'utf8')
  // Netflix: brasas que suben y un barrido sobre el telón.
  assert.match(escenas, /clase="brasa anda"/)
  assert.match(escenas, /clase="barrido anda"/)
  assert.match(css, /@keyframes brasa \{/)
  assert.match(css, /@keyframes barrido \{/)
  // Twitch: el glitch del artifact de Claude, constante y asimétrico.
  assert.match(escenas, /clase="glitch anda"/)
  assert.match(css, /@keyframes glitch-fondo \{/)
  assert.match(css, /animation: glitch 4\.8s steps\(1, end\) infinite/)
  // Spotify: picos cálidos arriba de las barras.
  assert.match(css, /@keyframes pico \{/)
  assert.match(css, /\.esc--spotify \.barra::after \{/)
})

test('el primer empujón estira el 55 %, como el UIScrollView de Apple', () => {
  // f(x) ≈ 0,55·x al principio: el estiramiento arranca casi recto.
  assert.ok(Math.abs(estirar(1) - 0.55) < 0.02, `estirar(1) = ${estirar(1)}`)
})

// El stage recorta a sus hijos: si se escala él, el contenido sale cortado en
// sus bordes. Por eso se estira el panel de fuera (el shell), que solo lo
// recorta el body en el borde de la pantalla.
function paredEscalonada() {
  const oyentes = {}
  const shell = { clientWidth: 1920, clientHeight: 1000, style: {} }
  const caja = {
    clientWidth: 1920,
    clientHeight: 1000,
    scrollWidth: 1920,
    scrollHeight: 1000,
    scrollLeft: 0,
    scrollTop: 0,
    style: {},
    closest: (selector) => (selector === '.shell' ? shell : null),
    querySelector: (selector) => (selector === '.rejilla' ? {} : null),
    addEventListener: (tipo, oyente) => {
      oyentes[tipo] = oyente
    },
    removeEventListener: () => {},
  }
  return { caja, shell, oyentes }
}

test('el estiramiento estira el panel, no la ventana que recorta', async () => {
  const { atarElastico } = await import('../src/mundos/elastico.mjs')
  const { caja, shell, oyentes } = paredEscalonada()
  const soltar = atarElastico(caja)
  const escala = () => Number(/scale\(1\.0000, ([\d.]+)\)/.exec(shell.style.transform)?.[1])
  oyentes.wheel({ deltaX: 0, deltaY: 120 })
  const alto = escala()
  assert.ok(alto > 1, `el empujón tiene que estirar: ${shell.style.transform}`)
  // El stage se queda quieto: si se escala él, se recorta el contenido.
  assert.equal(caja.style.transform, undefined)
  // El borde del gesto no se mueve: se estira desde el de enfrente (scroll
  // hacia abajo tira del contenido hacia arriba, colgado del borde de abajo).
  assert.equal(shell.style.transformOrigin, 'right bottom')
  oyentes.wheel({ deltaX: 0, deltaY: -60 })
  assert.ok(escala() < alto, 'volver sobre lo andado deshace el estiramiento')
  await new Promise((listo) => setTimeout(listo, 140))
  assert.equal(shell.style.transform, '')
  soltar()
})

test('con Ajustes delante el scroll manda y no hay estiramiento', async () => {
  const { atarElastico } = await import('../src/mundos/elastico.mjs')
  const { caja, shell, oyentes } = paredEscalonada()
  // En Ajustes no hay rejilla y la lista es más alta que la ventana.
  caja.querySelector = () => null
  caja.scrollHeight = 2400
  const soltar = atarElastico(caja)
  oyentes.wheel({ deltaX: 0, deltaY: 120 })
  assert.equal(shell.style.transform, undefined, 'Ajustes no se estira: se desplaza')
  soltar()
})

test('el mando recibe el color del mundo enfocado', () => {
  const cloud = readFileSync(join(src, 'cloud.ts'), 'utf8')
  assert.match(cloud, /tinte: \(app: string, color: string\) => void/)
  assert.match(cloud, /t: 'tinte', app, color/)
  assert.match(appTexto(), /roomRef\.current\?\.tinte\(app\.id, app\.color\)/)
})

test('la tarjeta enfocada se inclina con el puntero', () => {
  const app = appTexto()
  assert.match(app, /setProperty\('--tx', tx\.toFixed\(3\)\)/)
  assert.match(app, /inclinar\(point\.current\.x, point\.current\.y\)/)
  assert.match(css, /rotateX\(calc\(var\(--ty\) \* -7deg\)\) rotateY\(calc\(var\(--tx\) \* 7deg\)\)/)
})

test('Ajustes ensena el fallo si la actualizacion no pudo ni lanzarse', () => {
  const app = readFileSync(join(src, 'App.tsx'), 'utf8')
  assert.match(app, /falloActualizar/)
  assert.match(app, /la actualización a \{version\.falloActualizar\.version\} falló al/)
})

test('el estiramiento se resiste y tiene tope', () => {
  assert.equal(estirar(0), 0, 'sin empujón no hay estiramiento')
  const poco = estirar(40)
  const mucho = estirar(4000)
  assert.ok(poco > 0, 'un empujón estira algo')
  assert.ok(mucho > poco, 'más empujón estira más')
  assert.ok(mucho <= TOPE + 0.001, 'nunca pasa del tope')
  assert.ok(Math.abs(estirar(-40) + poco) < 0.001, 'estira hacia los dos lados')
})

test('los esqueletos de carga y el estiramiento van en todo', () => {
  const app = appTexto()
  assert.match(app, /from '\.\/mundos\/esqueleto'/)
  assert.match(app, /atarElastico\(stage, \{ activo: estira \}\)/)
  assert.match(app, /<Esqueleto clase="pair__esqueleto"/)
  const escenas = readFileSync(join(src, 'mundos/escenas.tsx'), 'utf8')
  assert.match(escenas, /<Esqueleto clase="esc__esqueleto" \/>/)
  assert.match(escenas, /if \(viva\) return <EstrellasVivas id="disney" onListo=\{onListo\} \/>/)
  const vivo = readFileSync(join(src, 'mundos/vivo.tsx'), 'utf8')
  assert.match(vivo, /alListo\.current\?\.\(\)/)
  const css = readFileSync(join(src, 'mundos/mundos.css'), 'utf8')
  assert.match(css, /\.esqueleto::after/)
  assert.match(css, /prefers-reduced-motion/)
  assert.match(css, /overscroll-behavior: none/)
})

test('el interruptor de Ajustes apaga el estiramiento y se guarda', () => {
  const app = appTexto()
  assert.match(app, /const ESTIRA_KEY = 'panel\.estira'/)
  assert.match(app, /function readEstira\(\): boolean/)
  // Encendido de serie: el estiramiento que ya había.
  assert.match(app, /localStorage\.getItem\(ESTIRA_KEY\) !== 'no'/)
  assert.match(app, /localStorage\.setItem\(ESTIRA_KEY, on \? 'si' : 'no'\)/)
  assert.match(app, /atarElastico\(stage, \{ activo: estira \}\)/)
  assert.match(app, /aria-label="Estiramiento de las páginas"/)
})

test('apagado, atarElastico no engancha la rueda', async () => {
  const { atarElastico } = await import('../src/mundos/elastico.mjs')
  const { caja, shell, oyentes } = paredEscalonada()
  const soltar = atarElastico(caja, { activo: false })
  assert.equal(oyentes.wheel, undefined, 'apagado no escucha la rueda')
  assert.equal(shell.style.transform, undefined, 'apagado no se estira')
  soltar()
})

test('cada fotograma acerca un 28 % al objetivo: se desliza, no salta', async () => {
  const { SUAVE, paso, acercar } = await import('../src/mundos/elastico.mjs')
  assert.equal(SUAVE, 0.28)
  // Un empujón de 120 px no se pinta de golpe: el primer fotograma llega al
  // 28 % del camino (33,6 px) y el resto se hace en los siguientes.
  const foto = 1000 / 60
  const primero = acercar(0, 120, paso(foto))
  assert.ok(Math.abs(primero - 33.6) < 0.01, `primer fotograma: ${primero}`)
  // Y se acerca sin pasarse nunca del objetivo, hasta llegar y quedarse.
  let visto = 0
  let pasos = 0
  while (visto !== 120 && pasos < 240) {
    visto = acercar(visto, 120, paso(foto))
    if (Math.abs(120 - visto) < 0.5) visto = 120
    assert.ok(visto <= 120, `se pasa del objetivo: ${visto}`)
    pasos += 1
  }
  assert.equal(visto, 120, 'no llega al objetivo')
  // Se asienta en unos quince fotogramas (250 ms a 60 por segundo), no con
  // 3,57 trozos de golpe y una cola detrás de la rueda.
  assert.ok(pasos >= 10 && pasos <= 25, `fotogramas hasta llegar: ${pasos}`)
})

test('el paso va con el tiempo del fotograma, no con los fps', async () => {
  const { paso, acercar } = await import('../src/mundos/elastico.mjs')
  const foto = 1000 / 60
  // Dos fotogramas de 8,3 ms avanzan lo mismo que uno de 16,7: a 30 o a 144
  // por segundo el estiramiento se ve igual de suave.
  const doble = acercar(acercar(0, 120, paso(foto / 2)), 120, paso(foto / 2))
  const uno = acercar(0, 120, paso(foto))
  assert.ok(Math.abs(doble - uno) < 0.001, `doble ${doble} / uno ${uno}`)
})

test('la rueda no deja cola: cien empujones en un fotograma van a la vez', async () => {
  const { atarElastico, estirar } = await import('../src/mundos/elastico.mjs')
  const { caja, shell, oyentes } = paredEscalonada()
  const soltar = atarElastico(caja)
  const escala = () => Number(/scale\(1\.0000, ([\d.]+)\)/.exec(shell.style.transform)?.[1])
  for (let i = 0; i < 100; i += 1) oyentes.wheel({ deltaX: 0, deltaY: 1 })
  const esperado = 1 + Math.abs(estirar(100)) / 1000
  assert.ok(
    Math.abs(escala() - esperado) < 0.001,
    `la rueda no se queda atrás: ${escala()} != ${esperado}`,
  )
  soltar()
})

test('en la tele se pinta fotograma a fotograma hacia el objetivo', async () => {
  const { atarElastico, estirar } = await import('../src/mundos/elastico.mjs')
  const { caja, shell, oyentes } = paredEscalonada()
  // Sin navegador no hay fotogramas: se ponen a mano para ver el paso a paso.
  const pendientes = []
  const marco = globalThis.requestAnimationFrame
  const reloj = performance.now
  let ahora = 0
  globalThis.requestAnimationFrame = (fn) => {
    pendientes.push(fn)
    return pendientes.length
  }
  performance.now = () => ahora
  try {
    const soltar = atarElastico(caja)
    const escala = () => {
      const m = /scale\(([\d.]+), ([\d.]+)\)/.exec(shell.style.transform)
      return m ? Number(m[2]) : 0
    }
    const meta = 1 + Math.abs(estirar(120)) / 1000
    oyentes.wheel({ deltaX: 0, deltaY: 120 })
    assert.equal(pendientes.length, 1, 'el empujón pide un fotograma')
    // Un solo fotograma no llega: pinta el 28 % del camino y pide el resto.
    ahora = 16.7
    pendientes.shift()()
    const primero = escala()
    assert.ok(primero > 1 && primero < meta, `primer fotograma: ${primero}`)
    assert.equal(pendientes.length, 1, 'pide el siguiente fotograma')
    // Y en unos quince fotogramas llega al objetivo y deja de pedir.
    for (let i = 0; i < 30 && pendientes.length; i += 1) {
      ahora += 16.7
      pendientes.shift()()
    }
    assert.ok(Math.abs(escala() - meta) < 0.0001, `no llega: ${escala()} != ${meta}`)
    assert.equal(pendientes.length, 0, 'al llegar no pide más fotogramas')
    soltar()
  } finally {
    globalThis.requestAnimationFrame = marco
    performance.now = reloj
  }
})
