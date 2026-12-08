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
  // %~1 quita comillas y "%~1" las pone: en un perfil con espacios en TEMP
  // (C:\Users\Jose Perez) el start sin comillas partia la ruta y no abria.
  assert.match(servidor, /start "" \/wait "%~1" \/VERYSILENT/)
  assert.match(servidor, /del "%~f0"/)
})

test('portable: el kiosco mira instalado.txt y no se instala solo', () => {
  assert.match(servidor, /instalado\.txt/)
  // La version sale del INI del instalador o de version.txt: antes solo se
  // miraba version.txt y Ajustes podia decir 1.1.3 para siempre.
  assert.match(servidor, /versionInstalada\(leerTexto\(join\(here, 'instalado\.txt'\)\), ''\)/)
  assert.match(servidor, /ORIGEN_VERSION/)
  // Y se vuelve a mirar cada 6 h: la tele se queda encendida dias.
  assert.match(servidor, /setInterval\(\(\) => void buscarActualizacion\(\), CACHE_MS\)/)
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

test('si el instalador no arranca, el kiosco no se cierra y el fallo se ve', () => {
  // Antes salia igual y la tele se quedaba sin navegador y sin decir por que.
  assert.match(servidor, /function lanzarInstalador\(lanzador, destino\)/)
  assert.match(servidor, /if \(fallo\) \{/)
  assert.match(
    servidor,
    /estado\.actualizacion = \{ paso: 'lanzar', mensaje: fallo, version, cuando: Date\.now\(\) \}/,
  )
  assert.match(servidor, /falloActualizar: estado\.actualizacion/)
  // El navegador se cierra y el kiosco sale solo despues de lanzarlo bien.
  const lanzar = servidor.indexOf('estado.actualizacion = {')
  const matar = servidor.indexOf('navegador?.kill()')
  assert.ok(lanzar > 0 && matar > lanzar, 'el navegador se cierra antes de saber si el instalador arranco')
  // Y sin tapar el resolve de node:path, o el .cmd se lanza sin rutas.
  assert.match(servidor, /new Promise\(\(terminar\) =>/)
})

test('la app cerrada por fuera y «atras» dentro de la web', () => {
  // Cerrar la pestana (Ctrl+W) dejaba al panel creyendo que seguia abierta, y
  // el unico «atras» del mando cerraba la web en vez de volver una pagina.
  assert.match(servidor, /message.t === 'back'/)
  assert.match(servidor, /history.back\(\)/)
  assert.match(servidor, /Target.targetDestroyed/)
  assert.match(servidor, /Target.setDiscoverTargets/)
})

test('el WebSocket /agent exige Host, Origin y la cookie de sesion', () => {
  // Cualquier web abierta en el navegador de la tele podia abrir /agent y
  // mandar teclas, texto y clics a la pagina abierta.
  assert.match(servidor, /mandoPermitido\(req\)/)
  assert.match(servidor, /function mandoPermitido\(req\)/)
  assert.match(servidor, /permitirMando\(/)
  assert.match(servidor, /randomBytes\(24\)/)
  assert.match(servidor, /set-cookie/)
  assert.match(servidor, /403 Forbidden/)
})

test('si el antivirus retiene el .cmd, se reintenta el instalador una vez', () => {
  // Defender puede bloquear el .cmd recien escrito: un solo fallo dejaba la
  // tele sin actualizar aunque el segundo intento si habria arrancado.
  assert.match(servidor, /async function lanzarConReintento\(lanzador, destino\)/)
  assert.match(servidor, /const primero = await lanzarInstalador\(lanzador, destino\)/)
  assert.match(servidor, /const segundo = await lanzarInstalador\(lanzador, destino\)/)
  assert.match(servidor, /dos intentos/)
  // Se rehace el .cmd antes del segundo intento (el antivirus pudo borrarlo).
  const reintento = servidor.indexOf('async function lanzarConReintento')
  const rehacer = servidor.indexOf('escribirLanzador(lanzador)', reintento)
  const segundo = servidor.indexOf('const segundo = await lanzarInstalador')
  assert.ok(rehacer > 0 && rehacer < segundo, 'el segundo intento usa un .cmd que pudo borrar el antivirus')
})

test('el .cmd reintenta el setup si start falla (antivirus)', () => {
  // Si Defender bloquea el setup al ejecutarlo, el primer start no arranca:
  // el .cmd lo prueba otra vez antes de rendirse.
  const lanzador = servidor.slice(servidor.indexOf('function escribirLanzador'))
  assert.match(lanzador, /if errorlevel 1 \(/)
  assert.match(lanzador, /ping -n 6 127\.0\.0\.1 >nul/)
  const veces = lanzador.match(/start "" \/wait "%~1" \/VERYSILENT/g) ?? []
  assert.ok(veces.length >= 2, 'el .cmd solo lanza el setup una vez')
})

test('el panel lleva CSP y el volumen deja un OSD en la web', () => {
  assert.match(servidor, /const CSP = \[/)
  assert.match(servidor, /cabeceras\['content-security-policy'\] = CSP/)
  assert.match(servidor, /VOLUME_SCRIPT/)
  assert.match(servidor, /__mtvVolumen/)
})

test('la actualizacion se verifica antes de escribir y lanzar', () => {
  // Sin SHA256SUMS y SHA256SUMS.sig validos no se escribe ni se abre nada.
  assert.match(servidor, /const CLAVE_PUBLICA = /)
  assert.match(servidor, /firmaVale\(sumas, firma, CLAVE_PUBLICA\)/)
  assert.match(servidor, /hashEnSumas\(sumas, nombre\)/)
  assert.match(servidor, /sha256Hex\(datos\)/)
  assert.match(servidor, /la release no trae firma/)
  // La firma y el sha256 se comprueban ANTES de escribir el setup.
  const firma = servidor.indexOf('if (!firmaVale(sumas, firma, CLAVE_PUBLICA))')
  const escribir = servidor.indexOf('writeFileSync(destino, datos)')
  assert.ok(firma > 0 && escribir > firma, 'se escribe sin comprobar la firma')
})

test('si no se puede escribir el setup o el .cmd, el kiosco sigue vivo', () => {
  // Si el antivirus tiene el archivo cogido, writeFileSync lanzaba y se
  // llevaba por delante el kiosco entero.
  const setup = servidor.indexOf('writeFileSync(destino, datos)')
  const antesSetup = servidor.lastIndexOf('try {', setup)
  assert.ok(setup > 0 && antesSetup > 0, 'escribir el setup va dentro de try')
  assert.match(servidor.slice(antesSetup, setup + 200), /catch \(error\) \{/)
  assert.match(servidor, /no pude escribir el setup:/)
  const cmd = servidor.indexOf('escribirLanzador(lanzador)', servidor.indexOf('async function instalar'))
  const antesCmd = servidor.lastIndexOf('try {', cmd)
  assert.ok(cmd > 0 && antesCmd > 0, 'escribir el .cmd va dentro de try')
  assert.match(servidor, /no pude escribir el \.cmd:/)
})

test('cambiar de app navega la misma pestaña y no deja Netflix detrás', () => {
  // Antes cada app abría una pestaña nueva y Netflix seguía sonando por
  // detrás al cambiar a otra desde el mando.
  const abrir = servidor.slice(servidor.indexOf('async function openApp(url, app = \'\')'))
  assert.match(abrir, /Page.navigate/)
  const navegar = abrir.indexOf('Page.navigate')
  const crear = abrir.indexOf('Target.createTarget')
  assert.ok(navegar > 0 && crear > navegar, 'la app nueva abre otra pestaña en vez de reusar la que hay')
})

test('las flechas mueven entre títulos y el puntero no se sale de la página', () => {
  // Netflix no responde a las flechas: el agente mueve el foco entre títulos
  // y el OK abre el enfocado; las teclas de los reproductores no se tocan.
  assert.match(servidor, /const NAV_APPS = new Set/)
  assert.match(servidor, /window\.__mtvNav = \(dir\)/)
  assert.match(servidor, /window\.__mtvEnter = \(\)/)
  // Una sola vez por pestaña: el navegador reaplica lo registrado en cada
  // documento, así que repetirlo en cada cambio de app lo acumulaba.
  assert.match(servidor, /async function hookScripts\(targetId\)/)
  assert.match(servidor, /if \(enganchada !== targetId\)/)
  assert.match(servidor, /message\.v\.startsWith\('Arrow'\) && \(await navigate\(message\.v\)\)/)
  // El puntero de verdad no puede salir de la página: fuera de ella el clic
  // y la rueda no hacen nada (se trababa al scrollear al borde).
  assert.match(servidor, /function dentro\(\)/)
  assert.match(servidor, /Math\.max\(0, view\.w - 1\)/)
  assert.match(servidor, /return \[window\.innerWidth, window\.innerHeight\]/)
})

test('el autodiagnóstico dice en qué paso falló la actualización', () => {
  // Ajustes enseña bajar, SHA256, firma o lanzar (y guardar el setup).
  for (const paso of ['bajar', 'sha256', 'firma', 'lanzar', 'guardar']) {
    assert.match(servidor, new RegExp(`paso: '${paso}'`), `falta el paso ${paso}`)
  }
  // Una descarga que responde mal también se apunta, no se pierde.
  assert.match(servidor, /la descarga respondio/)
})
