import { categories, store, tones } from './config.js';

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

// Use on every value that goes into innerHTML.
export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ESCAPES[char]);

export const money = (amount) => `$${Number(amount).toLocaleString('es-CO')}`;

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

export const toneOf = (key) => tones.find((tone) => tone.key === key) || { key, name: key, swatch: '#b9b3c0' };
export const categoryName = (key) => categories.find((category) => category.key === key)?.name || key;

export const swatch = (key) => `<span class="swatch" style="background:${esc(toneOf(key).swatch)}"></span>`;

// "Dorado" or "Dorado, talla 7"
export const variantName = ({ tone, size }) =>
  toneOf(tone).name + (size && size !== 'Única' ? `, talla ${size}` : '');

export const totalStock = (product) => product.variants.reduce((sum, variant) => sum + variant.stock, 0);

// Imported products can be waiting for their price
export const isForSale = (product) => product.price > 0 && totalStock(product) > 0;

// Search that ignores accents and case
export const normalize = (value) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export const whatsappUrl = (message) => `https://wa.me/${store.whatsapp}?text=${encodeURIComponent(message)}`;

export async function api(path, { method = 'GET', body } = {}) {
  const isForm = body instanceof FormData;
  let response;
  try {
    response = await fetch(`/api/${path}`, {
      method,
      headers: body && !isForm ? { 'Content-Type': 'application/json' } : {},
      body: isForm ? body : body && JSON.stringify(body)
    });
  } catch {
    throw new Error('No hay conexión. Revisa tu internet e intenta de nuevo.');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || 'Algo falló en el servidor. Intenta de nuevo.');
    error.status = response.status;
    throw error;
  }
  return data;
}

let toastTimer;
export function toast(message) {
  let el = $('#toast');
  if (!el) {
    el = Object.assign(document.createElement('div'), { id: 'toast', role: 'status' });
    el.popover = 'manual';
    document.body.append(el);
  }
  el.hidePopover(); // Reopening puts it above any open dialog
  el.textContent = message;
  el.showPopover();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.hidePopover(), 3500);
}

// Closes a <dialog> from its backdrop or any [data-close] button.
export function closable(dialog) {
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog || event.target.closest('[data-close]')) dialog.close();
  });
}

// Instagram and WhatsApp links appear only once they are set in config.js.
export function contactLinks() {
  const links = [];
  if (store.instagram) links.push(`<a href="https://instagram.com/${esc(store.instagram)}" target="_blank" rel="noopener">Instagram</a>`);
  if (store.whatsapp) links.push(`<a href="${esc(whatsappUrl(`Hola ${store.name}, tengo una pregunta.`))}" target="_blank" rel="noopener">WhatsApp</a>`);
  return links.join('');
}
