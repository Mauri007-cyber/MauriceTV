import { createClient } from '@supabase/supabase-js'
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js'

export type CloudConfig = { url: string; key: string }

const CONFIG_KEY = 'salon.cloud'
const ROOM_KEY = 'salon.room'
const REMOTE_KEY = 'salon.remote'

export function readConfig(): CloudConfig | null {
  const envUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
  if (envUrl && envKey) return { url: envUrl, key: envKey }
  try {
    const raw = localStorage.getItem(CONFIG_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<CloudConfig>
    if (typeof parsed.url !== 'string' || typeof parsed.key !== 'string') return null
    if (!/^https:\/\/[\w.-]+\.supabase\.co$/.test(parsed.url)) return null
    return { url: parsed.url, key: parsed.key }
  } catch {
    return null
  }
}

export function saveConfig(config: CloudConfig): void {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(config))
}

export function readRoom(): string {
  const existing = localStorage.getItem(ROOM_KEY)
  if (existing && /^[a-z0-9]{8,16}$/.test(existing)) return existing
  const room = Math.random().toString(36).slice(2, 12)
  localStorage.setItem(ROOM_KEY, room)
  return room
}

export function newRoom(): string {
  const room = Math.random().toString(36).slice(2, 12)
  localStorage.setItem(ROOM_KEY, room)
  return room
}

export function readRemoteBase(): string {
  return localStorage.getItem(REMOTE_KEY) ?? 'https://salon-mando.vercel.app'
}

export function saveRemoteBase(value: string): void {
  localStorage.setItem(REMOTE_KEY, value.replace(/\/+$/, ''))
}

export function makeClient(config: CloudConfig): SupabaseClient {
  return createClient(config.url, config.key, {
    realtime: { params: { eventsPerSecond: 40 } },
    auth: { persistSession: false },
  })
}

export type Command =
  | { k: 'key'; v: string }
  | { k: 'ptr'; dx: number; dy: number }
  | { k: 'click' }
  | { k: 'app'; id: string }
  | { k: 'media'; v: 'play' | 'pause' | 'toggle' }

export function roomChannel(client: SupabaseClient, room: string): RealtimeChannel {
  return client.channel(`salon-${room}`, {
    config: { presence: { key: 'panel' }, broadcast: { self: false } },
  })
}
