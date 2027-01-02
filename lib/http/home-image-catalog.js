import { createHash } from 'node:crypto';
import { HOME_CONTENT } from '../../public/app/portal/home-content.js';

// Only these four owner-provided originals can be rendered. The recipe and the
// verified original determine the URL. No URL, path or resize option comes
// from a request. Rebuild the shared manifest after changing an original.
export const HOME_IMAGE_PREFIX = '/api/public/home-images/';
export const HOME_WEBP = { quality: 78, effort: 4 };

// Match the original article, never the current position in the carousel.
const covers = [
  ['c5LPrlYEmRNtbpblDvED7w', 'bcbe775ee00947c25fd8833fad4fb784d7548ebee9c1fff723fb83112ed8c1cd'],
  ['skdvg_VPFqt2D0GaoCoFzQ', '838fdbd29975af597b393051c495d6b4418605d25489b847d106fca9a457cbc9'],
  ['WZ5kcdhNIJnHe1kSSeFB6A', '49ef51ba20d3af352d81b35829800ef4e7f6538ff7b6ccb087c857ad7c5f4b3f'],
];
const sources = [];
for (const [index, [article, digest]] of covers.entries()) {
  const slide = HOME_CONTENT.slides.find(item => item.link === 'https://mp.weixin.qq.com/s/' + article);
  if (!slide?.image || !slide.crop) continue;
  const { image, crop } = slide;
  sources.push({ name: 'cover-' + (index + 1), image, crop, digest,
    width: crop.width, height: crop.height, sizes: [480, 900] });
}
sources.push({
  name: 'volunteer-3', image: '/assets/volunteers/volunteer-03.jpg',
  digest: 'cdb7917ea7041fd69e55aaffacf86f88e266f3ba1a08f708a12adb6baf408cb1',
  width: 1600, height: 1066, sizes: [320, 480, 960, 1600],
});

export const homeImageVariants = new Map();
export const homeImageMedia = {};
for (const source of sources) {
  const { name, digest, crop, sizes, width, height } = source;
  const version = createHash('sha256').update(JSON.stringify([digest, crop, HOME_WEBP])).digest('hex').slice(0, 16);
  const variants = sizes.map(size => {
    const path = HOME_IMAGE_PREFIX + name + '-' + size + '-' + version;
    homeImageVariants.set(path, { source, size });
    return { path, size };
  });
  homeImageMedia[source.image] = {
    src: (variants.find(v => v.size >= 960) || variants.at(-1)).path,
    srcset: variants.map(v => v.path + ' ' + v.size + 'w').join(', '),
    width, height, cropped: Boolean(crop),
  };
}
