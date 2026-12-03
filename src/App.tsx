import { useCallback, useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { APPS, appById, mediaTarget } from './apps'
import type { AppDef } from './apps'
import { mountPlayer } from './players'
import type { MediaState, PlayerHandle } from './players'
import { createKiosk } from './kiosk'
import type { Kiosk } from './kiosk'
import Core from './Core'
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
const RECENT_KEY = 'salon.recents'
const DISENO_KEY = 'salon.diseno'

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

// Interruptor de Ajustes: se queda puesto para la proxima vez que se abra.
function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

function writeFlag(key: string, value: boolean): void {
  localStorage.setItem(key, value ? '1' : '0')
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
  // Prueba del diseno nuevo: interruptor en Ajustes, apagado por defecto, para
  // verlo y volver atras sin tocar la URL.
  const [diseno, setDiseno] = useState(() => readFlag(DISENO_KEY))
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
  const [recents, setRecents] = useState<string[]>(() => readIds(RECENT_KEY))
  const [cursorOn, setCursorOn] = useState(false)
  const [media, setMedia] = useState<MediaState>('idle')
  // Lo que el reproductor abierto sabe hacer: Spotify no tiene volumen propio.
  const [caps, setCaps] = useState({ seek: false, volume: false })
  // Con el kiosco de la tele delante, la web real ocupa la pantalla y el panel
  // se queda detras: mientras tanto el mando conduce esa web, no el panel.
  const [kioskOpen, setKioskOpen] = useState(false)
  // Monitores que ve el kiosco y donde dejo la ventana, para probar en el PC.
  const [pantalla, setPantalla] = useState<string | null>(null)
  // Monitores que ve el kiosco (para elegir en cuál se ve) y versión instalada.
  const [pantallas, setPantallas] = useState<Monitor[]>([])
  const [version, setVersion] = useState<{
    actual: string
    ultima: string | null
    url: string | null
    nueva: boolean
    portable: boolean
    // Lo pone el kiosco si la ultima actualizacion no pudo ni lanzarse.
    falloActualizar?: { mensaje: string; version: string; cuando: number } | null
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

  const home = [
    ...pins.map((id) => appById(id)).filter((app): app is AppDef => app !== null),
    ...APPS.filter((app) => !pins.includes(app.id)),
  ]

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
    setRecents((value) => {
      const next = [app.id, ...value.filter((id) => id !== app.id)].slice(0, 4)
      writeIds(RECENT_KEY, next)
      return next
    })
    const kiosk = kioskRef.current
    if (kiosk) {
      kiosk.open(app.url)
      return
    }
    if (!app.embeddable) {
      const win = window.open(app.url, '_blank')
      if (win) {
        win.opener = null
        return
      }
    }
    setOverlay({ kind: 'app', app })
  }, [])

  const probarDiseno = useCallback(() => {
    setDiseno((value) => {
      const next = !value
      writeFlag(DISENO_KEY, next)
      return next
    })
  }, [])

  const notify = useCallback((text: string) => {
    setToast(text)
    window.setTimeout(() => setToast(null), 2200)
  }, [])

  // Solo dentro de salon-kiosk (?kiosk=1). Ahi si se puede tener Netflix de
  // verdad: el agente abre la web en otra pestaña y le pasa raton y teclas.
  useEffect(() => {
    kioskRef.current = createKiosk({
      onOpen: () => setKioskOpen(true),
      onClose: () => setKioskOpen(false),
      // El mando necesita saber en que campo escribe para vaciar su caja al
      // cambiar de campo: si no, el PIN de un campo se va al siguiente.
      onFocus: (focus) => roomRef.current?.focus(focus),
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
        if (!cursorOnRef.current) {
          cursorOnRef.current = true
          setCursorOn(true)
        }
        if (hideTimer.current) window.clearTimeout(hideTimer.current)
        hideTimer.current = window.setTimeout(() => {
          cursorOnRef.current = false
          setCursorOn(false)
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
        node?.closest<HTMLElement>('button')?.click()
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

  // El mando lleva la misma piel mientras el interruptor este encendido.
  useEffect(() => {
    roomRef.current?.skin(diseno)
  }, [diseno, room])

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
    <div className={`shell${diseno ? ' shell--diseno' : ''}`}>
      <main className="stage">
        <header className="top">
          <div className="brandline">
            {diseno ? (
              <div>
                <p className="reloj">{now}</p>
                <p className="fecha">{diaHoy()}</p>
              </div>
            ) : (
              <div>
                <div className="brand-row">
                  <span className="wordmark">MauriceTV</span>
                  <span className="clock">{now}</span>
                </div>
                <h1>Tu tele, en cualquier pantalla</h1>
              </div>
            )}
          </div>
          <div className="top-actions">
            {diseno && <span className="wordmark">MauriceTV</span>}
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
            {recents.length > 0 && (
              <div className="recents">
                <p className="eyebrow">Últimas</p>
                {recents
                  .map((id) => appById(id))
                  .filter((app): app is AppDef => app !== null)
                  .map((app) => (
                    <button
                      key={app.id}
                      type="button"
                      className="recent"
                      onClick={() => openApp(app)}
                    >
                      <img src={app.logo} alt="" />
                      {app.name}
                    </button>
                  ))}
              </div>
            )}
            <div className="grid" ref={gridRef}>
              {home.map((app, index) => {
                const pinned = pins.includes(app.id)
                return (
                  <div
                    key={app.id}
                    className="card-wrap"
                    style={{ ['--brand' as string]: app.color, ['--i' as string]: index }}
                  >
                    <button
                      type="button"
                      data-app={app.id}
                      className={`card${focus === index ? ' is-focus' : ''}${pinned ? ' is-pin' : ''}`}
                      onMouseEnter={() => setFocus(index)}
                      onClick={() => openApp(app)}
                    >
                      {diseno && focus === index && (
                        <>
                          <span className="hud hud--tl" aria-hidden="true" />
                          <span className="hud hud--tr" aria-hidden="true" />
                          <span className="hud hud--bl" aria-hidden="true" />
                          <span className="hud hud--br" aria-hidden="true" />
                        </>
                      )}
                      <img src={app.logo} alt="" />
                      <span className="card-name">{app.name}</span>
                      {app.embeddable && <span className="card-hint">Reproductor propio</span>}
                    </button>
                    <button
                      type="button"
                      data-pin={app.id}
                      className={`pin-btn${pinned ? ' is-on' : ''}${pinFocus === index ? ' is-focus' : ''}`}
                      aria-pressed={pinned}
                      aria-label={pinned ? `Quitar ${app.name} de inicio` : `Fijar ${app.name} en inicio`}
                      title={pinned ? 'Quitar de inicio' : 'Fijar en inicio'}
                      onClick={(event) => {
                        event.stopPropagation()
                        togglePin(app.id)
                      }}
                    >
                      ★
                    </button>
                  </div>
                )
              })}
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
              <span className="muted small">Probar el diseño</span>
              <button
                type="button"
                role="switch"
                aria-checked={diseno}
                className={`switch${diseno ? ' is-on' : ''}`}
                aria-label="Probar el diseño nuevo en el intro"
                title="Probar el diseño"
                onClick={probarDiseno}
              >
                <span className="switch-knob" aria-hidden="true" />
              </button>
              <span className="muted small">
                Intro con el Núcleo · apagado se ve como siempre
              </span>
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
                  ? `Versión ${version.actual}${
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
              {version && (
                <button type="button" className="ghost" onClick={() => void mirarVersion()}>
                  Buscar ahora
                </button>
              )}
              {version?.falloActualizar && (
                <span className="muted small">
                  · no pude lanzar la actualización a {version.falloActualizar.version}:{' '}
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
            {APPS.filter((app) => app.embeddable).map((app) => (
              <label key={app.id}>
                {app.name} · vídeo, canal o playlist
                <input
                  value={embeds[app.id] ?? ''}
                  placeholder={app.id === 'twitch' ? 'midudev' : 'https://…'}
                  onChange={(event) => saveEmbed(app.id, event.target.value)}
                />
              </label>
            ))}
          </section>
        )}
      </main>

      {/* Nunca encima del reproductor: el QR tapaba el video y la barra de
          YouTube. Al volver al panel aparece otra vez. */}
      {qr && view === 'home' && !overlay && remotes === 0 && (
        <aside className="pair">
          <img src={qr} alt="Código QR para abrir el mando" width={168} height={168} />
          <div>
            <p className="eyebrow">Mando · sin instalar</p>
            <strong>Escanea y manda</strong>
            <code>{remoteBase.replace(/^https?:\/\//, '')}</code>
          </div>
        </aside>
      )}

      <div className="aura" aria-hidden="true" />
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
        <div className={`intro${diseno ? ' intro--diseno' : ''}`} aria-hidden="true">
          <strong className="intro-word">MauriceTV</strong>
          {diseno && (
            <Core estado={live ? (remotes > 0 ? 'en-linea' : 'sin-mando') : 'conectando'} />
          )}
          <span className="intro-line" />
        </div>
      )}

      {volumen && <div className="volumen">{volumen}</div>}

      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
