// CDP falso para probar salon-kiosk sin navegador: habla el protocolo del
// navegador (Target.*, Input.*, Runtime.evaluate) y apunta lo que recibe.
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'

const PORT = Number(process.env.MOCK_CDP_PORT ?? 9222)
const log = []
let appUrl = ''

const server = createServer((req, res) => {
  if (req.url === '/json/version') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ webSocketDebuggerUrl: `ws://127.0.0.1:${PORT}/devtools/browser/mock` }))
    return
  }
  if (req.url === '/log') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify(log))
    return
  }
  res.writeHead(404).end('no')
})

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key']
  const accept = createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')
  socket.write(
    `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
  )
  const send = (obj) => {
    const body = Buffer.from(JSON.stringify(obj))
    const head =
      body.length < 126
        ? Buffer.from([0x81, body.length])
        : Buffer.from([0x81, 126, body.length >> 8, body.length & 255])
    socket.write(Buffer.concat([head, body]))
  }
  let pending = Buffer.alloc(0)
  socket.on('data', (chunk) => {
    pending = Buffer.concat([pending, chunk])
    for (;;) {
      if (pending.length < 2) break
      let length = pending[1] & 0x7f
      let offset = 2
      if (length === 126) {
        if (pending.length < 4) break
        length = pending.readUInt16BE(2)
        offset = 4
      }
      const maskAt = offset
      offset += 4
      if (pending.length < offset + length) break
      const mask = pending.subarray(maskAt, maskAt + 4)
      const payload = Buffer.from(pending.subarray(offset, offset + length).map((b, i) => b ^ mask[i % 4]))
      pending = pending.subarray(offset + length)
      const message = JSON.parse(payload.toString('utf8'))
      log.push({ method: message.method, params: message.params })

      if (message.method === 'Target.getTargets') {
        const infos = [
          {
            targetId: 'panel',
            type: 'page',
            url: `http://127.0.0.1:${process.env.MOCK_PANEL_PORT ?? 8787}/?kiosk=1`,
          },
        ]
        if (appUrl) infos.push({ targetId: 'app', type: 'page', url: appUrl })
        send({ id: message.id, result: { targetInfos: infos } })
      } else if (message.method === 'Target.createTarget') {
        appUrl = message.params.url
        send({ id: message.id, result: { targetId: 'app' } })
      } else if (message.method === 'Target.attachToTarget') {
        send({ id: message.id, result: { sessionId: 's1' } })
      } else {
        send({ id: message.id, result: {} })
      }
    }
  })
})

server.listen(PORT, '127.0.0.1', () => console.log(`mock cdp en ${PORT}`))
