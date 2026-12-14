// Product view and bag, shared by the catalog and the outfit matcher. The page
// needs a header with #openBag and #bagCount.
import {
  $, $$, api, closable, contactLinks, esc, isForSale, money, swatch, toast, variantName
} from './ui.js';
import { bagLines, bagTotal, orderUrl, setQuantity } from './bag.js';

document.body.insertAdjacentHTML('beforeend', `
  <dialog id="productView" aria-labelledby="productName"></dialog>
  <dialog id="bag" aria-labelledby="bagTitle">
    <div class="bag">
      <header><h2 id="bagTitle">Tu bolsa</h2><button class="close" data-close type="button" aria-label="Cerrar">×</button></header>
      <div class="bag-lines" id="bagLines"></div>
      <footer id="bagFooter">
        <p class="total"><span>Total</span><span id="bagTotal"></span></p>
        <a class="btn" id="checkout" target="_blank" rel="noopener">Pedir por WhatsApp</a>
        <p class="note">Se abre WhatsApp con tu pedido escrito. Agrega ahí tus datos de envío.</p>
      </footer>
    </div>
  </dialog>`);

const contact = contactLinks();
if (contact) $$('.contact').forEach((el) => { el.innerHTML = contact; el.hidden = false; });

export const productView = $('#productView');
const bag = $('#bag');
let products = [];

// Loads what can be bought right now and refreshes the bag with it.
export async function loadProducts() {
  products = (await api('products')).filter(isForSale);
  renderBag();
  return products;
}

// ---------- Product view ----------
export function openProduct(id, { tone, fromOutfit } = {}) {
  const product = products.find((item) => item.id === id);
  if (!product) return toast('Ese producto ya no está disponible.');

  const preferred = product.variants.find((v) => v.stock > 0 && v.tone === tone);
  let selected = preferred || product.variants.find((v) => v.stock > 0);
  let quantity = 1;

  productView.innerHTML = `
    <div class="product-view">
      <button class="close" data-close type="button" aria-label="Cerrar">×</button>
      <div class="gallery">
        <button class="zoom" type="button" aria-pressed="false" aria-label="Ampliar foto">
          <img src="${esc(product.images[0].full)}" alt="${esc(product.name)}">
        </button>
        ${product.images.length > 1 ? `<div class="thumbs">${product.images.map((image, i) => `
          <button type="button" data-image="${i}" aria-pressed="${i === 0}" aria-label="Foto ${i + 1}"><img src="${esc(image.thumb)}" alt=""></button>`).join('')}</div>` : ''}
      </div>
      <div class="details">
        <div><h2 id="productName">${esc(product.name)}</h2><p class="note">Referencia #${esc(product.id)}</p></div>
        <p class="price">${money(product.price)}</p>
        ${product.description ? `<p class="description">${esc(product.description)}</p>` : ''}
        <fieldset><legend>Tono</legend><div class="choices">${product.variants.map((v) => `
          <label class="choice"><input type="radio" name="variant" value="${esc(v.id)}" ${v === selected ? 'checked' : ''} ${v.stock ? '' : 'disabled'}>
            ${swatch(v.tone)}${esc(variantName(v))}${v.stock ? '' : '<span class="sr-only">, agotado</span>'}</label>`).join('')}</div></fieldset>
        <p class="note" id="stockNote"></p>
        <div class="add-row">
          <div class="stepper"><button type="button" data-step="-1" aria-label="Quitar uno">−</button><output>1</output><button type="button" data-step="1" aria-label="Agregar uno">+</button></div>
          <button class="btn" type="button" id="addToBag">Agregar a la bolsa</button>
        </div>
      </div>
    </div>`;

  const update = () => {
    quantity = Math.min(quantity, selected.stock);
    $('.stepper output', productView).textContent = quantity;
    $('[data-step="-1"]', productView).disabled = quantity <= 1;
    $('[data-step="1"]', productView).disabled = quantity >= selected.stock;
    $('#stockNote').textContent = selected.stock === 1 ? 'Queda una unidad'
      : selected.stock <= 3 ? `Quedan ${selected.stock} unidades` : 'Disponible';
  };
  update();

  productView.onchange = (event) => {
    selected = product.variants.find((v) => v.id === event.target.value);
    update();
  };

  const zoom = $('.zoom', productView);
  const aim = (event) => {
    const box = zoom.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * 100;
    const y = ((event.clientY - box.top) / box.height) * 100;
    $('img', zoom).style.transformOrigin = event.clientX ? `${x}% ${y}%` : 'center';
  };
  zoom.onclick = (event) => {
    aim(event);
    zoom.setAttribute('aria-pressed', zoom.ariaPressed !== 'true');
  };
  zoom.onpointermove = (event) => { if (zoom.ariaPressed === 'true') aim(event); };

  productView.onclick = (event) => {
    const step = event.target.closest('[data-step]');
    const thumb = event.target.closest('[data-image]');
    if (step) {
      quantity += Number(step.dataset.step);
      update();
    } else if (thumb) {
      zoom.setAttribute('aria-pressed', 'false');
      $('img', zoom).src = product.images[thumb.dataset.image].full;
      $$('[data-image]', productView).forEach((b) => b.setAttribute('aria-pressed', b === thumb));
    } else if (event.target.closest('#addToBag')) {
      productView.close();
      addToBag(product, selected, quantity, fromOutfit);
    }
  };
  productView.showModal();
}

