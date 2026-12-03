// Cliente que hace de panel: manda los mensajes del mando y espera respuesta.
const PORT = process.env.AGENT_PORT ?? '8790'
const socket = new WebSocket(`ws://127.0.0.1:${PORT}/agent`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const sent = []
const states = []

socket.addEventListener('message', (event) => {
  const message = JSON.parse(String(event.data))
  if (message.t === 'state') states.push(message.open)
})
socket.addEventListener('open', async () => {
  const send = (payload) => socket.send(JSON.stringify(payload))
  send({ t: 'open', url: `http://127.0.0.1:${PORT}/check` })
  await sleep(1500)
  for (let i = 0; i < 40; i += 1) {
    send({ t: 'move', dx: 12, dy: 7 })
    await sleep(30)
  }
  send({ t: 'click' })
  await sleep(120)
  send({ t: 'key', v: 'ArrowDown' })
  await sleep(120)
  send({ t: 'scroll', dy: 320 })
  await sleep(200)
  send({ t: 'text', v: 'stranger things' })
  await sleep(200)
  send({ t: 'key', v: 'Backspace' })
  await sleep(200)
  send({ t: 'close' })
  await sleep(400)
  console.log(JSON.stringify({ states }))
  socket.close()
  process.exit(0)
})
socket.addEventListener('error', (error) => {
  console.error('ws error', String(error))
  process.exit(1)
})
