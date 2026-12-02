import type { MediaTarget } from './apps'

export type MediaState = 'idle' | 'loading' | 'playing' | 'paused' | 'error'

export type PlayerHandle = {
  play: () => void
  pause: () => void
  seek?: (delta: number) => boolean
  volume?: (delta: number) => boolean
  destroy: () => void
}

type Notify = (state: MediaState) => void

type YouTubeNamespace = {
  Player: new (
    host: HTMLElement | string,
    options: {
      videoId?: string
      playerVars?: Record<string, string | number>
      events?: {
        onReady?: () => void
        onStateChange?: (event: { data: number }) => void
        onError?: () => void
      }
    },
  ) => {
    playVideo: () => void
    pauseVideo: () => void
    seekTo: (seconds: number, allowSeekAhead: boolean) => void
    getCurrentTime: () => number
    getVolume: () => number
    setVolume: (volume: number) => void
    destroy: () => void
  }
}

type TwitchPlayer = {
  play: () => void
  pause: () => void
  getCurrentTime?: () => number
  getDuration?: () => number
  seek?: (seconds: number) => void
  getVolume?: () => number
  setVolume?: (volume: number) => void
  addEventListener: (event: string, handler: () => void) => void
}

type TwitchNamespace = {
  Player: {
    new (host: string, options: Record<string, unknown>): TwitchPlayer
    READY: string
    PLAY: string
    PLAYING: string
    PAUSE: string
    PLAYBACK_BLOCKED: string
    ENDED: string
  }
}

type SpotifyController = {
  play: () => void
  pause: () => void
  resume: () => void
  // El embed solo ofrece play/pausa, saltar a un segundo y reiniciar: ni volumen
  // ni posicion consultable, por eso la posicion se sigue con playback_update.
  seek?: (seconds: number) => void
  destroy: () => void
  addListener: (
    event: string,
    handler: (event?: { data?: { isPaused?: boolean; position?: number } }) => void,
  ) => void
}

type SpotifyApi = {
  createController: (
    element: HTMLElement,
    options: { uri?: string; url?: string; width?: number | string; height?: number | string },
    callback: (controller: SpotifyController) => void,
  ) => void
}

type Globals = {
  YT?: YouTubeNamespace
  Twitch?: TwitchNamespace
  onSpotifyIframeApiReady?: (api: SpotifyApi) => void
}

const globals = window as Window & Globals
const scripts = new Map<string, Promise<void>>()
let spotifyApi: Promise<SpotifyApi> | null = null

function load(src: string): Promise<void> {
  const ready = scripts.get(src)
  if (ready) return ready
  const pending = new Promise<void>((resolve, reject) => {
    const tag = document.createElement('script')
    tag.src = src
    tag.async = true
    tag.addEventListener('load', () => resolve())
    tag.addEventListener('error', () => reject(new Error(src)))
    document.head.append(tag)
  })
  scripts.set(src, pending)
  return pending
}

function waitFor<T>(test: () => T | null | undefined, timeout = 9000): Promise<T> {
  return new Promise((resolve, reject) => {
    const started = performance.now()
    const tick = () => {
      const value = test()
      if (value) {
        resolve(value)
        return
      }
      if (performance.now() - started > timeout) {
        reject(new Error('timeout'))
        return
      }
      window.setTimeout(tick, 80)
    }
    tick()
  })
}

function spotifyApiReady(): Promise<SpotifyApi> {
  if (!spotifyApi) {
    spotifyApi = new Promise<SpotifyApi>((resolve, reject) => {
      globals.onSpotifyIframeApiReady = (api) => resolve(api)
      load('https://open.spotify.com/embed/iframe-api/v1').catch(reject)
    })
  }
  return spotifyApi
}

export async function mountPlayer(
  target: MediaTarget,
  box: HTMLElement,
  notify: Notify,
): Promise<PlayerHandle | null> {
  const frame = document.createElement('div')
  frame.className = 'player-frame'
  box.replaceChildren(frame)
  if (target.kind === 'youtube') return youtubePlayer(target, frame, notify)
  if (target.kind === 'twitch') return twitchPlayer(target, frame, notify)
  return spotifyPlayer(target, frame, notify)
}

