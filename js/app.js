/* AI-WRITTEN (Claude): this whole file.
   The screens, the buttons, and what happens when they are tapped. */

import { findAddress } from './address.js';
import { icon, jeepFront } from './art.js';
import { KIND_COLOR, TransitMap } from './map.js';
import { metres, Planner } from './planner.js';
import { Store } from './store.js';

const VOTES_NEEDED = 5;
const KIND = { j: 'Jeepney', b: 'Bus', t: 'Train', c: 'Tricycle' };
const REASONS = {
  closed: 'It no longer runs',
  moved: 'It takes different roads now',
  longer: 'It goes further than this',
  shorter: 'It stops before this',
  other: 'Something else',
};

let data; // { stops, routes, places } from data/routes.json
let stops = [];
let routes = [];
let places = []; // everything you can search for
let planner;
let transit;
let votes = {};
let view = { name: 'home' };
let from = null; // { name, spot: [lat, lon] }
let to = null;
let trips = [];
let draft = newDraft();

function newDraft() {
  return { kind: 'j', points: [], from: '', to: '', via: '', note: '', bothWays: true };
}

/* ---------- Small helpers ---------- */
const $ = (selector) => document.querySelector(selector);

// Makes an element. Text always goes in as plain text, never as HTML, so
// nobody can break the page by typing code into a route name.
function el(tag, props, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (key === 'onclick') node.addEventListener('click', value);
    else if (value === true) node.setAttribute(key, '');
    else if (value !== false && value != null) node.setAttribute(key, value);
  }
  node.append(...children.flat().filter((child) => child != null && child !== false));
  return node;
}
const button = (label, onclick, props = {}) => el('button', { type: 'button', onclick: onclick, ...props }, label);
const plain = (text) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const about = (minutes) => (minutes < 60 ? `${Math.max(1, Math.round(minutes))} min` : `${Math.floor(minutes / 60)} hr ${Math.round(minutes % 60)} min`);
const far = (m) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`);
const pathOf = (route) => route.stops.map((i) => stops[i]);

let toastTimer;
function toast(message) {
  $('#toast').textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($('#toast').textContent = ''), 4500);
}

let sound;
function honk() {
  try {
    sound = sound || new AudioContext();
    for (const [start, length] of [[0, 0.12], [0.18, 0.3]]) {
      for (const pitch of [392, 494]) {
        const tone = sound.createOscillator();
        const volume = sound.createGain();
        tone.type = 'sawtooth';
        tone.frequency.value = pitch;
        volume.gain.setValueAtTime(0.05, sound.currentTime + start);
        volume.gain.exponentialRampToValueAtTime(0.001, sound.currentTime + start + length);
        tone.connect(volume).connect(sound.destination);
        tone.start(sound.currentTime + start);
        tone.stop(sound.currentTime + start + length);
      }
    }
  } catch {
    /* no sound here, no problem */
  }
}

/* ---------- Loading the routes ---------- */
// City buses along EDSA were replaced by the EDSA Carousel in 2020
function ranOnEdsa(route) {
  return route.kind === 'b' && route.stops.filter((i) => stops[i][2].startsWith('EDSA')).length >= 6;
}

function nearestName(spot) {
  let best = 250; // metres
  let name = '';
  for (const stop of data.stops) {
    const away = metres(spot, stop);
    if (away < best) [best, name] = [away, stop[2]];
  }
  return name;
}

async function loadRoutes() {
  stops = data.stops.slice();
  routes = data.routes.map(([id, kind, a, b, via, list]) => ({ id: id, kind: kind, from: a, to: b, via: via, stops: list, old: true }));
  for (const route of routes) route.outdated = ranOnEdsa(route);
  for (const added of await Store.addedRoutes()) {
    // Someone can get on anywhere along a drawn line, so add a stop every 200 metres
    const list = [];
    added.path.forEach((point, i) => {
      const before = added.path[i - 1];
      const parts = before ? Math.max(1, Math.ceil(metres(before, point) / 200)) : 1;
      for (let p = 1; p <= parts; p++) {
        const spot = before ? [0, 1].map((k) => before[k] + ((point[k] - before[k]) * p) / parts) : point;
        const last = i === added.path.length - 1 && p === parts;
        list.push(stops.push([...spot, i === 0 ? added.from : last ? added.to : nearestName(spot) || `Along the way to ${added.to}`]) - 1);
      }
    });
    routes.push({ ...added, stops: list, mine: true });
    if (added.bothWays) routes.push({ ...added, id: added.id + '-back', from: added.to, to: added.from, stops: list.slice().reverse(), mine: true, twin: added.id });
  }
  planner = new Planner(stops, routes);
  votes = await Store.votes();

  // The list of places to search: well-known terminals first, then every stop
  const seen = new Map();
  const addPlace = (name, lat, lon, weight) => {
    const key = plain(name);
    if (!key || key === 'unnamed stop') return;
    const same = seen.get(key);
    if (same && same.some((place) => metres(place.spot, [lat, lon]) < 1500)) return;
    const place = { name: name, spot: [lat, lon], weight: weight, key: key };
    if (same) same.push(place);
    else seen.set(key, [place]);
  };
  data.places.forEach(([name, lat, lon, weight]) => addPlace(name, lat, lon, weight + 10));
  for (const route of routes.filter((item) => item.mine)) {
    const ends = pathOf(route);
    addPlace(route.from, ends[0][0], ends[0][1], 9);
  }
  data.stops.forEach(([lat, lon, name], i) => addPlace(name, lat, lon, Math.min(8, planner.passing[i].length / 20)));
  places = [...seen.values()].flat().sort((a, b) => b.weight - a.weight);
}

// The best known name for a spot on the map
function nameSpot(spot) {
  // data.places starts with the best-known names, so the first match is the best one
  const known = data.places.find(([, lat, lon]) => metres(spot, [lat, lon]) < 250);
  if (known) return known[0];
  const [near] = planner.near(spot, 600);
  return near ? 'Near ' + stops[near[0]][2] : 'Spot on the map';
}

function findPlaces(text) {
  const words = plain(text).split(' ').filter(Boolean);
  if (!words.length) return places.slice(0, 12);
  const score = (place) => {
    const parts = place.key.split(' ');
    if (!words.every((word) => parts.some((part) => part.startsWith(word)))) return 0;
    return 1 + place.weight / 20 + (place.key.startsWith(words.join(' ')) ? 3 : 0) + (place.key === words.join(' ') ? 5 : 0);
  };
  return places.map((place) => [score(place), place]).filter(([s]) => s).sort((a, b) => b[0] - a[0]).slice(0, 12).map(([, place]) => place);
}

// Does this route pass within some distance (in metres) of a spot?
function passes(route, spot, reach) {
  const narrow = Math.cos((spot[0] * Math.PI) / 180) * 111320;
  const flat = (i) => [(stops[i][1] - spot[1]) * narrow, (stops[i][0] - spot[0]) * 110600];
  let a = flat(route.stops[0]);
  for (let i = 1; i < route.stops.length; i++) {
    const b = flat(route.stops[i]);
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const along = Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / (dx * dx + dy * dy || 1)));
    if (Math.hypot(a[0] + dx * along, a[1] + dy * along) <= reach) return true;
    a = b;
  }
  return false;
}

/* ---------- Pieces used on many screens ---------- */
const boardOf = (route, extra) =>
  el('span', { class: `sign ${route.kind}` }, el('small', {}, route.kind === 't' ? route.via : KIND[route.kind]), el('b', {}, route.to), extra && el('small', {}, extra));

// How sure are we? Only real votes count here.
function trust(route) {
  const vote = votes[route.twin || route.id];
  const total = vote ? vote.up + vote.down : 0;
  if (total >= VOTES_NEEDED) return `${Math.round((vote.up / total) * 100)}% of ${total} riders say this still runs`;
  if (route.outdated) return 'Replaced by the EDSA Carousel in 2020';
  if (route.mine) return 'Added by you';
  return 'From 2015, not confirmed yet';
}

function routeRow(route) {
  return button([boardOf(route), el('span', { class: 'row-text' }, el('strong', {}, `From ${route.from}`), route.via && route.kind !== 't' && el('span', {}, `via ${route.via}`), el('small', {}, trust(route)))], () => show('route', { id: route.id, back: view }), { class: 'row' });
}

const top = (title, back) =>
  el('header', { class: 'top' }, button(icon('back'), back || (() => show('home')), { class: 'round', 'aria-label': 'Back' }), el('h2', {}, title));

/* ---------- Screens ---------- */
const SCREENS = {
  search({ which }) {
    const input = el('input', { id: 'place', type: 'search', placeholder: 'Place, landmark or address', autocomplete: 'off', enterkeyhint: 'go', 'aria-label': which === 'to' ? 'Where are you going?' : 'Where are you now?' });
    const list = el('div', { class: 'results' });
    const pick = (place) => {
      // We only know the street or area, so let them point at the exact spot
      if (place.rough) return show('pick', { which: which, near: place });
      choose(which, place);
    };
    const row = (place) => button([icon('pin'), el('span', {}, place.name, place.detail && el('small', {}, place.detail))], () => pick(place), { class: 'place' });
    const update = () => {
      const typed = input.value.trim();
      const found = findPlaces(typed);
      list.replaceChildren(
        ...(found.length ? [] : [el('p', {}, 'No stop or landmark by that name. Search for it as an address instead.')]),
        ...(typed.length > 3 ? [button([icon('search'), 'Search this address'], searchAddress, { class: found.length ? 'wide' : 'yellow wide' })] : []),
        ...found.map(row)
      );
    };
    const searchAddress = async () => {
      const typed = input.value.trim();
      const stillHere = () => input.isConnected && input.value.trim() === typed;
      input.blur(); // puts the phone's keyboard away, so the results show
      list.replaceChildren(el('p', { role: 'status' }, 'Looking up that address\u2026'));
      try {
        const { number, exact, found } = await findAddress(typed);
        if (!stillHere()) return;
        list.replaceChildren(
          el(
            'p',
            { role: 'status' },
            !found.length
              ? 'We couldn\u2019t find that address around Metro Manila. Check the spelling, try just the street and city, or pick it on the map.'
              : number && !exact
                ? `Number ${number} isn\u2019t on the map yet. Choose the right street, then point to the spot.`
                : 'Choose the right one.'
          ),
          ...found.map(row)
        );
      } catch {
        if (!stillHere()) return;
        list.replaceChildren(
          el('p', { role: 'status' }, 'Address search isn\u2019t answering. It needs internet. Try again, or pick the spot on the map.'),
          button('Try again', searchAddress, { class: 'yellow wide' })
        );
      }
    };
    input.addEventListener('input', update);
    input.addEventListener('keydown', (event) => {
      const [first] = findPlaces(input.value);
      if (event.key !== 'Enter') return;
      if (input.value.trim() && first) pick(first);
      else if (input.value.trim().length > 3) searchAddress();
    });
    update();
    return [
      top(which === 'to' ? 'Going to' : 'Coming from'),
      input,
      el('div', { class: 'buttons' }, button([icon('here'), 'I\u2019m here'], () => locate(pick)), button([icon('pin'), 'Pick on map'], () => show('pick', { which: which }))),
      el('p', { class: 'hint' }, 'For now, trips cover Metro Manila and nearby towns.'),
      list,
    ];
  },

  pick({ which, near }) {
    const back = () => show('search', { which: which });
    if (near) {
      return [
        top(near.name, back),
        el('p', {}, 'We found the street or area, but not the exact spot. Tap the right spot on the map, or use the pin if it\u2019s close enough.'),
        button('Use the pin', () => choose(which, near), { class: 'yellow wide' }),
      ];
    }
    return [top(which === 'to' ? 'Tap where you\u2019re going' : 'Tap where you are', back), el('p', {}, 'Drag the map to move around. Tap once to choose the spot.')];
  },

  trips() {
    const cards = trips.map((trip, i) => {
      const strip = trip.legs.map((leg) =>
        leg.kind === 'walk' ? leg.metres > 60 && el('span', { class: 'walk' }, icon('walk'), `${Math.round(leg.minutes) || 1}`) : boardOf(routes[leg.route])
      );
      return button(
        [el('span', { class: 'time' }, `About ${about(trip.minutes)}`), el('span', { class: 'rides' }, trip.rides === 1 ? '1 ride' : `${trip.rides} rides`), el('span', { class: 'strip' }, strip)],
        () => show('trip', { index: i }),
        { class: 'card' }
      );
    });
    return [
      tripTop(),
      ...(cards.length
        ? [...cards, el('p', { class: 'hint' }, 'Routes are from 2015 and times are rough, without traffic. Ask the driver before you ride.')]
        : [
            el('h3', {}, 'No trip found'),
            el('p', {}, 'We only know routes in and around Metro Manila so far, up to three rides. If you know how to get there, please add it.'),
            button('Add a route', startDrawing, { class: 'yellow' }),
          ]),
    ];
  },

  trip({ index }) {
    const trip = trips[index];
    const steps = trip.legs.map((leg, i) => {
      if (leg.kind === 'walk') {
        if (leg.metres <= 60) return null;
        const next = trip.legs[i + 1];
        const target = next ? stops[next.stops[0]][2] : to.name;
        return el('li', { class: 'walking' }, icon('walk'), el('p', {}, el('strong', {}, `Walk ${far(leg.metres)}`), ` to ${target}`));
      }
      const route = routes[leg.route];
      const others = [...new Map(leg.others.map((r) => [routes[r].to, routes[r]])).values()].filter((item) => item.to !== route.to).slice(0, 6);
      return el(
        'li',
        { class: 'riding' },
        el('p', {}, el('strong', {}, route.kind === 't' ? 'Take the train' : `Look for this sign on the ${KIND[route.kind].toLowerCase()}`)),
        button(boardOf(route, route.kind === 't' ? `from ${route.from}` : route.via && `via ${route.via}`), () => show('route', { id: route.id, back: view }), { class: 'sign-button', 'aria-label': `${KIND[route.kind]} to ${route.to}, see the whole route` }),
        el('p', {}, `Get on at ${stops[leg.stops[0]][2]}. Ride about ${about(leg.minutes)}, ${leg.stops.length - 1} stops.`),
        el('p', {}, route.kind === 't' ? 'Get off at ' : 'Say \u201cPara po!\u201d at ', el('strong', {}, stops[leg.stops[leg.stops.length - 1]][2]), '.'),
        others.length > 0 && el('p', { class: 'also' }, 'These signs work too: ', others.map((item) => item.to).join(', ')),
        route.outdated && el('p', { class: 'warn' }, 'City buses on EDSA were replaced by the EDSA Carousel in 2020. Look for a Carousel station instead.')
      );
    });
    return [
      tripTop(() => show('trips')),
      el('div', { class: 'summary' }, el('strong', { class: 'time' }, `About ${about(trip.minutes)}`), button([icon('play'), 'Ride along'], () => rideAlong(trip), { class: 'yellow' })),
      el('ol', { class: 'steps' }, steps),
      el('div', { class: 'buttons' }, shareButton()),
      el('p', { class: 'hint' }, 'Routes are from 2015 and times are rough, without traffic. Ask the driver before you ride.'),
    ];
  },

  here({ spot, reach }) {
    const seen = new Set();
    const found = routes.filter((route) => {
      const key = route.kind + route.from + '|' + route.to + '|' + route.via;
      if (seen.has(key) || !passes(route, spot, reach)) return false;
      seen.add(key);
      return true;
    });
    found.sort((a, b) => Number(Boolean(a.outdated)) - Number(Boolean(b.outdated)) || Number(Boolean(b.mine)) - Number(Boolean(a.mine)) || a.to.localeCompare(b.to));
    const list = el('div', { class: 'results' });
    const more = button('Show more', () => fill(list.childElementCount + 40));
    const fill = (count) => {
      list.replaceChildren(...found.slice(0, count).map(routeRow));
      more.hidden = count >= found.length;
    };
    fill(20);
    const place = { name: nameSpot(spot), spot: spot };
    return [
      top(place.name),
      el('div', { class: 'buttons' }, button('Go here', () => { to = place; nextStep(); }, { class: 'yellow' }), button('Start here', () => { from = place; nextStep(); })),
      el('h3', {}, found.length === 0 ? 'No routes here yet' : found.length === 1 ? '1 route passes here' : `${found.length} routes pass here`),
      found.length === 0 && el('p', {}, 'Know one? Add it, and the next person won\u2019t have to guess.'),
      list,
      more,
    ];
  },

  route({ id, back }) {
    const route = routes.find((item) => item.id === id);
    if (!route) return [top('Route not found')];
    const key = route.twin || route.id;
    const vote = votes[key] || { up: 0, down: 0, mine: 0, reports: [] };
    const cast = async (value) => {
      if (vote.mine === value) await Store.vote(key, 0);
      else if (value === -1) return askWhatChanged(key);
      else await Store.vote(key, 1);
      votes = await Store.votes();
      render();
      toast(vote.mine === value ? 'Taken back.' : 'Salamat! Saved on this device.');
    };
    return [
      top(`${route.from} to ${route.to}`, () => (back ? show(back.name, back) : show('home'))),
      el('div', { class: 'big-sign' }, boardOf(route, route.via && route.kind !== 't' && `via ${route.via}`)),
      el('p', { class: route.outdated ? 'warn' : 'trust' }, trust(route)),
      route.note && el('p', {}, route.note),
      el('h3', {}, 'Have you seen it lately?'),
      el(
        'div',
        { class: 'buttons' },
        button(`Still runs${vote.up ? ` (${vote.up})` : ''}`, () => cast(1), { class: 'yellow', 'aria-pressed': String(vote.mine === 1) }),
        button(`Gone or changed${vote.down ? ` (${vote.down})` : ''}`, () => cast(-1), { 'aria-pressed': String(vote.mine === -1) })
      ),
      vote.reports.length > 0 && el('ul', {}, vote.reports.map((report) => el('li', {}, report.text || REASONS[report.reason]))),
      route.kind !== 'c' && button([icon('play'), 'Ride the whole route'], () => rideAlong({ legs: [{ kind: 'ride', route: routes.indexOf(route), stops: route.stops }] }), { class: 'wide' }),
      route.mine && deleteButton(key),
      el('h3', {}, 'Where it passes'),
      el('ol', { class: 'stop-list' }, stopNames(route).map((name) => el('li', {}, name))),
    ];
  },

  draw() {
    const count = draft.points.length;
    const tips = ['Tap the map where the ride starts.', 'Now tap along the road, turn by turn, to the last stop.'];
    return [
      top('Draw the route', stopDrawing),
      el('p', {}, tips[count] || `${count} points. Drag one to fix it.`),
      kindButtons(),
      el('div', { class: 'buttons' }, button('Undo', () => { draft.points.pop(); draftChanged(); }, { disabled: count === 0 }), button('Next', () => show('name'), { class: 'yellow', disabled: count < 2 })),
    ];
  },

  name() {
    const field = (key, label, placeholder, max) => {
      const input = el('input', { id: 'field-' + key, placeholder: placeholder, maxlength: max, autocomplete: 'off' });
      input.value = draft[key];
      input.addEventListener('input', () => {
        draft[key] = input.value;
        Store.saveDraft(draft);
      });
      return el('label', {}, label, input);
    };
    const both = el('input', { type: 'checkbox', id: 'both-ways' });
    both.checked = draft.bothWays;
    both.addEventListener('change', () => {
      draft.bothWays = both.checked;
      Store.saveDraft(draft);
    });
    const error = el('p', { class: 'warn', role: 'alert', hidden: true });
    const form = el(
      'form',
      {},
      field('from', 'Starts at', 'Example: SM Lipa', 40),
      field('to', 'Ends at (the sign on the windshield)', 'Example: Tambo', 40),
      field('via', 'Passes through (optional)', 'Example: P. Torres Street', 60),
      field('note', 'Good to know (optional)', 'Example: last trip is 9 PM', 200),
      el('label', { class: 'check' }, both, 'It comes back the same way'),
      error,
      el('button', { type: 'submit', class: 'yellow' }, 'Put it on the map')
    );
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const missing = ['from', 'to'].find((key) => !draft[key].trim());
      if (missing) {
        error.textContent = missing === 'from' ? 'Type where the ride starts.' : 'Type where the ride ends.';
        error.hidden = false;
        $('#field-' + missing).focus();
        return;
      }
      const id = await Store.addRoute({ kind: draft.kind, from: draft.from.trim(), to: draft.to.trim(), via: draft.via.trim(), note: draft.note.trim(), bothWays: draft.bothWays, path: draft.points });
      draft = newDraft();
      Store.saveDraft(null);
      await loadRoutes();
      show('route', { id: id });
      honk();
      toast('Salamat! Your route is on the map, and trips can use it.');
    });
    return [top('Name the route', () => show('draw')), form];
  },

  about() {
    const mine = routes.filter((route) => route.mine && !route.twin);
    return [
      top('About'),
      el('p', {}, 'Type where you\u2019re going, and Para-Po! tells you which sign to look for on the windshield. It\u2019s free, with no account and no ads.'),
      el('h3', {}, 'Can I trust the routes?'),
      el('p', {}, 'Treat them like directions from someone who moved away in 2015. Most of this comes from the last full list the government published, and some routes have changed since. When you ride one, tap Still runs or Gone or changed.'),
      el('p', {}, 'For now, your votes and the routes you add stay on this device. Sharing them with everyone comes next.'),
      el('p', {}, 'When you tap Search this address, what you typed goes to Photon, a free address search run by komoot. Nothing else you type leaves your device.'),
      el('p', {}, 'The tiny vehicles on the map are decoration, not live tracking.'),
      installHelp(),
      mine.length > 0 && el('h3', {}, 'Routes you added'),
      mine.length > 0 && el('div', { class: 'results' }, mine.map(routeRow)),
      el('h3', {}, 'Credits'),
      el('p', {}, 'Data provided by the Department of Transportation and Communications (2015). Para-Po! is not connected to or endorsed by the government.'),
      el('p', {}, el('a', { href: 'https://github.com/TheresARepoForThat/Para-Po', target: '_blank', rel: 'noopener' }, 'Free and open source: see the code')),
    ];
  },
};

// Android can offer a button. iPhones can't, so explain the two taps instead.
let installer = null;
addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installer = event;
  if (view.name === 'about') render();
});
function installHelp() {
  if (window.top !== window || matchMedia('(display-mode: standalone)').matches || navigator.standalone) return null;
  const phone = /iphone|ipad/i.test(navigator.userAgent);
  if (!phone && !installer) return null;
  return el(
    'section',
    { class: 'install' },
    el('h3', {}, 'Put it on your home screen'),
    el('p', {}, 'It opens like an app, even with no signal.'),
    phone
      ? el('p', {}, 'In Safari, tap Share, then \u201cAdd to Home Screen\u201d.')
      : button('Add to home screen', async () => {
          installer.prompt();
          await installer.userChoice;
          installer = null;
          render();
        }, { class: 'yellow wide' })
  );
}

function tripTop(back) {
  return el(
    'header',
    { class: 'top trip-top' },
    button(icon('back'), back || (() => show('home')), { class: 'round', 'aria-label': 'Back' }),
    el('div', { class: 'ends' }, button(from.name, () => show('search', { which: 'from' }), { 'aria-label': `From ${from.name}, change` }), button(to.name, () => show('search', { which: 'to' }), { 'aria-label': `To ${to.name}, change` })),
    button(icon('swap'), () => { [from, to] = [to, from]; nextStep(); }, { class: 'round', 'aria-label': 'Swap' })
  );
}

// Stop names in order, without the repeats
function stopNames(route) {
  const names = [];
  for (const i of route.stops) {
    const name = stops[i][2].split(' / ')[0];
    if (!names.includes(name)) names.push(name);
  }
  return names;
}

function kindButtons() {
  return el('fieldset', { class: 'kinds' }, el('legend', {}, 'What is it?'), ['j', 'c', 'b'].map((kind) => button(KIND[kind], () => { draft.kind = kind; draftChanged(); }, { 'aria-pressed': String(draft.kind === kind) })));
}

// Asks once more before deleting, by changing its own label
function deleteButton(id) {
  let sure = false;
  const node = button('Delete this route', async () => {
    if (!sure) {
      sure = true;
      node.textContent = 'Tap again to delete it for good';
      return;
    }
    await Store.removeRoute(id);
    await loadRoutes();
    show('home');
    toast('Route deleted.');
  }, { class: 'wide' });
  return node;
}

// A link that opens this exact trip. Hidden where the page has no link of its own.
function shareButton() {
  if (window.top !== window) return null;
  return button([icon('share'), 'Share this trip'], async () => {
    const number = (n) => Math.round(n * 1e5);
    const link = `${location.origin}${location.pathname}#go-${[...from.spot, ...to.spot].map(number).join('-')}`;
    try {
      if (navigator.share) await navigator.share({ title: `${from.name} to ${to.name}`, url: link });
      else {
        await navigator.clipboard.writeText(link);
        toast('Link copied.');
      }
    } catch {
      /* they closed the share menu */
    }
  });
}

