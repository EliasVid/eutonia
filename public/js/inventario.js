import { categories, tones } from './config.js';
import { $, $$, api, categoryName, esc, money, normalize, swatch, toast, toneOf, totalStock, variantName } from './ui.js';
import { photoForAI, uploadPhoto } from './images.js';

export function initInventory({ state, loadProducts, run, confirm }) {
  const dialog = $('#productDialog');
  const list = $('#inventoryList');
  let editing = null; // The product being edited, or null for a new one
  let photos = []; // Uploaded { full, thumb } objects and new { file, preview } ones

  // ---------- List ----------
  function render() {
    const words = normalize($('#inventorySearch').value).split(/\s+/).filter(Boolean);
    const matches = state.products.filter((product) => {
      const haystack = normalize(`${product.name} ${categoryName(product.category)} #${product.id}`);
      return words.every((word) => haystack.includes(word));
    }).sort((a, b) => Boolean(a.price) - Boolean(b.price)); // Missing prices first
    const unpriced = state.products.filter((product) => !product.price).length;
    $('#missingPrices').textContent = unpriced ? `${unpriced} productos no se ven en la tienda porque les falta el precio. Edítalos para agregarlo.` : '';
    $('#inventoryCount').textContent = matches.length === 1 ? '1 producto' : `${matches.length} productos`;
    list.innerHTML = matches.map((product) => `
      <li data-id="${esc(product.id)}">
        <img src="${esc(product.images[0].thumb)}" alt="" loading="lazy">
        <div class="info">
          <p><strong>${esc(product.name)}</strong></p>
          <p class="note">#${esc(product.id)}, ${esc(categoryName(product.category))}, ${product.price ? money(product.price) : `<strong class="out">Falta el precio</strong>${product.priceHint ? ` (en el catálogo: ${esc(product.priceHint)})` : ''}`}</p>
          <p class="stock">${totalStock(product) ? product.variants.map((v) => `
            <span class="${v.stock ? '' : 'out'}">${swatch(v.tone)}${esc(variantName(v))}: ${v.stock || 'agotado'}</span>`).join('') : '<span class="out">Agotado, no se muestra en la tienda</span>'}</p>
        </div>
        <div class="actions"><button type="button" data-edit>Editar</button><button type="button" data-delete>Eliminar</button></div>
      </li>`).join('') || `<li>${state.products.length ? 'Ningún producto coincide con la búsqueda.' : 'Aún no hay productos. Agrega el primero.'}</li>`;
  }

  async function load() {
    await run(async () => {
      $('#inventoryError').textContent = '';
      await loadProducts();
      render();
    }, (message) => { $('#inventoryError').textContent = message; });
  }

  $('#inventorySearch').addEventListener('input', render);
  $('#newProduct').addEventListener('click', () => openForm(null));

  list.addEventListener('click', async (event) => {
    const product = state.products.find((item) => item.id === event.target.closest('li')?.dataset.id);
    if (!product) return;
    if (event.target.closest('[data-edit]')) openForm(product);
    if (event.target.closest('[data-delete]')
      && await confirm(`¿Eliminar ${product.name}?`, 'Se borran sus fotos y su inventario. Las ventas ya registradas se conservan.', 'Eliminar')) {
      await run(async () => {
        await api(`products?id=${encodeURIComponent(product.id)}`, { method: 'DELETE' });
        toast('Producto eliminado.');
        await load();
      }, toast);
    }
  });

  // ---------- Photos ----------
  function renderPhotos() {
    $('#photos').innerHTML = photos.map((photo, i) => `
      <div class="photo"><img src="${esc(photo.preview || photo.thumb)}" alt="Foto ${i + 1}">
        <div><button type="button" data-move="-1" data-i="${i}" aria-label="Mover la foto ${i + 1} antes" ${i ? '' : 'disabled'}>‹</button>
          <button type="button" data-remove data-i="${i}" aria-label="Quitar la foto ${i + 1}">×</button>
          <button type="button" data-move="1" data-i="${i}" aria-label="Mover la foto ${i + 1} después" ${i < photos.length - 1 ? '' : 'disabled'}>›</button></div>
      </div>`).join('') + (photos.length < 8 ? `
      <label class="add-photo">Agregar fotos<input class="sr-only" type="file" accept="image/*" multiple></label>` : '');
  }

  const releasePreview = (photo) => photo.preview && URL.revokeObjectURL(photo.preview);

  $('#photos').addEventListener('change', (event) => {
    const files = [...event.target.files].slice(0, 8 - photos.length);
    photos.push(...files.map((file) => ({ file, preview: URL.createObjectURL(file) })));
    renderPhotos();
  });

  $('#photos').addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const i = Number(button.dataset.i);
    if (button.dataset.move) {
      const j = i + Number(button.dataset.move);
      [photos[i], photos[j]] = [photos[j], photos[i]];
    } else {
      releasePreview(photos.splice(i, 1)[0]);
    }
    renderPhotos();
  });

  // ---------- Variants ----------
  function addVariantRow(variant = { tone: tones[0].key, size: '', stock: 1 }) {
    const options = tones.some((tone) => tone.key === variant.tone) ? tones : [...tones, toneOf(variant.tone)];
    const row = document.createElement('div');
    row.className = 'variant';
    if (variant.id) Object.assign(row.dataset, { id: variant.id, stock: variant.stock });
    row.innerHTML = `${swatch(variant.tone)}
      <select aria-label="Tono">${options.map(({ key, name }) => `<option value="${esc(key)}" ${key === variant.tone ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select>
      <input class="size" aria-label="Talla" placeholder="Talla" maxlength="40" value="${esc(variant.size === 'Única' ? '' : variant.size)}">
      <input class="stock" aria-label="Cantidad" type="number" min="0" step="1" inputmode="numeric" value="${esc(variant.stock)}">
      <button class="close" type="button" aria-label="Quitar este tono">×</button>`;
    $('#variants').append(row);
    return row;
  }

  $('#addVariant').addEventListener('click', () => {
    const used = $$('#variants select').map((select) => select.value);
    const next = tones.find((tone) => !used.includes(tone.key)) || tones[0];
    $('select', addVariantRow({ tone: next.key, size: '', stock: 1 })).focus();
  });
  $('#variants').addEventListener('change', (event) => {
    if (event.target.matches('select')) {
      $('.swatch', event.target.closest('.variant')).style.background = toneOf(event.target.value).swatch;
    }
  });
  $('#variants').addEventListener('click', (event) => {
    if (event.target.closest('.close')) event.target.closest('.variant').remove();
  });

  // Existing variants send how much the stock changed, not the new number, so
  // a sale registered meanwhile still counts.
  const readVariants = () => $$('#variants .variant').map((row) => {
    const raw = $('.stock', row).value;
    const stock = raw === '' ? NaN : Number(raw);
    if (!Number.isInteger(stock) || stock < 0) throw new Error('Escribe la cantidad de cada tono. Puede ser 0.');
    const variant = { tone: $('select', row).value, size: $('.size', row).value.trim() };
    return row.dataset.id
      ? { ...variant, id: row.dataset.id, stockDelta: stock - Number(row.dataset.stock) }
      : { ...variant, stock };
  });

  // ---------- Form ----------
  $('#category').innerHTML = `<option value="">Elegir</option>${categories.map(({ key, name }) => `<option value="${key}">${name}</option>`).join('')}`;

  const digits = (value) => value.replace(/\D/g, '');
  $('#price').addEventListener('input', (event) => {
    const value = digits(event.target.value);
    event.target.value = value && Number(value).toLocaleString('es-CO');
  });

  function openForm(product) {
    editing = product;
    photos = product ? [...product.images] : [];
    $('#formTitle').textContent = product ? 'Editar producto' : 'Agregar producto';
    $('#saveProduct').textContent = product ? 'Guardar cambios' : 'Guardar producto';
    $('#formError').textContent = '';
    $('#name').value = product?.name || '';
    $('#category').value = product?.category || '';
    $('#price').value = product?.price ? product.price.toLocaleString('es-CO') : '';
    $('#price').placeholder = product?.priceHint || '45.000';
    $('#description').value = product?.description || '';
    $('#style').value = product?.style || '';
    $('#variants').innerHTML = '';
    (product?.variants || [undefined]).forEach((variant) => addVariantRow(variant));
    renderPhotos();
    dialog.showModal();
    $('.sheet-body', dialog).scrollTop = 0;
  }
  dialog.addEventListener('close', () => photos.forEach(releasePreview));

  $('#productForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = $('#saveProduct');
    const label = button.textContent;
    $('#formError').textContent = '';
    button.disabled = true;

    await run(async () => {
      const body = {
        name: $('#name').value.trim(),
        category: $('#category').value,
        price: Number(digits($('#price').value)),
        description: $('#description').value,
        style: $('#style').value.trim(),
        variants: readVariants()
      };
      // Checked before uploading, so a mistake doesn't leave photos behind
      if (!photos.length) throw new Error('Agrega al menos una foto.');
      if (!body.name) throw new Error('Escribe el nombre del producto.');
      if (!body.category) throw new Error('Elige una categoría.');
      if (!body.price) throw new Error('Escribe el precio.');
      if (!body.variants.length) throw new Error('Agrega al menos un tono con su cantidad.');
      const labels = body.variants.map((v) => `${v.tone}|${v.size.toLowerCase() || 'única'}`);
      if (new Set(labels).size < labels.length) throw new Error('Hay dos filas con el mismo tono y talla.');

      // The store works without this text, so a failure doesn't block saving
      if (!body.style && photos[0].file) {
        button.textContent = 'Describiendo la foto…';
        try {
          const image = await photoForAI(photos[0].file);
          body.style = (await api('describe', { method: 'POST', body: { image } })).style;
          $('#style').value = body.style;
        } catch (error) {
          if (error.status === 401) throw error;
          console.warn('No style text:', error.message);
        }
      }

      for (const [i, photo] of photos.entries()) {
        if (!photo.file) continue;
        button.textContent = `Subiendo foto ${i + 1} de ${photos.length}…`;
        photos[i] = await uploadPhoto(photo.file);
        releasePreview(photo);
      }
      button.textContent = 'Guardando…';
      body.images = photos;
      if (editing) body.id = editing.id;
      await api('products', { method: editing ? 'PUT' : 'POST', body });
      dialog.close();
      toast(editing ? 'Cambios guardados.' : 'Producto guardado.');
      await load();
    }, (message) => {
      $('#formError').textContent = message;
      renderPhotos(); // Photos that did upload are kept for the next try
    });
    button.textContent = label;
    button.disabled = false;
  });

  return { load };
}
