import { HttpError } from './_http.js';

// Both services speak the same OpenAI-style format, so switching models is
// only a matter of which key is set. Thinking is off or minimal: it is billed
// as output and this task doesn't need it.
const QWEN = {
  key: 'OPENROUTER_API_KEY',
  url: 'https://openrouter.ai/api/v1/chat/completions',
  options: { model: 'qwen/qwen3.7-flash', reasoning: { enabled: false } }
};
const GEMINI = {
  key: 'GEMINI_API_KEY',
  url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
  options: { model: 'gemini-3.5-flash-lite', reasoning_effort: 'minimal' }
};

// Google may use and review what the free Gemini tier receives, so the live
// site never falls back to it: customers' photos only go to OpenRouter.
function provider() {
  const isLive = process.env.VERCEL_ENV === 'production';
  const choice = process.env.OPENROUTER_API_KEY || isLive ? QWEN : GEMINI;
  if (!process.env[choice.key]) throw new HttpError(503, `Falta configurar ${choice.key} en el servidor.`);
  return choice;
}

// A browser-resized photo is far below this. It also caps the cost per request.
const MAX_IMAGE_CHARS = 1_000_000;

export function readImage(value) {
  if (typeof value !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new HttpError(400, 'Usa una foto JPG, PNG o WebP.');
  }
  if (value.length > MAX_IMAGE_CHARS) throw new HttpError(413, 'La foto es muy pesada. Prueba con otra.');
  return value;
}

// Sends instructions plus one photo and returns the JSON object it answers with.
export async function askAboutImage(label, instructions, image) {
  const { key, url, options } = provider();
  const failed = new HttpError(502, 'No pudimos analizar la foto. Intenta de nuevo en un momento.');

  let response;
  let body;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env[key]}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...options,
        max_tokens: 1200,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: instructions },
          { role: 'user', content: [{ type: 'image_url', image_url: { url: image } }] }
        ]
      }),
      signal: AbortSignal.timeout(40_000)
    });
    body = await response.text();
  } catch (error) {
    console.error(`AI ${label}: ${error.message}`);
    throw failed;
  }
  if (!response.ok) {
    console.error(`AI ${label}: HTTP ${response.status} ${body.slice(0, 500)}`);
    if (response.status === 429) throw new HttpError(503, 'Hay muchas búsquedas en este momento. Espera un minuto e intenta de nuevo.');
    throw failed;
  }

  try {
    const data = JSON.parse(body);
    const { prompt_tokens: input, completion_tokens: output } = data.usage || {};
    console.log(`AI ${label}: ${options.model}, ${input} tokens in, ${output} out`);
    const { content } = data.choices[0].message;
    // Some models wrap the object in a code block
    return JSON.parse(content.slice(content.indexOf('{'), content.lastIndexOf('}') + 1));
  } catch (error) {
    console.error(`AI ${label}: unreadable answer, ${error.message}`);
    throw failed;
  }
}