/* ---------- Moving between screens ---------- */
function show(name, details = {}) {
  view = { ...details, name: name };
  render();
  drawMap(true);
  if (name === 'home') return;
  $('#panel').scrollTop = 0;
  if (name === 'search') $('#place').focus();
  else $('#panel').focus({ preventScroll: true });
}

function render() {
  const home = view.name === 'home';
  document.body.dataset.view = view.name;
  $('#jeep').hidden = !home;
  $('#panel').hidden = home;
  $('#corner').hidden = view.name === 'draw' || view.name === 'name';
  if (home) {
    const sign = (label, place, empty) => [el('small', {}, label), el('b', { class: place ? '' : 'empty' }, place ? place.name : empty)];
    $('#from-sign').replaceChildren(...sign('From', from, 'Where are you now?'));
    $('#to-sign').replaceChildren(...sign('To', to, 'Where to?'));
  } else $('#panel').replaceChildren(...SCREENS[view.name](view).filter(Boolean));
}

const pin = (kind, label) => el('div', { class: `pin ${kind}` }, label);

function drawMap(move) {
  transit.clearMarkers();
  transit.showCars = !['trip', 'trips', 'route'].includes(view.name);
  transit.hidden = [];
  const drawing = view.name === 'draw' || view.name === 'name';
  transit.showDraft(drawing ? draft.points : [], KIND_COLOR[draft.kind]);
  let shown = [];
  let legs = [];
  if (view.name === 'route') {
    const route = routes.find((item) => item.id === view.id);
    if (route) {
      const path = pathOf(route);
      shown = [{ path: path, color: KIND_COLOR[route.kind] }];
      transit.addMarker(path[0], pin('start', ''));
      transit.addMarker(path[path.length - 1], pin('end', route.to), { anchor: 'bottom' });
      transit.hidden = [route.to];
      if (move) transit.fit(path);
    }
  } else if ((view.name === 'trip' || view.name === 'trips') && trips.length) {
    const trip = trips[view.index || 0];
    legs = trip.legs.map((leg) => (leg.kind === 'walk' ? { path: [leg.from, leg.to], walk: true } : { path: leg.stops.map((i) => stops[i]), color: KIND_COLOR[routes[leg.route].kind] }));
    transit.addMarker(from.spot, pin('start', ''));
    transit.addMarker(to.spot, pin('end', to.name), { anchor: 'bottom' });
    transit.hidden = [from.name, to.name];
    trip.legs.filter((leg) => leg.kind === 'ride').forEach((leg, i) => i && transit.addMarker(stops[leg.stops[0]], pin('start', '')));
    if (move) transit.fit(legs.flatMap((leg) => leg.path));
  } else if (view.name === 'here') {
    transit.addMarker(view.spot, pin('spot', ''));
    if (move) transit.goTo(view.spot);
  } else if (view.name === 'pick' && view.near) {
    transit.addMarker(view.near.spot, pin('end', view.near.name), { anchor: 'bottom' });
    if (move) transit.goTo(view.near.spot, 16);
  } else if (view.name === 'draw') {
    draft.points.forEach((point, i) => {
      const marker = transit.addMarker(point, pin('start', ''), { draggable: true });
      marker.on('dragend', () => {
        const { lat, lng } = marker.getLngLat();
        draft.points[i] = [tidy(lat), tidy(lng)];
        draftChanged();
      });
    });
  }
  transit.showRoutes(shown);
  transit.showTrip(legs);
}

