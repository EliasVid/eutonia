import { store } from './config.js';
import { money, variantName, whatsappUrl } from './ui.js';

const KEY = 'eutonia_bolsa';

// Only ids and quantities are stored. Names, prices and stock always come from
// the catalog, so an old bag can't show an outdated price.
function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

const write = (lines) => localStorage.setItem(KEY, JSON.stringify(lines));

export function bagLines(products) {
  return read().flatMap(({ productId, variantId, quantity, fromOutfit }) => {
    const product = products.find((item) => item.id === productId);
    const variant = product?.variants.find((item) => item.id === variantId);
    if (!variant?.stock) return [];
    return [{ product, variant, quantity: Math.min(quantity, variant.stock), fromOutfit }];
  });
}

export function setQuantity(productId, variantId, quantity, fromOutfit) {
  const lines = read();
  const line = lines.find((item) => item.productId === productId && item.variantId === variantId);
  if (line) Object.assign(line, { quantity }, fromOutfit && { fromOutfit });
  else lines.push({ productId, variantId, quantity, fromOutfit });
  write(lines.filter((item) => item.quantity > 0));
}

export const bagTotal = (lines) => lines.reduce((sum, line) => sum + line.product.price * line.quantity, 0);

export function orderUrl(lines) {
  const items = lines.map(({ product, variant, quantity }, index) => [
    `*${index + 1}. ${product.name}* (#${product.id})`,
    `Tono: ${variantName(variant)}`,
    `Cantidad: ${quantity}`,
    `Subtotal: ${money(product.price * quantity)}`
  ].join('\n'));
  return whatsappUrl([
    `Hola ${store.name}, quiero hacer este pedido:`,
    ...items,
    `*Total: ${money(bagTotal(lines))}*`,
    ...(lines.some((line) => line.fromOutfit)
      ? ['Encontré accesorios con la foto de mi outfit. Si quieres, te la envío por aquí.'] : []),
    'Mis datos de envío:\nNombre: \nTeléfono: \nDirección: \nPunto de referencia: ',
    '¿Me confirmas disponibilidad, forma de pago y envío?'
  ].join('\n\n'));
}
