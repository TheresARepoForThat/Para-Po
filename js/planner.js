/* AI-WRITTEN (Claude): this whole file.

   Works out which jeepneys, buses and trains to ride. It runs entirely on the
   person's own phone: no server, no cost, and it works without a signal.

   The method is called RAPTOR. In plain words:
     Round 1: ride every route that passes near the start. Note the earliest
              time we can be at each stop.
     Round 2: from all of those stops, ride every route again (one transfer).
     Round 3: and again (two transfers).
   Then walk to the destination from whichever stop gets us there soonest. */

const WALK = 72; // metres per minute
const DETOUR = 1.25; // streets are never a straight line
const SPEED = { j: 200, b: 235, t: 530, c: 200 }; // metres per minute: jeepney, bus, train, tricycle
const WAIT = { j: 5, b: 9, t: 6, c: 4 }; // minutes to wait for one
const OUTDATED = 12; // extra minutes for routes we know have changed, so others win
const CHANGE = 3; // small penalty, because changing rides is a hassle
const MAX_RIDES = 3;
const FIRST_WALK = 1100; // metres we will walk to the first stop
const CHANGE_WALK = 320; // metres we will walk between rides

export function metres(a, b) {
  const dy = (a[0] - b[0]) * 110600;
  const dx = (a[1] - b[1]) * 111320 * Math.cos((a[0] * Math.PI) / 180);
  return Math.hypot(dx, dy);
}

export class Planner {
  // stops: [lat, lon, name]    routes: { id, kind, from, to, via, stops: [stop numbers] }
  constructor(stops, routes) {
    this.stops = stops;
    this.routes = routes;
    this.grid = new Map();
    stops.forEach((stop, i) => {
      const key = this.cell(stop[0], stop[1]);
      if (!this.grid.has(key)) this.grid.set(key, []);
      this.grid.get(key).push(i);
    });
    this.nearby = stops.map((stop, i) =>
      this.near(stop, CHANGE_WALK).filter(([other]) => other !== i)
    );
    // Minutes from the start of each route to each of its stops
    this.clock = routes.map((route) => {
      let total = 0;
      return Float32Array.from(route.stops, (stop, i) => {
        if (i) total += (metres(stops[route.stops[i - 1]], stops[stop]) * 1.1) / SPEED[route.kind];
        return total;
      });
    });
    this.passing = stops.map(() => []);
    routes.forEach((route, r) => {
      for (const stop of new Set(route.stops)) this.passing[stop].push(r);
    });
  }

  cell(lat, lon) {
    return Math.floor(lat * 100) * 100000 + Math.floor(lon * 100);
  }

  // Stops within some distance of a spot, nearest first: [[stop number, metres], ...]
  near(spot, distance) {
    const found = [];
    const reach = Math.ceil(distance / 1050);
    for (let y = -reach; y <= reach; y++) {
      for (let x = -reach; x <= reach; x++) {
        for (const i of this.grid.get(this.cell(spot[0] + y / 100, spot[1] + x / 100)) || []) {
          const far = metres(spot, this.stops[i]);
          if (far <= distance) found.push([i, far]);
        }
      }
    }
    return found.sort((a, b) => a[1] - b[1]);
  }

