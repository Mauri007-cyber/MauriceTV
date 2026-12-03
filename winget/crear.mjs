// Genera la carpeta del manifiesto de winget de una release, a partir del tag.
// No publica nada: escribe los tres YAML y te dice los comandos para copiarlos a
// tu fork de winget-pkgs.
//
//   node winget/crear.mjs 1.1.13              baja el setup de la release y saca el sha256
//   node winget/crear.mjs 1.1.13 --sha <sha>  si ya lo tienes, sin bajar 24 MB
//   node winget/crear.mjs 1.1.13 --forzar     pisa la carpeta si ya existe
//
// Sale en winget/manifests/m/MauriceTV/MauriceTV/<version>/
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = 'Mauri007-cyber/MauriceTV'
const ID = 'MauriceTV.MauriceTV'
const PRODUCT_CODE = '{7C1E4B36-2A5D-4C8E-9F31-6D0A2B5E7C11}_is1'
const ESQUEMA = '1.10.0'
const raiz = join(dirname(fileURLToPath(import.meta.url)), '..')

function fallar(mensaje) {
  console.error(`error: ${mensaje}`)
  process.exit(1)
}

const argumentos = process.argv.slice(2)
const version = (argumentos[0] ?? '').replace(/^v/i, '')
if (!/^\d+\.\d+\.\d+$/.test(version)) {
  fallar('pasame la version, por ejemplo: node winget/crear.mjs 1.1.13')
}
const indiceSha = argumentos.indexOf('--sha')
let sha = indiceSha >= 0 ? String(argumentos[indiceSha + 1] ?? '').toUpperCase() : ''
if (sha && !/^[0-9A-F]{64}$/.test(sha)) fallar('el --sha no tiene 64 caracteres hexadecimales')
const forzar = argumentos.includes('--forzar')

const url = `https://github.com/${REPO}/releases/download/v${version}/MauriceTV-${version}-setup.exe`
if (!sha) {
  console.log(`bajando ${url}`)
  const respuesta = await fetch(url)
  if (!respuesta.ok) {
    fallar(`no pude bajar el instalador (${respuesta.status}): ¿existe la release v${version} y el asset MauriceTV-${version}-setup.exe?`)
  }
  const datos = Buffer.from(await respuesta.arrayBuffer())
  if (datos.length < 10 * 1024 * 1024) fallar(`el instalador pesa ${datos.length} B: no parece el setup de verdad`)
  sha = createHash('sha256').update(datos).digest('hex').toUpperCase()
  console.log(`sha256: ${sha} (${datos.length} B)`)
}

const fecha = new Date().toISOString().slice(0, 10)
const carpeta = join(raiz, 'winget', 'manifests', 'm', 'MauriceTV', 'MauriceTV', version)
if (existsSync(carpeta) && !forzar) {
  fallar(`${relative(raiz, carpeta)} ya existe; si quieres rehacerla, con --forzar`)
}

const versionYaml = `# yaml-language-server: $schema=https://aka.ms/winget-manifest.version.${ESQUEMA}.schema.json

PackageIdentifier: ${ID}
PackageVersion: ${version}
DefaultLocale: es-ES
ManifestType: version
ManifestVersion: ${ESQUEMA}
`

const installerYaml = `# yaml-language-server: $schema=https://aka.ms/winget-manifest.installer.${ESQUEMA}.schema.json

PackageIdentifier: ${ID}
PackageVersion: ${version}
InstallerLocale: es-ES
Platform:
- Windows.Desktop
MinimumOSVersion: 10.0.0.0
InstallerType: inno
Scope: user
InstallModes:
- interactive
- silent
- silentWithProgress
UpgradeBehavior: install
ProductCode: '${PRODUCT_CODE}'
ReleaseDate: ${fecha}
Installers:
- Architecture: x64
  InstallerUrl: ${url}
  InstallerSha256: ${sha}
  AppsAndFeaturesEntries:
  - DisplayName: MauriceTV
    Publisher: MauriceTV
    DisplayVersion: ${version}
    ProductCode: '${PRODUCT_CODE}'
    InstallerType: inno
ManifestType: installer
ManifestVersion: ${ESQUEMA}
`

const localeYaml = `# yaml-language-server: $schema=https://aka.ms/winget-manifest.defaultLocale.${ESQUEMA}.schema.json

PackageIdentifier: ${ID}
PackageVersion: ${version}
PackageLocale: es-ES
Publisher: MauriceTV
PublisherUrl: https://github.com/${REPO}
PublisherSupportUrl: https://github.com/${REPO}/issues
PackageName: MauriceTV
PackageUrl: https://github.com/${REPO}
License: Propietaria (todos los derechos reservados)
LicenseUrl: https://github.com/${REPO}/blob/main/LICENSE
Copyright: Copyright (c) 2026 Mauri (Mauri007-cyber)
ShortDescription: Panel de television controlado desde el movil con un QR
Description: |-
  MauriceTV abre el navegador en modo kiosco en la pantalla de la tele y deja
  controlarlo desde el movil: el panel muestra un QR, el movil lo escanea y
  aparece un mando con touchpad, cruceta, teclado y apps (Netflix, YouTube,
  Prime Video, Disney+, Max, Spotify, Twitch y Apple TV) que se abren dentro
  del panel. Las ordenes van por PeerJS (WebRTC), sin cuentas ni servidor
  propio. Se instala sin administrador, en el perfil del usuario.
Tags:
- television
- remote-control
- kiosk
- qr
- media-center
- spanish
ReleaseNotesUrl: https://github.com/${REPO}/releases/tag/v${version}
ManifestType: defaultLocale
ManifestVersion: ${ESQUEMA}
`

mkdirSync(carpeta, { recursive: true })
writeFileSync(join(carpeta, `${ID}.yaml`), versionYaml, 'utf8')
writeFileSync(join(carpeta, `${ID}.installer.yaml`), installerYaml, 'utf8')
writeFileSync(join(carpeta, `${ID}.locale.es-ES.yaml`), localeYaml, 'utf8')

const destino = `manifests/m/MauriceTV/MauriceTV/${version}`
console.log(`\nhecho: ${relative(raiz, carpeta)} (${ID} ${version})`)
console.log(`
Para el PR (una version por PR), desde tu fork de winget-pkgs:

  git checkout -b ${ID}-${version}
  mkdir -p ${destino}
  cp ${relative(raiz, carpeta)}/* ${destino}/
  git add ${destino}
  git commit -m "Add MauriceTV ${version}"
  git push -u origin ${ID}-${version}

Y abre el PR contra microsoft/winget-pkgs:master. En Windows puedes validarlo
antes con: winget validate --manifest ${destino.replace(/\//g, '\\')}`)
