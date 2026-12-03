// Avisos de licencias de terceros que viajan dentro del instalador.
//
// Uso, desde la raiz del repo y con el panel compilado con sourcemaps:
//   npx vite build --sourcemap --outDir .avisos
//   node kiosk/avisos.mjs stage/AVISOS.txt .avisos [ruta al LICENSE de Node]
//
// La lista sale de los `sources` del sourcemap: son exactamente los modulos que
// Vite metio en el bundle. Antes salia de `npm ls --prod`, que arrastraba las
// dependencias de la CLI de qrcode (yargs y compania) que no van dentro.
// Si no hay sourcemaps, falla en vez de inventarse la lista.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const raiz = process.cwd()
const salida = resolve(process.argv[2] ?? 'stage/AVISOS.txt')
const dirMapas = resolve(process.argv[3] ?? 'dist')
const rutaNode = process.argv[4] ?? dirname(process.execPath)

function leerLicencia(ruta) {
  if (!ruta || !existsSync(ruta)) return null
  // Vale una carpeta (donde busco LICENSE*) o ruta directa a un fichero.
  if (statSync(ruta).isFile()) return readFileSync(ruta, 'utf8').trim()
  const fichero = readdirSync(ruta).find((nombre) => /^(licen[cs]e|copying)([-.][^/]*)?$/i.test(nombre))
  if (!fichero) return null
  return readFileSync(join(ruta, fichero), 'utf8').trim()
}

function datosPaquete(dir) {
  try {
    const datos = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
    return { nombre: datos.name, version: datos.version, licencia: datos.license ?? '' }
  } catch {
    return null
  }
}

// Paquete al que pertenece un modulo, mirando su ruta: node_modules/<pkg>/...
function paqueteDeModulo(rutaModulo) {
  const normal = String(rutaModulo).split('\\').join('/')
  const marca = 'node_modules/'
  const corte = normal.lastIndexOf(marca)
  if (corte < 0) return null
  const partes = normal.slice(corte + marca.length).split('/')
  if (!partes[0]) return null
  return partes[0].startsWith('@') ? `${partes[0]}/${partes[1]}` : partes[0]
}

function ficherosMapa(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { recursive: true })
    .map((entrada) => join(dir, String(entrada)))
    .filter((ruta) => statSync(ruta).isFile() && ruta.endsWith('.js.map'))
    .sort()
}

const mapas = ficherosMapa(dirMapas)
if (!mapas.length) {
  console.error(`no hay sourcemaps en ${dirMapas}: compila antes con "npx vite build --sourcemap --outDir ${dirMapas}"`)
  process.exit(1)
}

const dentro = new Set()
for (const fichero of mapas) {
  let mapa
  try {
    mapa = JSON.parse(readFileSync(fichero, 'utf8'))
  } catch (error) {
    console.error(`no pude leer ${fichero}:`, String(error))
    process.exit(1)
  }
  for (const fuente of mapa.sources ?? []) {
    const nombre = paqueteDeModulo(fuente)
    if (nombre) dentro.add(nombre)
  }
}

if (!dentro.size) {
  console.error('el bundle no trae nada de node_modules: ¿compilaste el panel?')
  process.exit(1)
}

const partes = []
const sinLicencia = []
for (const nombre of [...dentro].sort()) {
  const dir = join(raiz, 'node_modules', nombre)
  const datos = datosPaquete(dir)
  if (!datos) {
    sinLicencia.push(`${nombre} (no encuentro node_modules/${nombre})`)
    continue
  }
  const texto = leerLicencia(dir)
  if (!texto) {
    sinLicencia.push(`${datos.nombre}@${datos.version}`)
    continue
  }
  partes.push(`--- ${datos.nombre}@${datos.version} (${datos.licencia || 'ver texto'}) ---\n\n${texto}`)
}

// Node va dentro del instalador y su LICENSE esta al lado del node.exe que compila.
const textoNode = leerLicencia(rutaNode)
if (!textoNode) {
  console.error('no encontre el LICENSE de Node en', rutaNode)
  process.exit(1)
}
partes.unshift(`--- node@${process.version} (MIT) ---\n\n${textoNode}`)

if (sinLicencia.length) {
  console.error('faltan licencias de:', sinLicencia.join(', '))
  process.exit(1)
}

const cabecera = `MauriceTV - avisos de licencias de terceros

MauriceTV incluye estas librerias; cada una mantiene su licencia, que va aqui
abajo completo. El codigo propio de MauriceTV no es libre: ver LICENSE, en esta
misma carpeta. La lista resumida, con que hace cada libreria, esta en TERCEROS.md
del repositorio.

Los logos de las apps son marcas de sus duenos y aqui solo identifican cada
servicio. YouTube, Twitch y Spotify se usan con sus APIs y sus terminos.

Generado el ${new Date().toISOString().slice(0, 10)}.
`

writeFileSync(salida, `${cabecera}\n${partes.join('\n\n')}\n`, 'utf8')
console.log(`avisos: ${salida} (${partes.length} librerias, de ${mapas.length} sourcemaps)`)
