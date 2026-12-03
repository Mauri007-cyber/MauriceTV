# Manifiesto de winget para MauriceTV

Copia lista para [winget-pkgs](https://github.com/microsoft/winget-pkgs). Cuando se
mergee: `winget install MauriceTV.MauriceTV` y `winget upgrade MauriceTV.MauriceTV`.

Winget acepta **una versión por PR**: usa la carpeta de la versión que quieras
publicar, o genera la de la última con `node winget/crear.mjs <version>`, que
imprime también los comandos del PR.

| Dato | Valor |
| --- | --- |
| `PackageIdentifier` | `MauriceTV.MauriceTV` |
| `InstallerType` | `inno` (el `.exe` es Inno Setup) |
| `Scope` | `user` (se instala en el perfil, sin administrador) |
| `ProductCode` | `{7C1E4B36-2A5D-4C8E-9F31-6D0A2B5E7C11}_is1` (AppId de Inno + `_is1`) |

## La primera versión: un PR a mano (una vez)

La acción de la release solo **actualiza** un paquete que ya exista en
winget-pkgs: si `MauriceTV.MauriceTV` no está, el job se salta con un aviso. La
primera versión hay que mandarla a mano:

1. **Fork** de `microsoft/winget-pkgs` desde el botón Fork →
   `github.com/Mauri007-cyber/winget-pkgs`. Ese fork es el que usa la acción
   después (su dueño por defecto es el dueño del repo, `Mauri007-cyber`).
2. Clonar el fork, crear la rama y copiar los ficheros:

   ```bash
   git clone https://github.com/Mauri007-cyber/winget-pkgs.git
   cd winget-pkgs
   git checkout -b MauriceTV-<version>
   mkdir -p manifests/m/MauriceTV/MauriceTV/<version>
   cp <ruta-a-MauriceTV>/winget/manifests/m/MauriceTV/MauriceTV/<version>/* \
      manifests/m/MauriceTV/MauriceTV/<version>/
   git add manifests/m/MauriceTV
   git commit -m "Add MauriceTV <version>"
   git push -u origin MauriceTV-<version>
   ```

3. **Abrir el PR** desde tu rama contra `microsoft/winget-pkgs:master` y rellenar
   la plantilla que sale sola. La primera vez hay que firmar el **CLA** de
   Microsoft: es un clic dentro del propio PR.
4. El bot **wingetbot** valida el manifiesto: descarga el instalador, compara el
   sha256, lo instala y desinstala en una máquina limpia y mira que el nombre y
   la versión del registro (Apps y características) coincidan. Tarda de minutos a
   alguna hora; si algo falla, se comenta `/validate` en el PR para repetir.
5. Un moderador lo revisa (días, no minutos). Al mergear ya está.

## De ahí en adelante, solo

Cada tag `vX.Y.Z` publica la release y el job `winget` de
`.github/workflows/release.yml` abre el PR solo:

- Necesita el secreto **`WINGET_TOKEN`** en el repo (Settings → Secrets and
  variables → Actions → New repository secret): un token **clásico** de GitHub
  con los permisos `public_repo` y `workflow`. Los fine-grained no valen para
  abrir PRs en winget-pkgs.
- Usa el asset `MauriceTV-X.Y.Z-setup.exe` de la release
  (`installers-regex: '\.setup\.exe$'`), rellena el manifiesto y abre el PR; la
  URL del PR sale en el log del job.
- La comprobación de winget-pkgs va con el token: sin él la API da 60/h y
  puede responder 403 y saltarse el PR sin motivo, así que solo se salta si
  falta el secreto o si el paquete responde 404 (todavía no existe).
- Cualquier otra respuesta de la API (401/403/5xx) pone el job en rojo con el
  código, para que no se pierda un PR en silencio.
- El fork tiene que ser del dueño del repo (`Mauri007-cyber`), que es el
  `fork-user` por defecto. Si algún día el token es de otra cuenta, pásala en
  `fork-user`.

Los manifiestos de este repo siguen sirviendo para probar en local o para
mandar una versión a mano si el token caduca:

```bash
node winget/crear.mjs <version>              # baja el setup y calcula el sha256
node winget/crear.mjs <version> --sha <sha>  # si ya lo tienes, sin bajar 24 MB
node winget/crear.mjs <version> --forzar     # rehacer una carpeta que ya existe
```

No publica nada: escribe los tres YAML y te imprime los comandos del PR. Si la
release no existe, lo dice y no toca nada.

En Windows se puede validar antes de subir:
`winget validate --manifest .\winget\manifests\m\MauriceTV\MauriceTV\<version>`
y probar con `winget install --manifest ...`.

## Dos cosas a tener en cuenta

- **La app se abre al instalar en silencio.** El instalador, cuando va en
  silencio, abre MauriceTV al terminar: es lo que hace que la tele vuelva sola
  tras una actualización. En un `winget install` eso significa que la app se abre;
  si la validación se queja, la reapertura se puede condicionar a un parámetro
  `/REABRIR` que solo pase el actualizador (hay que probarlo en Windows).
- **El nombre no es gratis cambiarlo.** `MauriceTV.MauriceTV` casa con el
  `AppPublisher=MauriceTV` del instalador, y es el identificador del paquete: si
  algún día quieres otro (por ejemplo `Mauri007Cyber.MauriceTV`), mejor decidirlo
  antes de mandar el PR.
