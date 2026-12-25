/* AI-WRITTEN (Claude): this whole file.

   Finds an exact address using Photon, a free search made from OpenStreetMap.
   Photon asks apps to search only now and then, so call this when someone taps
   Search, never on every letter they type. If the app gets busy, run our own
   copy of Photon and change this one link: https://github.com/komoot/photon */

const SERVER = 'https://photon.komoot.io/api/';
const AREA = '120.85,14.2,121.28,14.95'; // the part of the map our routes cover
const MIDDLE = { lat: 14.6, lon: 121.03 };

// Takes out the parts a map doesn't know, like the unit number and postcode
export function tidyAddress(text) {
  return text
    .replace(/\b(metro manila|ncr|philippines)\b/gi, ' ')
    .replace(/\b\d+(st|nd|rd|th)\s+(floor|flr)\b|\b\d+\s*\/\s*f\b/gi, ' ')
    .replace(/\b(unit|room|rm|block|blk|lot|floor|flr)\b\.?\s*#?\s*\w+/gi, ' ')
    .replace(/\b(brgy|bgy)\b\.?/gi, 'Barangay')
    .replace(/\bq\.?\s?c\b\.?/gi, 'Quezon City')
    .replace(/\bbgc\b/gi, 'Bonifacio Global City')
    .replace(/[\s,]+\d{4}[\s,]*$/, ' ')
    .replace(/#/g, ' ')
    .replace(/\s*,[\s,]*/g, ', ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,]+|[\s,]+$/g, '');
}

async function ask(text, layer) {
  const query = new URLSearchParams({ q: text, limit: 10, lang: 'en', bbox: AREA, ...MIDDLE });
  if (layer) query.set('layer', layer);
  const answer = await fetch(`${SERVER}?${query}`, { signal: AbortSignal.timeout(12000) });
  if (!answer.ok) throw new Error(`Address search answered ${answer.status}`);
  return (await answer.json()).features;
}

const same = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();

// Gives { number, exact, found: [{ name, detail, spot, rough }] }.
// "rough" means we know the street or area, but not the exact spot on it.
export async function findAddress(text) {
  const address = tidyAddress(text);
  const [, number = '', rest = address] = /^(\d+(?:-?[a-z])?(?:-\d+)?)[\s,]+(.+)$/i.exec(address) || [];
  const isExact = ({ properties }) => number !== '' && same(properties.housenumber, number);

  let list = address ? await ask(address) : [];
  const exact = list.some(isExact);
  // Most house numbers aren't on the map yet, so look for the street instead
  if (number && !exact) list = [...(await ask(rest, 'street')), ...list];
  list.sort((a, b) => isExact(b) - isExact(a));

  const seen = new Set();
  const found = [];
  for (const { properties: place, geometry } of list) {
    const house = place.type === 'house';
    const road = [place.housenumber, place.street].filter(Boolean).join(' ');
    let name = place.name || road;
    if (isExact({ properties: place }) && place.street) name = road;
    else if (place.type === 'street' && number) name = `${number} ${place.name}`;
    const detail = [...new Set([house && name !== road && road, place.locality, place.district, place.city].filter((part) => part && part !== name))].join(', ');
    if (!name || seen.has(name + detail)) continue;
    seen.add(name + detail);
    const [lon, lat] = geometry.coordinates;
    found.push({ name: name, detail: detail, spot: [lat, lon], rough: !house });
  }
  return { number: number, exact: exact, found: found.slice(0, 8) };
}
