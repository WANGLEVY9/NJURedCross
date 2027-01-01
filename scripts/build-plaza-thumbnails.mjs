/** Rebuild the lightweight 2D thumbnails used by /community. Source files
 * remain owned by each game. No game bundle or animation is loaded by the hub. */
import { mkdir, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = new URL('../', import.meta.url);
const out = new URL('public/assets/page-art/', root);
const campus = 'packages/uno-campus/public/assets/campus/';
const city = 'packages/boai-jinling/public/assets/';
const knight = 'packages/avalon-action/art/';
const mahjong = 'public/assets/mahjong/';

const thumbs = [
  ['campus', campus + 'campus.webp', 648, 69],
  ['gege', campus + 'act-wand.webp', 352, 84],
  ['city', city + 'map.webp', 720, 76],
  ['volunteers', city + 'figures.webp', 512, 84],
  ['pavilion', mahjong + 'lake-pavilion.webp', 648, 72],
  ['tiles', mahjong + 'pavilion-tiles.webp', 500, 83],
  ['window', knight + 'window-watercolor.png', 648, 72],
  ['knight', knight + 'hero.webp', 346, 83],
  ['shield', knight + 'back.webp', 152, 80],
  ['storm', 'public/assets/climate/weather/thunderstorm.webp', 246, 58],
  ['observer', 'public/assets/climate/portraits/observer.webp', 144, 65],
];

await mkdir(out, { recursive: true });
let bytes = 0;
for (const [id, source, width, quality] of thumbs) {
  const destination = new URL('game-' + id + '.webp', out);
  await sharp(fileURLToPath(new URL(source, root)), { page: 0, pages: 1 })
    .resize({ width, withoutEnlargement: true })
    .webp({ quality, effort: 6 })
    .toFile(fileURLToPath(destination));
  bytes += (await stat(destination)).size;
}
console.log('Community game thumbnails:', bytes, 'bytes');
