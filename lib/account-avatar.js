import { createHash } from 'node:crypto';
import sharp from 'sharp';

export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const AVATAR_SIZE = 160;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

/** Normalise an administrator avatar to a bounded, private, content-addressed WebP. */
export async function processAvatar(file) {
  if (!(file instanceof File) || !file.size) throw Object.assign(new Error('请选择一张头像图片。'), { statusCode: 400, code: 'avatar_required' });
  if (file.size > AVATAR_MAX_BYTES) throw Object.assign(new Error('头像不超过 2 MB。'), { statusCode: 413, code: 'avatar_too_large' });
  if (!ALLOWED_TYPES.has(String(file.type || '').toLowerCase())) throw Object.assign(new Error('头像仅支持 JPG、PNG 或 WebP。'), { statusCode: 400, code: 'avatar_type' });
  const source = Buffer.from(await file.arrayBuffer());
  let output;
  try {
    output = await sharp(source, { limitInputPixels: 16_000_000, failOn: 'warning' })
      .rotate()
      .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: 'cover', position: 'attention', withoutEnlargement: false })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw Object.assign(new Error('图片内容无法识别，请更换后重试。'), { statusCode: 400, code: 'avatar_invalid' });
  }
  const digest = createHash('sha256').update(output).digest('hex');
  return { buffer: output, key: digest, filename: `${digest}.webp` };
}
