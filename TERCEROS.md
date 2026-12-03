# Librerías de terceros

MauriceTV (el panel y el mando) usa estas librerías. Cada una mantiene su propia
licencia: la [nuestra](LICENSE) solo cubre el código propio.

## Panel (lo que se instala en el PC)

| Librería | Versión | Licencia | Para qué |
| --- | --- | --- | --- |
| React / React DOM | 19 | MIT | interfaz |
| qrcode | 1.5 | MIT | dibujar el QR |
| PeerJS | 1.5 | MIT | canal con el móvil |
| Node.js (el `node.exe` que va dentro) | 22 | MIT | sirve el panel y abre el navegador en kiosco |
| Inno Setup | 6 | Inno Setup License | instalador `.exe` |

Solo para compilar, no van dentro del instalador: Vite 6 (MIT), TypeScript 5
(Apache-2.0) y @vitejs/plugin-react (MIT).

## Mando (la web del móvil)

React y React DOM (MIT), PeerJS (MIT) y jsQR (Apache-2.0). Para compilar: Vite
(MIT), TypeScript (Apache-2.0) y @vitejs/plugin-react (MIT).

## Fuentes

Space Grotesk y JetBrains Mono, servidas por Google Fonts: SIL Open Font License
1.1, que permite usarlas y redistribuirlas gratis, también dentro de un producto.

## Marcas y servicios de terceros

- Los logos de Netflix, Disney+, Max, Prime Video, Spotify, Twitch, YouTube y
  Apple TV son marcas de sus dueños: aquí solo sirven para identificar cada
  servicio, no hay relación con esas empresas.
- YouTube IFrame API, Twitch Player y Spotify iFrame API se usan según sus
  propios términos, y lo que se reproduce es de quien lo publica.
- El servidor público de PeerJS (`0.peerjs.com`) es un servicio gratuito de
  terceros: sin él el panel y el mando no se encuentran (el resto funciona).

## Textos completos y avisos

Cada texto completo está en `node_modules/<paquete>/LICENSE*` después de
`npm install`, o en la ficha del paquete en npm/GitHub.

Las licencias MIT y Apache piden incluir su aviso de copyright al distribuir el
binario, así que el instalador ya los lleva dentro: `AVISOS.txt` (con los textos
completos de las librerías que de verdad van en el bundle, sacadas del sourcemap
del build, más el `LICENSE` de Node) y `LICENSE.txt` (la licencia de MauriceTV)
van en la carpeta de instalación. Los genera `kiosk/avisos.mjs` en cada release, y
falla si a algún paquete le falta su licencia.
