import { askAboutImage, readImage } from './_ai.js';
import { admin, HttpError, route } from './_http.js';

const INSTRUCTIONS = `The photo shows an accessory sold by a store. Describe it for a stylist who will match it with outfits without seeing it.

Write in Spanish, at most 25 words: what it is, shape, size, finish, how eye-catching it is, and the styles or occasions it suits. Describe only the accessory, not the person wearing it, the background or any text. Never name a material (metal, stone, pearl): the owner adds it. Say the color or shine instead.

Answer only with JSON: {"style": "..."}`;

// Drafts the text the outfit matcher reads about a new product.
export default route({
  POST: admin(async (req, res) => {
    const answer = await askAboutImage('describe', INSTRUCTIONS, readImage(req.body?.image));
    if (typeof answer.style !== 'string' || !answer.style.trim()) {
      throw new HttpError(502, 'No se pudo describir la foto.');
    }
    return res.status(200).json({ style: answer.style.trim().slice(0, 200) });
  })
});
