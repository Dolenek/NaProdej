import { createServer } from 'node:http'
import sirv from 'sirv'
import { estateImages } from './art.ts'
import { attachRooms } from './rooms.ts'

const estates = new Set(estateImages('dist/client'))
const serve = sirv('dist/client', {
  etag: true,
  gzip: true,
  brotli: true,
  setHeaders(response, path) {
    const immutable = path.startsWith('/assets/') || estates.has(response.req.url ?? '')
    const cache = immutable
      ? 'public, max-age=31536000, immutable'
      : path.startsWith('/art/')
        ? 'public, max-age=86400'
        : 'no-cache'
    response.setHeader('Cache-Control', cache)
  },
})
const server = createServer((request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('Referrer-Policy', 'no-referrer')
  response.setHeader('X-Frame-Options', 'DENY')
  if (request.url === '/healthz') {
    response.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok')
    return
  }
  serve(request, response)
})

server.on('upgrade', (request, socket) => {
  if (request.url !== '/socket') socket.destroy()
})
attachRooms(server)
const port = Number(process.env.PORT ?? 3000)
server.listen(port, process.env.BIND_ADDRESS, () => console.log('NaProdej · port', port))
