import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { brotliCompressSync, gzipSync } from 'node:zlib'

// Pay the compression cost once, on build. Images and fonts are already compressed.
const root = 'dist/client'
for (const name of await readdir(root, { recursive: true })) {
  if (!/\.(?:html|css|js|svg)$/.test(name)) continue
  const path = join(root, name)
  const data = await readFile(path)
  await writeFile(path + '.br', brotliCompressSync(data))
  await writeFile(path + '.gz', gzipSync(data, { level: 9 }))
}
