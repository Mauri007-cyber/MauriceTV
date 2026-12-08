import { useCallback, useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { APPS, appById, mediaTarget } from './apps'
import type { AppDef } from './apps'
import { mountPlayer } from './players'
import type { MediaState, PlayerHandle } from './players'
import { createKiosk } from './kiosk'
import type { Kiosk } from './kiosk'
import Core from './Core'
import Mundo from './mundos/Mundo'
import { atarVisibilidad, observarLienzos, vigilarFps } from './mundos/ritmo'
import { textoDiagnostico } from './diagnostico.mjs'
import type { DiagKiosco } from './diagnostico.mjs'
import type { Medida } from './mundos/ritmo'
import Esqueleto from './mundos/esqueleto'
import { atarElastico } from './mundos/elastico.mjs'
import {
  newRoom,
  readRemoteBase,
  readRoom,
  remoteUrl,
  saveRemoteBase,
  startRoom,
} from './cloud'
import type { Command, Room } from './cloud'

type View = 'home' | 'settings'
type Monitor = { x: number; y: number; ancho: number; alto: number; principal: boolean }
type Overlay = { kind: 'app'; app: AppDef } | null

const EMBED_KEY = 'salon.embed'
const PINS_KEY = 'salon.pins'
// Interruptor de Ajustes: el estiramiento de las páginas se apaga y se enciende
// desde la tele y se queda guardado en el navegador de la tele.
const ESTIRA_KEY = 'panel.estira'
// Los pasos del autodiagnóstico de la actualización, como los enseña Ajustes:
// el kiosco manda `paso` cuando algo falla.
const PASOS: Record<string, string> = {
  bajar: 'bajar el setup',
  sha256: 'comprobar el SHA256',
  firma: 'comprobar la firma',
  guardar: 'guardar el setup',
  lanzar: 'lanzar el instalador',
}

function readEmbeds(): Record<string, string> {
  try {
    const raw = localStorage.getItem(EMBED_KEY)
    return raw ? (JSON.parse(raw) as Record<string, string>) : {}
  } catch {
    return {}
  }
}

// Inicio propio: las apps fijadas van primero y las ultimas abiertas quedan a mano.
function readIds(key: string): string[] {
  try {
    const raw = localStorage.getItem(key)
    const ids = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

function writeIds(key: string, ids: string[]): void {
  localStorage.setItem(key, JSON.stringify(ids))
}

// Encendido de serie: el estiramiento que ya había; solo lo apaga «no».
function readEstira(): boolean {
  return localStorage.getItem(ESTIRA_KEY) !== 'no'
}

// dx/dy del mando: un NaN o un Infinity dejaba el puntero roto hasta
// reiniciar; un valor raro cuenta como cero y el resto se acota.
function paso(valor: number, tope: number): number {
  return Number.isFinite(valor) ? Math.max(-tope, Math.min(tope, valor)) : 0
}

function clockNow(): string {
  const now = new Date()
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
}

// La fecha del diseno, en espanol: se repinta con la misma hora.
function diaHoy(): string {
  return new Date().toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
}

const MEDIA_LABEL: Record<MediaState, string> = {
  idle: 'Sin reproductor',
  loading: 'Cargando',
  playing: 'Reproduciendo',
  paused: 'En pausa',
  error: 'No se pudo cargar',
}

export default function App() {
  const [room, setRoom] = useState(() => readRoom())
  const [remoteBase, setRemoteBase] = useState(() => readRemoteBase())
  const [live, setLive] = useState(false)
  const [diag, setDiag] = useState('P2P: arrancando')
  const [remotes, setRemotes] = useState(0)
  const [view, setView] = useState<View>('home')
  const [focus, setFocus] = useState(0)
  // Con la cruceta se sube a la estrella de la tarjeta: asi se fija sin puntero.
  const [pinFocus, setPinFocus] = useState<number | null>(null)
  const [overlay, setOverlay] = useState<Overlay>(null)
  const [toast, setToast] = useState<string | null>(null)
  // Se retira con un temporizador: si la tele no anima, el panel no queda tapado.
  const [intro, setIntro] = useState(true)
  const [now, setNow] = useState(clockNow)
  const [qr, setQr] = useState<string | null>(null)
  const [embeds, setEmbeds] = useState<Record<string, string>>(readEmbeds)
  const [pins, setPins] = useState<string[]>(() => readIds(PINS_KEY))
  // El interruptor del estiramiento, como lo recuerda la tele.
  const [estira, setEstira] = useState(readEstira)
  // Si la tele no llega, se sueltan los lienzos (lo caro) y quedan las escenas
  // CSS: el vigilante de fps lo decide sin pasar por el render.
  const [ligero, setLigero] = useState(false)
  const ligeroRef = useRef(false)
  // Lo que enseña Ajustes en la tele: los fps medidos y si lleva los lienzos
  // montados o los ha soltado para seguir con las escenas.
  const [medida, setMedida] = useState<Medida>({ fps: 0, montados: true })
  const [cursorOn, setCursorOn] = useState(false)
  const [media, setMedia] = useState<MediaState>('idle')
  // Lo que el reproductor abierto sabe hacer: Spotify no tiene volumen propio.
  const [caps, setCaps] = useState({ seek: false, volume: false })
  // Con el kiosco de la tele delante, la web real ocupa la pantalla y el panel
  // se queda detras: mientras tanto el mando conduce esa web, no el panel.
  const [kioskOpen, setKioskOpen] = useState(false)
  // Monitores que ve el kiosco y donde dejo la ventana, para probar en el PC.
  const [pantalla, setPantalla] = useState<string | null>(null)
  // Lo que cuenta el kiosco en /diagnostico: versiones, resolución de verdad,
  // CDP y los últimos eventos. Ajustes lo refresca mientras está abierto.
  const [kioscoDiag, setKioscoDiag] = useState<DiagKiosco | null>(null)
  // Monitores que ve el kiosco (para elegir en cuál se ve) y versión instalada.
  const [pantallas, setPantallas] = useState<Monitor[]>([])
  const [version, setVersion] = useState<{
    actual: string
    ultima: string | null
    url: string | null
    nueva: boolean
    portable: boolean
    // De donde saca la version el kiosco (instalado.txt o version.txt): si
    // dice una que no es, aqui se ve por que.
    origen?: string
    // Lo pone el kiosco si la ultima actualizacion no pudo ni lanzarse, con
    // el paso en el que se quedo (bajar, sha256, firma, guardar o lanzar).
    falloActualizar?: {
      mensaje: string
      version: string
      cuando: number
      paso?: string
    } | null
  } | null>(null)
  const [actualizando, setActualizando] = useState(false)
  // Aviso de volumen en la tele (el sistema no da el nivel: solo la accion).
  const [volumen, setVolumen] = useState<string | null>(null)
  // «Olvidar mandos» pide confirmacion: un toque no corta la tele por error.
  const [confirmarOlvido, setConfirmarOlvido] = useState(false)

  const cursorRef = useRef<HTMLDivElement | null>(null)
  const point = useRef({ x: 0, y: 0 })
  const hideTimer = useRef<number | null>(null)
  const volTimer = useRef<number | null>(null)
  const cursorOnRef = useRef(false)
  const focusRef = useRef(0)
  const pinFocusRef = useRef<number | null>(null)
  const lightTimer = useRef<number | null>(null)
  const haloRef = useRef<HTMLDivElement | null>(null)
  const roomRef = useRef<Room | null>(null)
  const playerRef = useRef<PlayerHandle | null>(null)
  const kioskRef = useRef<Kiosk | null>(null)
  const playerBox = useRef<HTMLDivElement | null>(null)
  const gridRef = useRef<HTMLDivElement | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)

  const home = [
    ...pins.map((id) => appById(id)).filter((app): app is AppDef => app !== null),
    ...APPS.filter((app) => !pins.includes(app.id)),
  ]

  // Sin mando enlazado, la ficha de emparejar ocupa su celda en la rejilla (y
  // nunca se pone encima de una tarjeta).
  const sinMando = view === 'home' && !overlay && remotes === 0 && Boolean(qr)

  // La pared toma el color del mundo enfocado; el cambio lo anima el CSS. El
  // mando recibe el mismo color para teñir su núcleo.
  const ambiente = home[focus]?.color
  useEffect(() => {
    if (ambiente) document.body.style.setProperty('--ambiente', ambiente)
    const app = home[focus]
    if (app) roomRef.current?.tinte(app.id, app.color)
  }, [ambiente])

  // The grid changes columns with the window (4, 3 or 2): arrows must follow it.
  const columnCount = useCallback(() => {
    const grid = gridRef.current
    if (!grid) return 4
    const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length
    return columns || 4
  }, [])

  // Apps that block iframes go straight to the browser: no middle screen.
  // If the tab is blocked (a click that did not come from the panel itself,
  // like the phone's pointer), the overlay stays as the fallback.
  const openApp = useCallback((app: AppDef) => {
    const kiosk = kioskRef.current
    if (kiosk) {
      // La app viaja con la web: el agente mueve entre títulos con las teclas
      // en Netflix y compañía, y las deja para el vídeo en YouTube o Twitch.
      kiosk.open(app.url, app.id)
      return
    }
    if (!app.embeddable) {
      // El reproductor que hubiera dentro se cierra: si no, se queda sonando
      // detrás de la app nueva.
      setOverlay(null)
      // Un solo nombre de ventana: al cambiar de app se navega la misma
      // pestaña en vez de dejar Netflix abierto (y sonando) por detrás.
      const win = window.open(app.url, 'mauricetv-app')
      if (win) {
        win.opener = null
        return
      }
    }
    setOverlay({ kind: 'app', app })
  }, [])

  const toastTimer = useRef<number | null>(null)
  const notify = useCallback((text: string) => {
    setToast(text)
    // Un aviso nuevo no puede quedarse menos tiempo porque el anterior tenga
    // su temporizador a medio camino.
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 2200)
  }, [])

  // Inclinación de la tarjeta enfocada hacia el puntero (el mando mueve uno de
  // verdad; el ratón del PC sirve para probarlo).
  const inclinar = useCallback((x: number, y: number) => {
    const mundo = gridRef.current?.querySelector<HTMLElement>('.mundo.is-foco')
    if (!mundo) return
    const caja = mundo.getBoundingClientRect()
    if (caja.width < 1 || caja.height < 1) return
    const tx = Math.max(-1, Math.min(1, ((x - caja.left) / caja.width) * 2 - 1))
    const ty = Math.max(-1, Math.min(1, ((y - caja.top) / caja.height) * 2 - 1))
    mundo.style.setProperty('--tx', tx.toFixed(3))
    mundo.style.setProperty('--ty', ty.toFixed(3))
  }, [])

  // Un solo mundo vivo: el enfocado. Los demás están en pausa por CSS y el
  // lienzo solo se monta en el que vive, así que la tele dibuja una escena.
  useEffect(() => {
    const grid = gridRef.current
    if (!grid) return
    for (const mundo of grid.querySelectorAll<HTMLElement>('.mundo')) {
      mundo.style.removeProperty('--tx')
      mundo.style.removeProperty('--ty')
    }
  }, [focus, pins])

  // Con la pestaña oculta no late nada y, si la tele se queda corta dibujando,
  // el nivel baja solo antes de que se note.
  useEffect(() => atarVisibilidad(), [])
  // Ajustes se engancha al mismo vigilante que decide los lienzos: lo que se
  // ve en la tele es lo medido, no una cuenta del pulso de 30 fps.
  useEffect(() => observarLienzos(setMedida), [])
  // El vigilante avisa en los dos sentidos: si la tele va justa se sueltan los
  // lienzos y, si se recupera varias ventanas seguidas, vuelven. Sin esto se
  // quedaba en ligero para siempre.
  const ajustarLienzos = useCallback(
    (aviso: 'justa' | 'bien') => {
      const justa = aviso === 'justa'
      if (justa === ligeroRef.current) return
      ligeroRef.current = justa
      setLigero(justa)
      notify(
        justa
          ? 'La tele va justa: suelto los lienzos y sigo con las escenas'
          : 'La tele se ha recuperado: vuelvo con los lienzos',
      )
    },
    [notify],
  )

  useEffect(() => {
    // Se queda armado siempre: si se parara al soltar los lienzos, no habría
    // quien midiera la vuelta.
    vigilarFps(ajustarLienzos)
    return () => vigilarFps(null)
  }, [ajustarLienzos])

  // La tele estira el contenido al empujar hacia donde no hay más, como las
  // Dynamic Island, y lo devuelve solo al soltar.
  useEffect(() => {
    const stage = stageRef.current
    return stage ? atarElastico(stage, { activo: estira }) : undefined
  }, [estira])

  // Solo dentro de salon-kiosk (?kiosk=1). Ahi si se puede tener Netflix de
  // verdad: el agente abre la web en otra pestaña y le pasa raton y teclas.
  useEffect(() => {
    kioskRef.current = createKiosk({
      onOpen: () => setKioskOpen(true),
      onClose: () => setKioskOpen(false),
      // El mando necesita saber en que campo escribe para vaciar su caja al
      // cambiar de campo: si no, el PIN de un campo se va al siguiente.
      onFocus: (focus) => roomRef.current?.focus(focus),
      // Si el kiosco no pudo abrir la app (la tele no responde), se dice.
      onError: (texto) => notify(texto),
    })
    return () => {
      kioskRef.current = null
    }
  }, [])

  const togglePin = useCallback(
    (id: string) => {
      const pinned = pins.includes(id)
      setPins((value) => {
        const next = pinned ? value.filter((entry) => entry !== id) : [...value, id]
        writeIds(PINS_KEY, next)
        return next
      })
      notify(pinned ? 'Fuera de inicio' : 'Fijada en inicio')
    },
    [notify, pins],
  )

  // Keeps the remote's Play/Pausa in sync with what is really playing.
  const announce = useCallback((state: MediaState) => {
    setMedia(state)
    roomRef.current?.state(state === 'playing')
  }, [])

  // Soft light that follows the pointer, on the panel or from the remote.
  const showLight = useCallback((x: number, y: number) => {
    const halo = haloRef.current
    if (!halo) return
    // A small fixed glow moved by transform: the GPU composites it, so an old TV
    // never repaints the whole screen (and the light stays under the text).
    halo.style.transform = `translate3d(${x - 240}px, ${y - 240}px, 0)`
    halo.classList.add('is-on')
    if (lightTimer.current) window.clearTimeout(lightTimer.current)
    lightTimer.current = window.setTimeout(() => {
      halo.classList.remove('is-on')
      lightTimer.current = null
    }, 3400)
  }, [])

  const mediaAction = useCallback(
    (action: 'play' | 'pause') => {
      const player = playerRef.current
      if (!player) {
        notify('Abre una app con reproductor')
        announce('idle')
        return
      }
      if (action === 'play') player.play()
      else player.pause()
      // La barra responde al momento; los eventos del reproductor la corrigen
      // si al final no arranco o no paro.
      announce(action === 'play' ? 'playing' : 'paused')
    },
    [announce, notify],
  )

  // Las webs de YouTube, Twitch y Spotify no dejan que un clic de fuera entre en
  // su iframe: el mando mueve el reproductor por su API oficial (saltos y volumen).
  const seek = useCallback(
    (delta: number) => {
      const player = playerRef.current
      if (!player?.seek) {
        notify('Este reproductor no admite saltos')
        return
      }
      // Solo se anuncia el salto si el reproductor ya lo aceptó.
      if (!player.seek(delta)) {
        notify('El reproductor no aplicó el salto')
        return
      }
      notify(delta < 0 ? '−10 s' : '+10 s')
    },
    [notify],
  )

  const volume = useCallback(
    (delta: number) => {
      const player = playerRef.current
      if (!player?.volume) {
        notify('Este reproductor no tiene volumen propio')
        return
      }
      if (!player.volume(delta)) {
        notify('El reproductor no aplicó el volumen')
        return
      }
      notify(delta > 0 ? 'Volumen arriba' : 'Volumen abajo')
    },
    [notify],
  )

  // Con una app abierta, las flechas y el OK del mando son el reproductor.
  const playerKey = useCallback(
    (key: string): boolean => {
      if (!playerRef.current) return false
      if (key === 'Enter' || key === ' ') {
        mediaAction(media === 'playing' ? 'pause' : 'play')
        return true
      }
      if (key === 'ArrowLeft') {
        seek(-10)
        return true
      }
      if (key === 'ArrowRight') {
        seek(10)
        return true
      }
      if (key === 'ArrowUp') {
        volume(10)
        return true
      }
      if (key === 'ArrowDown') {
        volume(-10)
        return true
      }
      return false
    },
    [media, mediaAction, seek, volume],
  )

  const moveFocus = useCallback(
    (key: string): boolean => {
      const jump = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columnCount(), ArrowUp: -columnCount() }[key]
      if (typeof jump !== 'number') return false
      const pin = pinFocusRef.current
      if (pin !== null) {
        if (key === 'ArrowLeft' || key === 'ArrowRight') {
          const next = Math.min(home.length - 1, Math.max(0, pin + (key === 'ArrowRight' ? 1 : -1)))
          setPinFocus(next)
          setFocus(next)
          return true
        }
        // Arriba o abajo bajan a la tarjeta sin cambiar de sitio.
        setPinFocus(null)
        return true
      }
      // En la primera fila, arriba no tiene a donde ir: es la estrella.
      if (key === 'ArrowUp' && focusRef.current < columnCount()) {
        setPinFocus(focusRef.current)
        return true
      }
      setFocus((value) => Math.min(home.length - 1, Math.max(0, value + jump)))
      return true
    },
    [columnCount, home.length],
  )

  // Fijar con el OK: la tarjeta se mueve y el foco de la estrella la sigue.
  const toggleFocusedPin = useCallback(
    (index: number) => {
      const app = home[index]
      if (!app) return
      const pinned = pins.includes(app.id)
      togglePin(app.id)
      const nextPins = pinned ? pins.filter((id) => id !== app.id) : [...pins, app.id]
      const nextHome = [
        ...nextPins.map((id) => appById(id)).filter((entry): entry is AppDef => entry !== null),
        ...APPS.filter((entry) => !nextPins.includes(entry.id)),
      ]
      const at = nextHome.findIndex((entry) => entry.id === app.id)
      setFocus(at >= 0 ? at : 0)
      setPinFocus(at >= 0 ? at : null)
    },
    [home, pins, togglePin],
  )

  useEffect(() => {
    const timer = window.setInterval(() => setNow(clockNow()), 15000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    focusRef.current = focus
  }, [focus])

  useEffect(() => {
    pinFocusRef.current = pinFocus
  }, [pinFocus])

  // A mouse or a trackpad on the TV also lights the screen.
  useEffect(() => {
    let raf = 0
    let spot = { x: 0, y: 0 }
    const move = (event: PointerEvent) => {
      spot = { x: event.clientX, y: event.clientY }
      if (raf) return
      raf = window.requestAnimationFrame(() => {
        raf = 0
        showLight(spot.x, spot.y)
      })
    }
    window.addEventListener('pointermove', move)
    return () => {
      if (raf) window.cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', move)
    }
  }, [showLight])

  useEffect(() => {
    const timer = window.setTimeout(() => setIntro(false), 3300)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    QRCode.toDataURL(remoteUrl(room, remoteBase), { margin: 2, width: 512, color: { dark: '#04050c', light: '#ffffff' } })
      .then(setQr)
      .catch(() => setQr(null))
  }, [room, remoteBase])

  const handle = useCallback(
    (command: Command) => {
      if (command.k === 'app') {
        const app = appById(command.id)
        if (app) openApp(app)
        return
      }
      if (command.k === 'media') {
        mediaAction(command.v)
        return
      }
      // Volumen del sistema de la tele (solo el kiosco puede tocarlo).
      if (command.k === 'vol') {
        kioskRef.current?.vol(command.v)
        setVolumen(
          command.v === 'up' ? 'Volumen +' : command.v === 'down' ? 'Volumen −' : 'Silencio',
        )
        if (volTimer.current) window.clearTimeout(volTimer.current)
        volTimer.current = window.setTimeout(() => setVolumen(null), 1200)
        return
      }
      // El teclado del mando escribe en la web del kiosco (buscar en Netflix).
      if (command.k === 'text') {
        if (kioskOpen) kioskRef.current?.text(command.v)
        return
      }
      if (command.k === 'erase') {
        if (kioskOpen) kioskRef.current?.erase()
        return
      }
      // Inicio: cierra la web del kiosco o sale del reproductor y deja la parrilla.
      if (command.k === 'home') {
        if (kioskOpen) {
          kioskRef.current?.close()
          return
        }
        setPinFocus(null)
        setOverlay(null)
        setView('home')
        return
      }
      if (command.k === 'scroll') {
        if (kioskOpen) kioskRef.current?.scroll(paso(command.dy, 4000))
        return
      }
      if (command.k === 'key') {
        if (command.v === 'Backspace') {
          if (kioskOpen) {
            // Atrás vuelve una página en la web; para salir está Inicio.
            kioskRef.current?.back()
            return
          }
          setPinFocus(null)
          setOverlay(null)
          setView('home')
          return
        }
        // Con una web del kiosco delante, las teclas son para esa web.
        if (kioskOpen) {
          kioskRef.current?.key(command.v)
          return
        }
        // Con una app abierta, las flechas y el OK mueven su reproductor.
        if (overlay?.kind === 'app' && playerKey(command.v)) return
        if (command.v === 'Enter') {
          if (overlay) return
          if (view === 'home' && pinFocus !== null) {
            toggleFocusedPin(pinFocus)
            return
          }
          if (view === 'home' && home[focus]) openApp(home[focus])
          return
        }
        if (!overlay && view === 'home') moveFocus(command.v)
        return
      }
      if (command.k === 'ptr') {
        if (kioskOpen) {
          kioskRef.current?.move(paso(command.dx, 2000), paso(command.dy, 2000))
          return
        }
        const node = cursorRef.current
        point.current.x = Math.min(
          window.innerWidth - 2,
          Math.max(2, point.current.x + paso(command.dx, 2000)),
        )
        point.current.y = Math.min(
          window.innerHeight - 2,
          Math.max(2, point.current.y + paso(command.dy, 2000)),
        )
        // Moved straight on the DOM: a React render per pointer event made the
        // cursor feel sticky.
        if (node) node.style.transform = `translate3d(${point.current.x}px, ${point.current.y}px, 0)`
        showLight(point.current.x, point.current.y)
        inclinar(point.current.x, point.current.y)
        if (!cursorOnRef.current) {
          cursorOnRef.current = true
          setCursorOn(true)
        }
        if (hideTimer.current) window.clearTimeout(hideTimer.current)
        hideTimer.current = window.setTimeout(() => {
          cursorOnRef.current = false
          setCursorOn(false)
          // Sin puntero, la tarjeta vuelve a su sitio.
          const mundo = gridRef.current?.querySelector<HTMLElement>('.mundo.is-foco')
          mundo?.style.removeProperty('--tx')
          mundo?.style.removeProperty('--ty')
        }, 2600)
        const target = document.elementFromPoint(point.current.x, point.current.y)?.closest<HTMLElement>('[data-app]')
        if (target) {
          const index = home.findIndex((app) => app.id === target.dataset.app)
          if (index >= 0 && index !== focusRef.current) setFocus(index)
        }
        return
      }
      if (command.k === 'click') {
        if (kioskOpen) {
          kioskRef.current?.click()
          return
        }
        // Con el reproductor abierto, el puntero sobre el video manda: izquierda
        // retrocede, centro pausa o arranca y derecha avanza.
        const box = playerBox.current
        if (overlay?.kind === 'app' && box) {
          const rect = box.getBoundingClientRect()
          const { x, y } = point.current
          if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
            const side = (x - rect.left) / Math.max(1, rect.width)
            if (side < 0.34) seek(-10)
            else if (side > 0.66) seek(10)
            else mediaAction(media === 'playing' ? 'pause' : 'play')
            return
          }
        }
        const node = document.elementFromPoint(point.current.x, point.current.y) as HTMLElement | null
        // The star sits above the card: it must pin, not open the app.
        const pinNode = node?.closest<HTMLElement>('[data-pin]')
        if (pinNode) {
          togglePin(pinNode.dataset.pin ?? '')
          return
        }
        const appNode = node?.closest<HTMLElement>('[data-app]')
        if (appNode) {
          const app = appById(appNode.dataset.app ?? '')
          if (app) openApp(app)
          return
        }
        const button = node?.closest<HTMLElement>('button')
        if (button) {
          button.click()
          return
        }
        // Un toque sin puntero a la vista elige el mundo con el foco: si el dedo
        // no se movió, el clic caería en una esquina y no haría nada.
        if (!cursorOnRef.current && !overlay && view === 'home' && home[focus]) {
          openApp(home[focus])
        }
      }
    },
    [focus, home, kioskOpen, media, mediaAction, moveFocus, openApp, overlay, pinFocus, playerKey, seek, toggleFocusedPin, view],
  )

  const handleRef = useRef(handle)
  handleRef.current = handle

  // PeerJS public cloud over WSS: no project, no account, no keys.
  useEffect(() => {
    const session = startRoom('panel', room, {
      onCommand: (command) => handleRef.current(command),
      onLive: setLive,
      onRemotes: setRemotes,
      onDebug: setDiag,
    })
    roomRef.current = session
    return () => {
      roomRef.current = null
      session.close()
    }
  }, [room])

  const activeApp = overlay?.kind === 'app' ? overlay.app : null

  // Official player, so play/pause from the remote reaches real playback.
  // Depends on the app (stable identity), not on overlay, so reopening the same app
  // from the remote does not restart playback.
  useEffect(() => {
    playerRef.current = null
    setCaps({ seek: false, volume: false })
    if (!activeApp) {
      setMedia('idle')
      return
    }
    const box = playerBox.current
    if (!box) return
    const target = mediaTarget(activeApp, embeds[activeApp.id] ?? '')
    if (!target) {
      setMedia('idle')
      return
    }
    setMedia('loading')
    let closed = false
    const pending = mountPlayer(target, box, (state) => {
      if (!closed) announce(state)
    })
    void pending.then((handle) => {
      if (!handle) return
      if (closed) {
        handle.destroy()
        return
      }
      playerRef.current = handle
      setCaps({ seek: Boolean(handle.seek), volume: Boolean(handle.volume) })
    })
    return () => {
      closed = true
      playerRef.current = null
      void pending.then((handle) => handle?.destroy())
    }
  }, [activeApp, announce, embeds])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPinFocus(null)
        setOverlay(null)
        setView('home')
        return
      }
      if (overlay?.kind === 'app' && playerKey(event.key)) {
        event.preventDefault()
        return
      }
      if (overlay) return
      if (view !== 'home') return
      if (moveFocus(event.key)) {
        event.preventDefault()
        return
      }
      if (event.key === 'Enter') {
        event.preventDefault()
        if (pinFocus !== null) toggleFocusedPin(pinFocus)
        else if (home[focus]) openApp(home[focus])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [focus, home, moveFocus, openApp, overlay, pinFocus, playerKey, toggleFocusedPin, view])

  // La ayuda de la barra dice solo lo que este reproductor permite de verdad.
  const playerHint = [
    caps.seek ? '← → 10 s (o clic a los lados)' : '',
    caps.volume ? '↑ ↓ volumen' : '',
    'OK play (o clic en el centro)',
  ]
    .filter(Boolean)
    .join(' · ')

  // Diagnostico de pantalla: pregunta al kiosco que monitores ve y donde dejo
  // la ventana (solo existe con MauriceTV abierto, no en el navegador normal).
  const mirarPantalla = async () => {
    try {
      const reply = await fetch('/diagnostico', { cache: 'no-store' })
      if (!reply.ok) throw new Error(String(reply.status))
      const datos = await reply.json()
      setPantalla(JSON.stringify(datos, null, 2))
      setPantallas(Array.isArray(datos.pantallas) ? datos.pantallas : [])
    } catch {
      setPantalla('Sin kiosco: esto solo funciona dentro de MauriceTV (no en el navegador normal).')
    }
  }

  // Elegir en qué monitor se ve la tele: el kiosco mueve la ventana allí.
  const elegirPantalla = async (x: number, y: number) => {
    try {
      await fetch('/pantalla', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ x, y }),
      })
      await mirarPantalla()
    } catch {
      notify('No pude cambiar de pantalla')
    }
  }

  // Autoactualizacion: el kiosco ya mira la versión al arrancar; aquí es para
  // verlo y forzarlo a mano desde Ajustes.
  useEffect(() => {
    void (async () => {
      try {
        const reply = await fetch('/version', { cache: 'no-store' })
        if (reply.ok) setVersion(await reply.json())
        const diag = await fetch('/diagnostico', { cache: 'no-store' })
        if (diag.ok) {
          const datos = await diag.json()
          if (Array.isArray(datos.pantallas)) setPantallas(datos.pantallas)
        }
      } catch {
        /* el navegador normal no tiene kiosco */
      }
    })()
  }, [])

  // Con Ajustes delante se pregunta al kiosco cómo va cada 2 s: en la tele no
  // hay consola, así que lo que se ve aquí es lo único que se puede contar
  // cuando algo «sigue igual».
  useEffect(() => {
    if (view !== 'settings') return
    let vivo = true
    const mirar = async () => {
      try {
        const reply = await fetch('/diagnostico', { cache: 'no-store' })
        if (!reply.ok) throw new Error(String(reply.status))
        const datos = (await reply.json()) as DiagKiosco
        if (vivo) setKioscoDiag(datos)
      } catch {
        // Navegador normal, sin MauriceTV: no hay a quién preguntar.
        if (vivo) setKioscoDiag(null)
      }
    }
    void mirar()
    const timer = window.setInterval(() => void mirar(), 2000)
    return () => {
      vivo = false
      window.clearInterval(timer)
    }
  }, [view])

  // "Buscar ahora": fuerza la consulta (el kiosco la guarda 6 h) y vuelve a pintar.
  const mirarVersion = async () => {
    try {
      const reply = await fetch('/version?forzar=1', { cache: 'no-store' })
      if (reply.ok) setVersion(await reply.json())
    } catch {
      notify('No pude mirar la versión')
    }
  }

  const actualizar = async () => {
    setActualizando(true)
    try {
      await fetch('/actualizar', { method: 'POST' })
    } catch {
      setActualizando(false)
    }
  }

  const openLink = (app: AppDef, raw: string) => {
    if (!mediaTarget(app, raw)) {
      notify(`No reconozco ese enlace de ${app.name}`)
      return
    }
    saveEmbed(app.id, raw)
    notify('Cargando')
  }

  const saveEmbed = (id: string, value: string) => {
    const next = { ...embeds, [id]: value }
    setEmbeds(next)
    localStorage.setItem(EMBED_KEY, JSON.stringify(next))
  }

  return (
    <div className="shell shell--diseno">
      <main className="stage" ref={stageRef}>
        <header className="top">
          <div className="brandline">
            <div>
              {/* El lema es el título del panel: va primero y el reloj le
                  sigue, no al revés. */}
              <h1 className="lema">Mi tele, mis normas</h1>
              <p className="reloj">{now}</p>
              <p className="fecha">{diaHoy()}</p>
            </div>
          </div>
          <div className="top-actions">
            <span className="wordmark">MauriceTV</span>
            <div className={`pill${live ? ' is-on' : ''}`}>
              <span className="dot" />
              {live ? `En línea · ${remotes} mando${remotes === 1 ? '' : 's'}` : 'Conectando'}
            </div>
            <button
              type="button"
              className={`gear${view === 'settings' ? ' is-on' : ''}`}
              aria-label="Ajustes"
              title="Ajustes"
              onClick={() => {
                setView(view === 'settings' ? 'home' : 'settings')
                setOverlay(null)
              }}
            >
              <svg
                viewBox="0 0 24 24"
                width="22"
                height="22"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="3.2" />
                <path d="M19.4 15a1.7 1.7 0 0 0 .33 1.88l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.88-.33 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.11-1.56 1.7 1.7 0 0 0-1.88.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 3.6 15a1.7 1.7 0 0 0-1.56-1H2a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.56-1.11 1.7 1.7 0 0 0-.33-1.88l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.56V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.88-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.33 1.88V9a1.7 1.7 0 0 0 1.56 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
              </svg>
            </button>
          </div>
        </header>

        {view === 'home' && (
          <>
            <div
              className={`rejilla${sinMando ? ' rejilla--qr' : ''}`}
              ref={gridRef}
              onMouseMove={(event) => inclinar(event.clientX, event.clientY)}
            >
              {home.map((app, index) => (
                <Mundo
                  key={app.id}
                  app={app}
                  index={index}
                  foco={focus === index}
                  viva={focus === index && !ligero}
                  pinFoco={pinFocus === index}
                  marcada={pins.includes(app.id)}
                  onFoco={() => setFocus(index)}
                  onAbrir={() => openApp(app)}
                  onPin={() => togglePin(app.id)}
                />
              ))}
              {/* La ficha de emparejar va en la rejilla: así no tapa ninguna
                  tarjeta y desaparece sola al enlazar el primer mando. */}
              {sinMando && (
                <aside className="pair">
                  {qr ? (
                    <img src={qr} alt="Código QR para abrir el mando" width={168} height={168} />
                  ) : (
                    <Esqueleto clase="pair__esqueleto" ancho="168px" alto="168px" />
                  )}
                  <p className="eyebrow">Mando · sin instalar</p>
                  <strong>Escanea y manda</strong>
                  <code>{remoteBase.replace(/^https?:\/\//, '')}</code>
                </aside>
              )}
            </div>
            {pinFocus !== null && home[pinFocus] && (
              <p className="pin-hint">
                ★ {pins.includes(home[pinFocus].id) ? 'OK la quita de inicio' : 'OK la fija en inicio'} · ← →
                otra tarjeta · ↑ ↓ volver
              </p>
            )}
          </>
        )}

        {view === 'settings' && (
          <section className="panel">
            <h2>Ajustes</h2>
            <div className="row">
              <button type="button" className="ghost" onClick={() => setView('home')}>
                ← Volver a apps
              </button>
            </div>
            <div className="row">
              <code>sala {room}</code>
              <button type="button" className="ghost" onClick={() => setRoom(newRoom())}>
                Nueva sala
              </button>
            </div>
            <div className="row">
              <span className="muted small">
                {remotes > 0
                  ? `${remotes} mando${remotes === 1 ? '' : 's'} conectado${remotes === 1 ? '' : 's'}`
                  : 'Ningún mando conectado'}
              </span>
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  if (!confirmarOlvido) {
                    setConfirmarOlvido(true)
                    return
                  }
                  setConfirmarOlvido(false)
                  setRoom(newRoom())
                  notify('Mandos olvidados · nueva sala')
                }}
              >
                {confirmarOlvido ? '¿Seguro? Pulsa otra vez' : 'Olvidar mandos'}
              </button>
            </div>
            <div className="row">
              <span className="muted small">La tele va a</span>
              <code>{medida.fps > 0 ? `${medida.fps} fps` : 'sin medida'}</code>
              <code>{medida.montados ? 'lienzos montados' : 'lienzos sueltos'}</code>
            </div>
            {kioscoDiag ? (
              <pre className="diag-box">
                {textoDiagnostico(kioscoDiag, {
                  ahora: Date.now(),
                  commit: __COMMIT__,
                  build: __BUILD__,
                  fps: medida.fps,
                  lienzos: medida.montados,
                  panel: {
                    ancho: window.innerWidth,
                    alto: window.innerHeight,
                    dpr: window.devicePixelRatio,
                    pantallaAncho: window.screen.width,
                    pantallaAlto: window.screen.height,
                  },
                })}
              </pre>
            ) : (
              <p className="muted small">
                Diagnóstico: sin kiosco. Panel: build <code>{__COMMIT__}</code> · <code>{__BUILD__}</code>
              </p>
            )}
            <div className="row">
              <label className="switch">
                <input
                  type="checkbox"
                  checked={estira}
                  onChange={(event) => {
                    const on = event.target.checked
                    setEstira(on)
                    localStorage.setItem(ESTIRA_KEY, on ? 'si' : 'no')
                  }}
                  aria-label="Estiramiento de las páginas"
                />
                <span>Estiramiento de las páginas</span>
              </label>
              <span className="muted small">
                {estira
                  ? 'el borde se estira al empujar; se queda guardado'
                  : 'apagado: el borde va con el scroll de siempre'}
              </span>
            </div>
            <p className="muted small">
              Así se ve en la tele cuándo baja: suelta los lienzos si va bajo 38 fps y
              vuelve con ellos tras 4 ventanas buenas seguidas y 6 s desde que se soltaron.
            </p>
            <p className="muted small">
              Build <code>{__COMMIT__}</code> · <code>{diag}</code>
            </p>
            <p className="muted small">
              Los inicios de sesión se quedan en el navegador de la tele, app por app: no hace
              falta guardarlos aparte.
            </p>
            {kioskRef.current && (
              <div className="row">
                <button
                  type="button"
                  className="ghost"
                  onClick={() => kioskRef.current?.open(`${location.origin}/check`)}
                >
                  Probar cursor, clic y teclas
                </button>
                <span className="muted small">
                  Abre en la tele una página que cuenta lo que le llega del mando, antes de tocar Netflix.
                </span>
              </div>
            )}
            <div className="row">
              <button type="button" className="ghost" onClick={() => void mirarPantalla()}>
                Diagnóstico de pantalla
              </button>
              <span className="muted small">
                Dice qué monitores ve el kiosco y dónde ha dejado la ventana.
              </span>
            </div>
            {pantalla && <pre className="diag-box">{pantalla}</pre>}
            {pantallas.length > 1 && (
              <div className="row">
                <span className="muted small">Ver en:</span>
                {pantallas.map((monitor, index) => (
                  <button
                    key={`${monitor.x},${monitor.y}`}
                    type="button"
                    className="ghost"
                    onClick={() => void elegirPantalla(monitor.x, monitor.y)}
                  >
                    {index + 1} · {monitor.ancho}×{monitor.alto}
                  </button>
                ))}
              </div>
            )}
            <div className="row">
              <span className="muted small">
                {version
                  ? `Versión ${version.actual}${version.origen ? ` (${version.origen})` : ''}${
                      version.nueva
                        ? ` · hay ${version.ultima}`
                        : version.ultima
                          ? ' · al día'
                          : ' · sin poder mirar'
                    }`
                  : 'Versión: sin kiosco'}
              </span>
              {version?.nueva && version.portable && version.url && (
                <a className="ghost" href={version.url} target="_blank" rel="noreferrer">
                  Descargar {version.ultima}
                </a>
              )}
              {version?.nueva && !version.portable && (
                <button type="button" className="ghost" onClick={() => void actualizar()} disabled={actualizando}>
                  {actualizando ? 'Instalando…' : 'Actualizar'}
                </button>
              )}
              {/* Si la actualización sola no arranca (firma, antivirus, perfil),
                  el setup se puede bajar y lanzar a mano. */}
              {version?.nueva && !version.portable && version.url && (
                <a className="ghost" href={version.url} target="_blank" rel="noreferrer">
                  Descargar a mano
                </a>
              )}
              {version && (
                <button type="button" className="ghost" onClick={() => void mirarVersion()}>
                  Buscar ahora
                </button>
              )}
              {version?.falloActualizar && (
                <span className="muted small">
                  · la actualización a {version.falloActualizar.version} falló al{' '}
                  {PASOS[version.falloActualizar.paso ?? 'bajar']}:{' '}
                  {version.falloActualizar.mensaje}
                </span>
              )}
            </div>
            {qr && (
              <div className="row">
                <img className="qr-mini" src={qr} alt="Código QR para abrir el mando" width={132} height={132} />
                <a className="ghost" href={remoteUrl(room, remoteBase)} target="_blank" rel="noreferrer">
                  Abrir el mando
                </a>
              </div>
            )}
            <label>
              URL del mando (Vercel)
              <input
                value={remoteBase}
                onChange={(event) => setRemoteBase(event.target.value)}
                onBlur={() => saveRemoteBase(remoteBase)}
              />
            </label>
            <p className="muted small">
              El enlace de YouTube, Twitch o Spotify se pega en la propia app, en el
              reproductor, y se cambia ahí cuando se quiera.
            </p>
          </section>
        )}
      </main>

      <div ref={haloRef} className="halo" aria-hidden="true" />

      <div ref={cursorRef} className={`cursor${cursorOn ? ' is-on' : ''}`} aria-hidden="true">
        <span />
      </div>

      {overlay?.kind === 'app' && (
        <div className="overlay">
          <header className="overlay-top">
            <div>
              <p className="eyebrow">App</p>
              <h2>{overlay.app.name}</h2>
            </div>
            <div className="overlay-actions">
              {overlay.app.embeddable && (
                <button
                  type="button"
                  className="ghost"
                  onClick={() => window.open(overlay.app.url, '_blank')}
                >
                  Abrir la web
                </button>
              )}
              <button type="button" className="ghost" onClick={() => togglePin(overlay.app.id)}>
                {pins.includes(overlay.app.id) ? '★ Quitar de inicio' : '★ Fijar en inicio'}
              </button>
              <button type="button" className="primary" onClick={() => setOverlay(null)}>
                Volver al panel
              </button>
            </div>
          </header>
          {overlay.app.embeddable && (
            <form
              className="player-nav"
              onSubmit={(event) => {
                event.preventDefault()
                const field = event.currentTarget.elements.namedItem('link')
                openLink(overlay.app, field instanceof HTMLInputElement ? field.value : '')
              }}
            >
              <input
                key={overlay.app.id}
                name="link"
                defaultValue={embeds[overlay.app.id] ?? ''}
                aria-label={`Qué abrir en ${overlay.app.name}`}
                placeholder={
                  overlay.app.id === 'youtube'
                    ? 'Pega un vídeo o una playlist de YouTube y pulsa Abrir'
                    : overlay.app.id === 'twitch'
                      ? 'Canal de Twitch y pulsa Abrir'
                      : 'Playlist, álbum o canción de Spotify y pulsa Abrir'
                }
              />
              <button type="submit" className="ghost">
                Abrir
              </button>
            </form>
          )}
          {overlay.app.embeddable && mediaTarget(overlay.app, embeds[overlay.app.id] ?? '') ? (
            <div className="player">
              <div ref={playerBox} className="player-box" />
              <div className="player-bar">
                {caps.seek && (
                  <button type="button" className="ghost" onClick={() => seek(-10)} aria-label="Retroceder 10 segundos">
                    ⏪ 10 s
                  </button>
                )}
                <button
                  type="button"
                  className="ghost"
                  onClick={() => mediaAction(media === 'playing' ? 'pause' : 'play')}
                >
                  {media === 'playing' ? 'Pausa' : 'Play'}
                </button>
                {caps.seek && (
                  <button type="button" className="ghost" onClick={() => seek(10)} aria-label="Avanzar 10 segundos">
                    10 s ⏩
                  </button>
                )}
                {caps.volume && (
                  <button type="button" className="ghost" onClick={() => volume(-10)} aria-label="Bajar volumen">
                    Vol −
                  </button>
                )}
                {caps.volume && (
                  <button type="button" className="ghost" onClick={() => volume(10)} aria-label="Subir volumen">
                    Vol +
                  </button>
                )}
                <span className="player-hint">{playerHint}</span>
                <span className={`player-state${media === 'playing' ? ' is-on' : ''}`}>
                  {MEDIA_LABEL[media]}
                </span>
                {media === 'error' && (
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => window.open(overlay.app.url, '_blank')}
                  >
                    Abrir en pestaña
                  </button>
                )}
              </div>
            </div>
          ) : overlay.app.embeddable ? (
            <div className="notice">
              <p>
                {overlay.app.name} se reproduce aquí mismo, con el puntero y las teclas del mando.
                Pega arriba el enlace de lo que quieras ver y pulsa Abrir: puedes cambiarlo cuando
                quieras, sin volver a Ajustes.
              </p>
              <p className="small muted">
                Su web completa no se deja incrustar, así que aquí se navega cambiando de vídeo,
                playlist o canal. Para la app entera, usa «Abrir en pestaña».
              </p>
            </div>
          ) : (
            <div className="notice">
              <p>
                El navegador ha bloqueado la pestaña de {overlay.app.name}. Pulsa el botón y se abre:
                su web no se puede incrustar aquí.
              </p>
              <button
                type="button"
                className="ghost"
                onClick={() => window.open(overlay.app.url, '_blank')}
              >
                Abrir {overlay.app.name} en pestaña
              </button>
              {overlay.app.id === 'spotify' && (
                <button
                  type="button"
                  className="ghost"
                  onClick={() => window.open('https://open.spotify.com', '_blank')}
                >
                  Abrir Spotify web
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {intro && (
        <div className="intro intro--diseno" aria-hidden="true">
          <strong className="intro-word">MauriceTV</strong>
          <Core estado={live ? (remotes > 0 ? 'en-linea' : 'sin-mando') : 'conectando'} />
          <span className="intro-line" />
        </div>
      )}

      {volumen && <div className="volumen">{volumen}</div>}

      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
