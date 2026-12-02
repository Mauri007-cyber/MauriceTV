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
}

// PeerJS public cloud: no account, no project, no keys. Data goes peer to peer.
const PANEL_PREFIX = 'salon-panel-'
const ROOM_KEY = 'salon.room'
const REMOTE_KEY = 'salon.remote'
const WATCH_MS = 3000

const NETWORK = {
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:global.stun.twilio.com:3478' },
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
  const conns = new Set<DataConnection>()

  const attach = (conn: DataConnection) => {
    conn.on('open', () => {
      conns.add(conn)
      handlers.onRemotes?.(conns.size)
      // The remote that just linked starts with the real state.
      conn.send({ t: 'state', on: playing })
    })
    conn.on('data', (raw) => {
      const message = raw as { t?: string; c?: Command }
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
    next.on('open', () => handlers.onLive?.(true))
    next.on('disconnected', () => next.reconnect())
    next.on('connection', attach)
    next.on('error', (err) => {
      // After a reload the old socket can still hold the id for a moment.
      if ((err as { type?: string }).type !== 'unavailable-id') return
      if (peer !== next) return
      peer = null
      handlers.onLive?.(false)
      next.destroy()
    })
  }

  // Same reason as the remote: the id can be busy or the socket can drop with
  // no further events, so this keeps the panel registered by itself.
  sweep = window.setInterval(() => {
    if (closed) return
    if (!peer || peer.destroyed) {
      open()
      return
    }
    if (peer.disconnected) peer.reconnect()
  }, WATCH_MS)

  open()

  return {
    send: (command) => {
      for (const conn of conns) if (conn.open) conn.send({ t: 'cmd', c: command })
    },
    state: (on) => {
      playing = on
      for (const conn of conns) if (conn.open) conn.send({ t: 'state', on })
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
