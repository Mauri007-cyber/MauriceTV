import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import QRCode from 'qrcode'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { APPS, appById, mediaTarget } from './apps'
import type { AppDef } from './apps'
import { mountPlayer } from './players'
import type { MediaState, PlayerHandle } from './players'
import {
  makeClient,
  newRoom,
  readConfig,
  readRemoteBase,
  readRoom,
  roomChannel,
  saveConfig,
  saveRemoteBase,
} from './cloud'
import type { CloudConfig, Command } from './cloud'
import { deriveKey, hasVault, newEntryId, open, seal, wipeVault } from './vault'
import type { VaultEntry } from './vault'

type View = 'home' | 'vault' | 'settings'
type Overlay = { kind: 'app'; app: AppDef } | { kind: 'vault' } | null

const EMBED_KEY = 'salon.embed'

function readEmbeds(): Record<string, string> {
  try {
    const raw = localStorage.getItem(EMBED_KEY)
    return raw ? (JSON.parse(raw) as Record<string, string>) : {}
  } catch {
    return {}
  }
}

function clockNow(): string {
  const now = new Date()
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
}

const MEDIA_LABEL: Record<MediaState, string> = {
  idle: 'Sin reproductor',
  loading: 'Cargando',
  playing: 'Reproduciendo',
  paused: 'En pausa',
  error: 'No se pudo cargar',
}