const tidy = (number) => Math.round(number * 1e5) / 1e5; // about 1 metre

/* ---------- Planning ---------- */
function choose(which, place) {
  if (which === 'to') to = place;
  else from = place;
  nextStep();
}

function nextStep() {
  if (!to) return show('search', { which: 'to' });
  if (!from) return show('search', { which: 'from' });
  trips = planner.plan(from.spot, to.spot);
  show('trips');
}

function locate(done) {
  const failed = () => toast('We couldn\u2019t get your location. Type a landmark or pick it on the map.');
  if (!navigator.geolocation) return failed();
  toast('Finding you\u2026');
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      const spot = [coords.latitude, coords.longitude];
      toast('');
      done({ name: nameSpot(spot), spot: spot });
    },
    failed,
    { timeout: 10000, maximumAge: 60000 }
  );
}

/* ---------- Ride along ---------- */
function rideAlong(trip) {
  const rides = trip.legs.filter((leg) => leg.kind === 'ride');
  const sign = $('#ride-sign');
  document.body.classList.add('riding');
  sign.hidden = false;
  $('#ride-buttons').hidden = false;
  $('#ride-faster').textContent = 'Faster';
  honk();
  transit.ride(
    rides.map((leg) => ({ kind: routes[leg.route].kind === 'c' ? 'j' : routes[leg.route].kind, path: leg.stops.map((i) => stops[i]) })),
    (which, at) => {
      const leg = rides[which];
      const left = leg.stops.length - 1 - at;
      const name = stops[leg.stops[at]][2];
      const train = routes[leg.route].kind === 't';
      sign.className = left === 0 ? 'stop-now' : '';
      if (left === 0) {
        honk();
        sign.replaceChildren(el('b', {}, train ? 'Get off here!' : 'Para po!'), el('span', {}, name));
      } else {
        sign.replaceChildren(el('small', {}, `${KIND[routes[leg.route].kind]} to ${routes[leg.route].to}`), el('b', {}, name), el('span', {}, left === 1 ? 'Next stop is yours' : `${left} stops to go`));
      }
    },
    endRide
  );
}

