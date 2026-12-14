import { api } from './ui.js';

// Vercel rejects request bodies over 4.5 MB, so photos are resized here first.
const SIZES = { full: 1600, thumb: 500 };

function toBlob(bitmap, maxSide, type = 'image/webp') {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff'; // Transparent PNGs get a white background
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const encode = (format) => new Promise((resolve) => canvas.toBlob(resolve, format, 0.82));
  // Safari can't encode WebP and returns a PNG instead
  return encode(type).then((blob) => (blob?.type === type ? blob : encode('image/jpeg')));
}

async function open(file) {
  try {
    return await createImageBitmap(file);
  } catch {
    throw new Error(`No se pudo abrir "${file.name}". Usa una foto JPG, PNG o WebP.`);
  }
}

// A small copy to send to the AI. Redrawing it also drops the location and
// other data that phones store inside photos.
export async function photoForAI(file) {
  const bitmap = await open(file);
  const blob = await toBlob(bitmap, 768, 'image/jpeg');
  bitmap.close();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function uploadPhoto(file) {
  const bitmap = await open(file);
  const form = new FormData();
  for (const [name, side] of Object.entries(SIZES)) form.append(name, await toBlob(bitmap, side), name);
  bitmap.close();
  return api('upload', { method: 'POST', body: form });
}
