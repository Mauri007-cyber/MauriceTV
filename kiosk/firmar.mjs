#!/usr/bin/env node
// Firma el setup de la release: escribe SHA256SUMS y SHA256SUMS.sig en out/.
// La clave privada (Ed25519, PEM) se pasa como primer argumento y no se guarda
// en el repo: en Actions llega del secreto UPDATES_KEY.
//
//   node kiosk/firmar.mjs clave.pem out
import { createHash, sign } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [clavePath, outDir = 'out'] = process.argv.slice(2)
if (!clavePath) {
  console.error('pasame la clave privada: node kiosk/firmar.mjs clave.pem out')
  process.exit(1)
}
const privada = readFileSync(clavePath)
const setups = readdirSync(outDir).filter((nombre) => /setup\.exe$/.test(nombre))
if (!setups.length) {
  console.error(`no hay setup.exe en ${outDir}`)
  process.exit(1)
}
const lineas = setups.map(
  (nombre) =>
    `${createHash('sha256').update(readFileSync(join(outDir, nombre))).digest('hex')}  ${nombre}`,
)
const sumas = Buffer.from(lineas.join('\n') + '\n')
writeFileSync(join(outDir, 'SHA256SUMS'), sumas)
writeFileSync(join(outDir, 'SHA256SUMS.sig'), sign(null, sumas, privada))
console.log(`firmado: ${lineas.length} setup(s) -> SHA256SUMS y SHA256SUMS.sig`)
