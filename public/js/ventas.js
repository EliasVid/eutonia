import { $, api, esc, isForSale, money, normalize, swatch, toast, variantName } from './ui.js';

const TIME_ZONE = 'America/Bogota';
const storeToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const asDate = (day) => new Date(`${day}T12:00:00Z`);
const dayText = (day, options) => asDate(day).toLocaleDateString('es-CO', { timeZone: 'UTC', ...options });
const timeText = (instant) => new Date(instant).toLocaleTimeString('es-CO', { timeZone: TIME_ZONE, hour: 'numeric', minute: '2-digit' });

function shiftDay(day, amount) {
  const date = asDate(day);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

export function initSales({ state, loadProducts, run, confirm }) {
  const dialog = $('#saleDialog');
  let day = storeToday();
  let sales = [];

  // ---------- Dashboard ----------
  async function load() {
    const requested = day;
    $('#salesDate').value = day;
    $('#salesDate').max = storeToday();
    $('#nextDay').disabled = $('#today').disabled = day >= storeToday();
    await run(async () => {
      $('#salesError').textContent = '';
      const data = await api(`sales?date=${requested}`);
      if (requested === day) render(data); // Ignore answers for a day already left
    }, (message) => { $('#salesError').textContent = message; });
  }

  function render(data) {
    sales = data.sales;
    const units = sales.reduce((sum, sale) => sum + sale.quantity, 0);
    $('#dayLabel').textContent = (day === storeToday() ? 'Hoy, ' : '') + dayText(day, { weekday: 'long', day: 'numeric', month: 'long' });
    $('#dayTotal').textContent = money(data.week.at(-1).total);
    $('#dayDetail').textContent = sales.length
      ? `${sales.length} ${sales.length === 1 ? 'venta' : 'ventas'}, ${units} ${units === 1 ? 'unidad' : 'unidades'}`
      : 'Sin ventas este día';

    $('#monthLabel').textContent = `Total de ${dayText(day, { month: 'long' })}`;
    $('#monthTotal').textContent = money(data.monthTotal);

    const byProduct = new Map();
    for (const sale of sales) {
      const entry = byProduct.get(sale.productId) || { name: sale.name, units: 0 };
      entry.units += sale.quantity;
      byProduct.set(sale.productId, entry);
    }
    const best = [...byProduct.values()].sort((a, b) => b.units - a.units)[0];
    $('#bestSeller').textContent = best ? `${best.name} (${best.units})` : 'Ninguno';

    const max = Math.max(...data.week.map((item) => item.total), 1);
    $('#week').innerHTML = data.week.map(({ date, total }) => `
      <button type="button" data-day="${date}" aria-pressed="${date === day}" aria-label="${dayText(date, { weekday: 'long', day: 'numeric', month: 'long' })}: ${money(total)}">
        <span class="tip">${money(total)}</span>
        <span class="track"><i style="--h:${(total / max) * 100}%"></i></span>
        <span>${dayText(date, { weekday: 'short' }).replace('.', '')}<br>${Number(date.slice(8))}</span>
      </button>`).join('');

    $('#salesList').innerHTML = sales.map((sale) => `
      <li data-id="${esc(sale.id)}">
        <div class="info">
          <p><strong>${esc(sale.name)}</strong>${sale.quantity > 1 ? ` × ${sale.quantity}` : ''}</p>
          <p class="note">${esc(variantName(sale))}, ${timeText(sale.createdAt)}</p>
        </div>
        <span class="amount">${money(sale.price * sale.quantity)}</span>
        <button class="delete" type="button">Eliminar</button>
      </li>`).join('');
    $('#salesList').hidden = !sales.length;
  }

  function goTo(next) {
    if (!next || next > storeToday()) next = storeToday();
    day = next;
    return load();
  }

  $('#salesDate').addEventListener('change', (event) => goTo(event.target.value));
  $('#prevDay').addEventListener('click', () => goTo(shiftDay(day, -1)));
  $('#nextDay').addEventListener('click', () => goTo(shiftDay(day, 1)));
  $('#today').addEventListener('click', () => goTo(storeToday()));
  $('#week').addEventListener('click', (event) => {
    const bar = event.target.closest('button');
    if (bar) goTo(bar.dataset.day);
  });

  $('#salesList').addEventListener('click', async (event) => {
    if (!event.target.closest('.delete')) return;
    const sale = sales.find((item) => item.id === event.target.closest('li').dataset.id);
    const units = sale.quantity === 1 ? 'La unidad vuelve' : `Las ${sale.quantity} unidades vuelven`;
    if (!await confirm(`¿Eliminar la venta de ${sale.name}?`, `${units} al inventario.`, 'Eliminar')) return;
    await run(async () => {
      const { restocked } = await api(`sales?id=${encodeURIComponent(sale.id)}`, { method: 'DELETE' });
      toast(restocked ? 'Venta eliminada. El inventario se actualizó.' : 'Venta eliminada. El producto ya no está en el inventario.');
      await load();
    }, toast);
  });

  // ---------- Register a sale ----------
  let picked = null;
  let quantity = 1;

  function renderSearch() {
    picked = null;
    $('#saleBody').innerHTML = `
      <div class="field"><label for="saleSearch">¿Qué vendiste?</label><input type="search" id="saleSearch" placeholder="Nombre o referencia" autocomplete="off"></div>
      <div id="saleMatches"></div>`;
    renderMatches('');
    $('#saleSearch').focus();
  }

  function renderMatches(query) {
    const words = normalize(query).split(/\s+/).filter(Boolean);
    const matches = state.products.filter((product) =>
      isForSale(product) && words.every((word) => normalize(`${product.name} #${product.id}`).includes(word)));
    $('#saleMatches').innerHTML = matches.slice(0, 30).map((product) => `
      <button class="pick" type="button" data-pick="${esc(product.id)}">
        <img src="${esc(product.images[0].thumb)}" alt="" loading="lazy">
        <span><strong>${esc(product.name)}</strong><br><span class="note">#${esc(product.id)}, ${money(product.price)}</span></span>
      </button>`).join('') || '<p class="note">No hay productos con unidades que coincidan.</p>';
  }

  function renderPicked() {
    const available = picked.variants.filter((v) => v.stock);
    quantity = 1;
    $('#saleBody').innerHTML = `
      <div class="pick"><img src="${esc(picked.images[0].thumb)}" alt=""><span><strong>${esc(picked.name)}</strong><br><span class="note">${money(picked.price)}</span></span></div>
      <button class="link" type="button" data-back style="justify-self:start">Elegir otro producto</button>
      <fieldset><legend class="label">Tono</legend><div class="pick-variants">${picked.variants.map((v) => `
        <label><input type="radio" name="saleVariant" value="${esc(v.id)}" ${v === available[0] ? 'checked' : ''} ${v.stock ? '' : 'disabled'}>
          ${swatch(v.tone)}<span>${esc(variantName(v))}</span><span class="note">${v.stock ? `Quedan ${v.stock}` : 'Agotado'}</span></label>`).join('')}</div></fieldset>
      <div class="sale-total"><span class="label">Cantidad</span>
        <div class="stepper"><button type="button" data-step="-1" aria-label="Quitar uno">−</button><output></output><button type="button" data-step="1" aria-label="Agregar uno">+</button></div></div>
      <p class="error" id="saleError" role="alert"></p>
      <button class="btn" id="saveSale"></button>`;
    updateQuantity(0);
    $('input:checked', dialog).focus();
  }

  const chosenVariant = () => picked.variants.find((v) => v.id === $('input[name=saleVariant]:checked', dialog)?.value);

  function updateQuantity(step) {
    const { stock } = chosenVariant();
    quantity = Math.max(1, Math.min(quantity + step, stock));
    $('output', dialog).textContent = quantity;
    $('[data-step="-1"]', dialog).disabled = quantity <= 1;
    $('[data-step="1"]', dialog).disabled = quantity >= stock;
    $('#saveSale').textContent = `Registrar venta por ${money(picked.price * quantity)}`;
  }

  $('#newSale').addEventListener('click', () => run(async () => {
    await loadProducts();
    dialog.showModal();
    renderSearch();
  }, toast));

  dialog.addEventListener('input', (event) => {
    if (event.target.id === 'saleSearch') renderMatches(event.target.value);
    if (event.target.name === 'saleVariant') updateQuantity(0);
  });
  dialog.addEventListener('click', (event) => {
    const pick = event.target.closest('[data-pick]');
    const step = event.target.closest('[data-step]');
    if (pick) {
      picked = state.products.find((product) => product.id === pick.dataset.pick);
      renderPicked();
    }
    if (step) updateQuantity(Number(step.dataset.step));
    if (event.target.closest('[data-back]')) renderSearch();
  });

  $('#saleForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!picked) return; // Enter in the search field
    const button = $('#saveSale');
    button.disabled = true;
    await run(async () => {
      await api('sales', { method: 'POST', body: { productId: picked.id, variantId: chosenVariant().id, quantity } });
      dialog.close();
      toast('Venta registrada.');
      await goTo(storeToday());
    }, (message) => {
      $('#saleError').textContent = message;
      button.disabled = false;
    });
  });

  return { load };
}