function endRide() {
  transit.stopRide();
  document.body.classList.remove('riding');
  $('#ride-sign').hidden = true;
  $('#ride-buttons').hidden = true;
  drawMap(true);
}

$('#ride-stop').addEventListener('click', endRide);
$('#ride-faster').addEventListener('click', () => {
  transit.riding.pace = transit.riding.pace === 1 ? 3 : 1;
  $('#ride-faster').textContent = transit.riding.pace === 1 ? 'Faster' : 'Slower';
});

/* ---------- Voting ---------- */
let reporting = null;
function askWhatChanged(id) {
  reporting = id;
  $('#gone-form').reset();
  $('#gone-other').hidden = true;
  $('#gone-text').required = false;
  $('#gone-dialog').showModal();
}
$('#gone-reasons').append(...Object.entries(REASONS).map(([value, label]) => el('label', { class: 'check' }, el('input', { type: 'radio', name: 'reason', value: value, required: true }), label)));
$('#gone-reasons').addEventListener('change', (event) => {
  const other = event.target.value === 'other';
  $('#gone-other').hidden = !other;
  $('#gone-text').required = other;
  if (other) $('#gone-text').focus();
});
$('#gone-cancel').addEventListener('click', () => $('#gone-dialog').close());
$('#gone-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const reason = new FormData(event.target).get('reason');
  const text = reason === 'other' ? $('#gone-text').value.trim() : '';
  if (reason === 'other' && !text) return;
  await Store.vote(reporting, -1, reason, text);
  votes = await Store.votes();
  $('#gone-dialog').close();
  render();
  toast('Salamat! Saved on this device.');
});

