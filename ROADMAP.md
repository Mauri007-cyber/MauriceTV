# Hoja de ruta de MauriceTV

Estado: **1.1.20**. Los seis fixes de la revision, el Paso 6, los avisos de
licencia, la firma de las actualizaciones, el volumen con OSD, las cabeceras CSP,
olvidar mandos y el diseno nuevo detras del interruptor estan cerrados; el Paso 4
tiene los manifiestos de la 1.1.20 y espera tu primer PR.
Lo que queda de los diez follow-ups y lo de la 1.1.21 es el orden de abajo.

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

## Lo que se cerro despues (1.1.8 - 1.1.20)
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
- 1.1.13: si el instalador no se puede lanzar, el kiosco sigue vivo y el fallo se
  ve en `/version` y Ajustes; el navegador se cierra y el kiosco sale solo cuando
  el `.cmd` arranco de verdad (y el error de lanzarlo ya no se escapa).
- 1.1.14: si el antivirus retiene el `.cmd` recien escrito, se rehace y se
  reintenta el instalador una vez; y cada release abre el PR de winget sola si ya
  hay una version en winget-pkgs y el secreto `WINGET_TOKEN`.
- 1.1.15: la comprobacion de winget-pkgs usa el token (sin el, la API podia
  dar 403 y el PR se saltaba sin motivo); el `.cmd` reintenta el setup si
  `start` falla, y escribir el setup o el `.cmd` ya no tumba el kiosco.
- 1.1.16: el WebSocket `/agent` exige el `Host` de este PC, el `Origin` del
  panel y la cookie de sesion (`HttpOnly`, `SameSite=Strict`); una web ajena ya
  no puede controlar la tele. Ademas: `dx/dy` con NaN ya no rompe el puntero,
  una URL mal formada da 400 (no tumba el kiosco) y el build del panel del repo
  por defecto es `../dist`.
- 1.1.17: prueba real del handshake (kiosco en puerto libre con `--no-browser`
  y un `--dist` temporal: 403 sin cookie/Origin y 101 con ellos); el panel se
  recarga una vez si el WebSocket falla cuatro veces seguidas; cerrar la pestana
  por fuera avisa al panel y «Atrás» vuelve una pagina en la web.
- 1.1.18: la release firma el setup (Ed25519: `SHA256SUMS` y `SHA256SUMS.sig`)
  y el kiosco comprueba la firma y el sha256 antes de escribir ni lanzar nada;
  la clave privada vive en el secreto `UPDATES_KEY`.
- 1.1.19: el volumen deja un OSD en la tele (y en la web abierta del kiosco),
  el panel lleva CSP y Ajustes puede olvidar los mandos pidiendo confirmacion
  (rota la sala; el QR viejo deja de valer). Con el QR de Ajustes se pueden
  emparejar varios mandos aunque ya haya uno (cerrado S-04 y B-08).
- 1.1.20: el diseno nuevo entra detras del interruptor "Probar el diseno" de
  Ajustes, apagado por defecto: el nucleo y los tokens (`--tv-*`) en su hoja,
  el inicio, Ajustes, el reproductor y el QR; la piel del mando viaja por el
  canal (mensaje `skin`) y la pantalla de escanear va siempre con el diseno.
  Sin el interruptor, el CSS de siempre sigue mandando. Twitch y Spotify
  comprobados en el navegador; el `.pill` duplicado fuera.

## Lo que queda para la 1.1.21
- Probar el diseno en la tele de verdad (inicio, Ajustes y reproductor en 720p y
  1080p) y decidir si el interruptor se queda apagado o pasa a encendido por
  defecto.
- Paso 3: elegir los tamanos de QR y confirmar el aspecto en 1366x768, 1080p y
  4K (el QR no tapa tarjetas y se lee desde el sofa).
- Paso 2: el giro en un movil de verdad (permiso, orientacion y saltos).
- Paso 1: la actualizacion en el PC (bajar, cerrarse, instalar y volver sola).
- Paso 4: mandar el primer PR de winget con la 1.1.20 (los manifiestos estan en
  `winget/manifests/m/MauriceTV/MauriceTV/1.1.20`); desde la 1.1.21 los
  siguientes los abre el job de la release con `WINGET_TOKEN`.
- Paso 5: el selector de pantalla desde el mando.
- Hardware: el foco con la cruceta en Ajustes y el OSD del volumen en la tele.

## Paso 1 - Cerrar la actualizacion (probar en el PC)
- Instalar la ultima en el PC, abrir MauriceTV y esperar 20 s: si hay
  otra, debe bajarla, cerrarse, instalarse y volver a abrir sola; Ajustes tiene
  que decir que esta al dia.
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

## Paso 4 - Reparto (winget) - accion lista, falta tu primer PR
- Hecho: manifiestos en `winget/manifests/m/MauriceTV/MauriceTV/` para la 1.1.10,
  la 1.1.11, la 1.1.12, la 1.1.13 y la 1.1.20 (`MauriceTV.MauriceTV`, `inno`, `Scope: user`,
  el ProductCode de Inno y el sha256 de cada setup), con los pasos del primer PR
  en `winget/README.md`. Los YAML estan validados; `winget validate` y el bot de
  verdad necesitan Windows y el PR.
- Hecho: el job `winget` de `.github/workflows/release.yml` abre el PR solo en
  cada release: usa el asset `-setup.exe`, necesita el secreto `WINGET_TOKEN`
  (token clasico con `public_repo` y `workflow`) y un fork de winget-pkgs del
  dueno del repo. Mientras no haya una version en winget-pkgs lo dice y se salta
  (`::notice::`), asi que la release no se pone roja.
- Tuyo: el **primer** PR a mano (fork + rama + PR a `microsoft/winget-pkgs` y
  firmar el CLA). Recomendada la 1.1.20, la de la release publicada. Despues,
  los siguientes los abre la accion sola.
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
