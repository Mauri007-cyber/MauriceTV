export type VaultEntry = {
  id: string
  app: string
  user: string
  secret: string
}

type Sealed = { iv: string; data: string }

const STORE = 'salon.vault'
const SALT = 'salon.vault.salt'

function bytes(value: Uint8Array): string {
  return btoa(String.fromCharCode(...value))
}

function unbytes(value: string): Uint8Array {
  const raw = atob(value)
  const out = new Uint8Array(raw.length)
  for (let index = 0; index < raw.length; index += 1) out[index] = raw.charCodeAt(index)
  return out
}

function saltOf(): Uint8Array {
  const stored = localStorage.getItem(SALT)
  if (stored) return unbytes(stored)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  localStorage.setItem(SALT, bytes(salt))
  return salt
}

export async function deriveKey(passphrase: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: saltOf() as BufferSource, iterations: 210000, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export async function seal(key: CryptoKey, entries: VaultEntry[]): Promise<void> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const payload = new TextEncoder().encode(JSON.stringify(entries))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, payload)
  const sealed: Sealed = { iv: bytes(iv), data: bytes(new Uint8Array(data)) }
  localStorage.setItem(STORE, JSON.stringify(sealed))
}

export async function open(key: CryptoKey): Promise<VaultEntry[]> {
  const raw = localStorage.getItem(STORE)
  if (!raw) return []
  const sealed = JSON.parse(raw) as Sealed
  const data = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: unbytes(sealed.iv) as BufferSource },
    key,
    unbytes(sealed.data) as BufferSource,
  )
  return JSON.parse(new TextDecoder().decode(data)) as VaultEntry[]
}

export function hasVault(): boolean {
  return localStorage.getItem(STORE) !== null
}

export function wipeVault(): void {
  localStorage.removeItem(STORE)
  localStorage.removeItem(SALT)
}

export function newEntryId(): string {
  return Math.random().toString(36).slice(2, 10)
}
