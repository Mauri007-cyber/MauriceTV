import Peer from 'peerjs'
import type { DataConnection } from 'peerjs'

export type Command =
  | { k: 'key'; v: string }
  | { k: 'ptr'; dx: number; dy: number }
  | { k: 'click' }
  | { k: 'app'; id: string }
  | { k: 'media'; v: 'play' | 'pause' }

export type Room = {
  send: (command: Command) => void
  state: (on: boolean) => void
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
const WATCH_MS = 3000
const SILENCE_MS = 12000

// STUN plus a public TURN fallback: a phone on mobile data behind a strict NAT
// can still reach the TV.
const NETWORK = {
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:global.stun.twilio.com:3478' },
      {
        urls: [
          'turn:openrelay.metered.ca:80',
          'turn:openrelay.metered.ca:443',
          'turn:openrelay.metered.ca:443?transport=tcp',
        ],
        username: 'openrelayproject',
        credential: 'openrelayproject',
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
  const conns = new Map<DataConnection, number>()
  handlers.onDebug?.('P2P: conectando')

  // Also the heartbeat: every remote learns the real state even if a message was
  // lost, and the panel hears from the remote.
  const push = () => {
    for (const conn of conns.keys()) if (conn.open) conn.send({ t: 'state', on: playing })
  }

  const attach = (conn: DataConnection) => {
    conn.on('open', () => {
      conns.set(conn, Date.now())
      handlers.onRemotes?.(conns.size)
      // The remote that just linked starts with the real state.
      conn.send({ t: 'state', on: playing })
    })
    conn.on('data', (raw) => {
      if (!conns.has(conn)) return
      conns.set(conn, Date.now())
      const message = raw as { t?: string; c?: Command }
      if (message.t === 'ping') {
        conn.send({ t: 'state', on: playing })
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
    if (closed || (peer && !peer.destroyed)) return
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
    })
    next.on('connection', attach)
    next.on('error', (err) => {
      const type = (err as { type?: string }).type ?? 'error'
      handlers.onDebug?.(`P2P error: ${type}`)
      // After a reload the old socket can still hold the id for a moment.
      if (type !== 'unavailable-id') return
      if (peer !== next) return
      peer = null
      handlers.onLive?.(false)
      next.destroy()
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
