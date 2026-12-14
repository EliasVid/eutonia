import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';

const EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

let r2;
function getR2() {
  r2 ??= new S3Client({
    region: 'auto',
    endpoint: process.env.R2_ENDPOINT,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY
    }
  });
  return r2;
}

// Set only by scripts/dev.js, to work without R2 credentials.
const localDir = () => process.env.LOCAL_UPLOADS_DIR;
const publicBase = () => `${(process.env.R2_PUBLIC_URL || '').replace(/\/$/, '')}/`;

export const isAllowedType = (type) => type in EXTENSIONS;

export function isOwnImage(url) {
  return typeof url === 'string' && publicBase().length > 1 && url.startsWith(publicBase());
}

export async function saveImage(filepath, type) {
  const key = `${randomUUID()}.${EXTENSIONS[type]}`;
  const body = await fs.readFile(filepath);
  if (localDir()) {
    await fs.writeFile(path.join(localDir(), key), body);
  } else {
    await getR2().send(new PutObjectCommand({
      Bucket: process.env.R2_BUCKET,
      Key: key,
      Body: body,
      ContentType: type,
      CacheControl: 'public, max-age=31536000, immutable'
    }));
  }
  return publicBase() + key;
}

// Best effort: a leftover file must not make the product operation fail.
export async function deleteImages(images) {
  const urls = images.flatMap((image) => [image.full, image.thumb]).filter(isOwnImage);
  await Promise.all([...new Set(urls)].map(async (url) => {
    const key = url.slice(publicBase().length);
    try {
      if (localDir()) await fs.rm(path.join(localDir(), path.basename(key)), { force: true });
      else await getR2().send(new DeleteObjectCommand({ Bucket: process.env.R2_BUCKET, Key: key }));
    } catch (error) {
      console.warn(`Could not delete image ${key}:`, error.message);
    }
  }));
}
