// Everything the owner may want to change lives here.
export const store = {
  name: 'Eutonía',
  whatsapp: '573044269717', // Country code + number, digits only: 573001234567
  instagram: 'eutonia_' // Username, without @
};

export const categories = [
  { key: 'collares', name: 'Collares' },
  { key: 'chokers', name: 'Chokers' },
  { key: 'aretes', name: 'Aretes' },
  { key: 'pulseras', name: 'Pulseras' },
  { key: 'anillos', name: 'Anillos' },
  { key: 'body-chains', name: 'Body chains' },
  { key: 'bolsos', name: 'Mini bags' },
  { key: 'otros', name: 'Otros' }
];

// `key` is stored with each product: add tones freely, but don't rename keys.
export const tones = [
  { key: 'dorado', name: 'Dorado', swatch: 'linear-gradient(135deg, #f6dc8c, #b98418)' },
  { key: 'plateado', name: 'Plateado', swatch: 'linear-gradient(135deg, #f4f6f9, #8d96a3)' },
  { key: 'perla', name: 'Perla', swatch: 'radial-gradient(circle at 35% 30%, #ffffff, #ddd2cf)' },
  { key: 'negro', name: 'Negro', swatch: '#1c1a1e' },
  { key: 'blanco', name: 'Blanco', swatch: '#ffffff' },
  { key: 'rojo', name: 'Rojo', swatch: '#c01f2e' },
  { key: 'vinotinto', name: 'Vinotinto', swatch: '#6d1a3f' },
  { key: 'azul', name: 'Azul', swatch: '#2c5aa8' },
  { key: 'verde', name: 'Verde', swatch: '#2c7a55' },
  { key: 'naranja', name: 'Naranja', swatch: '#e6762b' },
  { key: 'beige', name: 'Beige', swatch: '#d9cdb8' }
];
