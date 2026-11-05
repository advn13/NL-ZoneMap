export const OFFICE_URL = 'https://dovida.nl/wp-json/dovida/v1/local-offices/local-offices';
export const isPC4 = value => /^[1-9]\d{3}$/.test(String(value));
export const normalize = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
export function nearestOffice(point, locations, offices) {
  if (!point || !offices) return null;
  const radians = degrees => degrees * Math.PI / 180;
  let nearest = null;
  for (const record of locations.values()) {
    if (!offices.has(record.officeId)) continue;
    for (const location of record.locations) {
      const a = Math.sin(radians(location.lat - point.lat) / 2) ** 2 + Math.cos(radians(point.lat)) * Math.cos(radians(location.lat)) * Math.sin(radians(location.lng - point.lng) / 2) ** 2;
      const distance = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
      if (!nearest || distance < nearest.distance) nearest = { officeId: record.officeId, location, distance };
    }
  }
  return nearest;
}
export function postcodeFromQuery(value) {
  const compact = value.replace(/\s/g, '').toUpperCase();
  return /^[1-9]\d{3}(?:[A-Z]{2})?$/.test(compact) ? compact.slice(0, 4) : null;
}
export function safeLink(value) {
  try { const url = new URL(value); return url.protocol === 'https:' && url.hostname === 'dovida.nl' && !url.username && !url.password ? url.href : null; }
  catch { return null; }
}
export function safeVacancyLink(value) {
  try { const url = new URL(value); return url.protocol === 'https:' && ['dovida.nl', 'eu-1.fountain.com', 'dovida.easycruit.com'].includes(url.hostname) && !url.username && !url.password ? url.href : null; }
  catch { return null; }
}
export function indexOffices(raw) {
  if (!Array.isArray(raw) || !raw.length) throw new Error('Geen vestigingsgegevens ontvangen.');
  const offices = new Map(), postcodes = new Map();
  for (const source of raw) {
    if (!source || !source.id || typeof source.title !== 'string' || !Array.isArray(source.zipcodes)) throw new Error('Onverwachte vestigingsgegevens.');
    const id = String(source.id);
    if (offices.has(id)) throw new Error('Dubbele vestiging.');
    const office = { id, title: source.title, link: safeLink(source.link), contact: safeLink(source.contact),
      phone: typeof source.phone === 'string' ? source.phone : '', mail: typeof source.mail === 'string' ? source.mail : '', codes: new Set(), aliases: [] };
    for (const record of source.zipcodes) {
      if (!record || typeof record.zipcode !== 'string') throw new Error('Onverwachte postcodegegevens.');
      if (record.deleted_at) continue;
      const code = record.zipcode.trim();
      if (!isPC4(code)) { office.aliases.push(code); continue; }
      if (String(record.location_id) !== id) throw new Error(`Onjuiste vestigingskoppeling voor ${code}.`);
      let postcode = postcodes.get(code);
      if (postcode && postcode.officeId !== id) throw new Error(`Meerdere vestigingen voor ${code}.`);
      if (!postcode) { postcode = { code, officeId: id, cities: new Set(), regions: new Set() }; postcodes.set(code, postcode); }
      if (record.city) postcode.cities.add(String(record.city));
      if (record.region) postcode.regions.add(String(record.region));
      office.codes.add(code);
    }
    office.searchText = normalize([office.title, ...office.aliases].join(' '));
    offices.set(id, office);
  }
  if (!postcodes.size) throw new Error('Geen geldige postcodes ontvangen.');
  return { offices, postcodes };
}
