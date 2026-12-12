import { createServer } from 'node:http'
import sirv from 'sirv'

const serve = sirv('dist/client', { etag: true })
const server = createServer((request, response) => {
  if (request.url === '/healthz') {
    response.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok')
    return
  }
  serve(request, response)
})

const port = Number(process.env.PORT ?? 3000)
server.listen(port, () => console.log('NaProdej · port', port))
