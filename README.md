# MauriceTV · panel

Interfaz de tele (10-foot) que se controla desde el móvil con [MauriceTV mando](https://github.com/Mauri007-cyber/MauriceTV-mando) a través de **PeerJS**, que va sobre WebRTC. No necesita servidor propio ni cuentas: es una app estática de Vite desplegable en Vercel.

## Cómo funciona

- El panel genera una **sala** aleatoria y un QR que apunta al mando con `?s=<sala>`.
- El panel se registra en el cloud público de PeerJS con el id `salon-panel-<sala>`; el móvil se conecta a ese id y abre un canal de datos directo entre los dos navegadores.
- Por ese canal el móvil manda órdenes (puntero, teclas, clic, abrir app) y el panel devuelve el estado de Play/Pausa. Con un mando enlazado el QR desaparece; al cerrarlo, vuelve.
- No hay base de datos, ni tablas, ni claves: nada salvo el canal de datos, que se cierra al cerrar la pestaña.

## Configuración

Ninguna. No hay cuentas ni variables de entorno.

En **Ajustes** puedes cambiar la URL del mando si no usas `salon-mando.vercel.app`, rotar la sala (invalida el QR anterior) y pegar el vídeo de YouTube, el canal de Twitch o la playlist de Spotify. El panel los monta con sus reproductores oficiales (YouTube IFrame API, Twitch Player y Spotify iFrame API), así que **Play/Pausa** del mando pausa y reanuda de verdad; la barra del reproductor muestra el estado y el mando lo recibe por el canal.

## Apps

| App | Dentro del panel |
| --- | --- |
| YouTube, Twitch, Spotify | Sí, con su reproductor oficial (requiere pegar el contenido en Ajustes) |
| Netflix, Prime Video, Disney+, Max, Apple TV+ | No: bloquean iframes (`X-Frame-Options`) y no tienen API de cuentas. Abren su web en una pestaña y el panel sigue detrás. |

## Bóveda

Las credenciales se cifran en el navegador con **AES-GCM 256** y una clave derivada de la passphrase con **PBKDF2-SHA256 (210 000 vueltas)**. El texto cifrado vive en `localStorage` del panel y nunca viaja por el canal del mando. No hay autocompletado en webs de terceros: los botones copian usuario y contraseña al portapapeles, porque el navegador no permite rellenar formularios de otro origen.

## Desarrollo

```bash
bun install
bun run dev     # http://127.0.0.1:5174
bun run build
```

## Despliegue en Vercel

1. Importa el repo en Vercel (framework: Vite).
2. Build `bun run build`, output `dist`.
3. Abre el panel y escanea el QR con el móvil.

## Licencia

Codigo publicado pero **no libre**: se puede leer e instalar la app, pero no
copiar ni reutilizar sin permiso por escrito. Ver [LICENSE](LICENSE).
