# Salón · panel

Interfaz de tele (10-foot) que se controla desde el móvil con [salon-mando](https://github.com/Mauri007-cyber/salon-mando) a través de **Supabase Realtime**. No necesita servidor propio: es una app estática de Vite desplegable en Vercel.

## Cómo funciona

- El panel genera una **sala** aleatoria y un QR que apunta al mando con `?s=<sala>&u=<supabase-url>&k=<anon-key>`.
- El móvil se une a un canal de Realtime (`salon-<sala>`) y emite órdenes: puntero, teclas, clic y abrir app.
- El panel se suscribe y las ejecuta. La presencia del canal oculta el QR cuando hay un mando conectado.
- No hay base de datos ni tablas: todo va por broadcast y presence. Nada persistente sale del navegador.

## Configuración

La primera vez pide la **Project URL** y la **anon key** del proyecto de Supabase y las guarda en `localStorage`. También puedes fijarlas por entorno (Vercel → Settings → Environment Variables):

```
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOi...
```

La anon key es pública por diseño. Para cerrar el canal a terceros, activa RLS/Realtime Authorization en Supabase y usa canales privados.

En **Ajustes** puedes cambiar la URL del mando si no usas `salon-mando.vercel.app`, rotar la sala (invalida el QR anterior) y pegar el vídeo de YouTube, el canal de Twitch o la playlist de Spotify. El panel los monta con sus reproductores oficiales (YouTube IFrame API, Twitch Player y Spotify iFrame API), así que **Play/Pausa** del mando pausa y reanuda de verdad; la barra del reproductor muestra el estado y el mando lo recibe por Realtime.

## Apps

| App | Dentro del panel |
| --- | --- |
| YouTube, Twitch, Spotify | Sí, con su reproductor oficial (requiere pegar el contenido en Ajustes) |
| Netflix, Prime Video, Disney+, Max, Apple TV+ | No: bloquean iframes (`X-Frame-Options`) y no tienen API de cuentas. Abren su web en una pestaña y el panel sigue detrás. |

## Bóveda

Las credenciales se cifran en el navegador con **AES-GCM 256** y una clave derivada de la passphrase con **PBKDF2-SHA256 (210 000 vueltas)**. El texto cifrado vive en `localStorage`; ni Supabase ni el mando lo reciben. No hay autocompletado en webs de terceros: los botones copian usuario y contraseña al portapapeles, porque el navegador no permite rellenar formularios de otro origen.

## Desarrollo

```bash
bun install
bun run dev     # http://127.0.0.1:5174
bun run build
```

## Despliegue en Vercel

1. Importa el repo en Vercel (framework: Vite).
2. Build `bun run build`, output `dist`.
3. (Opcional) añade las variables `VITE_SUPABASE_*`.
4. Abre el panel, configura Supabase si no usaste variables y escanea el QR con el móvil.