  // One full search. Returns the best trip for each number of rides.
  search(from, to, avoid) {
    const n = this.stops.length;
    const starts = this.near(from, FIRST_WALK);
    const finish = new Map(this.near(to, FIRST_WALK).map(([i, far]) => [i, (far * DETOUR) / WALK]));
    const best = new Float32Array(n).fill(Infinity);
    let ready = new Float32Array(n).fill(Infinity); // when we can board at each stop
    const story = []; // per round: how we got to each stop, to retell the trip later
    let marked = new Set();
    for (const [i, far] of starts) {
      ready[i] = (far * DETOUR) / WALK;
      marked.add(i);
    }
    const trips = [];

    for (let round = 0; round < MAX_RIDES; round++) {
      const arrive = new Float32Array(n).fill(Infinity);
      const how = new Map();
      const toRide = new Set();
      for (const stop of marked) for (const r of this.passing[stop]) toRide.add(r);
      marked = new Set();
      for (const r of toRide) {
        if (avoid.has(r)) continue;
        const { stops, kind, outdated } = this.routes[r];
        const clock = this.clock[r];
        let board = -1;
        let base = Infinity;
        for (let i = 0; i < stops.length; i++) {
          const stop = stops[i];
          if (board >= 0) {
            const time = base + clock[i];
            if (time < arrive[stop] && time < best[stop]) {
              arrive[stop] = time;
              best[stop] = time;
              how.set(stop, { route: r, board: board, exit: i });
              marked.add(stop);
            }
          }
          const wait = ready[stop] + WAIT[kind] + (round ? CHANGE : 0) + (outdated ? OUTDATED : 0) - clock[i];
          if (wait < base) {
            base = wait;
            board = i;
          }
        }
      }
      // Walk to other stops close by
      const next = arrive.slice();
      const walked = new Map();
      for (const stop of [...marked]) {
        for (const [other, far] of this.nearby[stop]) {
          const time = arrive[stop] + (far * DETOUR) / WALK;
          if (time < next[other]) {
            next[other] = time;
            walked.set(other, stop);
            marked.add(other);
          }
        }
      }
      story.push({ how: how, walked: walked });
      ready = next;

      let end = -1;
      let total = Infinity;
      for (const [stop, walk] of finish) {
        if (how.has(stop) && arrive[stop] + walk < total) {
          total = arrive[stop] + walk;
          end = stop;
        }
      }
      if (end >= 0) trips.push(this.retell(story, round, end, from, to, total));
    }
    return trips;
  }

  // Walks backwards through the story to list the legs of the trip.
  retell(story, round, end, from, to, minutes) {
    const legs = [];
    let stop = end;
    const walk = (a, b) => {
      const far = Math.round(metres(a, b) * DETOUR);
      return { kind: 'walk', from: a, to: b, metres: far, minutes: far / WALK };
    };
    legs.unshift(walk(this.stops[stop], to));
    for (let k = round; k >= 0; k--) {
      const { route, board, exit } = story[k].how.get(stop);
      const list = this.routes[route].stops;
      const start = list[board];
      legs.unshift({
        kind: 'ride',
        route: route,
        board: board,
        exit: exit,
        minutes: this.clock[route][exit] - this.clock[route][board],
        stops: list.slice(board, exit + 1),
      });
      if (k === 0) legs.unshift(walk(from, this.stops[start]));
      else {
        // Did we ride straight to this stop, or walk here from another one?
        const before = story[k - 1];
        const origin = before.walked.get(start);
        if (origin !== undefined) {
          legs.unshift(walk(this.stops[origin], this.stops[start]));
          stop = origin;
        } else stop = start;
      }
    }
    return { minutes: minutes, legs: legs, rides: round + 1 };
  }

  // Other routes that do the same job as one leg of a trip
  sameRide(leg) {
    const first = new Map(this.near(this.stops[leg.stops[0]], 120));
    const last = new Map(this.near(this.stops[leg.stops[leg.stops.length - 1]], 120));
    const { kind } = this.routes[leg.route];
    return this.routes
      .map((route, r) => r)
      .filter((r) => {
        const route = this.routes[r];
        if (r === leg.route || route.kind !== kind) return false;
        const on = route.stops.findIndex((stop) => first.has(stop));
        if (on < 0) return false;
        const off = route.stops.findIndex((stop, i) => i > on && last.has(stop));
        return off > on && this.clock[r][off] - this.clock[r][on] < leg.minutes * 1.25 + 2;
      });
  }

  // A few different ways to get there, best first.
  plan(from, to) {
    const found = [];
    const seen = new Set();
    const avoid = new Set();
    for (let attempt = 0; attempt < 4; attempt++) {
      const trips = this.search(from, to, avoid);
      if (!trips.length) break;
      for (const trip of trips) {
        const rides = trip.legs.filter((leg) => leg.kind === 'ride');
        const key = rides.map((leg) => leg.route).join('+');
        if (!seen.has(key)) {
          seen.add(key);
          found.push(trip);
        }
        // Next time around, find something that is really different
        for (const leg of rides) {
          leg.others = leg.others || this.sameRide(leg);
          avoid.add(leg.route);
          leg.others.forEach((r) => avoid.add(r));
        }
      }
    }
    found.sort((a, b) => a.minutes + a.rides * 6 - (b.minutes + b.rides * 6));
    if (!found.length) return [];
    const limit = found[0].minutes * 1.6 + 10;
    return found.filter((trip) => trip.minutes <= limit).slice(0, 4);
  }
}
