# Hoja de ruta de MauriceTV

Estado: **1.1.12**. Los seis fixes de la revision, el Paso 6 y los avisos de
licencia estan cerrados; el Paso 4 esta preparado y espera el PR. Lo que queda de
los diez follow-ups es el orden de abajo.

## Lo que ya quedo cerrado en 1.1.7
- El QR no se esconde en teles pequenas y se ve desde el primer segundo (encima
  del intro), con hueco de verdad bajo la parrilla (`.stage`, no el `.wrap` que
  no existia).
- El kiosco avisa de una segunda instancia en vez de caerse con `EADDRINUSE`.
- La actualizacion cierra el kiosco **antes** de instalar (un `.cmd` espera y
  lanza el setup en silencio) y, si no puede lanzarlo, lo dice en el log.
- `/version` se guarda 6 h (la API sin token da 60/h) y, cuando no puede mirar,
  lo dice (`sinMirar`) en vez de fingir que esta al dia.
- `public/giro.html` del mando queda igual que el del repositorio.

## Lo que se cerro despues (1.1.8 - 1.1.12)
- 1.1.8: el QR se ve en teles pequenas y desde el primer segundo, el portable solo
  avisa con el enlace y Ajustes tiene "Buscar ahora".
- 1.1.9: funciones puras en `kiosk/lib.mjs` con `node --test` y CI; el `.cmd` de la
  actualizacion lleva la ruta en `%1`, se borra solo y antes de instalar se cierra
  el navegador (no queda una ventana con el panel muerto).
- 1.1.10: las rutas del kiosco que actuan solo se sirven a este PC (`Origin`
  127.0.0.1), solo POST y cuerpo acotado a 1 KB. Paso 6 cerrado.
- 1.1.11: `AVISOS.txt` y `LICENSE.txt` dentro de la instalacion, con los textos
  completos de las licencias (MIT, ISC, BSD, Apache) y la de MauriceTV: es lo que
  piden esas licencias al distribuir el binario.
- 1.1.12: `AVISOS.txt` solo lista lo que de verdad va en el bundle (sale del
  sourcemap del build), asi que fuera `yargs` y la CLI de qrcode: 10 apartados en
  vez de 39.

## Paso 1 - Cerrar la actualizacion (probar en el PC)
- Instalar la ultima (1.1.12) en el PC, abrir MauriceTV y esperar 20 s: si hay
  otra, debe bajarla, cerrarse, instalarse y volver a abrir sola; Ajustes tiene
  que decir "Version 1.1.12 - al dia".
- Si no lo hace: mirar `%TEMP%\MauriceTV-actualizar.cmd`, si existe
  `%TEMP%\MauriceTV-setup.exe`, y el log del kiosco.
- Decidir el portable: hoy, si ve una version nueva, instala la de instalador
  (deja de ser portable). Mejor: en portable, solo avisar con el enlace.
- Anadir "Buscar ahora" en Ajustes (fuerza la consulta con `fuerza`).
Cubre: follow-ups 1 y 7.

## Paso 2 - El giro en un movil de verdad
- Abrir https://salon-mando.vercel.app/giro.html, pulsar "Pedir permiso y
  escuchar" y apuntar los numeros o el aviso.
- Si no llega orientacion: quedarse con `devicemotion` (velocidad de giro).
- Si llega a saltos: media movil y recalibrar `TILT` y la ganancia de
  `devicemotion`.
- Enlazar "Probar el giro" desde el mando (pantalla vacia) y desde Ajustes.
Cubre: follow-ups 2 y 8.

## Paso 3 - QR y aspecto (con Claude)
- Revisar 1366x768, 1080p y 4K: el QR no tapa tarjetas, se ve al encender y se
  lee desde el sofa (si 104 px es poco, 120-132).
- Revision visual general del panel y del mando (tipografia, foco, contraste).
Cubre: follow-up 3.

## Paso 4 - Reparto (winget) - preparado, falta tu PR
- Hecho: manifiestos en `winget/manifests/m/MauriceTV/MauriceTV/` para la 1.1.10,
  la 1.1.11 y la 1.1.12 (`MauriceTV.MauriceTV`, `inno`, `Scope: user`, el
  ProductCode de Inno y el sha256 de cada setup), con los pasos del PR en
  `winget/README.md`. Los YAML estan validados; `winget validate` y el bot de
  verdad necesitan Windows y el PR.
- Tuyo: fork + rama + PR a `microsoft/winget-pkgs` (una version por PR) y firmar
  el CLA. Recomendada la 1.1.12, que es la que lleva los avisos corregidos.
- Ojo: en silencio el instalador abre MauriceTV al terminar (a proposito, para que
  la tele vuelva tras actualizar). Si al validador le chirria, la reapertura se
  condiciona a un parametro `/REABRIR` que solo pase el actualizador; hay que
  probarlo en Windows.
Cubre: follow-up 4.

## Paso 5 - Pantalla desde el mando
- El panel manda la lista por el canal (mensaje `screens`) y el mando ensena un
  boton por monitor; el selector se ve siempre, aunque haya una sola pantalla.
Cubre: follow-up 5.

## Paso 6 - Robustez y pruebas (cerrado en 1.1.10)
- Hecho: solo este PC puede tocar las rutas que actuan. `Origin` tiene que ser
  127.0.0.1 o localhost, solo POST en `/actualizar` y `/pantalla`, y cuerpo
  limitado a 1 KB (413). Probado en vivo: web ajena 403, GET 405, POST de 2 KB 413.
- Hecho: `node --test` con las funciones puras en `kiosk/lib.mjs`, canarios del
  kiosco y pruebas del panel, todo en CI en cada push (`.github/workflows/ci.yml`).
- Queda solo lo visual: el orden de foco de los botones de Ajustes con la
  cruceta. El orden del DOM ya es el de la pantalla (diagnostico -> Ver en ->
  Actualizar -> Buscar ahora); las flechas dentro de Ajustes se miran en el Paso 3.
Cubre: follow-ups 6, 9 y 10.
