// Vista previa «Mundos»: la rejilla 4x2 del panel, cada app como un mundo con
// su escena, foco con reticula, luz ambiental y portal de lanzamiento.
//
// Es una vista previa: no habla con el mando ni abre apps de verdad. Lo que si
// es real es el logo (mascara del SVG recortado) y el movimiento con puntero,
// que en el panel llegara por `mtv:puntero` desde el cursor del mando.

const APPS = [
  {
    id: 'netflix',
    name: 'Netflix',
    marca: '#E50914',
    m1: '#0B0204',
    m2: '#3A0A0F',
    m3: '#E50914',
    m4: '#FF6A5E',
  },
  {
    id: 'primevideo',
    name: 'Prime Video',
    marca: '#0F9BD7',
    m1: '#04101C',
    m2: '#0A2A47',
    m3: '#0F9BD7',
    m4: '#8BE0FF',
  },
  {
    id: 'disneyplus',
    name: 'Disney+',
    marca: '#1B6CF5',
    m1: '#060B24',
    m2: '#2B1B6B',
    m3: '#1B6CF5',
    m4: '#9DBBFF',
  },
  {
    id: 'max',
    name: 'Max',
    marca: '#7C5CFF',
    m1: '#0B0620',
    m2: '#2A1A66',
    m3: '#7C5CFF',
    m4: '#C2ADFF',
  },
  {
    id: 'appletv',
    name: 'Apple TV+',
    marca: '#D8D8DC',
    m1: '#07080B',
    m2: '#20232B',
    m3: '#D8D8DC',
    m4: '#FFFFFF',
  },
  {
    id: 'youtube',
    name: 'YouTube',
    marca: '#FF3D3D',
    m1: '#170506',
    m2: '#3B0B0E',
    m3: '#FF3D3D',
    m4: '#FF8A8A',
  },
  {
    id: 'twitch',
    name: 'Twitch',
    marca: '#9146FF',
    m1: '#0D0618',
    m2: '#2B1359',
    m3: '#9146FF',
    m4: '#C9A8FF',
  },
  {
    id: 'spotify',
    name: 'Spotify',
    marca: '#1ED760',
    m1: '#04120A',
    m2: '#0B3B1E',
    m3: '#1ED760',
    m4: '#8FF5B5',
  },
]

const portal = document.getElementById('portal')
const rejilla = document.getElementById('rejilla')
const botones = []
let foco = 0
let abierto = null

const reducido = () => matchMedia('(prefers-reduced-motion: reduce)').matches

// Azar fijo: la preview se ve igual en cada carga (y el póster no baila).
let semilla = 7
function azar() {
  semilla = (semilla * 16807) % 2147483647
  return semilla / 2147483647
}

// --- las escenas ------------------------------------------------------------

// El id de la app (primevideo) no siempre es el nombre de su escena (prime):
// sin esto, tres de los ocho mundos se quedaban sin escena y salian planos.
const ESCENA = { primevideo: 'prime', disneyplus: 'disney', appletv: 'apple' }

function escena(app) {
  const esc = document.createElement('div')
  esc.className = `esc esc--${ESCENA[app.id] ?? app.id}`
  esc.setAttribute('aria-hidden', 'true')
  const add = (clase, variables) => {
    const el = document.createElement('i')
    el.className = clase
    for (const [clave, valor] of Object.entries(variables ?? {})) el.style.setProperty(clave, valor)
    esc.append(el)
    return el
  }

  if (app.id === 'netflix') {
    for (let i = 0; i < 7; i += 1) add('cinta anda', { '--i': i })
    add('telon telon--i')
    add('telon telon--d')
  }

  if (app.id === 'primevideo') {
    add('estrellas')
    for (let i = 0; i < 3; i += 1) add('onda anda', { '--i': i })
    add('mar')
    add('destello')
  }

  if (app.id === 'disneyplus') {
    const cielo = add('cielo')
    for (let i = 0; i < 44; i += 1) {
      const estrella = document.createElement('i')
      estrella.style.left = `${(azar() * 96 + 2).toFixed(2)}%`
      estrella.style.top = `${(azar() * 92 + 3).toFixed(2)}%`
      estrella.style.setProperty('--d', `${(azar() * 5).toFixed(2)}s`)
      cielo.append(estrella)
    }
    add('cometa anda')
  }

  if (app.id === 'max') {
    add('plasma plasma--a anda')
    add('plasma plasma--b anda')
    add('estatica')
  }

  if (app.id === 'appletv') {
    add('haz anda')
    add('reflejo anda')
  }

  if (app.id === 'youtube') {
    for (let i = 0; i < 7; i += 1) add('prisma anda', { '--i': i })
    add('progreso')
  }

  if (app.id === 'twitch') {
    for (let i = 0; i < 4; i += 1) {
      const col = add('col anda', { '--i': i })
      for (let j = 0; j < 5; j += 1) {
        const burbuja = document.createElement('i')
        burbuja.className = 'burbuja anda'
        burbuja.style.setProperty('--i', i)
        burbuja.style.setProperty('--j', j)
        col.append(burbuja)
      }
    }
  }

  if (app.id === 'spotify') {
    for (let i = 0; i < 28; i += 1) {
      const alto = 24 + Math.round(azar() * 62)
      add('barra anda', { '--i': i, '--h': alto })
    }
  }

  return esc
}

