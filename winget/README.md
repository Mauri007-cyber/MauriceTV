# Manifiesto de winget para MauriceTV

Copia lista para [winget-pkgs](https://github.com/microsoft/winget-pkgs). Cuando se
mergee: `winget install MauriceTV.MauriceTV` y `winget upgrade MauriceTV.MauriceTV`.

Hay dos versiones preparadas, porque winget solo acepta **una versión por PR**:

| Versión | Carpeta | Sha256 del setup | Nota |
| --- | --- | --- | --- |
| 1.1.10 | `manifests/m/MauriceTV/MauriceTV/1.1.10/` | `6F23889EF61DD0E50E3E25685789F87437FE4AC9A8332143EFD12568412E75F2` | la que pediste |
| 1.1.11 | `manifests/m/MauriceTV/MauriceTV/1.1.11/` | `94C150B63287C459BB05305E0FCDADC8FC5354C3A114717E9C06641989C935D8` | lleva `AVISOS.txt` con las licencias |

Elige una y sigue los pasos con su carpeta. La 1.1.12 (avisos corregidos) sale de
copiar la carpeta y cambiar tres valores; o directamente con `wingetcreate`.

| Dato | Valor |
| --- | --- |
| `PackageIdentifier` | `MauriceTV.MauriceTV` |
| `InstallerType` | `inno` (el `.exe` es Inno Setup) |
| `Scope` | `user` (se instala en el perfil, sin administrador) |
| `ProductCode` | `{7C1E4B36-2A5D-4C8E-9F31-6D0A2B5E7C11}_is1` (AppId de Inno + `_is1`) |

## Pasos del PR (tu cuenta, una vez)

1. **Fork** de `microsoft/winget-pkgs` desde el botón Fork →
   `github.com/<tu-usuario>/winget-pkgs`.
2. Clonar tu fork, crear la rama y copiar los ficheros:

   ```bash
   git clone https://github.com/<tu-usuario>/winget-pkgs.git
   cd winget-pkgs
   git checkout -b MauriceTV-1.1.11
   mkdir -p manifests/m/MauriceTV/MauriceTV/1.1.11
   cp <ruta-a-MauriceTV>/winget/manifests/m/MauriceTV/MauriceTV/1.1.11/* \
      manifests/m/MauriceTV/MauriceTV/1.1.11/
   git add manifests/m/MauriceTV
   git commit -m "Add MauriceTV 1.1.11"
   git push -u origin MauriceTV-1.1.11
   ```

3. **Abrir el PR** desde tu rama contra `microsoft/winget-pkgs:master` y rellenar
   la plantilla que sale sola. La primera vez hay que firmar el **CLA** de
   Microsoft: es un clic dentro del propio PR.
4. El bot **wingetbot** valida el manifiesto: descarga el instalador, compara el
   sha256, lo instala y desinstala en una máquina limpia y mira que el nombre y la
   versión del registro (Apps y características) coincidan. Tarda de minutos a
   alguna hora; si algo falla, se comenta `/validate` en el PR para repetir.
5. Un moderador lo revisa (días, no minutos). Al mergear ya está.

## Para la siguiente versión

- Cambiar `PackageVersion` en los tres ficheros y, en el `.installer.yaml`,
  `InstallerUrl` y `InstallerSha256` (el sha del `MauriceTV-X.Y.Z-setup.exe`).
- En Windows se puede validar antes de subir:
  `winget validate --manifest .\winget\manifests\m\MauriceTV\MauriceTV\1.1.11`
  y probar con `winget install --manifest ...`.
- O dejar que lo haga solo `wingetcreate update MauriceTV.MauriceTV -u <url> -v X.Y.Z --submit`.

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
