// art.js – what RidePool draws: icons, photos, the route line, seats.
// Pure functions that return HTML strings. Text passed in is escaped here.

// Escape anything user-written before putting it in innerHTML.
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, c =>
    ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
}
function initials(name) {
  return (name || '?').trim().split(/\s+/).map(w => [...w][0]).slice(0, 2).join('').toUpperCase();
}
function hash(text) { return [...String(text)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7); }

// ── Icons ─────────────────────────────────────────────────────────────────

const ICONS = {
  events:   '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  rides:    '<circle cx="6" cy="18" r="2.4"/><circle cx="18" cy="6" r="2.4"/><path d="M8.4 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.6"/>',
  inbox:    '<path d="M4 13 6.5 5h11L20 13v6H4zM4 13h5a3 3 0 0 0 6 0h5"/>',
  rewards:  '<rect x="4" y="9" width="16" height="11" rx="2"/><path d="M4 13h16M12 9v11M12 9C9 9 7 7.5 8 5.500S12 6 12 9c0-3 3-5.5 4-3.500S15 9 12 9"/>',
  me:       '<circle cx="12" cy="8" r="4"/><path d="M4.5 20c1-4 4-5.5 7.5-5.500s6.5 1.5 7.5 5.5"/>',
  search:   '<circle cx="10.8" cy="10.8" r="6.3"/><path d="m15.6 15.6 4.6 4.6"/>',
  plus:     '<path d="M12 5v14M5 12h14"/>',
  back:     '<path d="M19 12H5.500M11 6l-6 6 6 6"/>',
  forward:  '<path d="M5 12h13M13 6l6 6-6 6"/>',
  check:    '<path d="m5 12.5 4.5 4.500L19 7.5"/>',
  filter:   '<path d="M5 8h14M8 12.5h8M10.5 17h3"/>',
};
function icon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
}

// ── The route: how you get there ──────────────────────────────────────────
// Solid when the ride is certain, dashed while someone still has to answer.
// `drawnFor` is how long ago it started drawing itself, in ms, or null.

function route({ sure, from, to, drawnFor = null }) {
  const end = ({ title, sub }) => `<div><b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</div>`;
  return `<div class="route ${sure ? '' : 'route-wait'}">
    <div class="route-ends">${end(from)}${end(to)}</div>
    <div class="route-line ${drawnFor === null ? '' : 'draw'}" ${drawnFor ? `style="--so-far:-${Math.round(drawnFor)}ms"` : ''} aria-hidden="true"><i></i></div></div>`;
}

// ── Seats ─────────────────────────────────────────────────────────────────
// One dot each: 'open' | 'taken' | 'asking' | 'you' | 'you-waiting'.

function seatDots(seats, label, isNew = () => false) {
  return `<span class="seats" role="img" aria-label="${esc(label)}">${seats.map((s, i) =>
    `<i class="seat-${s} ${isNew(i) ? 'seat-new' : ''}"></i>`).join('')}</span>`;
}

// ── Photos ────────────────────────────────────────────────────────────────
// Chosen from the event's name first, then its kind. Keep in sync with
// EventArt in Models.swift. The photos come from Unsplash (free licence).

const ART_BY_NAME = [
  [/swim|pool|water polo|diving/i, ['swim']],
  [/\bski|snow|sled/i, ['snow']],
  [/basketball|volleyball|hoops|gym/i, ['court']],
  [/bonfire|beach|camp(fire|ing|out)/i, ['bonfire']],
  [/food bank|toy drive|clothing drive|donat|volunteer/i, ['produce']],
  [/robot|engineer|maker|build night/i, ['robotics']],
  [/science|chemistry|biology|\blab\b/i, ['lab']],
  [/audition|musical|theat|drama|\bplay\b|improv/i, ['curtain']],
  [/choir|concert|band|orchestra|open mic/i, ['stage']],
];
const ART_BY_KIND = {
  Sports: ['floodlights'], Exhibition: ['gallery'], Dance: ['disco'], Cultural: ['lanterns'], Arts: ['stage', 'curtain'],
  Food: ['food'], Tech: ['code'], Academic: ['books'], Social: ['lights'], Club: ['lights'],
};
// Which part of the photo to keep when it is cropped to a wide strip.
const ART_FOCUS = {
  court: '50% 40%', bonfire: '50% 78%', gallery: '50% 58%', lanterns: '50% 42%', floodlights: '50% 34%', lights: '50% 40%',
  curtain: '50% 45%', lab: '50% 30%', snow: '60% 92%', stage: '50% 45%', produce: '50% 62%', disco: '50% 50%', food: '50% 70%',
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
  return `<img src="art/${name}-m.webp" srcset="art/${name}-s.webp 480w, art/${name}-m.webp 1080w, art/${name}.webp 1800w" sizes="${sizes}" alt="" style="object-position:${ART_FOCUS[name] || '50% 50%'}" />`;
}
const rewardArt = id => `<img src="art/reward${id}.webp" width="900" height="900" alt="" loading="lazy" />`;
