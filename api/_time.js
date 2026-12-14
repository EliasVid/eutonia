// The store is in Colombia, which is UTC-5 all year. Vercel runs in UTC, so
// every "day" has to be computed explicitly.
const OFFSET = '-05:00';

// YYYY-MM-DD of an instant, in the store's time zone
export function storeDate(instant = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(instant);
}

// Milliseconds at which a store day starts
export function dayStart(date) {
  return Date.parse(`${date}T00:00:00${OFFSET}`);
}

export function addDays(date, days) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function monthRange(date) {
  const [year, month] = date.split('-').map(Number);
  return {
    start: `${date.slice(0, 7)}-01`,
    end: new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10)
  };
}

export function isValidDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date);
}
