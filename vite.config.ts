import { Server } from 'node:http'
import { mkdir } from 'node:fs/promises'
import react from '@vitejs/plugin-react'
import sharp from 'sharp'
import { defineConfig } from 'vitest/config'
import { estateImages } from './server/art.ts'
import { attachRooms } from './server/rooms.ts'

// Generate before Vite resolves HTML, CSS and React imports so all three share
// the same fingerprinted URLs. Keep the original illustrations for the table.
async function menuImages() {
  const dir = 'src/generated'
  await mkdir(dir, { recursive: true })
  // The town uses luminosity blending. Portrait screens only see the centre.
  const town = sharp('public/art/panorama.webp').greyscale()
  await Promise.all([
    town.clone().resize(1600).avif({ quality: 43 }).toFile(`${dir}/town.avif`),
    town.clone().resize(880, 880).avif({ quality: 43 }).toFile(`${dir}/town-portrait.avif`),
    ...[1, 17, 28].map((n) =>
      sharp(`public/art/${n}.webp`)
        .resize(288)
        .webp({ quality: 82 })
        .toFile(`${dir}/menu-${n}.webp`),
    ),
  ])
}

export default defineConfig({
  define: { __ESTATE_IMAGES__: JSON.stringify(estateImages('public')) },
  plugins: [
    react(),
    {
      name: 'naprodej-menu-images',
      configResolved(config) {
        if (config.mode !== 'test') return menuImages()
      },
    },
    {
      name: 'naprodej-rooms',
      configureServer(server) {
        if (server.httpServer instanceof Server) attachRooms(server.httpServer)
      },
    },
  ],
  build: {
    outDir: 'dist/client',
    rolldownOptions: {
      output: {
        codeSplitting: {
          // Reuse dependencies across app releases. Keep lazy Motion features lazy.
          groups: [{ name: 'vendor', test: /[\\/]node_modules[\\/].*\.m?js$/, tags: ['$initial'] }],
        },
      },
    },
  },
  test: { include: ['tests/**/*.test.ts'] },
})
