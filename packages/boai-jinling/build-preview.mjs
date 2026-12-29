// Regenerate only after updating the original map. Production packaging runs
// before installation of the root dependencies, so it uses the committed preview.
import { fileURLToPath, URL } from 'node:url';
import sharp from 'sharp';

const asset = file => fileURLToPath(new URL('./public/assets/' + file, import.meta.url));
await sharp(asset('map.webp'))
  .resize({ width: 1200, withoutEnlargement: true })
  .webp({ quality: 87 })
  .toFile(asset('map-preview.webp'));
