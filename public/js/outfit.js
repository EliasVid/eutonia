import { categories, store } from './config.js';
import { $, $$, api, esc, money, swatch, toneOf, whatsappUrl } from './ui.js';
import { photoForAI } from './images.js';
import { addToBag, loadProducts, openProduct } from './shop.js';

const form = $('#outfitForm');
const send = $('#send');
const preview = $('#preview');
let photo = null;
let picks = []; // { product, tone, reason, variants in that tone }

function usePhoto(file) {
  if (!file || form.ariaBusy === 'true') return;
  photo = file;
  URL.revokeObjectURL(preview.src);
  preview.src = URL.createObjectURL(file);
  preview.hidden = false;
  $('#photoLabel').textContent = 'Cambiar foto';
  $('#outfitError').textContent = '';
}

$('#photo').addEventListener('change', (event) => usePhoto(event.target.files[0]));
$('#drop').addEventListener('dragover', (event) => event.preventDefault());
$('#drop').addEventListener('drop', (event) => {
  event.preventDefault();
  usePhoto(event.dataTransfer.files[0]);
});

function renderPicks() {
  $('#picks').innerHTML = `<p>Esto es lo que mejor le va, entre lo que tenemos disponible hoy.</p>
    <ul class="picks">${picks.map(({ product, tone, reason, variants }, i) => `
      <li data-i="${i}">
        <button class="pick-photo" type="button" data-view aria-label="Ver ${esc(product.name)}"><img src="${esc(product.images[0].thumb)}" alt=""></button>
        <div>
          <h2>${esc(product.name)}</h2>
          <p class="pick-meta">${money(product.price)} <span>${swatch(tone)}${esc(toneOf(tone).name)}</span></p>
          <p>${esc(reason)}</p>
          ${variants.length === 1
    ? '<button class="btn" type="button" data-add>Agregar a la bolsa</button>'
    : '<button class="btn" type="button" data-view>Elegir talla</button>'}
        </div>
      </li>`).join('')}</ul>
    <p>¿Quieres ver más? <a class="link" href="/catalogo">Mira todo el catálogo</a></p>`;
}

$('#picks').addEventListener('click', (event) => {
  const pick = picks[event.target.closest('li')?.dataset.i];
  if (!pick) return;
  if (event.target.closest('[data-add]')) addToBag(pick.product, pick.variants[0], 1, true);
  if (event.target.closest('[data-view]')) openProduct(pick.product.id, { tone: pick.tone, fromOutfit: true });
});

function showError(message) {
  const ask = whatsappUrl(`Hola ${store.name}, ¿qué accesorios le van a este outfit? Te envío la foto.`);
  $('#outfitError').innerHTML = esc(message)
    + (store.whatsapp ? ` <a class="link" href="${esc(ask)}" target="_blank" rel="noopener">Preguntar por WhatsApp</a>` : '');
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  $('#outfitError').textContent = '';
  if (!photo) {
    $('#outfitError').textContent = 'Elige primero una foto de tu outfit.';
    return;
  }
  const wanted = $$('#types input:checked').map((input) => input.value);
  form.ariaBusy = 'true';
  send.disabled = true;
  send.textContent = 'Mirando tu outfit…';
  try {
    const answer = await api('match', { method: 'POST', body: { image: await photoForAI(photo), categories: wanted } });
    if (!answer.outfit) throw new Error('No vimos ropa en la foto. Prueba con otra donde se vea el outfit completo.');
    const products = await loadProducts();
    picks = answer.picks.flatMap(({ id, tone, reason }) => {
      const product = products.find((item) => item.id === id);
      const variants = product?.variants.filter((v) => v.tone === tone && v.stock > 0) || [];
      return variants.length ? [{ product, tone, reason, variants }] : [];
    });
    if (!picks.length) throw new Error('Lo que le iba a tu outfit se acaba de agotar. Intenta de nuevo.');
    renderPicks();
    // On a phone the results start below the photo
    if (matchMedia('(max-width: 799px)').matches) $('#picks').scrollIntoView({ behavior: 'smooth' });
  } catch (error) {
    showError(error.message);
  }
  form.ariaBusy = 'false';
  send.disabled = false;
  send.textContent = 'Ver qué le va';
});

try {
  const products = await loadProducts();
  const available = categories.filter(({ key }) => products.some((product) => product.category === key));
  $('#types .choices').innerHTML = available.map(({ key, name }) =>
    `<label class="choice"><input type="checkbox" value="${esc(key)}">${esc(name)}</label>`).join('');
  $('#types').hidden = available.length < 2;
} catch (error) {
  showError(error.message);
}