/* ---------- Drawing a route ---------- */
function startDrawing() {
  draft = Store.loadDraft() || newDraft();
  show('draw');
  if (draft.points.length) {
    transit.fit(draft.points);
    toast('We kept your unfinished route.');
  }
}
function stopDrawing() {
  Store.saveDraft(draft.points.length ? draft : null);
  show('home');
}
function draftChanged() {
  Store.saveDraft(draft);
  render();
  drawMap(false);
}

/* ---------- Tapping the map ---------- */
function onTap(spot) {
  if (transit.riding || !planner) return;
  if (view.name === 'draw') {
    if (spot[0] < 4.2 || spot[0] > 21.5 || spot[1] < 116 || spot[1] > 127.2) return toast('That spot is outside the Philippines.');
    draft.points.push(spot.map(tidy));
    draftChanged();
  } else if (view.name === 'pick') {
    // Keep the address they typed, unless they tapped somewhere else entirely
    const { near } = view;
    choose(view.which, { name: near && metres(near.spot, spot) < 3000 ? near.name : nameSpot(spot), spot: spot });
  } else if (view.name !== 'name') {
    // A fingertip covers about 24 pixels. How far is that on the ground?
    const edge = transit.map.unproject(transit.map.project([spot[1], spot[0]]).add(new maplibregl.Point(24, 0)));
    show('here', { spot: spot, reach: Math.min(500, Math.max(60, metres(spot, [edge.lat, edge.lng]))) });
  }
}

