import { categories } from './config.js';
import { $, $$, api, contactLinks, esc, isForSale } from './ui.js';
import { productCard } from './card.js';

const contact = contactLinks();
if (contact) $$('.contact').forEach((el) => { el.innerHTML = contact; el.hidden = false; });

try {
  const products = (await api('products')).filter(isForSale);
  if (products.length) {
    $('#latestGrid').innerHTML = products.slice(0, 8).map(productCard).join('');
    $('#latest').hidden = false;

    $('#categories ul').innerHTML = categories
      .map((category) => ({ ...category, newest: products.find((p) => p.category === category.key) }))
      .filter((category) => category.newest)
      .map(({ key, name, newest }) => `<li><a href="/catalogo?categoria=${key}"><img src="${esc(newest.images[0].thumb)}" alt="" loading="lazy" width="400" height="400">${esc(name)}</a></li>`)
      .join('');
    $('#categories').hidden = false;
  }
} catch (error) {
  console.error(error); // The page still works as an entry to the catalog
}
