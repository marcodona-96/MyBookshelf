import sharp from 'sharp'

await Promise.all([
  ['pwa-192.png', 192],
  ['pwa-512.png', 512],
  ['pwa-maskable.png', 512],
  ['apple-touch-icon.png', 180],
].map(([name, size]) =>
  sharp('public/icon.svg').resize(size, size).png().toFile(`public/${name}`),
))
