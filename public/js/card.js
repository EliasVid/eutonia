import { esc, money, swatch, toneOf } from './ui.js';

// Product tile, shared by the home page and the catalog
export function productCard(product) {
  const available = [...new Set(product.variants.filter((v) => v.stock > 0).map((v) => v.tone))];
  return `
    <a class="product" href="/catalogo?p=${esc(product.id)}" data-product="${esc(product.id)}">
      <img src="${esc(product.images[0].thumb)}" alt="" loading="lazy" width="400" height="400">
      <strong>${esc(product.name)}</strong>
      <span>${money(product.price)}</span>
      <span class="tones" role="img" aria-label="Tonos: ${esc(available.map((key) => toneOf(key).name).join(', '))}">${available.map(swatch).join('')}</span>
    </a>`;
}
