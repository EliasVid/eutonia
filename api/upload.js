import formidable from 'formidable';
import { admin, HttpError, route } from './_http.js';
import { isAllowedType, saveImage } from './_storage.js';

export const config = { api: { bodyParser: false } };

// Receives the same photo in two sizes, already resized by the browser.
export default route({
  POST: admin(async (req, res) => {
    let files;
    try {
      [, files] = await formidable({ maxFileSize: 4 * 1024 * 1024 }).parse(req);
    } catch {
      throw new HttpError(400, 'No se pudo leer la imagen. Prueba con una más liviana.');
    }
    const full = files.full?.[0];
    const thumb = files.thumb?.[0];
    if (!full || !thumb) throw new HttpError(400, 'Falta la imagen.');
    if (!isAllowedType(full.mimetype) || !isAllowedType(thumb.mimetype)) {
      throw new HttpError(400, 'Usa una imagen JPG, PNG o WebP.');
    }
    const [fullUrl, thumbUrl] = await Promise.all([
      saveImage(full.filepath, full.mimetype),
      saveImage(thumb.filepath, thumb.mimetype)
    ]);
    return res.status(200).json({ full: fullUrl, thumb: thumbUrl });
  })
});
