import { createServer } from 'node:http'
import sirv from 'sirv'
import { attachRooms } from './rooms.ts'

const serve = sirv('dist/client', {
  etag: true,
  gzip: true,
  brotli: true,
  setHeaders(response, path) {
    // Vite fingerprints bundles. Artwork has stable paths, so revalidate it sooner.
    const cache = path.startsWith('/assets/')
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
