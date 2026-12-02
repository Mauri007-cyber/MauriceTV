// Puente con salon-kiosk: cuando el panel corre dentro del navegador en kiosco
// de la tele (?kiosk=1), ya no hace falta incrustar nada. El agente abre la web
// de verdad en otra pestaña y le manda lo que hacemos con el mando.

export type Kiosk = {
  open: (url: string) => void
  close: () => void
  move: (dx: number, dy: number) => void
  click: () => void
  key: (value: string) => void
  scroll: (dy: number) => void
  text: (value: string) => void
  erase: () => void
}

type KioskOptions = {
  onOpen: () => void
  onClose: () => void
}

export function isKiosk(): boolean {
  return new URLSearchParams(location.search).has('kiosk')
}

export function createKiosk(options: KioskOptions): Kiosk | null {
  if (!isKiosk()) return null

  let socket: WebSocket | null = null
  let queued: string[] = []
  let retry = 0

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
      for (const text of queued) socket?.send(text)
      queued = []
    })
    socket.addEventListener('message', (event) => {
      try {
        const message = JSON.parse(String(event.data)) as { t?: string; open?: boolean }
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
      window.setTimeout(connect, 400 * retry)
    })
  }

  connect()

  return {
    open: (url) => send({ t: 'open', url }),
    close: () => send({ t: 'close' }),
    move: (dx, dy) => send({ t: 'move', dx, dy }),
    click: () => send({ t: 'click' }),
    key: (value) => send({ t: 'key', v: value }),
    scroll: (dy) => send({ t: 'scroll', dy }),
    text: (value) => send({ t: 'text', v: value }),
    // Borrar una letra, no «atrás»: la web del kiosco es la que tiene el foco.
    erase: () => send({ t: 'key', v: 'Backspace' }),
  }
}
