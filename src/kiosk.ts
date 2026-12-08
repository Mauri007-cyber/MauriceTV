// Puente con salon-kiosk: cuando el panel corre dentro del navegador en kiosco
// de la tele (?kiosk=1), ya no hace falta incrustar nada. El agente abre la web
// de verdad en otra pestaña y le manda lo que hacemos con el mando.

import type { Focus } from './cloud'

export type Kiosk = {
  // La app va con la web: el agente sabe si es Netflix (para moverse entre
  // títulos con las teclas) o un reproductor (ahí las teclas son del vídeo).
  open: (url: string, app?: string) => void
  close: () => void
  back: () => void
  move: (dx: number, dy: number) => void
  click: () => void
  key: (value: string) => void
  scroll: (dy: number) => void
  text: (value: string) => void
  erase: () => void
  vol: (value: 'up' | 'down' | 'mute') => void
}

type KioskOptions = {
  onOpen: () => void
  onClose: () => void
  // Campo con el foco en la web abierta, o null si no hay ninguno.
  onFocus?: (focus: Focus | null) => void
  // El kiosco no pudo hacer algo (por ejemplo, abrir la app: no hay navegador).
  onError?: (message: string) => void
}

export function isKiosk(): boolean {
  return new URLSearchParams(location.search).has('kiosk')
}

export function createKiosk(options: KioskOptions): Kiosk | null {
  if (!isKiosk()) return null

  let socket: WebSocket | null = null
  let queued: string[] = []
  let retry = 0
  let fallos = 0
  // Marca de «ya recargue una vez»: evita un bucle de recargas.
  const CLAVE_RECARGA = 'mauricetv.recarga-mando'

  const send = (payload: unknown) => {
    const text = JSON.stringify(payload)
    if (socket?.readyState === WebSocket.OPEN) socket.send(text)
    else queued.push(text)
  }

  const connect = () => {
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/agent`
    socket = new WebSocket(url)
    socket.addEventListener('open', () => {
      retry = 0
      fallos = 0
      sessionStorage.removeItem(CLAVE_RECARGA)
      for (const text of queued) socket?.send(text)
      queued = []
    })
    socket.addEventListener('message', (event) => {
      try {
        const message = JSON.parse(String(event.data)) as {
          t?: string
          open?: boolean
          app?: boolean
          f?: Focus | null
          message?: string
        }
        if (message.t === 'error') {
          options.onError?.(message.message ?? 'la tele no responde')
          return
        }
        if (message.t === 'focus') {
          options.onFocus?.(message.f ?? null)
          return
        }
        // El kiosco dice al enlazar si ya tenia una app abierta: al recargar
        // el panel (o al reconectar) el mando seguia fuera de la app y sus
        // teclas movian las tarjetas que quedan detras.
        if (message.t === 'ready') {
          if (message.app) options.onOpen()
          else options.onClose()
          return
        }
        if (message.t !== 'state') return
        if (message.open) options.onOpen()
        else options.onClose()
      } catch {
        /* mensaje roto */
      }
    })
    socket.addEventListener('close', () => {
      socket = null
      // El agente puede estar arrancando: se reintenta sin molestar.
      retry = Math.min(retry + 1, 6)
      fallos += 1
      // Varios fallos seguidos: la cookie de sesion puede ser vieja (el kiosco
      // reinicio y cambio el token). Se recarga una vez para cogerla; si vuelve
      // a fallar, sigue reintentando sin recargarse en bucle.
      if (fallos >= 4 && !sessionStorage.getItem(CLAVE_RECARGA)) {
        sessionStorage.setItem(CLAVE_RECARGA, '1')
        location.reload()
        return
      }
      window.setTimeout(connect, 400 * retry)
    })
  }

  connect()

  return {
    open: (url, app) => send({ t: 'open', url, app }),
    close: () => send({ t: 'close' }),
    // Atrás dentro de la web abierta, no cerrarla (para eso está close).
    back: () => send({ t: 'back' }),
    move: (dx, dy) => send({ t: 'move', dx, dy }),
    click: () => send({ t: 'click' }),
    key: (value) => send({ t: 'key', v: value }),
    scroll: (dy) => send({ t: 'scroll', dy }),
    text: (value) => send({ t: 'text', v: value }),
    // Borrar una letra, no «atrás»: la web del kiosco es la que tiene el foco.
    erase: () => send({ t: 'key', v: 'Backspace' }),
    // Volumen del sistema de la tele, no el del panel.
    vol: (value) => send({ t: 'vol', v: value }),
  }
}
