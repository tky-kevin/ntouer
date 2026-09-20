import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
await mkdir('public/icons', { recursive: true });
for (const size of [180, 192, 512]) {
  await sharp('assets/brand/icon-zh-source.png')
    .resize(size, size, { fit: 'contain', background: '#101820' })
    .png()
    .toFile(`public/icons/icon-${size}.png`);
}