/* ---------- Start ---------- */
$('#jeep-art').innerHTML = jeepFront();
$('#from-sign').addEventListener('click', () => show('search', { which: 'from' }));
$('#to-sign').addEventListener('click', () => show('search', { which: 'to' }));
$('#horn').addEventListener('click', honk);
$('#add-btn').addEventListener('click', startDrawing);
$('#about-btn').addEventListener('click', () => show('about'));
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || $('#gone-dialog').open) return;
  if (transit && transit.riding) endRide();
  else if (view.name !== 'home') show('home');
});

function openLink() {
  const match = /^#go-(\d+)-(\d+)-(\d+)-(\d+)$/.exec(location.hash);
  if (!match) return;
  const [a, b, c, d] = match.slice(1).map((n) => n / 1e5);
  from = { name: nameSpot([a, b]), spot: [a, b] };
  to = { name: nameSpot([c, d]), spot: [c, d] };
  nextStep();
}

async function start() {
  render();
  const [land, list] = await Promise.all(['data/land.json', 'data/routes.json'].map((file) => fetch(file).then((answer) => answer.json())));
  data = list;
  transit = new TransitMap(land, onTap);
  // Leave room for whatever is covering the map
  transit.padding = () => {
    const wide = matchMedia('(min-width: 800px)').matches;
    const panel = $('#panel');
    const cover = panel.hidden ? $('#jeep') : panel;
    const box = cover.getBoundingClientRect();
    return wide ? { top: 80, bottom: 60, left: box.right + 50, right: 60 } : { top: 70, bottom: Math.max(30, transit.height - box.top + 24), left: 40, right: 40 };
  };
  await loadRoutes();
  await transit.ready;
  await document.fonts.load("17px 'Lilita One'").catch(() => {});
  transit.drawNetwork(stops, routes.filter((route) => !route.mine));
  const labels = data.places.slice(0, 170).map(([name, lat, lon, weight]) => ({ name: name, weight: weight, ...maplibregl.MercatorCoordinate.fromLngLat([lon, lat]) }));
  transit.startTraffic(stops, routes, labels);
  $('#plate').textContent = `${data.routes.length.toLocaleString('en')} routes`;
  document.body.classList.add('ready');
  openLink();
  addEventListener('hashchange', openLink);
}

start().catch((error) => {
  console.error(error);
  toast('Something went wrong while loading. Check your signal, then refresh the page.');
});

// Keep a copy on the phone, so it opens even with no signal
if ('serviceWorker' in navigator && window.top === window && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
