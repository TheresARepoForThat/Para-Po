/* AI-WRITTEN (Claude): this whole file.

   Everything on the map: streets, routes, the little jeepneys driving around,
   and the "ride along" camera. Uses MapLibre (free, open source). */

import { carSprites, rideBack } from './art.js';

export const KIND_COLOR = { j: '#d9201f', b: '#1746a8', t: '#5b2a9d', c: '#b35c00' };
const STREETS = 'https://tiles.openfreemap.org/planet'; // free street map, no key needed
const FONT = ['Noto Sans Bold'];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const none = { type: 'FeatureCollection', features: [] };
const line = (path, props = {}) => ({
  type: 'Feature',
  properties: props,
  geometry: { type: 'LineString', coordinates: path.map(([lat, lon]) => [lon, lat]) },
});

export class TransitMap {
  constructor(land, onTap) {
    this.map = new maplibregl.Map({
      container: 'map',
      center: [121.03, 14.6],
      zoom: 11.6,
      minZoom: 4.5,
      maxPitch: 70,
      maxBounds: [[112, 2], [131, 23.5]],
      attributionControl: false,
      fadeDuration: 100,
      style: {
        version: 8,
        glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
        sources: { land: { type: 'geojson', data: land } },
        sky: { 'sky-color': '#5bb8ea', 'horizon-color': '#dff2fb', 'fog-color': '#dff2fb', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.6 },
        layers: [
          { id: 'sea', type: 'background', paint: { 'background-color': '#8fd0ea' } },
          { id: 'land', type: 'fill', source: 'land', paint: { 'fill-color': '#e4f0e6' } },
        ],
      },
    });
    this.map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: '2015 route data: DOTC' }));
    if (matchMedia('(min-width: 800px)').matches) this.map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
    this.map.on('error', () => {}); // a missing street tile should never stop the app
    this.map.on('click', (event) => onTap([event.lngLat.lat, event.lngLat.lng]));
    this.ready = new Promise((resolve) => this.map.once('style.load', resolve)).then(() => this.setUp());
    this.canvas = document.querySelector('#traffic');
    this.pen = this.canvas.getContext('2d');
    this.cars = [];
    this.labels = [];
    this.showCars = true;
    this.hidden = [];
    this.posts = [];
    this.markers = [];
    this.padding = () => ({ top: 60, bottom: 60, left: 40, right: 40 });
  }

  setUp() {
    const { map } = this;
    const round = { 'line-cap': 'round', 'line-join': 'round' };
    const wide = (small, big) => ['interpolate', ['exponential', 1.6], ['zoom'], 9, small, 16, big];
    for (const id of ['network', 'shown', 'trip', 'draft']) map.addSource(id, { type: 'geojson', data: none });
    const add = (id, source, paint, filter) =>
      map.addLayer({ id: id, type: 'line', source: source, layout: round, paint: paint, ...(filter ? { filter: filter } : {}) });
    const busy = ['>=', ['get', 'n'], 14];
    const some = ['all', ['>=', ['get', 'n'], 4], ['<', ['get', 'n'], 14]];
    add('net-quiet', 'network', { 'line-color': '#ffffff', 'line-width': wide(0.6, 6) }, ['<', ['get', 'n'], 4]);
    add('net-some-edge', 'network', { 'line-color': '#b7cdbd', 'line-width': wide(1.8, 14) }, some);
    add('net-some', 'network', { 'line-color': '#ffffff', 'line-width': wide(1.1, 11) }, some);
    add('net-busy-edge', 'network', { 'line-color': '#d69a00', 'line-width': wide(2.6, 20) }, busy);
    add('net-busy', 'network', { 'line-color': '#ffd84d', 'line-width': wide(1.7, 16) }, busy);
    add('shown-edge', 'shown', { 'line-color': '#ffffff', 'line-width': wide(6, 18) });
    add('shown', 'shown', { 'line-color': ['get', 'color'], 'line-width': wide(3.5, 11) });
    add('trip-walk', 'trip', { 'line-color': '#1c1a17', 'line-width': 5, 'line-dasharray': [0.1, 1.8] }, ['==', ['get', 'walk'], true]);
    add('trip-edge', 'trip', { 'line-color': '#ffffff', 'line-width': wide(9, 24) }, ['!=', ['get', 'walk'], true]);
    add('trip', 'trip', { 'line-color': ['get', 'color'], 'line-width': wide(5.5, 15) }, ['!=', ['get', 'walk'], true]);
    add('draft-edge', 'draft', { 'line-color': '#ffffff', 'line-width': 11 });
    add('draft', 'draft', { 'line-color': ['get', 'color'], 'line-width': 6 });
    new ResizeObserver(() => this.resize()).observe(document.querySelector('#map'));
    this.resize();
    this.last = performance.now();
    requestAnimationFrame((now) => this.frame(now));
    this.addStreets();
  }

  // The real street map, underneath our lines. If it can't load (no signal, or
  // blocked), the app still works on its own simple map.
  async addStreets() {
    try {
      const answer = await fetch(STREETS);
      if (!answer.ok) return;
    } catch {
      return;
    }
    const { map } = this;
    map.addSource('streets', { type: 'vector', url: STREETS });
    const put = (layer) => map.addLayer({ source: 'streets', ...layer }, 'net-quiet');
    const size = (a, b) => ['interpolate', ['exponential', 1.6], ['zoom'], 10, a, 17, b];
    const named = ['coalesce', ['get', 'name:latin'], ['get', 'name']];
    const roads = (classes) => ['match', ['get', 'class'], classes, true, false];
    const big = ['motorway', 'trunk', 'primary'];
    const medium = ['secondary', 'tertiary'];
    const small = ['minor', 'service'];
    const round = { 'line-cap': 'round', 'line-join': 'round' };
    put({ id: 'st-green', type: 'fill', 'source-layer': 'landcover', filter: roads(['wood', 'grass']), paint: { 'fill-color': '#cbe5c8' } });
    put({ id: 'st-park', type: 'fill', 'source-layer': 'park', paint: { 'fill-color': '#cbe5c8' } });
    put({ id: 'st-water', type: 'fill', 'source-layer': 'water', paint: { 'fill-color': '#8fd0ea' } });
    put({ id: 'st-river', type: 'line', 'source-layer': 'waterway', paint: { 'line-color': '#8fd0ea', 'line-width': size(0.8, 6) } });
    put({ id: 'st-small', type: 'line', 'source-layer': 'transportation', minzoom: 13, filter: roads(small), layout: round, paint: { 'line-color': '#ffffff', 'line-width': size(0.5, 9) } });
    put({ id: 'st-medium-edge', type: 'line', 'source-layer': 'transportation', minzoom: 11, filter: roads(medium), layout: round, paint: { 'line-color': '#c3d5c8', 'line-width': size(1.6, 17) } });
    put({ id: 'st-medium', type: 'line', 'source-layer': 'transportation', filter: roads(medium), layout: round, paint: { 'line-color': '#ffffff', 'line-width': size(1, 14) } });
    put({ id: 'st-big-edge', type: 'line', 'source-layer': 'transportation', filter: roads(big), layout: round, paint: { 'line-color': '#c9b87a', 'line-width': size(2.4, 22) } });
    put({ id: 'st-big', type: 'line', 'source-layer': 'transportation', filter: roads(big), layout: round, paint: { 'line-color': '#fff3c2', 'line-width': size(1.5, 18) } });
    put({ id: 'st-rail', type: 'line', 'source-layer': 'transportation', filter: roads(['rail', 'transit']), paint: { 'line-color': '#8d7fae', 'line-width': 2, 'line-dasharray': [3, 2] } });
    put({
      id: 'st-buildings', type: 'fill-extrusion', 'source-layer': 'building', minzoom: 14.5,
      paint: { 'fill-extrusion-color': '#f3efe4', 'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': 0.9 },
    });
    const text = { 'text-font': FONT, 'text-size': 12 };
    const halo = { 'text-color': '#38453c', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 };
    map.addLayer({ id: 'st-road-names', type: 'symbol', source: 'streets', 'source-layer': 'transportation_name', minzoom: 14, layout: { ...text, 'text-field': named, 'symbol-placement': 'line' }, paint: halo });
    map.addLayer({ id: 'st-places', type: 'symbol', source: 'streets', 'source-layer': 'poi', minzoom: 15.5, filter: ['<=', ['get', 'rank'], 12], layout: { ...text, 'text-field': named, 'text-max-width': 8 }, paint: halo });
    map.addLayer({ id: 'st-towns', type: 'symbol', source: 'streets', 'source-layer': 'place', maxzoom: 11, filter: roads(['city', 'town']), layout: { ...text, 'text-size': 13, 'text-field': named }, paint: halo });
    // The street map has better coastlines and streets than ours
    map.setPaintProperty('sea', 'background-color', '#e4f0e6');
    map.setLayoutProperty('land', 'visibility', 'none');
    for (const id of ['net-quiet', 'net-some', 'net-some-edge']) map.setLayoutProperty(id, 'visibility', 'none');
    for (const id of ['net-busy', 'net-busy-edge']) map.setPaintProperty(id, 'line-opacity', ['interpolate', ['linear'], ['zoom'], 12, 0.9, 14.5, 0]);
  }

  resize() {
    const box = document.querySelector('#map').getBoundingClientRect();
    this.scale = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = box.width * this.scale;
    this.canvas.height = box.height * this.scale;
    this.width = box.width;
    this.height = box.height;
    this.map.resize();
  }

  /* ---------- Routes and trips ---------- */
  // Every piece of road, with how many routes use it
  drawNetwork(stops, routes) {
    const pieces = new Map();
    for (const route of routes) {
      for (let i = 1; i < route.stops.length; i++) {
        const a = Math.min(route.stops[i - 1], route.stops[i]);
        const b = Math.max(route.stops[i - 1], route.stops[i]);
        const key = a * 100000 + b;
        pieces.set(key, (pieces.get(key) || 0) + 1);
      }
    }
    const features = [];
    for (const [key, n] of pieces) features.push(line([stops[Math.floor(key / 100000)], stops[key % 100000]], { n: n }));
    this.map.getSource('network').setData({ type: 'FeatureCollection', features: features });
  }

  set(id, features) {
    this.map.getSource(id).setData({ type: 'FeatureCollection', features: features });
  }
  showRoutes(list) {
    this.set('shown', list.map(({ path, color }) => line(path, { color: color })));
  }
  showTrip(legs) {
    this.set('trip', legs.map(({ path, color, walk }) => line(path, { color: color || '#1c1a17', walk: Boolean(walk) })));
  }
  showDraft(points, color) {
    this.set('draft', points.length > 1 ? [line(points, { color: color })] : []);
  }

  clearMarkers() {
    this.markers.forEach((marker) => marker.remove());
    this.markers = [];
  }
  addMarker(spot, element, options = {}) {
    const marker = new maplibregl.Marker({ element: element, ...options }).setLngLat([spot[1], spot[0]]).addTo(this.map);
    this.markers.push(marker);
    return marker;
  }

  fit(points, maxZoom = 15.5) {
    if (!points.length) return;
    const box = new maplibregl.LngLatBounds();
    points.forEach(([lat, lon]) => box.extend([lon, lat]));
    this.map.fitBounds(box, { padding: this.padding(), maxZoom: maxZoom, pitch: 0, bearing: 0, duration: calm.matches ? 0 : 900 });
  }
  goTo(spot, zoom = 14.5) {
    this.map.easeTo({ center: [spot[1], spot[0]], zoom: Math.max(zoom, this.map.getZoom()), padding: this.padding(), duration: calm.matches ? 0 : 800 });
  }
  distance(a, b) {
    const p = this.map.project([a[1], a[0]]);
    const q = this.map.project([b[1], b[0]]);
    return Math.hypot(p.x - q.x, p.y - q.y);
  }

  /* ---------- The little jeepneys (decoration, not live tracking) ---------- */
  startTraffic(stops, routes, labels) {
    this.sprites = carSprites(3);
    this.labels = labels;
    if (calm.matches) return;
    const many = matchMedia('(min-width: 800px)').matches ? 800 : 520;
    const paths = routes
      .filter((route) => !route.mine)
      .map((route) => {
        const points = route.stops.map((i) => {
          const spot = maplibregl.MercatorCoordinate.fromLngLat([stops[i][1], stops[i][0]]);
          return [spot.x, spot.y];
        });
        const along = [0];
        for (let i = 1; i < points.length; i++) along.push(along[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
        return { kind: route.kind, points: points, along: along, total: along[along.length - 1] };
      })
      .filter((path) => path.total > 0);
    for (let i = 0; i < many; i++) {
      const path = paths[Math.floor((i * paths.length) / many + Math.random() * 0.9) % paths.length];
      const looks = this.sprites[path.kind];
      this.cars.push({ path: path, at: Math.random() * path.total, i: 0, speed: 0.75 + Math.random() * 0.5, look: looks[Math.floor(Math.random() * looks.length)], long: path.kind !== 'j' });
    }
  }

  frame(now) {
    requestAnimationFrame((next) => this.frame(next));
    const seconds = Math.min((now - this.last) / 1000, 0.1);
    this.last = now;
    if (this.riding) this.rideStep(seconds);
    const { pen, map } = this;
    pen.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    pen.clearRect(0, 0, this.width, this.height);
    if (this.riding || map.getPitch() > 25) return;
    const zoom = map.getZoom();
    // Three known points are enough to turn any map position into a screen position
    const center = maplibregl.MercatorCoordinate.fromLngLat(map.getCenter());
    const step = 1e-4;
    const flat = (x, y) => map.project(new maplibregl.MercatorCoordinate(x, y).toLngLat());
    const o = flat(center.x, center.y);
    const right = flat(center.x + step, center.y);
    const down = flat(center.x, center.y + step);
    const m = [(right.x - o.x) / step, (right.y - o.y) / step, (down.x - o.x) / step, (down.y - o.y) / step];
    const place = (x, y) => [o.x + (x - center.x) * m[0] + (y - center.y) * m[2], o.y + (x - center.x) * m[1] + (y - center.y) * m[3]];

    if (this.showCars && this.cars.length && zoom > 9.5) {
      const size = Math.max(0.42, Math.min(1.25, 0.72 * 1.35 ** (zoom - 12)));
      const pace = (0.00000075 * 2 ** (12 - Math.min(zoom, 15))) * 1.9; // same speed on screen at any zoom
      for (const car of this.cars) {
        const { points, along, total } = car.path;
        car.at += pace * car.speed * seconds * 12;
        if (car.at >= total) {
          car.at = 0;
          car.i = 0;
        }
        while (car.i < along.length - 2 && along[car.i + 1] < car.at) car.i++;
        while (car.i > 0 && along[car.i] > car.at) car.i--;
        const a = points[car.i];
        const b = points[car.i + 1];
        const part = (car.at - along[car.i]) / (along[car.i + 1] - along[car.i] || 1);
        const [x, y] = place(a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part);
        if (x < -20 || y < -20 || x > this.width + 20 || y > this.height + 20) continue;
        const [bx, by] = place(b[0], b[1]);
        const [ax, ay] = place(a[0], a[1]);
        const goal = Math.atan2(by - ay, bx - ax) + Math.PI / 2;
        if (car.turn === undefined) car.turn = goal;
        car.turn += Math.atan2(Math.sin(goal - car.turn), Math.cos(goal - car.turn)) * Math.min(1, seconds * 7);
        const w = 14 * size;
        const h = (car.long ? 38 : 28) * size;
        pen.save();
        pen.translate(x, y);
        pen.rotate(car.turn);
        pen.drawImage(car.look, -w / 2 + 3 * size, -h / 2, w, h); // keep to the right side of the road
        pen.restore();
      }
    }
    this.drawLabels(place, zoom);
  }

  // Place names that commuters use, biggest first, skipping any that would overlap
  drawLabels(place, zoom) {
    if (zoom < 9.8) return;
    const { pen } = this;
    const taken = [];
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.lineJoin = 'round';
    for (const label of this.labels) {
      if (label.weight < 34 - (zoom - 10) * 9) continue;
      const [x, y] = place(label.x, label.y);
      if (x < -40 || y < 0 || x > this.width + 40 || y > this.height) continue;
      if (this.hidden.includes(label.name)) continue; // a pin already says it
      const size = label.weight > 40 ? 17 : 14;
      const half = label.name.length * size * 0.29 + 8;
      const box = [x - half, y - size, x + half, y + size];
      if (taken.some((other) => box[0] < other[2] && box[2] > other[0] && box[1] < other[3] && box[3] > other[1])) continue;
      taken.push(box);
      pen.font = `${size}px 'Lilita One', Impact, sans-serif`;
      pen.strokeStyle = '#ffffff';
      pen.lineWidth = 5;
      pen.strokeText(label.name, x, y);
      pen.fillStyle = '#1c1a17';
      pen.fillText(label.name, x, y);
    }
  }

  /* ---------- Ride along ---------- */
  // legs: [{ kind, path: [[lat, lon], ...] }]. onStop(leg, stop) is told as we pass each stop.
  ride(legs, onStop, onEnd) {
    this.stopRide();
    const cut = legs.map((leg) => {
      const along = [0];
      for (let i = 1; i < leg.path.length; i++) {
        const [a, b] = [leg.path[i - 1], leg.path[i]];
        along.push(along[i - 1] + Math.hypot(a[0] - b[0], (a[1] - b[1]) * 0.968) * 111000);
      }
      return { ...leg, along: along, total: along[along.length - 1] };
    });
    const vehicle = document.createElement('div');
    vehicle.className = 'ride-vehicle';
    document.querySelector('#map-area').append(vehicle);
    this.before = { minZoom: this.map.getMinZoom() };
    this.riding = { legs: cut, leg: -1, at: 0, stop: -1, pause: 0, onStop: onStop, onEnd: onEnd, vehicle: vehicle, bearing: null, zoom: null, pace: 1 };
    this.nextLeg();
  }

  nextLeg() {
    const ride = this.riding;
    ride.leg++;
    ride.at = 0;
    ride.stop = -1;
    if (ride.leg >= ride.legs.length) {
      const { onEnd } = ride;
      this.stopRide();
      onEnd();
      return;
    }
    const leg = ride.legs[ride.leg];
    ride.vehicle.innerHTML = rideBack(leg.kind);
    // Short rides go slower, long rides go faster: 12 to 40 seconds each
    ride.speed = leg.total / Math.max(12, Math.min(40, leg.total / 170));
  }

  rideStep(seconds) {
    const ride = this.riding;
    const leg = ride.legs[ride.leg];
    if (ride.pause > 0) {
      ride.pause -= seconds;
      if (ride.pause <= 0 && ride.at >= leg.total) this.nextLeg();
      return;
    }
    ride.at = Math.min(leg.total, ride.at + ride.speed * ride.pace * seconds);
    const find = (at) => {
      let i = 0;
      while (i < leg.along.length - 2 && leg.along[i + 1] < at) i++;
      const part = Math.min(1, (at - leg.along[i]) / (leg.along[i + 1] - leg.along[i] || 1));
      const [a, b] = [leg.path[i], leg.path[i + 1]];
      return { spot: [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part], i: part >= 1 ? i + 1 : i };
    };
    const here = find(ride.at);
    const ahead = find(Math.min(leg.total, ride.at + 160));
    if (ride.at < leg.total - 30) {
      const goal = (Math.atan2((ahead.spot[1] - here.spot[1]) * 0.968, ahead.spot[0] - here.spot[0]) * 180) / Math.PI;
      if (ride.bearing === null) ride.bearing = goal;
      ride.bearing += (((goal - ride.bearing + 540) % 360) - 180) * Math.min(1, seconds * 2.2);
    }
    ride.zoom = ride.zoom === null ? 15.2 : ride.zoom + (16.1 - ride.zoom) * Math.min(1, seconds);
    this.map.jumpTo({ center: [here.spot[1], here.spot[0]], bearing: ride.bearing || 0, pitch: 66, zoom: ride.zoom, padding: { top: this.height * 0.3, bottom: 0, left: 0, right: 0 } });
    const seat = this.map.project([here.spot[1], here.spot[0]]);
    ride.vehicle.style.transform = `translate(${seat.x}px, ${seat.y}px) translate(-50%, -88%)`;
    if (here.i !== ride.stop) {
      ride.stop = here.i;
      ride.onStop(ride.leg, here.i);
      this.plantPosts(leg, here.i);
    }
    if (ride.at >= leg.total) ride.pause = 2.6;
  }

  // Little signposts for the next few stops
  plantPosts(leg, passed) {
    this.posts = this.posts.filter((post) => {
      if (post.leg === leg && post.at >= passed) return true;
      post.marker.remove();
      return false;
    });
    for (let at = passed + 1; at < Math.min(leg.path.length, passed + 7); at++) {
      if (this.posts.some((post) => post.at === at)) continue;
      const name = leg.path[at][2];
      if (name === (leg.path[at - 1] || [])[2]) continue;
      const element = document.createElement('div');
      element.className = at === leg.path.length - 1 ? 'post last' : 'post';
      element.textContent = name;
      const marker = new maplibregl.Marker({ element: element, anchor: 'bottom' }).setLngLat([leg.path[at][1], leg.path[at][0]]).addTo(this.map);
      this.posts.push({ leg: leg, at: at, marker: marker });
    }
  }

  stopRide() {
    if (!this.riding) return;
    this.posts.forEach((post) => post.marker.remove());
    this.posts = [];
    this.riding.vehicle.remove();
    this.riding = null;
    this.map.jumpTo({ pitch: 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 } });
  }
}