// --- las tarjetas -----------------------------------------------------------

function tarjeta(app) {
  const celda = document.createElement('div')
  celda.className = 'mundo-celda'

  const boton = document.createElement('button')
  boton.type = 'button'
  boton.className = 'mundo'
  boton.dataset.app = app.id
  boton.setAttribute('aria-label', app.name)
  boton.style.setProperty('--marca', app.marca)
  boton.style.setProperty('--m1', app.m1)
  boton.style.setProperty('--m2', app.m2)
  boton.style.setProperty('--m3', app.m3)
  boton.style.setProperty('--m4', app.m4)
  // Cada tarjeta congela la escena en un instante distinto: ocho pósteres.
  boton.style.setProperty('--pose', `${(-1 - azar() * 7).toFixed(2)}s`)

  const marco = document.createElement('span')
  marco.className = 'mundo__marco'

  const fondo = document.createElement('span')
  fondo.className = 'mundo__capa mundo__fondo'
  fondo.append(escena(app))

  const aire = document.createElement('span')
  aire.className = 'mundo__capa mundo__aire'
  aire.setAttribute('aria-hidden', 'true')

  const logo = document.createElement('span')
  logo.className = 'mundo__capa mundo__logo'
  logo.setAttribute('aria-hidden', 'true')
  logo.innerHTML = '<i class="mundo__bloom"></i><i class="mundo__marca"></i>'

  const texto = document.createElement('span')
  texto.className = 'mundo__texto'
  const nombre = document.createElement('b')
  nombre.className = 'mundo__nombre'
  nombre.textContent = app.name
  texto.append(nombre)

  const vela = document.createElement('span')
  vela.className = 'mundo__vela'
  vela.setAttribute('aria-hidden', 'true')

  const cristal = document.createElement('span')
  cristal.className = 'mundo__cristal'
  cristal.setAttribute('aria-hidden', 'true')

  const reticula = document.createElement('span')
  reticula.className = 'mundo__reticula'
  reticula.setAttribute('aria-hidden', 'true')

  marco.append(fondo, aire, logo, texto, vela, cristal, reticula)
  boton.append(marco)
  celda.append(boton)
  boton.addEventListener('click', () => abrir(boton))
  return { celda, boton }
}

for (const app of APPS) {
  const { celda, boton } = tarjeta(app)
  rejilla.append(celda)
  botones.push(boton)
}

// --- el foco ----------------------------------------------------------------

function setFoco(i) {
  if (abierto) return
  const siguiente = Math.max(0, Math.min(APPS.length - 1, i))
  if (siguiente === foco) return
  const previo = botones[foco]
  previo.classList.remove('is-foco')
  previo.style.removeProperty('--tx')
  previo.style.removeProperty('--ty')
  foco = siguiente
  const actual = botones[foco]
  actual.classList.add('is-foco')
  actual.focus({ preventScroll: true })
  document.body.style.setProperty('--ambiente', APPS[foco].marca)
}

botones[0].classList.add('is-foco')
document.body.style.setProperty('--ambiente', APPS[0].marca)

// Inclinacion: solo la tarjeta enfocada, interpolada (no salta con el raton).
const inclina = { x: 0, y: 0, gx: 0, gy: 0, raf: 0 }

function pasoInclina() {
  const boton = botones[foco]
  inclina.x += (inclina.gx - inclina.x) * 0.14
  inclina.y += (inclina.gy - inclina.y) * 0.14
  boton?.style.setProperty('--tx', inclina.x.toFixed(3))
  boton?.style.setProperty('--ty', inclina.y.toFixed(3))
  const sigue =
    Math.abs(inclina.gx - inclina.x) + Math.abs(inclina.gy - inclina.y) > 0.002
  inclina.raf = sigue ? requestAnimationFrame(pasoInclina) : 0
}

window.addEventListener('pointermove', (event) => {
  if (abierto) return
  const boton = event.target.closest?.('.mundo')
  if (boton) setFoco(botones.indexOf(boton))
  if (reducido()) return
  const actual = botones[foco]
  if (!actual) return
  const caja = actual.getBoundingClientRect()
  inclina.gx = Math.max(-1, Math.min(1, ((event.clientX - caja.left) / caja.width) * 2 - 1))
  inclina.gy = Math.max(-1, Math.min(1, ((event.clientY - caja.top) / caja.height) * 2 - 1))
  if (!inclina.raf) inclina.raf = requestAnimationFrame(pasoInclina)
})

