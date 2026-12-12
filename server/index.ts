import { createServer } from 'node:http'
import sirv from 'sirv'
import { attachRooms } from './rooms.ts'

const serve = sirv('dist/client', { etag: true })
const server = createServer((request, response) => {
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
