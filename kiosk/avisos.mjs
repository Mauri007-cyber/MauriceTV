// Avisos de licencias de terceros que viajan dentro del instalador.
// Uso, desde la raiz del repo y con el panel ya instalado (npm install):
//   node kiosk/avisos.mjs stage/AVISOS.txt
// Coge el arbol de dependencias de produccion, el LICENSE de Node (el node.exe
// que se empaqueta) y el aviso de marcas. Si un paquete no trae su LICENSE,
// falla: mejor enterarse aqui que publicar el instalador sin sus avisos.
// El segundo argumento es opcional: ruta al LICENSE de Node (para probarlo a
// mano fuera de Windows, donde no esta al lado del node.exe).
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const salida = resolve(process.argv[2] ?? 'stage/AVISOS.txt')
const raiz = process.cwd()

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

let listado = ''
try {
  listado = execFileSync('npm', ['ls', '--prod', '--all', '--parseable'], {
    cwd: raiz,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    stdio: ['ignore', 'pipe', 'ignore'],
  })
} catch (error) {
  // npm ls sale con 1 si hay algo raro, pero su salida sigue sirviendo.
  listado = String(error.stdout ?? '')
}
const rutas = [
  ...new Set(
    listado
      .split(/\r?\n/)
      .map((linea) => linea.trim())
      .filter((linea) => linea && linea !== raiz && linea.includes('node_modules')),
  ),
].sort()

const partes = []
const sinLicencia = []
for (const dir of rutas) {
  const datos = datosPaquete(dir)
  if (!datos) continue
  const texto = leerLicencia(dir)
  if (!texto) {
    sinLicencia.push(`${datos.nombre}@${datos.version}`)
    continue
  }
  partes.push(`--- ${datos.nombre}@${datos.version} (${datos.licencia || 'ver texto'}) ---\n\n${texto}`)
}

// Node va dentro del instalador y su LICENSE esta al lado del node.exe que compila.
const rutaNode = process.argv[3] ?? dirname(process.execPath)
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
if (partes.length < 3) {
  console.error('no encontre el arbol de dependencias (¿falta npm install?)')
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
console.log(`avisos: ${salida} (${partes.length} librerias)`)