// --- el portal --------------------------------------------------------------

function pantalla(app) {
  const div = document.createElement('div')
  div.className = 'portal__app'
  div.innerHTML = `
    <i class="portal__logo" aria-hidden="true"></i>
    <p class="portal__nombre">${app.name}</p>
    <p class="portal__nota">Aquí se abriría ${app.name} en la tele, con su sesión ya
      iniciada. Esta vista previa se queda en los mundos.</p>
    <button class="portal__atras" type="button">Atrás · volver a los mundos</button>`
  div.querySelector('.portal__atras').addEventListener('click', cerrar)
  return div
}

function abrir(boton) {
  if (abierto) return
  const app = APPS.find((entrada) => entrada.id === boton.dataset.app)
  if (!app) return
  // Lo que se abre es lo que tiene el foco (tambien si se abrio con el raton).
  const indice = botones.indexOf(boton)
  if (indice >= 0 && indice !== foco) setFoco(indice)

  const caja = boton.getBoundingClientRect()
  const u = window.innerHeight / 1080

  portal.dataset.app = app.id
  portal.style.setProperty('--marca', app.marca)
  portal.hidden = false

  const clon = boton.parentElement.cloneNode(true)
  clon.className = 'portal__mundo'
  const marco = clon.querySelector('.mundo__marco')
  marco.style.transform = 'none'
  marco.style.scale = '1'
  marco.style.boxShadow = 'none'
  portal.replaceChildren(clon)

  // El mundo crece por recorte (clip-path), no cambiando de tamano: la escena
  // no se vuelve a pintar en cada fotograma.
  const desde = `inset(${caja.top}px ${window.innerWidth - caja.right}px ${
    window.innerHeight - caja.bottom
  }px ${caja.left}px round ${28 * u}px)`
  clon.animate(
    { clipPath: [desde, 'inset(0px 0px 0px 0px round 0px)'] },
    {
      duration: reducido() ? 1 : 620,
      easing: 'cubic-bezier(.6, 0, .2, 1)',
      fill: 'forwards',
    },
  )

  const carga = document.createElement('div')
  carga.className = 'portal__carga'
  carga.innerHTML = `<span class="portal__anillo" aria-hidden="true"></span><p class="portal__texto">Abriendo ${app.name}</p>`
  portal.append(carga)

  const reloj = window.setTimeout(
    () => {
      portal.replaceChildren(pantalla(app))
    },
    reducido() ? 220 : 1300,
  )

  abierto = { boton, reloj }
}

function cerrar() {
  if (!abierto) return
  const { boton, reloj } = abierto
  window.clearTimeout(reloj)
  abierto = null

  const caja = boton.getBoundingClientRect()
  const u = window.innerHeight / 1080
  const clon = portal.firstElementChild

  const salir = () => {
    portal.hidden = true
    portal.replaceChildren()
    portal.removeAttribute('data-app')
    portal.style.removeProperty('--marca')
    portal.style.opacity = ''
  }

  if (clon && clon.classList.contains('portal__mundo') && !reducido()) {
    const hasta = `inset(${caja.top}px ${window.innerWidth - caja.right}px ${
      window.innerHeight - caja.bottom
    }px ${caja.left}px round ${28 * u}px)`
    const anim = clon.animate(
      { clipPath: ['inset(0px 0px 0px 0px round 0px)', hasta] },
      { duration: 420, easing: 'cubic-bezier(.6, 0, .3, 1)', fill: 'forwards' },
    )
    anim.finished.then(salir, salir)
  } else {
    const anim = portal.animate(
      { opacity: [1, 0] },
      { duration: reducido() ? 1 : 200, fill: 'forwards' },
    )
    anim.finished.then(salir, salir)
  }

  // Al volver, el foco esta en la tarjeta que se abrio (no en la de antes).
  const indice = botones.indexOf(boton)
  if (indice >= 0 && indice !== foco) setFoco(indice)
  boton.focus({ preventScroll: true })
}

// --- teclado (el mismo guion que la cruceta del mando) ----------------------

document.addEventListener('keydown', (event) => {
  if (abierto) {
    if (event.key === 'Escape' || event.key === 'Backspace') {
      event.preventDefault()
      cerrar()
    }
    return
  }
  const salto = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 4, ArrowUp: -4 }[event.key]
  if (typeof salto === 'number') {
    event.preventDefault()
    setFoco(foco + salto)
    return
  }
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    abrir(botones[foco])
  }
})

// --- reloj y fecha ----------------------------------------------------------

function pintarReloj() {
  const ahora = new Date()
  document.getElementById('reloj').textContent = `${String(ahora.getHours()).padStart(2, '0')}:${String(
    ahora.getMinutes(),
  ).padStart(2, '0')}`
  document.getElementById('fecha').textContent = ahora.toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
}

pintarReloj()
window.setInterval(pintarReloj, 15000)
