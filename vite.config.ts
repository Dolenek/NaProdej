import { Server } from 'node:http'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { attachRooms } from './server/rooms.ts'

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'naprodej-rooms',
      configureServer(server) {
        if (server.httpServer instanceof Server) attachRooms(server.httpServer)
      },
    },
  ],
  build: { outDir: 'dist/client' },
  test: { include: ['tests/**/*.test.ts'] },
})
