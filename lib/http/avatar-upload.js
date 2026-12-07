import { collectRequestBody } from './request-body.js';

const MAX_FORM_BYTES = 3 * 1024 * 1024;

/** Read the single avatar file from a bounded multipart form. */
export async function readAvatarUpload(req) {
  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  if (!contentType.startsWith('multipart/form-data')) {
    throw Object.assign(new Error('头像需以图片文件提交。'), { statusCode: 400, code: 'invalid_avatar_upload' });
  }
  const limit = Number(req.headers['content-length'] || 0);
  if (limit > MAX_FORM_BYTES) throw Object.assign(new Error('头像文件过大。'), { statusCode: 413, code: 'avatar_too_large' });
  const buffer = await collectRequestBody(req, MAX_FORM_BYTES);
  let form;
  try {
    form = await new Response(buffer, { headers: { 'content-type': req.headers['content-type'] } }).formData();
  } catch {
    throw Object.assign(new Error('上传表单格式不正确，请重新选择图片。'), { statusCode: 400, code: 'invalid_avatar_upload' });
  }
  const files = [...form.entries()].filter(([, value]) => value instanceof File);
  if (files.length !== 1 || files[0][0] !== 'avatar') {
    throw Object.assign(new Error('请只选择一个头像文件。'), { statusCode: 400, code: 'invalid_avatar_upload' });
  }
  return files[0][1];
}