async function youtubePlayer(
  target: Extract<MediaTarget, { kind: 'youtube' }>,
  frame: HTMLElement,
  notify: Notify,
): Promise<PlayerHandle | null> {
  try {
    await load('https://www.youtube.com/iframe_api')
    const api = await waitFor(() => (globals.YT?.Player ? globals.YT : undefined))
    if (!frame.isConnected) return null

    const state = { ready: false, gone: false }
    const player = new api.Player(frame, {
      ...(target.video ? { videoId: target.video } : {}),
      playerVars: target.list
        ? { list: target.list, listType: 'playlist', autoplay: 1 }
        : { autoplay: 1, rel: 0 },
      events: {
        onReady: () => {
          state.ready = true
          notify('paused')
        },
        onStateChange: (event) => {
          if (event.data === 1) notify('playing')
          else if (event.data === 2 || event.data === 0) notify('paused')
        },
        onError: () => notify('error'),
      },
    })

    const play = () => {
      if (!state.ready) {
        notify('loading')
        return
      }
      player.playVideo()
    }

    const pause = () => {
      if (!state.ready) {
        notify('loading')
        return
      }
      player.pauseVideo()
    }

    return {
      play,
      pause,
      seek: (delta) => {
        if (!state.ready) return false
        try {
          player.seekTo(Math.max(0, player.getCurrentTime() + delta), true)
          return true
        } catch {
          /* el player aún no admite saltos */
          return false
        }
      },
      volume: (delta) => {
        if (!state.ready) return false
        try {
          player.setVolume(Math.min(100, Math.max(0, player.getVolume() + delta)))
          return true
        } catch {
          /* el player aún no tiene volumen */
          return false
        }
      },
      destroy: () => {
        if (state.gone) return
        state.gone = true
        try {
          player.destroy()
        } catch {
          /* el player aún no existía */
        }
        frame.remove()
      },
    }
  } catch {
    notify('error')
    return null
  }
}

async function twitchPlayer(
  target: Extract<MediaTarget, { kind: 'twitch' }>,
  frame: HTMLElement,
  notify: Notify,
): Promise<PlayerHandle | null> {
  try {
    await load('https://player.twitch.tv/js/embed/v1.js')
    const api = await waitFor(() => globals.Twitch)
    if (!frame.isConnected) return null

    const id = `player-${Math.random().toString(36).slice(2, 8)}`
    frame.id = id
    const player = new api.Player(id, {
      channel: target.channel,
      parent: [location.hostname],
      width: '100%',
      height: '100%',
      autoplay: true,
    })

    player.addEventListener(api.Player.READY, () => notify('paused'))
    player.addEventListener(api.Player.PLAYING, () => notify('playing'))
    player.addEventListener(api.Player.PLAY, () => notify('playing'))
    player.addEventListener(api.Player.PAUSE, () => notify('paused'))
    player.addEventListener(api.Player.PLAYBACK_BLOCKED, () => notify('paused'))
    player.addEventListener(api.Player.ENDED, () => notify('paused'))

    const state = { gone: false }
    const play = () => player.play()
    const pause = () => player.pause()

    return {
      play,
      pause,
      seek: (delta) => {
        if (typeof player.seek !== 'function' || typeof player.getCurrentTime !== 'function') return false
        try {
          // En un directo no hay linea de tiempo: el salto no se aplica.
          const total = player.getDuration?.() ?? 0
          if (!Number.isFinite(total) || total <= 0) return false
          player.seek(Math.max(0, player.getCurrentTime() + delta))
          return true
        } catch {
          /* el player aún no admite saltos */
          return false
        }
      },
      volume: (delta) => {
        if (typeof player.setVolume !== 'function' || typeof player.getVolume !== 'function') return false
        try {
          player.setVolume(Math.min(1, Math.max(0, player.getVolume() + delta / 100)))
          return true
        } catch {
          /* el player aún no tiene volumen */
          return false
        }
      },
      destroy: () => {
        if (state.gone) return
        state.gone = true
        try {
          player.pause()
        } catch {
          /* el player aún no existía */
        }
        frame.remove()
      },
    }
  } catch {
    notify('error')
    return null
  }
}

async function spotifyPlayer(
  target: Extract<MediaTarget, { kind: 'spotify' }>,
  frame: HTMLElement,
  notify: Notify,
): Promise<PlayerHandle | null> {
  try {
    const api = await spotifyApiReady()
    if (!frame.isConnected) return null

    const position = { value: 0 }
    const holder: { controller: SpotifyController | null } = { controller: null }
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('timeout')), 9000)
      api.createController(
        frame,
        {
          uri: target.uri,
          width: frame.clientWidth || 640,
          height: frame.clientHeight || 380,
        },
        (controller) => {
          window.clearTimeout(timer)
          holder.controller = controller
          controller.addListener('ready', () => notify('paused'))
          controller.addListener('playback_started', () => notify('playing'))
          controller.addListener('playback_update', (event) => {
            const paused = event?.data?.isPaused
            if (typeof paused === 'boolean') notify(paused ? 'paused' : 'playing')
            const ms = event?.data?.position
            if (typeof ms === 'number') position.value = ms / 1000
          })
          resolve()
        },
      )
    })

    const player = holder.controller
    if (!player) {
      notify('error')
      return null
    }

    const state = { gone: false }
    return {
      play: () => player.resume(),
      pause: () => player.pause(),
      seek: (delta) => {
        if (!player.seek) return false
        try {
          player.seek(Math.max(0, Math.round(position.value + delta)))
          return true
        } catch {
          return false
        }
      },
      destroy: () => {
        if (state.gone) return
        state.gone = true
        player.destroy()
        frame.remove()
      },
    }
  } catch {
    notify('error')
    return null
  }
}
