import Peer from 'peerjs'
import type { DataConnection } from 'peerjs'

export type Command =
  | { k: 'key'; v: string }
  | { k: 'ptr'; dx: number; dy: number }
  | { k: 'click' }
  | { k: 'app'; id: string }
  | { k: 'media'; v: 'play' | 'pause' }
  | { k: 'vol'; v: 'up' | 'down' | 'mute' }
  | { k: 'text'; v: string }
  | { k: 'erase' }
  | { k: 'home' }
  | { k: 'scroll'; dy: number }

// El campo que tiene el foco en la web abierta: el mando lo usa para saber
// donde escribe y para vaciar su caja al cambiar de campo.
export type Focus = { label: string; kind: 'text' | 'password'; max: number }

export type Room = {
  send: (command: Command) => void
  state: (on: boolean) => void
  focus: (focus: Focus | null) => void
  // El color del mundo enfocado: el mando tiñe su núcleo con él. Si el mando
  // no lo entiende, no pasa nada: es un mensaje más del canal.
  tinte: (app: string, color: string) => void
  close: () => void
}

export type RoomHandlers = {
  onCommand?: (command: Command) => void
  onState?: (on: boolean) => void
  onRemotes?: (count: number) => void
  onLive?: (live: boolean) => void
  onDebug?: (text: string) => void
}

// PeerJS public cloud: no account, no project, no keys. Data goes peer to peer.
const PANEL_PREFIX = 'salon-panel-'
const ROOM_KEY = 'salon.room'
const REMOTE_KEY = 'salon.remote'
const WATCH_MS = 1500
const SILENCE_MS = 4000
const ID_RETRY_MS = 1200

// The public cloud server is named outright: leaving it to the default made
// some versions probe fallbacks before registering the name.
// With only STUN, a home router or 4G (CGNAT/symmetric NAT) never links: the
// panel stays "Conectando". The relay that the PeerJS client ships with goes
// back in, plus two STUN.
const NETWORK = {
  host: '0.peerjs.com',
  port: 443,
  secure: true,
  path: '/',
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
      {
        urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'],
        username: 'peerjs',
        credential: 'peerjsp',
      },
    ],
  },
}

function panelId(room: string): string {
  return `${PANEL_PREFIX}${room}`
}

export function readRoom(): string {
  const existing = localStorage.getItem(ROOM_KEY)
  if (existing && /^[a-z0-9]{8,20}$/.test(existing)) return existing
  return newRoom()
}

export function newRoom(): string {
  const room = Math.random().toString(36).slice(2, 14)
  localStorage.setItem(ROOM_KEY, room)
  return room
}

export function readRemoteBase(): string {
  return localStorage.getItem(REMOTE_KEY) ?? 'https://salon-mando.vercel.app'
}

export function saveRemoteBase(value: string): void {
  localStorage.setItem(REMOTE_KEY, value.replace(/\/+$/, ''))
}

// The QR only carries the random room: there is nothing else to configure.
export function remoteUrl(room: string, base: string): string {
  return `${base}/?s=${room}`
}

export function startRoom(_role: 'panel' | 'mando', room: string, handlers: RoomHandlers): Room {
  let peer: Peer | null = null
  let sweep: number | null = null
  let closed = false
  let playing = false
  let field: Focus | null = null
  // After a reload the server can still hold the name for a moment.
  let retryAt = 0
  const conns = new Map<DataConnection, number>()
  handlers.onDebug?.('P2P: conectando')

  // Una sola foto del panel para cada mando: lo que suena, la piel y el campo
  // con foco. Asi el que acaba de enlazar, el que responde a un ping y el
  // latido reciben exactamente lo mismo. La piel va siempre: el mando es otro
  // origen y no puede sacarla de su propio localStorage.
  const snapshot = (conn: DataConnection) => {
    if (!conn.open) return
    conn.send({ t: 'state', on: playing })
    conn.send({ t: 'skin', on: true })
    conn.send({ t: 'focus', f: field })
  }

  const push = () => {
    for (const conn of conns.keys()) snapshot(conn)
  }

  const attach = (conn: DataConnection) => {
    conn.on('open', () => {
      conns.set(conn, Date.now())
      handlers.onRemotes?.(conns.size)
      // The remote that just linked starts with the real state.
      snapshot(conn)
    })
    conn.on('data', (raw) => {
      if (!conns.has(conn)) return
      conns.set(conn, Date.now())
      const message = raw as { t?: string; c?: Command }
      if (message.t === 'ping') {
        snapshot(conn)
        return
      }
      if (message.t === 'cmd' && message.c) handlers.onCommand?.(message.c)
    })
    const gone = () => {
      if (conns.delete(conn)) handlers.onRemotes?.(conns.size)
    }
    conn.on('close', gone)
    conn.on('error', gone)
  }

  const open = () => {
    if (closed || (peer && !peer.destroyed) || Date.now() < retryAt) return
    const next = new Peer(panelId(room), { debug: 0, ...NETWORK })
    peer = next
    next.on('open', () => {
      handlers.onLive?.(true)
      handlers.onDebug?.(`P2P listo · ${panelId(room)}`)
    })
    // Reconnecting reuses the old token: if it expired the server answers
    // invalid-key forever. Rebuild the peer instead, with a fresh token.
    next.on('disconnected', () => {
      handlers.onLive?.(false)
      handlers.onDebug?.('P2P: caído, reintentando')
      if (peer !== next) return
      peer = null
      next.destroy()
      // Do not wait for the sweep: register again right away.
      open()
    })
    next.on('connection', attach)
    next.on('error', (err) => {
      const type = (err as { type?: string }).type ?? 'error'
      handlers.onDebug?.(`P2P error: ${type}`)
      // After a reload the old socket can still hold the id for a moment,
      // so back off instead of hammering the same name.
      if (type !== 'unavailable-id') return
      if (peer !== next) return
      peer = null
      handlers.onLive?.(false)
      next.destroy()
      retryAt = Date.now() + ID_RETRY_MS
      handlers.onDebug?.('P2P: nombre ocupado, reintentando')
    })
  }

  // The id can be busy or the socket can drop with no further event, and a dead
  // remote must stop counting as online, so this keeps the panel healthy.
  sweep = window.setInterval(() => {
    if (closed) return
    if (!peer || peer.destroyed) {
      open()
      return
    }
    if (peer.disconnected) {
      const dead = peer
      peer = null
      dead.destroy()
      open()
      return
    }
    const now = Date.now()
    let lost = false
    for (const [conn, at] of conns) {
      if (conn.open && now - at <= SILENCE_MS) continue
      conns.delete(conn)
      lost = true
      try {
        conn.close()
      } catch {
        /* ya cerrada */
      }
    }
    if (lost) handlers.onRemotes?.(conns.size)
    push()
  }, WATCH_MS)

  open()

  return {
    send: (command) => {
      for (const conn of conns.keys()) if (conn.open) conn.send({ t: 'cmd', c: command })
    },
    state: (on) => {
      playing = on
      push()
    },
    focus: (next) => {
      field = next
      push()
    },
    tinte: (app, color) => {
      for (const conn of conns.keys()) if (conn.open) conn.send({ t: 'tinte', app, color })
    },
    close: () => {
      closed = true
      if (sweep !== null) window.clearInterval(sweep)
      handlers.onLive?.(false)
      conns.clear()
      peer?.destroy()
      peer = null
    },
  }
}
