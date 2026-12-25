/* AI-WRITTEN (Claude): this whole file. Every drawing in the app, made from shapes. */

export const PAINT = [
  ['#d9201f', '#ffc914'], ['#1746a8', '#ffffff'], ['#ffc914', '#d9201f'], ['#f4f4f1', '#1746a8'],
  ['#0f8a5f', '#ffc914'], ['#ef6a1f', '#ffffff'], ['#5b2a9d', '#ffc914'], ['#111418', '#d9201f'],
];

// The front of the jeepney on the home screen. Its two signboards are real
// buttons, placed on top of the drawing by index.html and style.css.
export function jeepFront() {
  const flags = Array.from({ length: 17 }, (_, i) => {
    const x = 50 + i * 17.7;
    const color = ['#ffc914', '#ffffff', '#ef6a1f', '#57b8e8'][i % 4];
    return `<path d="M${x} 86h17l-8.500 15z" fill="${color}"/>`;
  }).join('');
  const lamps = Array.from({ length: 9 }, (_, i) =>
    `<circle cx="${72 + i * 32}" cy="13" r="6.500" fill="#ffe9a0" stroke="#b98a00" stroke-width="2"/>`
  ).join('');
  const bars = Array.from({ length: 11 }, (_, i) =>
    `<rect x="${137 + i * 12}" y="268" width="6" height="52" rx="3" fill="url(#chrome)"/>`
  ).join('');
  const light = (x) => `
    <circle cx="${x}" cy="292" r="31" fill="url(#chrome)" stroke="#55606c" stroke-width="2"/>
    <circle cx="${x}" cy="292" r="23" fill="#fff3c4"/>
    <path d="M${x - 15} 279a21 21 0 0 1 30 0" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round"/>
    <path d="M${x} 270v44M${x - 11} 273v38M${x + 11} 273v38" stroke="#e2c46a" stroke-width="1.500"/>`;
  const side = (flip) => `<g ${flip ? 'transform="translate(400 0) scale(-1 1)"' : ''}>
    <path d="M30 128H12" stroke="#7d8894" stroke-width="5"/><rect x="0" y="108" width="17" height="42" rx="6" fill="url(#chrome)" stroke="#55606c" stroke-width="2"/>
    <rect x="30" y="352" width="56" height="60" rx="10" fill="#16181c"/>
    <path d="M22 330c0-46 20-74 56-78l34-3v88H22z" fill="#d9201f"/>
    <path d="M22 330c0-46 20-74 56-78" stroke="#ffc914" stroke-width="5" fill="none"/>
    <path d="M100 252l12-1v84h-12z" fill="#ffc914"/>
    <circle cx="34" cy="306" r="0" fill="#ef6a1f"/></g>`;
  return `<svg viewBox="0 0 400 400" aria-hidden="true">
  <defs>
    <linearGradient id="chrome" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="#c3ccd5"/><stop offset=".52" stop-color="#7d8894"/><stop offset="1" stop-color="#e9eef2"/></linearGradient>
    <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#22384f"/><stop offset="1" stop-color="#0f1b29"/></linearGradient>
    <linearGradient id="hood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2560d6"/><stop offset="1" stop-color="#123a90"/></linearGradient>
  </defs>
  ${lamps}
  <path d="M36 80 52 24q2-7 10-7h276q8 0 10 7l16 56z" fill="#d9201f" stroke="#ffc914" stroke-width="5" stroke-linejoin="round"/>
  <path d="M58 26h284l3 11H55z" fill="#fff" opacity=".16"/>
  ${side(false)}${side(true)}
  <path d="M24 78h352l10 170q0 10-10 10H24q-10 0-10-10z" fill="url(#hood)"/>
  <path d="M24 78h352l1 9H23z" fill="url(#chrome)"/>
  <rect x="38" y="88" width="324" height="146" rx="14" fill="url(#glass)" stroke="url(#chrome)" stroke-width="7"/>
  <path d="M250 92h62L214 230h-62z" fill="#fff" opacity=".06"/>
  ${flags}
  <path d="M104 246h192l12 96H92z" fill="url(#hood)" stroke="#0c2a6b" stroke-width="2"/>
  <path d="M112 246h22l-6 96H100zM288 246h-22l6 96h28z" fill="#ffc914"/>
  <rect x="128" y="258" width="144" height="70" rx="12" fill="#1a2029" stroke="url(#chrome)" stroke-width="6"/>
  ${bars}
  <path d="m200 236 5 12 13 1-10 8 3 13-11-7-11 7 3-13-10-8 13-1z" fill="#ffc914" stroke="#8d6900" stroke-width="1.500"/>
  ${light(66)}${light(334)}
  <rect x="8" y="338" width="384" height="26" rx="12" fill="url(#chrome)" stroke="#55606c" stroke-width="2"/>
  <rect x="128" y="332" width="144" height="38" rx="6" fill="#fff" stroke="#16181c" stroke-width="3"/>
</svg>`;
}

