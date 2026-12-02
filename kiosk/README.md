# salon-kiosk — la tele de verdad

Abre el navegador en kiosco en la pantalla de la tele, sirve el panel y deja que
el mando del móvil **conduzca la web real** (Netflix, Disney+, Prime, YouTube…)
por CDP: ratón, teclas, texto y scroll dentro de la página.

## Instalar (una vez, doble clic)

1. Instala **Node.js 22 o superior** desde <https://nodejs.org> (siguiente, siguiente).
2. Abre `Instalar.cmd` con doble clic.
3. Aparece un acceso directo **MauriceTV** en el escritorio. Doble clic y la tele arranca.

`Instalar.cmd` compila el panel y crea el acceso directo; no hace falta abrir una
terminal nunca más. Si la tele no es el monitor de la derecha, abre `tv.txt` con
el Bloc de notas y pon `1920` (o `2560`, o el ancho de tu monitor principal).

## Arrancar

Doble clic en **MauriceTV**. Se abre Edge en kiosco en la tele, con el inicio del
panel y el QR del mando. Se lanza sin ventana de consola (`MauriceTV.vbs`).

Si prefieres arrancarlo a mano:

```powershell
node server.mjs --tv-x 1920
```

| Flag | Por defecto | Para qué |
| --- | --- | --- |
| `--tv-x`, `--tv-y` | `0` | posición de la ventana en la pantalla de la tele |
| `--browser` | autodetecta | ruta a `msedge.exe` o `chrome.exe` |
| `--port` | `8787` | puerto del panel y del puente con el móvil |
| `--cdp` | `9222` | puerto de depuración del navegador |
| `--dist` | `../panel/dist` | build del panel que se sirve |
| `--profile` | `./.profile` | perfil (sesiones, cookies) |
| `--no-browser` | — | no abre navegador; se engancha a uno ya abierto con `--remote-debugging-port` |

El perfil se guarda en `kiosk/.profile`: **ahí queda la sesión de Netflix**.
Entras una vez y ya está para siempre (hasta que borres esa carpeta).

## Comprobarlo antes de Netflix

En el panel de la tele: **Ajustes → «Probar cursor, clic y teclas»**. Abre en la
tele una página con cuatro contadores (cursor, clic, teclas, texto) que se mueven
con el mando, pasando exactamente por el mismo camino que usará Netflix.

Receta de 30 segundos:

1. Mueve el dedo en el touchpad → sube **cursor**.
2. Toca en el touchpad → sube **clic**.
3. Pulsa las flechas del mando → sube **teclas**.
4. Toca el campo con el puntero y escribe algo con el teclado del mando → sube **texto**.

Si los cuatro suben, la tele recibe el mando de verdad. Si no, mira la consola de
`node server.mjs` (con `--no-browser` y un navegador abierto a mano) o el puerto
`9222`.

## Cómo se usa

1. En la tele aparece el inicio del panel con el QR del mando. Escanea una vez.
2. Con el móvil eliges Netflix (o lo que sea) y el agente **abre la web real** en
   una pestaña del kiosco, a pantalla completa.
3. El puntero del móvil mueve un cursor dentro de Netflix y el botón central hace
   clic; las flechas y el OK del mando son teclas de la web.
4. **Buscar**: pestaña del teclado en el mando, escribes y pulsas Enviar. El texto
   entra en el campo que tenga el foco en la tele. ⌫ borra una letra.
5. **Atrás** cierra la web y vuelve al inicio del panel.

La pestaña del panel sigue viva detrás con `--disable-background-timer-throttling`,
así que el enlace con el móvil no se cae mientras navegas.

## Límites conocidos

- **720p en Chrome** con Netflix; con **Edge en Windows llega a 1080p**. El DRM
  lo pone el navegador real, por eso aquí sí funciona (y por eso Electron
  necesitaría firmas VMP).
- El cursor es un círculo que el agente pinta dentro de la página; en páginas con
  overlays a pantalla completa (un reproductor a pantalla completa) puede
  quedar por debajo del vídeo. En Netflix normal se ve siempre.
- Para escribir, el campo tiene que estar enfocado: toca primero la caja de
  búsqueda de Netflix y luego envía el texto.

## Probar sin tele

```powershell
node server.mjs --no-browser --port 8790 --dist ..\panel\dist
```

Y en `test/` hay un CDP simulado (`mock-cdp.mjs`) y un cliente que hace de panel
(`panel-client.mjs`) para comprobar el puente sin abrir navegador.
