import { $, $$, api, closable, toast } from './ui.js';
import { initInventory } from './inventario.js';
import { initSales } from './ventas.js';

try {
  await api('session');
} catch (error) {
  if (error.status === 401) location.replace('/login');
  else document.body.textContent = error.message;
  throw error;
}
document.body.hidden = false;

const state = { products: [] };

// Shared by both sections
const app = {
  state,
  async loadProducts() {
    state.products = await api('products');
  },
  // Runs an admin action; an expired session goes back to the login page.
  async run(action, showError) {
    try {
      return await action();
    } catch (error) {
      if (error.status === 401) location.replace('/login');
      else showError(error.message);
    }
  },
  confirm(title, text, yes) {
    const dialog = $('#confirmDialog');
    $('#confirmTitle').textContent = title;
    $('#confirmText').textContent = text;
    $('#confirmYes').textContent = yes;
    dialog.returnValue = 'no';
    dialog.showModal();
    return new Promise((resolve) => {
      dialog.addEventListener('close', () => resolve(dialog.returnValue === 'yes'), { once: true });
    });
  }
};

closable($('#saleDialog'));
$('#productDialog').addEventListener('click', (event) => {
  // No backdrop close here: a stray tap would lose a half-written product
  if (event.target.closest('[data-close]')) $('#productDialog').close();
});

const sections = { ventas: initSales(app), inventario: initInventory(app) };

async function show() {
  const current = location.hash.slice(1) in sections ? location.hash.slice(1) : 'ventas';
  for (const name of Object.keys(sections)) $(`#${name}`).hidden = name !== current;
  for (const link of $$('.top nav a')) {
    if (link.hash === `#${current}`) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  scrollTo(0, 0);
  await sections[current].load();
}
addEventListener('hashchange', show);
show();

$('#logout').addEventListener('click', () => app.run(async () => {
  await api('session', { method: 'DELETE' });
  location.replace('/login');
}, toast));