// Seen from behind, for the ride along.
export function rideBack(kind) {
  const [body, trim] = { j: ['#d9201f', '#ffc914'], b: ['#1746a8', '#ffffff'], t: ['#5b2a9d', '#ffc914'] }[kind];
  const middle =
    kind === 'j'
      ? `<path d="M47 45h36v55H47z" fill="#141b24"/><path d="M47 62h36M52 45v55M78 45v55" stroke="#c3ccd5" stroke-width="2.500"/><path d="M43 100h44v5H43z" fill="#c3ccd5"/>
         <path d="M19 46h23v24H19zM88 46h23v24H88z" fill="#22384f" stroke="#e9eef2" stroke-width="2.500"/>`
      : `<path d="M22 40h86v34H22z" fill="#22384f" stroke="#e9eef2" stroke-width="3"/><path d="M30 44h22L38 70h-8z" fill="#fff" opacity=".15"/>`;
  return `<svg viewBox="0 0 130 124" aria-hidden="true">
    <ellipse cx="65" cy="116" rx="56" ry="7" opacity=".25"/>
    <path d="M20 98h18v17H20zM92 98h18v17H92z" fill="#16181c"/>
    <path d="M14 28q0-9 9-10l84 0q9 1 9 10v74H14z" fill="${body}"/>
    <path d="M10 27h110v6H10z" fill="#e9eef2"/><path d="M24 12h82l5 14H19z" fill="${trim}"/><path d="M24 12h82l1 3H23z" fill="#fff" opacity=".5"/>
    <path d="M14 78h102v7H14z" fill="${trim}"/>${middle}
    <circle cx="23" cy="93" r="4.500" fill="#ff5a4d"/><circle cx="107" cy="93" r="4.500" fill="#ff5a4d"/>
    <rect x="9" y="102" width="112" height="7" rx="3.500" fill="#c3ccd5" stroke="#7d8894"/>
  </svg>`;
}

// Tiny jeepneys seen from above, driving around the map.
export function carSprites(scale) {
  const make = (body, trim, long) => {
    const canvas = document.createElement('canvas');
    const w = 14, h = long ? 38 : 28;
    canvas.width = w * scale;
    canvas.height = h * scale;
    const c = canvas.getContext('2d');
    c.scale(scale, scale);
    const box = (color, x, y, bw, bh, r) => {
      c.fillStyle = color;
      c.beginPath();
      c.roundRect(x, y, bw, bh, r);
      c.fill();
    };
    box('#0004', 2.500, 2.500, 11, h - 3, 3); // shadow
    box('#1a2029', 1, 1, 11, h - 3, 3);
    if (long) box(body, 1.700, 1.700, 9.600, h - 4.400, 2.400);
    else {
      box('#d5dce2', 2.500, 1.700, 8, 6, 2); // hood
      box(body, 1.700, 9, 9.600, h - 11.700, 1.800);
    }
    box('#22384f', 2.300, long ? 3 : 7, 8.400, 2.600, 1); // windshield
    box(trim, 3.200, long ? 9 : 12, 1.600, h - (long ? 14 : 16.500), 0.800);
    box(trim, 8.200, long ? 9 : 12, 1.600, h - (long ? 14 : 16.500), 0.800);
    return canvas;
  };
  return {
    j: PAINT.map(([body, trim]) => make(body, trim, false)),
    b: [make('#1746a8', '#ffffff', true), make('#f4f4f1', '#d9201f', true)],
    t: [make('#5b2a9d', '#ffc914', true)],
  };
}

const PATHS = {
  back: 'M15 5l-7 7 7 7', close: 'M6 6l12 12M18 6 6 18', plus: 'M12 5v14M5 12h14', swap: 'M8 4v15M4 15l4 4 4-4M16 20V5M12 9l4-4 4 4',
  walk: 'M13 4.500a1 1 0 1 0 .1 0M12 9l-3 3v3M12 9l1 6-3 6M13 15l3 6M12 9l3 3h3', here: 'M12 3v4M12 17v4M3 12h4M17 12h4M12 8a4 4 0 1 0 .1 0', play: 'M8 5l11 7-11 7z',
  search: 'M10.500 4a6.500 6.500 0 1 0 .1 0M15.500 15.500 21 21', pin: 'M12 21s7-6.500 7-12a7 7 0 0 0-14 0c0 5.500 7 12 7 12zM12 7a2 2 0 1 0 .1 0', info: 'M12 11v6M12 7v.1M12 3a9 9 0 1 0 .1 0', share: 'M12 15V4M8 7l4-4 4 4M5 13v7h14v-7',
};
export function icon(name) {
  const holder = document.createElement('span');
  holder.className = 'icon';
  holder.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"><path d="${PATHS[name]}"/></svg>`;
  return holder;
}
