// art.js – everything RidePool draws: icons, cars, event pictures, rewards.
// The pictures in art/ are 3D renders. A car is one render of the body plus a
// cut-out for each seat, so real people can sit in real seats.
// Pure functions that return HTML strings. Text passed in is escaped here.

// Escape anything user-written before putting it in innerHTML.
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, c =>
    ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
}
function initials(name) {
  return (name || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
}
function hash(text) { return [...String(text)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7); }

// ── Icons ─────────────────────────────────────────────────────────────────

const ICONS = {
  events:   '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M8 2.8v4M16 2.8v4M3.5 10h17M8 14h3M8 17h6"/>',
  rides:    '<path d="M4 16.5v-3.2c0-.9.5-1.6 1.3-1.9l1.4-.5 1.6-3.6c.3-.8 1-1.3 1.9-1.3h3.6c.9 0 1.6.5 1.9 1.3l1.6 3.6 1.4.5c.8.3 1.3 1 1.3 1.9v3.2a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1Z"/><path d="M6.7 10.9h10.6M7 17.5V19M17 17.5V19M7.3 14.2h1.5M15.2 14.2h1.5"/>',
  inbox:    '<path d="M4 13.5 6.3 6a2 2 0 0 1 1.9-1.4h7.6A2 2 0 0 1 17.7 6L20 13.5v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-4Z"/><path d="M4 13.5h4.2l1.3 2.4h5l1.3-2.4H20"/>',
  rewards:  '<path d="M4.5 11.5h15V19a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 19v-7.5ZM3.5 7.800h17v3.700h-17zM12 7.800v12.700"/><path d="M12 7.800S11 3.500 8.400 3.500a2 2 0 0 0-.2 4.300H12Zm0 0s1-4.300 3.600-4.300a2 2 0 0 1 .2 4.300H12Z"/>',
  me:       '<circle cx="12" cy="8.200" r="3.700"/><path d="M4.800 20c.7-3.600 3.500-5.600 7.200-5.600s6.500 2 7.200 5.600"/>',
  search:   '<circle cx="10.800" cy="10.800" r="6.300"/><path d="m15.600 15.600 4.600 4.600"/>',
  plus:     '<path d="M12 5v14M5 12h14"/>',
  back:     '<path d="M19 12H5.500M11 6l-6 6 6 6"/>',
  calendar: '<rect x="3.500" y="5" width="17" height="15.500" rx="2.500"/><path d="M8 2.800v4M16 2.800v4M3.500 10h17M12 12.800v5M9.500 15.300h5"/>',
};
function icon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
}

// ── Cars ──────────────────────────────────────────────────────────────────
// A seat is { state: 'open' | 'taken' | 'asking' | 'you' | 'you-waiting', label }.
// Where each cut-out goes comes from art/cars/layout.js, written by the renderer.
// Up to four riders fit the short car; a fifth needs the one with three rows.

const PAINT_COUNT = 7;
const paintFor = uid => hash(uid) % PAINT_COUNT;

function car({ seats, driver = '', driverIsYou = false, paint = 0, title = '', key = '', seatClass = () => '' }) {
  const type = seats.length > 4 ? 1 : 0;
  const plan = CAR_LAYOUT[type];
  const place = ([x, y, w, h]) => `left:${x}%;top:${y}%;width:${w}%;height:${h}%`;
  const layer = (slot, name, cls = '') => `<img class="seat ${cls}" src="art/cars/${type}-s${slot}-${name}.webp" alt="" style="${place(plan.seats[slot].box)}" />`;
  const tag = (point, text, cls) => text ? `<span class="tag ${cls}" style="left:${point[0]}%;top:${point[1]}%">${esc(text)}</span>` : '';

  const parts = seats.map((seat, i) => {
    const slot = i + 1, at = plan.seats[slot], cls = seatClass(i);
    const picture = {
      open:          () => layer(slot, 'open', cls) + (cls.includes('seat-next') ? layer(slot, 'wait', 'seat-preview') : ''),
      taken:         () => layer(slot, `taken${hash(key + i) % 2}`, cls),
      asking:        () => layer(slot, 'open', cls),
      you:           () => layer(slot, 'you', cls),
      'you-waiting': () => layer(slot, 'wait', cls),
    }[seat.state]();
    const label = { you: ['You', 'tag-you'], 'you-waiting': ['Asked', 'tag-you'], asking: [seat.label, 'tag-asking'], taken: [seat.label, ''] }[seat.state];
    return { depth: at.depth, picture, tag: label ? tag(/taken|^you$/.test(seat.state) ? at.head : at.mid, ...label) : '' };
  }).sort((a, b) => a.depth - b.depth);   // seats further away are drawn first

  return `<div class="car" role="img" aria-label="${esc(title)}" style="aspect-ratio:${plan.ratio}">
    <img src="art/cars/${type}-${paint}.webp" alt="" class="car-body" />
    ${layer(0, driverIsYou ? 'you' : `taken${paint % 3}`)}
    ${parts.map(p => p.picture).join('')}${parts.map(p => p.tag).join('')}
    ${tag(plan.seats[0].head, driverIsYou ? 'You' : driver, driverIsYou ? 'tag-you' : 'tag-driver')}</div>`;
}

// ── Event pictures ────────────────────────────────────────────────────────
// Chosen from the event's name first, then its kind. Keep in sync with
// EventArt in Models.swift.

const ART_BY_NAME = [
  [/swim|pool|water polo|diving/i, ['swim']],
  [/\bski|snow|sled/i, ['snow']],
  [/basketball|volleyball|hoops|gym/i, ['court']],
  [/bonfire|beach|camp(fire|ing|out)/i, ['bonfire']],
  [/food bank|toy drive|clothing drive|donat|volunteer/i, ['boxes']],
];
const ART_BY_KIND = {
  Sports: ['track'], Exhibition: ['gallery'], Dance: ['disco'], Cultural: ['lanterns'], Arts: ['stage', 'stage2'],
  Food: ['donuts'], Tech: ['circuit', 'circuit2'], Academic: ['books', 'books2'], Social: ['bulbs'], Club: ['bulbs'],
};
function artFor({ name, tags }) {
  const byName = ART_BY_NAME.find(([words]) => words.test(name))?.[1];
  const kinds = (tags || []).filter(t => Object.hasOwn(ART_BY_KIND, t));
  const kind = kinds.find(t => t !== 'Club' && t !== 'Social') || kinds[0];
  const choices = byName || ART_BY_KIND[kind] || ['road'];
  return choices[hash(name) % choices.length];
}
function eventArt(event, sizes) {
  const name = artFor(event);
  return `<img src="art/${name}.webp" srcset="art/${name}-s.webp 720w, art/${name}.webp 1440w" sizes="${sizes}" alt="" />`;
}
const rewardArt = id => `<img src="art/reward${id}.webp" width="960" height="720" alt="" loading="lazy" />`;
