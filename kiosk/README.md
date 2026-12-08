# salon-kiosk — la tele de verdad

Abre el navegador en kiosco en la pantalla de la tele, sirve el panel y deja que
el mando del móvil **conduzca la web real** (Netflix, Disney+, Prime, YouTube…)
por CDP. Nada se incrusta: es el navegador de verdad, con tu sesión, a pantalla
completa, y el puntero/teclas del móvil entran dentro de la página.

## Lo que necesitas

- Windows con **Edge** (o Chrome).
- **Node 22 o superior** (`node -v`).
- La tele conectada por **HDMI como segunda pantalla** (extendida, no duplicada).
- El panel compilado una vez:

```powershell
cd ..\panel
npm ci
npm run build
```

## Arrancar

```powershell
cd ..\kiosk
node server.mjs
```

- El agente le pregunta a Windows dónde está cada monitor y abre el kiosco **en
  la tele** (el monitor secundario más grande). Si conectas el HDMI con MauriceTV
  ya abierto, en un par de segundos se pasa solo a la tele.
- `--tv-x 1920` (o `tv.txt`) solo hace falta para forzar una pantalla concreta:
  si está a la derecha del principal suele ser el ancho del principal (1920,
  2560…; si está a la izquierda, en negativo).
- El panel se sirve en `http://127.0.0.1:8787` y se abre solo en `?kiosk=1`.
- El perfil del navegador se guarda en `kiosk/.profile`: **ahí queda la sesión de
  Netflix**. Entras una vez y ya está para siempre (hasta que borres esa carpeta).

Opciones:

| Flag | Por defecto | Para qué |
| --- | --- | --- |
| `--tv-x`, `--tv-y` | automático | fuerza la posición en la pantalla de la tele |
| `--browser` | autodetecta | ruta a `msedge.exe` o `chrome.exe` |
| `--port` | `8787` | puerto del panel y del puente con el móvil |
| `--cdp` | `9222` | puerto de depuración del navegador |
| `--dist` | `../dist` (instalador: `./dist`) | build del panel que se sirve |
| `--profile` | `./.profile` | perfil (sesiones, cookies) |
| `--no-browser` | — | no abre navegador; se engancha a uno ya abierto con `--remote-debugging-port` |

## Cómo se usa

1. En la tele aparece el inicio del panel con el QR del mando. Escanea una vez.
2. Con el móvil eliges Netflix (o lo que sea) y el agente **abre la web real** en
   una pestaña del kiosco, a pantalla completa.
3. El puntero del móvil mueve un cursor dentro de Netflix y el botón central hace
   clic; las flechas y el OK del mando también funcionan como teclas de la web.
4. **Atrás** vuelve una página dentro de la web; **Inicio** cierra la web y
   vuelve al inicio del panel.

El puente con el panel (`/agent`) solo acepta el `Host` de este PC, el `Origin`
del panel y la cookie de sesión que reparte el propio kiosco (`HttpOnly`,
`SameSite=Strict`): una web ajena abierta en el navegador de la tele no puede
mandar clics, teclas ni texto.

La pestaña del panel sigue viva detrás con `--disable-background-timer-throttling`,
así que el enlace con el móvil no se cae mientras navegas.

## Actualizaciones firmadas

La release trae `SHA256SUMS` y su firma Ed25519 (`SHA256SUMS.sig`). Antes de
escribir o lanzar el setup, el kiosco comprueba la firma y el sha256 del
fichero: si no cuadra, no instala nada y el fallo se ve en `/version` y Ajustes.
La clave privada no está en el repo: vive solo en el secreto `UPDATES_KEY` de
Actions (el workflow `release.yml` firma con ella; sin el secreto, la release
falla en vez de publicarse sin firma).

## Límites conocidos

- **720p en Chrome** con Netflix; con **Edge en Windows llega a 1080p**. El DRM
  lo pone el navegador real, por eso aquí sí funciona (y por eso Electron
  necesitaría firmas VMP).
- El cursor es un círculo que el agente pinta dentro de la página; en páginas con
  overlays a pantalla completa (un reproductor a pantalla completa) puede
  quedar por debajo del vídeo. En Netflix normal se ve siempre.
- Escribir texto (buscar en Netflix) todavía no está en el mando: siguiente paso.
- Arranque automático: acceso directo a `node server.mjs --tv-x 1920` en
  `shell:startup`.

## Probar sin tele

```powershell
node server.mjs --no-browser --port 8790 --dist ..\panel\dist
```

Y en `test/` hay un CDP simulado (`mock-cdp.mjs`) y un cliente que hace de panel
(`panel-client.mjs`) para comprobar el puente sin abrir navegador. El CDP
simulado ejecuta de verdad el script que el agente inyecta sobre un DOM mínimo,
así que `navegacion.test.mjs` comprueba ahí que una flecha enfoca el título
siguiente, que el OK lo abre y que en YouTube la tecla sigue siendo del vídeo.
