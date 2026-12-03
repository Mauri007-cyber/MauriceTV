# Hoja de ruta de MauriceTV

Estado: **1.1.10**. Los seis fixes de la revision y el Paso 6 estan cerrados
(pruebas en CI y rutas del kiosco protegidas); lo que queda de los diez
follow-ups es el orden de abajo.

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

## Paso 1 - Cerrar la actualizacion (1.1.7 -> 1.1.8)
- Instalar 1.1.7 en el PC, abrir MauriceTV y esperar 20 s: debe bajar la 1.1.8,
  cerrarse, instalarse y volver a abrir sola; Ajustes tiene que decir
  "Version 1.1.8 - al dia".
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

## Paso 4 - Reparto (winget)
- Manifiesto `MauriceTV.MauriceTV` y PR a `winget-pkgs`: `winget install` y
  `winget upgrade` con el instalador actual.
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
