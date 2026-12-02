export type AppDef = {
  id: string
  name: string
  color: string
  logo: string
  url: string
  embeddable: boolean
  hint: string
}

export const APPS: AppDef[] = [
  {
    id: 'netflix',
    name: 'Netflix',
    color: '#e50914',
    logo: '/logos/netflix.svg',
    url: 'https://www.netflix.com/browse',
    embeddable: false,
    hint: 'Su web no se deja incrustar',
  },
  {
    id: 'prime',
    name: 'Prime Video',
    color: '#0f9bd7',
    logo: '/logos/primevideo.svg',
    url: 'https://www.primevideo.com',
    embeddable: false,
    hint: 'Su web no se deja incrustar',
  },
  {
    id: 'disney',
    name: 'Disney+',
    color: '#1b6cf5',
    logo: '/logos/disneyplus.svg',
    url: 'https://www.disneyplus.com',
    embeddable: false,
    hint: 'Su web no se deja incrustar',
  },
  {
    id: 'max',
    name: 'Max',
    color: '#7c5cff',
    logo: '/logos/max.svg',
    url: 'https://play.max.com',
    embeddable: false,
    hint: 'Su web no se deja incrustar',
  },
  {
    id: 'appletv',
    name: 'Apple TV+',
    color: '#d8d8dc',
    logo: '/logos/appletv.svg',
    url: 'https://tv.apple.com',
    embeddable: false,
    hint: 'Su web no se deja incrustar',
  },
  {
    id: 'youtube',
    name: 'YouTube',
    color: '#ff3d3d',
    logo: '/logos/youtube.svg',
    url: 'https://www.youtube.com',
    embeddable: true,
    hint: 'Pega un vídeo o playlist en Ajustes',
  },
  {
    id: 'twitch',
    name: 'Twitch',
    color: '#9146ff',
    logo: '/logos/twitch.svg',
    url: 'https://www.twitch.tv',
    embeddable: true,
    hint: 'Pega un canal en Ajustes',
  },
  {
    id: 'spotify',
    name: 'Spotify',
    color: '#1ed760',
    logo: '/logos/spotify.svg',
    url: 'https://open.spotify.com',
    embeddable: true,
    hint: 'Pega un álbum o playlist en Ajustes',
  },
]

export function appById(id: string): AppDef | null {
  return APPS.find((app) => app.id === id) ?? null
}

function youtubeId(input: string): string | null {
  const value = input.trim()
  if (/^[\w-]{11}$/.test(value)) return value
  const patterns = [
    /youtu\.be\/([\w-]{11})/,
    /[?&]v=([\w-]{11})/,
    /youtube\.com\/embed\/([\w-]{11})/,
    /youtube\.com\/playlist\?list=([\w-]+)/,
    /[?&]list=([\w-]+)/,
  ]
  for (const pattern of patterns) {
    const match = pattern.exec(value)
    if (match) return match[1]
  }
  return null
}

export function embedUrl(app: AppDef, raw: string): string | null {
  const value = raw.trim()
  if (!value) return null

  if (app.id === 'youtube') {
    const id = youtubeId(value)
    if (!id) return null
    if (value.includes('list=') && !value.includes('v=')) {
      return `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(id)}`
    }
    return `https://www.youtube.com/embed/${id}?autoplay=1`
  }

  if (app.id === 'twitch') {
    const channel = value
      .replace(/^https?:\/\/(www\.)?twitch\.tv\//i, '')
      .split(/[/?#]/)[0]
      .toLowerCase()
    if (!/^[a-z0-9_]{3,25}$/.test(channel)) return null
    return `https://player.twitch.tv/?channel=${channel}&parent=${location.hostname}&autoplay=true`
  }

  if (app.id === 'spotify') {
    const match = /(track|album|playlist|artist)[/:]([\w]+)/.exec(value)
    if (!match) return null
    return `https://open.spotify.com/embed/${match[1]}/${match[2]}?utm_source=generator&theme=0`
  }

  return null
}