export default function App() {
  const [config, setConfig] = useState<CloudConfig | null>(() => readConfig())
  const [room, setRoom] = useState(() => readRoom())
  const [remoteBase, setRemoteBase] = useState(() => readRemoteBase())
  const [live, setLive] = useState(false)
  const [remotes, setRemotes] = useState(0)
  const [view, setView] = useState<View>('home')
  const [focus, setFocus] = useState(0)
  const [overlay, setOverlay] = useState<Overlay>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [now, setNow] = useState(clockNow)
  const [qr, setQr] = useState<string | null>(null)
  const [embeds, setEmbeds] = useState<Record<string, string>>(readEmbeds)
  const [cursorOn, setCursorOn] = useState(false)
  const [unlocked, setUnlocked] = useState<VaultEntry[] | null>(null)
  const [passphrase, setPassphrase] = useState('')
  const [vaultError, setVaultError] = useState<string | null>(null)
  const [draft, setDraft] = useState({ app: 'netflix', user: '', secret: '' })
  const [media, setMedia] = useState<MediaState>('idle')

  const cursorRef = useRef<HTMLDivElement | null>(null)
  const point = useRef({ x: 0, y: 0 })
  const hideTimer = useRef<number | null>(null)
  const keyRef = useRef<CryptoKey | null>(null)
  const channelRef = useRef<RealtimeChannel | null>(null)
  const playerRef = useRef<PlayerHandle | null>(null)
  const playerBox = useRef<HTMLDivElement | null>(null)

  const notify = useCallback((text: string) => {
    setToast(text)
    window.setTimeout(() => setToast(null), 2200)
  }, [])

  // Keeps the remote's Play/Pausa in sync with what is really playing.
  const announce = useCallback((state: MediaState) => {
    setMedia(state)
    const channel = channelRef.current
    if (!channel) return
    void channel.send({ type: 'broadcast', event: 'play', payload: { on: state === 'playing' } })
  }, [])

  const mediaAction = useCallback(
    (action: 'play' | 'pause' | 'toggle') => {
      const player = playerRef.current
      if (!player) {
        notify('Abre una app con reproductor')
        announce('idle')
        return
      }
      if (action === 'play') player.play()
      else if (action === 'pause') player.pause()
      else player.toggle()
    },
    [announce, notify],
  )

  useEffect(() => {
    const timer = window.setInterval(() => setNow(clockNow()), 15000)
    return () => window.clearInterval(timer)
  }, [])

  // Config from the QR/URL of another device (rare) or first run.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const url = params.get('u')
    const key = params.get('k')
    if (url && key) {
      saveConfig({ url, key })
      setConfig({ url, key })
      window.history.replaceState({}, '', window.location.pathname)
    }
  }, [])

  useEffect(() => {
    if (!config) {
      setQr(null)
      return
    }
    const payload = `${remoteBase}/?s=${room}&u=${encodeURIComponent(config.url)}&k=${encodeURIComponent(config.key)}`
    QRCode.toDataURL(payload, { margin: 2, width: 512, color: { dark: '#04050c', light: '#ffffff' } })
      .then(setQr)
      .catch(() => setQr(null))
  }, [config, room, remoteBase])

  const handle = useCallback(
    (command: Command) => {
      if (command.k === 'app') {
        const app = appById(command.id)
        if (app) setOverlay({ kind: 'app', app })
        return
      }
      if (command.k === 'media') {
        mediaAction(command.v)
        return
      }
      if (command.k === 'key') {
        if (command.v === 'Backspace') {
          setOverlay(null)
          return
        }
        if (command.v === 'Enter') {
          if (overlay) return
          if (view === 'home') setOverlay({ kind: 'app', app: APPS[focus] })
          return
        }
        if (!overlay && view === 'home') {
          const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 4, ArrowUp: -4 }[command.v]
          if (typeof step === 'number') {
            setFocus((value) => Math.min(APPS.length - 1, Math.max(0, value + step)))
          }
        }
        return
      }
      if (command.k === 'ptr') {
        const node = cursorRef.current
        point.current.x = Math.min(window.innerWidth - 2, Math.max(2, point.current.x + command.dx))
        point.current.y = Math.min(window.innerHeight - 2, Math.max(2, point.current.y + command.dy))
        if (node) node.style.transform = `translate3d(${point.current.x}px, ${point.current.y}px, 0)`
        setCursorOn(true)
        if (hideTimer.current) window.clearTimeout(hideTimer.current)
        hideTimer.current = window.setTimeout(() => setCursorOn(false), 2600)
        const target = document.elementFromPoint(point.current.x, point.current.y)?.closest<HTMLElement>('[data-app]')
        if (target) {
          const index = APPS.findIndex((app) => app.id === target.dataset.app)
          if (index >= 0) setFocus(index)
        }
        return
      }
      if (command.k === 'click') {
        const node = document.elementFromPoint(point.current.x, point.current.y) as HTMLElement | null
        const appNode = node?.closest<HTMLElement>('[data-app]')
        if (appNode) {
          const app = appById(appNode.dataset.app ?? '')
          if (app) setOverlay({ kind: 'app', app })
          return
        }
        node?.closest<HTMLElement>('button')?.click()
      }
    },
    [focus, mediaAction, overlay, view],
  )

  const handleRef = useRef(handle)
  handleRef.current = handle

  useEffect(() => {
    if (!config) return
    const client = makeClient(config)
    let channel: RealtimeChannel | null = null
    let disposed = false

    const connect = () => {
      if (disposed) return
      channel = roomChannel(client, room)
      channelRef.current = channel
      channel.on('broadcast', { event: 'cmd' }, ({ payload }) => {
        handleRef.current(payload as Command)
      })
      channel.on('presence', { event: 'sync' }, () => {
        const state = channel?.presenceState() ?? {}
        setRemotes(Object.keys(state).length)
      })
      channel.subscribe((status) => setLive(status === 'SUBSCRIBED'))
    }

    connect()

    return () => {
      disposed = true
      channelRef.current = null
      if (channel) void client.removeChannel(channel)
    }
  }, [config, room])

  const activeApp = overlay?.kind === 'app' ? overlay.app : null

  // Official player, so play/pause from the remote reaches real playback.
  // Depends on the app (stable identity), not on overlay, so reopening the same app
  // from the remote does not restart playback.
  useEffect(() => {
    playerRef.current = null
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
    })
    return () => {
      closed = true
      playerRef.current = null
      void pending.then((handle) => handle?.destroy())
    }
  }, [activeApp, announce, embeds])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOverlay(null)
      if (overlay) return
      if (view !== 'home') return
      const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 4, ArrowUp: -4 }[event.key]
      if (typeof step === 'number') {
        event.preventDefault()
        setFocus((value) => Math.min(APPS.length - 1, Math.max(0, value + step)))
      }
      if (event.key === 'Enter') {
        event.preventDefault()
        setOverlay({ kind: 'app', app: APPS[focus] })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [overlay, view, focus])

  const saveEmbed = (id: string, value: string) => {
    const next = { ...embeds, [id]: value }
    setEmbeds(next)
    localStorage.setItem(EMBED_KEY, JSON.stringify(next))
  }

  const startVault = async () => {
    if (!passphrase.trim()) return
    setVaultError(null)
    try {
      const key = await deriveKey(passphrase)
      keyRef.current = key
      const entries = hasVault() ? await open(key) : []
      setUnlocked(entries)
      setPassphrase('')
    } catch {
      setVaultError('Passphrase incorrecta o bóveda dañada')
    }
  }

  const persist = async (entries: VaultEntry[]) => {
    if (!keyRef.current) return
    await seal(keyRef.current, entries)
    setUnlocked(entries)
  }

  const addEntry = async () => {
    if (!draft.user.trim() || !draft.secret.trim() || !unlocked) return
    await persist([...unlocked, { id: newEntryId(), app: draft.app, user: draft.user, secret: draft.secret }])
    setDraft({ app: draft.app, user: '', secret: '' })
    notify('Guardado cifrado')
  }

  const removeEntry = async (id: string) => {
    if (!unlocked) return
    await persist(unlocked.filter((entry) => entry.id !== id))
  }

  const copy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      notify(`${label} copiado`)
    } catch {
      notify('No se pudo copiar')
    }
  }

  const pairPayload = useMemo(() => {
    if (!config) return ''
    return `${remoteBase}/?s=${room}&u=${encodeURIComponent(config.url)}&k=${encodeURIComponent(config.key)}`
  }, [config, room, remoteBase])

  if (!config) {
    return (
      <main className="setup">
        <div className="setup-card">
          <p className="eyebrow">Salón · configuración</p>
          <h1>Conecta Supabase</h1>
          <p className="muted">
            Pega la URL del proyecto y la clave <code>anon</code>. Se guardan solo en este navegador y
            viajan al mando dentro del QR.
          </p>
          <form
            onSubmit={(event) => {
              event.preventDefault()
              const data = new FormData(event.currentTarget)
              const url = String(data.get('url') ?? '').trim().replace(/\/+$/, '')
              const key = String(data.get('key') ?? '').trim()
              if (!/^https:\/\/[\w.-]+\.supabase\.co$/.test(url) || key.length < 40) {
                notify('Revisa la URL y la clave anon')
                return
              }
              saveConfig({ url, key })
              setConfig({ url, key })
            }}
          >
            <label>
              Project URL
              <input name="url" placeholder="https://xxxx.supabase.co" autoComplete="off" />
            </label>
            <label>
              Anon key
              <input name="key" placeholder="eyJhbGciOi..." autoComplete="off" />
            </label>
            <button type="submit" className="primary">
              Guardar y arrancar
            </button>
          </form>
          <p className="fine">
            La clave anon es pública por diseño; la seguridad real la ponen las políticas de Supabase.
          </p>
        </div>
      </main>
    )
  }

  return (
    <div className="shell">
      <aside className="rail">
        <span className="rail-mark">S</span>
        {(
          [
            ['home', 'Apps'],
            ['vault', 'Bóveda'],
            ['settings', 'Ajustes'],
          ] as [View, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`rail-item${view === id ? ' is-on' : ''}`}
            onClick={() => {
              setView(id)
              setOverlay(null)
            }}
          >
            {label}
          </button>
        ))}
      </aside>

      <main className="stage">
        <header className="top">
          <div>
            <p className="eyebrow">Salón · {now}</p>
            <h1>Tu tele, en cualquier pantalla</h1>
          </div>
          <div className={`pill${live ? ' is-on' : ''}`}>
            <span className="dot" />
            {live ? `En línea · ${remotes} mando${remotes === 1 ? '' : 's'}` : 'Conectando'}
          </div>
        </header>

        {view === 'home' && (
          <>
            <p className="lead">
              Elige una app. Las que tienen reproductor propio se abren aquí y las controla el móvil;
              las demás abren su web y vuelves con el botón.
            </p>
            <div className="grid">
              {APPS.map((app, index) => (
                <button
                  key={app.id}
                  type="button"
                  data-app={app.id}
                  className={`card${focus === index ? ' is-focus' : ''}`}
                  style={{ ['--brand' as string]: app.color }}
                  onMouseEnter={() => setFocus(index)}
                  onClick={() => setOverlay({ kind: 'app', app })}
                >
                  <img src={app.logo} alt="" />
                  <span className="card-name">{app.name}</span>
                  <span className="card-hint">{app.embeddable ? 'Reproductor propio' : app.hint}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {view === 'vault' && (
          <section className="panel">
            <h2>Bóveda cifrada</h2>
            {!unlocked ? (
              <div className="vault-lock">
                <p className="muted">
                  Las contraseñas se guardan cifradas con AES-GCM y una clave derivada de tu
                  passphrase (PBKDF2, 210 000 vueltas). Sin ella no se pueden leer, ni aquí ni en
                  Supabase: no salen de este navegador.
                </p>
                <input
                  type="password"
                  value={passphrase}
                  placeholder="Passphrase"
                  autoComplete="current-password"
                  onChange={(event) => setPassphrase(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void startVault()
                  }}
                />
                <button type="button" className="primary" onClick={() => void startVault()}>
                  Abrir bóveda
                </button>
                {vaultError && <p className="error">{vaultError}</p>}
              </div>
            ) : (
              <div className="vault-open">
                <div className="vault-form">
                  <select value={draft.app} onChange={(event) => setDraft({ ...draft, app: event.target.value })}>
                    {APPS.map((app) => (
                      <option key={app.id} value={app.id}>
                        {app.name}
                      </option>
                    ))}
                  </select>
                  <input
                    placeholder="Usuario o email"
                    value={draft.user}
                    onChange={(event) => setDraft({ ...draft, user: event.target.value })}
                  />
                  <input
                    placeholder="Contraseña"
                    type="password"
                    value={draft.secret}
                    onChange={(event) => setDraft({ ...draft, secret: event.target.value })}
                  />
                  <button type="button" className="primary" onClick={() => void addEntry()}>
                    Guardar
                  </button>
                </div>
                <ul className="vault-list">
                  {unlocked.length === 0 && <li className="muted">Todavía no hay nada guardado.</li>}
                  {unlocked.map((entry) => {
                    const app = appById(entry.app)
                    return (
                      <li key={entry.id}>
                        <img src={app?.logo ?? ''} alt="" />
                        <div>
                          <strong>{app?.name ?? entry.app}</strong>
                          <span>{entry.user}</span>
                          <span className="secret">••••••••</span>
                        </div>
                        <button type="button" onClick={() => void copy(entry.user, 'Usuario')}>
                          Copiar usuario
                        </button>
                        <button type="button" onClick={() => void copy(entry.secret, 'Contraseña')}>
                          Copiar contraseña
                        </button>
                        <button type="button" className="ghost" onClick={() => void removeEntry(entry.id)}>
                          Borrar
                        </button>
                      </li>
                    )
                  })}
                </ul>
                <button
                  type="button"
                  className="ghost"
                  onClick={() => {
                    setUnlocked(null)
                    keyRef.current = null
                  }}
                >
                  Cerrar bóveda
                </button>
                <button
                  type="button"
                  className="ghost danger"
                  onClick={() => {
                    wipeVault()
                    setUnlocked(null)
                    keyRef.current = null
                    notify('Bóveda borrada')
                  }}
                >
                  Borrar bóveda
                </button>
              </div>
            )}
          </section>
        )}

        {view === 'settings' && (
          <section className="panel">
            <h2>Ajustes</h2>
            <p className="muted">
              La sala cambia si la reinicias: el QR nuevo vuelve a emparejar el móvil.
            </p>
            <div className="row">
              <code>sala {room}</code>
              <button type="button" className="ghost" onClick={() => setRoom(newRoom())}>
                Nueva sala
              </button>
            </div>
            <label>
              URL del mando (Vercel)
              <input
                value={remoteBase}
                onChange={(event) => setRemoteBase(event.target.value)}
                onBlur={() => saveRemoteBase(remoteBase)}
              />
            </label>
            <p className="muted small">
              Si cambias de dominio, actualiza esto y vuelve a escanear. Payload actual: {pairPayload.slice(0, 48)}…
            </p>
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
            <button type="button" className="ghost" onClick={() => setConfig(null)}>
              Cambiar Supabase
            </button>
          </section>
        )}
      </main>

      {remotes === 0 && qr && view === 'home' && (
        <aside className="pair">
          <img src={qr} alt="Código QR para abrir el mando" width={168} height={168} />
          <div>
            <p className="eyebrow">Mando · sin instalar</p>
            <strong>Escanea y manda</strong>
            <p className="muted small">Cámara del iPhone. Al enlazarse, este código desaparece.</p>
            <code>{remoteBase.replace(/^https?:\/\//, '')}</code>
          </div>
        </aside>
      )}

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
            <button type="button" className="primary" onClick={() => setOverlay(null)}>
              Volver al panel
            </button>
          </header>
          {overlay.app.embeddable && mediaTarget(overlay.app, embeds[overlay.app.id] ?? '') ? (
            <div className="player">
              <div ref={playerBox} className="player-box" />
              <div className="player-bar">
                <button type="button" className="ghost" onClick={() => mediaAction('play')}>
                  Play
                </button>
                <button type="button" className="ghost" onClick={() => mediaAction('pause')}>
                  Pausa
                </button>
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
              <p>Falta configurar {overlay.app.name}: pega un vídeo, canal o playlist en Ajustes y se abre aquí.</p>
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  setOverlay(null)
                  setView('settings')
                }}
              >
                Ir a Ajustes
              </button>
            </div>
          ) : (
            <div className="notice">
              <p>
                {overlay.app.name} bloquea su web dentro de otra página (X-Frame-Options), así que no
                puede mostrarse aquí. Se abre en una pestaña: el panel sigue detrás y vuelves con el
                botón.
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

      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
