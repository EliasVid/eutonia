import { categories, tones } from './config.js';
import { $, categoryName, esc, normalize, swatch, toneOf } from './ui.js';
import { productCard } from './card.js';
import { loadProducts, openProduct, productView } from './shop.js';

const params = new URLSearchParams(location.search);
const filter = { category: params.get('categoria') || '', tone: params.get('tono') || '', query: params.get('q') || '' };
let products = [];

// ---------- Filters ----------
function saveUrl(productId) {
  const next = new URLSearchParams();
  if (filter.category) next.set('categoria', filter.category);
  if (filter.tone) next.set('tono', filter.tone);
  if (filter.query) next.set('q', filter.query);
  if (productId) next.set('p', productId);
  history.replaceState(null, '', next.size ? `?${next}` : location.pathname);
}

const inStock = (product, tone) => product.variants.some((v) => v.stock > 0 && (!tone || v.tone === tone));

function renderFilters() {
  const choice = (value, label, current) =>
    `<button class="choice" type="button" data-value="${esc(value)}" aria-pressed="${value === current}">${label}</button>`;
  const usedCategories = categories.filter(({ key }) => products.some((p) => p.category === key));
  const usedTones = tones.filter(({ key }) => products.some((p) => inStock(p, key)));
  $('#categoryFilter').innerHTML = choice('', 'Todo', filter.category)
    + usedCategories.map(({ key, name }) => choice(key, name, filter.category)).join('');
  $('#toneFilter').innerHTML = choice('', 'Todos los tonos', filter.tone)
    + usedTones.map(({ key, name }) => choice(key, swatch(key) + name, filter.tone)).join('');
}

function renderResults() {
  const words = normalize(filter.query).split(/\s+/).filter(Boolean);
  const matches = products.filter((product) => {
    const haystack = normalize(`${product.name} ${categoryName(product.category)} ${product.id}`);
    return (!filter.category || product.category === filter.category)
      && inStock(product, filter.tone)
      && words.every((word) => haystack.includes(word));
  });
  $('#resultCount').textContent = `${matches.length} productos`;
  if (matches.length) {
    $('#results').innerHTML = `<div class="grid">${matches.map(productCard).join('')}</div>`;
  } else if (products.length) {
    $('#results').innerHTML = `<div class="empty"><p>No hay productos con estos filtros.</p>
      <button class="btn btn-quiet" type="button" id="clearFilters">Quitar filtros</button></div>`;
  } else {
    $('#results').innerHTML = '<p class="empty">Todavía no hay productos disponibles. Vuelve pronto.</p>';
  }
}

function applyFilters() {
  saveUrl();
  renderFilters();
  renderResults();
}

for (const [selector, field] of [['#categoryFilter', 'category'], ['#toneFilter', 'tone']]) {
  $(selector).addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const { value } = button.dataset;
    filter[field] = value;
    applyFilters();
    $(`${selector} [data-value="${CSS.escape(value)}"]`)?.focus();
  });
}

$('#search').value = filter.query;
$('#search').addEventListener('input', (event) => {
  filter.query = event.target.value.trim();
  saveUrl();
  renderResults();
});

$('#results').addEventListener('click', (event) => {
  if (event.target.closest('#clearFilters')) {
    Object.assign(filter, { category: '', tone: '', query: '' });
    $('#search').value = '';
    applyFilters();
    return;
  }
  const card = event.target.closest('[data-product]');
  if (!card || event.metaKey || event.ctrlKey) return;
  event.preventDefault();
  showProduct(card.dataset.product);
});

// The open product is kept in the address, so it can be shared
function showProduct(id) {
  openProduct(id, { tone: filter.tone });
  if (productView.open) saveUrl(id);
}
productView.addEventListener('close', () => saveUrl());

// ---------- Start ----------
try {
  products = await loadProducts();
  if (filter.category && !categories.some(({ key }) => key === filter.category)) filter.category = '';
  if (filter.tone && toneOf(filter.tone).name === filter.tone) filter.tone = '';
  const linked = params.get('p');
  applyFilters();
  if (linked) showProduct(linked);
} catch (error) {
  $('#results').innerHTML = `<div class="empty"><p>No se pudo cargar el catálogo. ${esc(error.message)}</p>
    <button class="btn btn-quiet" type="button" onclick="location.reload()">Volver a cargar</button></div>`;
}