closable(productView);

// ---------- Bag ----------
export function addToBag(product, variant, quantity, fromOutfit) {
  const current = bagLines(products).find((line) => line.variant === variant)?.quantity || 0;
  const next = Math.min(current + quantity, variant.stock);
  setQuantity(product.id, variant.id, next, fromOutfit);
  renderBag();
  toast(next === current
    ? 'Ya tienes en la bolsa todas las unidades disponibles.'
    : `${product.name} está en tu bolsa.`);
}

function renderBag() {
  const lines = bagLines(products);
  $('#bagCount').textContent = lines.reduce((sum, line) => sum + line.quantity, 0);
  $('#bagFooter').hidden = !lines.length;
  $('#bagTotal').textContent = money(bagTotal(lines));
  $('#checkout').href = orderUrl(lines);
  $('#bagLines').innerHTML = lines.map(({ product, variant, quantity }) => `
    <div class="bag-line" data-product-id="${esc(product.id)}" data-variant-id="${esc(variant.id)}" data-quantity="${quantity}">
      <img src="${esc(product.images[0].thumb)}" alt="">
      <div>
        <strong>${esc(product.name)}</strong>
        <p class="note">${esc(variantName(variant))}</p>
        <p>${money(product.price * quantity)}</p>
        <div class="row">
          <div class="stepper">
            <button type="button" data-step="-1" aria-label="Quitar uno de ${esc(product.name)}">−</button><output>${quantity}</output>
            <button type="button" data-step="1" aria-label="Agregar uno de ${esc(product.name)}" ${quantity >= variant.stock ? 'disabled' : ''}>+</button>
          </div>
          <button class="link" type="button" data-remove>Quitar</button>
        </div>
      </div>
    </div>`).join('') || '<div class="empty"><p>Tu bolsa está vacía.</p><button class="btn btn-quiet" data-close type="button">Seguir mirando</button></div>';
}

$('#bagLines').addEventListener('click', (event) => {
  const line = event.target.closest('.bag-line');
  const step = event.target.closest('[data-step]');
  if (!line || !(step || event.target.closest('[data-remove]'))) return;
  const { productId, variantId } = line.dataset;
  setQuantity(productId, variantId, step ? Number(line.dataset.quantity) + Number(step.dataset.step) : 0);
  renderBag();
  $(`[data-variant-id="${CSS.escape(variantId)}"] [data-step="${step?.dataset.step}"]`)?.focus();
});

$('#openBag').addEventListener('click', () => bag.showModal());
closable(bag);
