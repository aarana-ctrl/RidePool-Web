// app.js – RidePool Web App
//
// ── SETUP ────────────────────────────────────────────────────────────────
// 1. Go to Firebase Console → Project Settings → Your Apps → Web App
//    (add one if you haven't yet) and copy the firebaseConfig object below.
// 2. Enable Authentication → Google and Email/Password providers.
// 3. To deploy: run `firebase init hosting` pointing to the web/ folder,
//    then `firebase deploy`.
// ─────────────────────────────────────────────────────────────────────────

// Initialize Firebase (guard prevents double-init on Firebase Hosting
// where /__/firebase/init.js may have already run).
if (!firebase.apps.length) {
  firebase.initializeApp({
    apiKey:            "AIzaSyAR3zqKvaUiFfKkn8FoXsVnUa901V-hdz8",
    authDomain:        "project-ridepool.firebaseapp.com",
    projectId:         "project-ridepool",
    storageBucket:     "project-ridepool.firebasestorage.app",
    messagingSenderId: "42076561004",
    appId:             "1:42076561004:web:004bf8aae07503f56cc249",
    measurementId:     "G-NG8F4DD9ND",
  });
}
const auth = firebase.auth();
const db   = firebase.firestore();

// Local testing only: http://localhost:<port>/?emulator uses the Firebase
// emulators (ports from firebase.json) instead of the live project.
const LOCAL_TEST = location.hostname === 'localhost' && new URLSearchParams(location.search).has('emulator');
if (LOCAL_TEST) {
  auth.useEmulator('http://127.0.0.1:9099', { disableWarnings: true });
  db.useEmulator('127.0.0.1', 8085);
}

const $ = id => document.getElementById(id);

// ── State ─────────────────────────────────────────────────────────────────

const NO_DATA = () => ({ events: [], eventsLoaded: false, offers: [], sent: [], received: [], redemptions: [] });
const state = {
  user:      null,   // Firebase Auth user
  profile:   null,   // Firestore /users/{uid}
  ...NO_DATA(),      // sent: requests I made, received: requests for my offers
  view:      'events',
  eventId:   null,
  signingUp: false,  // true while handleSignUp creates the profile
  listeners: [],
  // What the person is in the middle of doing on screen.
  filter:    { query: '', seats: 'all', tag: '' },
  offer:     { open: false, seats: 3 },
  confirm:   null,   // the action waiting for a second tap
  editing:   false,
};

// ── School domain verification ────────────────────────────────────────────
// Keep in sync with isSchoolUser() in firestore.rules and SchoolVerifier.swift.

const KNOWN_DOMAINS = new Set([
  'bsd405.org','everettsd.org','fwps.org','lwsd.org','nsd.org','psd401.net',
  'rentonschools.us','seattleschools.org','shorelineschools.org','berkeley.net',
  'berkeleyschools.net','lausd.net','ousd.org','pusd.us','sandi.net',
  'schools.nyc.gov','austinisd.org','dallasisd.org','fortbendisd.com',
  'houstonisd.org','northsisd.net','d211.org','d214.org','browardschools.com',
  'dadeschools.net','duvalschools.org','ocps.net','pcsb.org',
  'bostonpublicschools.org','clevelandmetroschools.org','mcpsmd.org',
  'pgcps.org','philasd.org',
]);
const SCHOOL_PATTERNS = [
  /\.edu$/,
  /\.k12\.[a-z]{2}\.us$/,
  /\.(sch\.uk|ac\.uk|edu\.au|school\.nz|edu\.sg|ac\.nz|edu\.in|edu\.ph|edu\.my|edu\.hk|edu\.cn)$/,
  /\.(schools|school|isd|csd|usd|sch)\.us$/,
  /(^|\.)(isd|usd|cusd|pusd|musd|busd|nusd|rusd|tusd|fcps|dcps|mcps|lausd|sfusd|cps|nycdoe|schools|schooldistrict|academy|charter)\../,
];
const NOT_SCHOOL_MESSAGE = 'Sorry, this platform is for students and staff members only.';

function isSchoolEmail(email) {
  const domain = ((email || '').split('@')[1] || '').toLowerCase();
  return KNOWN_DOMAINS.has(domain) || SCHOOL_PATTERNS.some(p => p.test(domain));
}

// ── Auth state observer ───────────────────────────────────────────────────

auth.onAuthStateChanged(user => {
  if (state.signingUp) return;   // handleSignUp routes once the profile is saved
  if (user) return routeUser(user);
  stopListeners();
  Object.assign(state, { user: null, profile: null });
  showScreen('auth');
});

async function routeUser(user) {
  // Email sign-in checks this up front; Google sign-in can only be checked here.
  if (!isSchoolEmail(user.email)) {
    await auth.signOut();
    return showAuthError(NOT_SCHOOL_MESSAGE);
  }

  let doc;
  try {
    doc = await db.collection('users').doc(user.uid).get();
  } catch {
    // Not the same as "no profile": never send an existing user to onboarding.
    showScreen('auth');
    return showAuthError("Couldn't load your profile. Check your connection and reload the page.");
  }

  state.user = user;
  state.profile = doc.exists ? { ...doc.data(), uid: user.uid } : null;
  if (state.profile?.school) enterApp();
  else showScreen('onboarding');
}

// ── Firestore listeners ───────────────────────────────────────────────────

function startListeners() {
  stopListeners();
  const uid = state.user.uid;
  const docs = snap => snap.docs.map(d => ({ ...d.data(), id: d.id }));
  const failed = err => {
    if (state.user?.uid !== uid || auth.currentUser?.uid !== uid) return;   // signed out or switched account
    console.error('Firestore listener failed:', err);
    showToast("Couldn't load the latest data. Try reloading.");
  };
  const into = key => snap => { state[key] = docs(snap); rerender(); };
  const requests = db.collection('rideRequests');

  state.listeners = [
    db.collection('users').doc(uid).onSnapshot(snap => {
      if (!snap.exists) return;
      state.profile = { ...snap.data(), uid };
      rerender();
    }, failed),
    db.collection('events').orderBy('date').onSnapshot(snap => {
      state.eventsLoaded = true; into('events')(snap);
    }, failed),
    db.collection('rideOffers').onSnapshot(into('offers'), failed),
    requests.where('fromUserUid', '==', uid).onSnapshot(into('sent'), failed),
    requests.where('driverUid', '==', uid).onSnapshot(into('received'), failed),
    db.collection('redemptions').where('uid', '==', uid).onSnapshot(into('redemptions'), failed),
  ];
}

function stopListeners() {
  state.listeners.forEach(u => u()); state.listeners = [];
  // Never show one user's data to the next person signing in on this device.
  Object.assign(state, NO_DATA(), { confirm: null, editing: false });
  seatHistory.clear(); shownCredits = null;
}

// ── Auth handlers ─────────────────────────────────────────────────────────

function showAuthForm(which) {
  const signup = which === 'signup';
  $('form-signin').classList.toggle('hidden', signup);
  $('form-signup').classList.toggle('hidden', !signup);
  $('auth-swap-text').textContent = signup ? 'Already have an account?' : 'New here?';
  $('btn-swap').textContent = signup ? 'Sign in' : 'Create an account';
  clearAuthMessages();
}

async function signIn(email, password) {
  if (!isSchoolEmail(email)) return showAuthError(NOT_SCHOOL_MESSAGE);
  clearAuthMessages();
  setAuthLoading(true);
  try { await auth.signInWithEmailAndPassword(email, password); }
  catch (err) { showAuthError(friendlyError(err)); }
  finally { setAuthLoading(false); }
}

async function handleSignUp() {
  const name   = $('su-name').value.trim();
  const email  = $('su-email').value.trim();
  const school = $('su-school').value.trim();
  const year   = $('su-year').value;
  const requestedRole = document.querySelector('[name="su-role"]:checked').value;
  if (!isSchoolEmail(email)) return showAuthError(NOT_SCHOOL_MESSAGE);
  clearAuthMessages();
  setAuthLoading(true);
  state.signingUp = true;
  let user;
  try {
    user = (await auth.createUserWithEmailAndPassword(email, $('su-password').value)).user;
    await createProfile(user, { name, school, year, requestedRole });
  } catch (err) { showAuthError(friendlyError(err)); }
  finally { state.signingUp = false; setAuthLoading(false); }
  // If only the profile write failed, this lands on onboarding to finish it.
  if (user) await routeUser(user);
}

async function handleGoogleSignIn() {
  clearAuthMessages();
  try { await auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()); }
  catch (err) {
    if (/popup-closed|cancelled-popup/.test(err.code)) return;
    showAuthError(friendlyError(err));
  }
}

async function handlePasswordReset() {
  const email = $('si-email').value.trim();
  if (!email) {
    showAuthError('Type your school email first, then choose "Forgot your password?" again.');
    return $('si-email').focus();
  }
  if (!isSchoolEmail(email)) return showAuthError(NOT_SCHOOL_MESSAGE);
  clearAuthMessages();
  try { await auth.sendPasswordResetEmail(email); }
  catch (err) {
    // A missing account looks the same as success, so this never reveals who has one.
    if (!(err.code || '').includes('user-not-found')) return showAuthError(friendlyError(err));
  }
  $('auth-info').textContent = `If ${email} has an account, a reset link is on its way.`;
  $('auth-info').classList.remove('hidden');
}

async function handleOnboarding() {
  const school = $('ob-school').value.trim();
  const year   = $('ob-year').value;
  const requestedRole = document.querySelector('[name="ob-role"]:checked').value;
  try {
    if (state.profile) {
      await db.collection('users').doc(state.user.uid).update({ school, year, requestedRole });
    } else {
      const name = state.user.displayName || state.user.email.split('@')[0];
      await createProfile(state.user, { name, school, year, requestedRole });
    }
  } catch (err) {
    console.error(err);
    return showToast("Couldn't save your profile. Please try again.");
  }
  await routeUser(state.user);
}

// Everyone starts as a student. An admin approves `requestedRole` by setting
// `role` in the Firebase console; the security rules block users doing it.
function createProfile(user, { name, school, year, requestedRole }) {
  return db.collection('users').doc(user.uid).set({
    uid: user.uid, email: user.email, name, school, year,
    role: 'student', requestedRole, credits: 0,
  });
}

// ── Navigation ────────────────────────────────────────────────────────────
// Pages live in the address bar (#/event/abc), so Back and reload both work.

const PAGES = {
  events:  { title: 'Events',      render: renderEvents,  tab: 'Events' },
  event:   { title: 'Event',       render: renderEvent },
  new:     { title: 'Post an event', render: renderComposer },
  rides:   { title: 'My rides',    render: renderRides,   tab: 'My rides' },
  inbox:   { title: 'Inbox',       render: renderInbox,   tab: 'Inbox' },
  rewards: { title: 'Rewards',     render: renderRewards, tab: 'Rewards' },
  me:      { title: 'You',         render: renderMe,      tab: 'You' },
};
const scrollFor = {};   // so Back returns to the same place in the list

function enterApp() {
  showScreen('app');
  startListeners();
  readRoute();
  render();
}

function showScreen(name) {
  ['auth', 'onboarding', 'app'].forEach(s => $(`screen-${s}`).classList.toggle('hidden', s !== name));
  if (name !== 'app') document.title = 'RidePool';
}

function readRoute() {
  const [, page, id] = location.hash.split('/');
  state.view = Object.hasOwn(PAGES, page) ? page : 'events';
  if (state.view === 'event') state.eventId = decodeURIComponent(id || '');
}

window.addEventListener('hashchange', event => {
  if (!state.profile || $('screen-app').classList.contains('hidden')) return;
  scrollFor[new URL(event.oldURL).hash] = window.scrollY;
  const swap = () => {
    readRoute();
    Object.assign(state, { confirm: null, editing: false, offer: { open: false, seats: 3 } });
    render();
    window.scrollTo(0, state.view === 'event' ? 0 : scrollFor[location.hash] || 0);
  };
  if (!document.startViewTransition) swap();
  else document.startViewTransition(swap).ready.catch(() => {});   // skipped when you move on quickly
  $('content').focus({ preventScroll: true });
});

function go(hash) { location.hash = hash; }

// ── Rendering ─────────────────────────────────────────────────────────────

function render() {
  renderTopbar();
  $('content').innerHTML = PAGES[state.view].render();
  const event = state.view === 'event' && state.events.find(e => e.id === state.eventId);
  document.title = `${event ? event.name : PAGES[state.view].title} – RidePool`;
  countCredits();
}

// Live data can arrive while someone is typing: keep what they typed and
// where the cursor was.
function rerender() {
  if (!state.profile || $('screen-app').classList.contains('hidden')) return;
  const content = $('content');
  const active = document.activeElement;
  const focusKey = content.contains(active) ? active.id || active.dataset.key : null;
  const range = active?.type === 'text' || active?.type === 'search' || active?.tagName === 'TEXTAREA'
    ? [active.selectionStart, active.selectionEnd] : null;
  const fields = [...content.querySelectorAll('input[id], select[id], textarea[id]')]
    .map(el => ({ id: el.id, value: el.value, checked: el.checked }));

  render();

  fields.forEach(({ id, value, checked }) => {
    const el = $(id); if (!el) return;
    if (el.type === 'checkbox' || el.type === 'radio') el.checked = checked; else el.value = value;
  });
  if (focusKey) {
    const el = $(focusKey) || content.querySelector(`[data-key="${CSS.escape(focusKey)}"]`);
    el?.focus({ preventScroll: true });
    if (range && el?.setSelectionRange) el.setSelectionRange(...range);
  }
}

function renderTopbar() {
  const waiting = state.received.filter(r => r.status === 'pending' && isUpcoming(eventFor(r))).length;
  $('nav').innerHTML = Object.entries(PAGES).filter(([, p]) => p.tab).map(([key, p]) => `
    <a href="#/${key === 'events' ? '' : key}" ${state.view === key ? 'aria-current="page"' : ''}>
      ${icon(key)}${p.tab}${key === 'inbox' && waiting ? `<b class="count" aria-label="${waiting} waiting">${waiting}</b>` : ''}
    </a>`).join('');
  $('topbar-end').innerHTML = `
    <a class="credits num" href="#/rewards"><b data-credits>${shownCredits ?? state.profile.credits}</b> <span>credits</span></a>
    ${canPostEvents() ? `<a class="btn btn-main" href="#/new" aria-label="Post an event">${icon('plus')}<span class="post-label">Post event</span></a>` : ''}`;
}

// Credits roll to their new value, so earning and spending are both visible.
let shownCredits = null;
let creditFrame;
function countCredits() {
  const target = state.profile.credits || 0;
  const from = shownCredits ?? target;
  cancelAnimationFrame(creditFrame);
  const paint = n => { shownCredits = n; document.querySelectorAll('[data-credits]').forEach(el => { el.textContent = n; }); };
  if (from === target || matchMedia('(prefers-reduced-motion: reduce)').matches) return paint(target);
  const start = performance.now();
  const step = t => {
    const p = Math.min((t - start) / 700, 1);
    paint(Math.round(from + (target - from) * (1 - (1 - p) ** 3)));
    if (p < 1) creditFrame = requestAnimationFrame(step);
  };
  creditFrame = requestAnimationFrame(step);
}

// ── Cars with real people in them ─────────────────────────────────────────

// Remembers each car's seats, so only a seat that just changed animates, even
// if other data arrives and re-renders the page halfway through.
const seatHistory = new Map();
function liveCar(offer, seats) {
  const last = seatHistory.get(offer.id);
  const now = performance.now();
  const next = seats.map((s, i) => {
    const old = last?.[i];
    return old?.state === s.state ? old : { state: s.state, at: old ? now : -Infinity };
  });
  seatHistory.set(offer.id, next);
  const firstOpen = seats.findIndex(s => s.state === 'open');
  const you = offer.driverUid === state.profile.uid;
  return car({
    seats, driver: firstName(offer.driverName), driverIsYou: you, paint: paintFor(offer.driverUid), key: offer.id,
    title: `${you ? 'Your' : `${offer.driverName}'s`} car, ${plural(offer.seatsAvailable, 'open seat')} of ${offer.totalSeats}`,
    seatClass: i => now - next[i].at < 600 ? 'seat-new' : i === firstOpen ? 'seat-next' : '',
  });
}

// Other riders are private, so someone else's car only shows seats as taken.
function seatsForRider(offer, mine) {
  const holding = mine && mine.status !== 'declined';
  const taken = Math.max(offer.totalSeats - offer.seatsAvailable - (holding ? 1 : 0), 0);
  const seats = Array.from({ length: taken }, () => ({ state: 'taken' }));
  if (holding) seats.push({ state: mine.status === 'accepted' ? 'you' : 'you-waiting', });
  while (seats.length < offer.totalSeats) seats.push({ state: 'open' });
  return seats.slice(0, offer.totalSeats);
}

// Drivers see who is in each seat, and who is asking for one.
function seatsForDriver(offer) {
  const riders = ridersFor(offer.id);
  const seats = riders.map(r => ({ state: r.status === 'accepted' ? 'taken' : 'asking', label: firstName(r.fromUserName) }));
  while (seats.length < offer.totalSeats - offer.seatsAvailable) seats.push({ state: 'taken' });
  while (seats.length < offer.totalSeats) seats.push({ state: 'open' });
  return seats.slice(0, offer.totalSeats);
}

function ridersFor(offerId) {
  return state.received.filter(r => r.offerId === offerId && r.status !== 'declined')
    .sort((a, b) => (a.status === 'pending') - (b.status === 'pending') || toDate(a.timestamp) - toDate(b.timestamp));
}

// ── Page: events ──────────────────────────────────────────────────────────

const TAGS = ['Dance', 'Social', 'Cultural', 'Food', 'Tech', 'Club', 'Sports', 'Arts', 'Exhibition', 'Academic'];

function renderEvents() {
  return `
    <h1 class="skip">Events</h1>
    ${nextRidePanel()}${waitingPanel()}
    <section>
      <div class="filters">
        <label class="search">${icon('search')}<input type="search" id="find" placeholder="Name or place" aria-label="Search events" value="${esc(state.filter.query)}" /></label>
        <div class="segments" role="group" aria-label="Rides">
          ${[['all', 'All events'], ['open', 'Seats open'], ['none', 'Needs a driver']].map(([key, label]) => `
            <button type="button" data-action="filter-seats" data-id="${key}" data-key="seats-${key}" aria-pressed="${state.filter.seats === key}">${label}</button>`).join('')}
        </div>
        <select id="find-tag" aria-label="Kind of event">
          <option value="">Any kind</option>
          ${TAGS.map(t => `<option ${t === state.filter.tag ? 'selected' : ''}>${t}</option>`).join('')}
        </select>
      </div>
      <div id="agenda">${agenda()}</div>
    </section>`;
}

function agenda() {
  if (!state.eventsLoaded) {
    return `<div class="grid" style="margin-top:44px" aria-label="Loading events">${'<div class="bone" style="aspect-ratio:3/2"></div>'.repeat(6)}</div>`;
  }
  const { query, seats, tag } = state.filter;
  const words = query.toLowerCase().trim();
  const upcoming = state.events.filter(isUpcoming);
  const shown = upcoming.filter(e =>
    (!words || `${e.name} ${e.location}`.toLowerCase().includes(words))
    && (!tag || (e.tags || []).includes(tag))
    && (seats === 'all' || (seats === 'open' ? openSeats(e.id) > 0 : offersFor(e.id).length === 0)));

  if (!upcoming.length) return `<div class="empty"><h3>Nothing on the calendar yet</h3>
    <p>${canPostEvents() ? "You can post the first one, and people will be able to offer rides to it." : 'When a club or the school posts an event, it shows up here.'}</p>
    ${canPostEvents() ? '<a class="btn btn-main" href="#/new">Post an event</a>' : ''}</div>`;
  if (!shown.length) return `<div class="empty"><h3>No events match</h3><p>Try a shorter search, or look at everything.</p>
    <button class="btn btn-line" data-action="clear-filter">Show all ${upcoming.length} events</button></div>`;

  const groups = [['Next 7 days', 7], ['Next 30 days', 30], ['Later', Infinity]].map(([title, limit], i, all) =>
    [title, shown.filter(e => { const d = daysAway(toDate(e.date)); return d < limit && d >= (all[i - 1]?.[1] ?? -Infinity); })])
    .filter(([, events]) => events.length);
  return groups.map(([title, events], i) => `<h2 class="when">${title}</h2>
    <div class="grid ${i === 0 && events.length > 1 ? 'grid-lead' : ''}">${events.map((e, n) => eventCard(e, i === 0 && n === 0)).join('')}</div>`).join('');
}

function eventCard(e, lead) {
  const plan = myPlan(e.id), date = toDate(e.date), near = daysAway(date);
  const day = near === 0 ? 'Today' : near === 1 ? 'Tomorrow' : date.toLocaleDateString('en-US', { weekday: 'long' });
  const mine = plan?.kind === 'driving' ? "You're driving" : plan?.kind === 'accepted' ? `Riding with ${esc(firstName(plan.driverName))}` : '';
  return `
    <a class="event" href="#/event/${encodeURIComponent(e.id)}">
      <div class="event-pic ${e.id === state.eventId ? 'vt-poster' : ''}">${eventArt(e, lead ? '(max-width: 700px) 100vw, 780px' : '(max-width: 700px) 100vw, 400px')}
        <div class="date" aria-hidden="true"><b class="num">${date.getDate()}</b><span>${date.toLocaleDateString('en-US', { month: 'short' })}</span></div>
        ${mine ? `<span class="yours">${mine}</span>` : ''}</div>
      <h3>${esc(e.name)}</h3>
      <p>${day} at ${fmtTime(e.date)}, ${esc(e.location)}</p>
      ${mine ? '' : `<p class="event-seats">${seatSummary(e)}</p>`}
    </a>`;
}

function seatSummary(e) {
  const plan = myPlan(e.id);
  if (plan?.kind === 'pending') return `Waiting for ${esc(firstName(plan.driverName))} to answer`;
  const cars = offersFor(e.id), open = openSeats(e.id);
  if (!cars.length) return 'Needs a driver';
  if (!open) return cars.length > 1 ? `All ${cars.length} cars are full` : 'The only car is full';
  return `${plural(open, 'seat')} open in ${plural(cars.length, 'car')}`;
}

// The next thing you're actually going to, with you in your seat.
function nextRidePanel() {
  if (!state.eventsLoaded) return '<div class="bone" style="height:400px;margin-bottom:44px"></div>';
  const event = state.events.filter(isUpcoming).find(e => ['driving', 'accepted'].includes(myPlan(e.id)?.kind));
  if (!event) {
    const pick = state.events.find(e => isUpcoming(e) && openSeats(e.id) > 0);
    return `<section class="next next-none"><div class="next-art"><img src="art/road.webp" alt="" />
      <div><h1>${pick ? `${plural(openSeats(pick.id), 'seat')} open to ${esc(pick.name)}` : 'Nobody is driving yet'}</h1>
        <p>${pick ? `${fmtWhen(pick.date)}, ${esc(pick.location)}` : 'Pick an event and offer the first seat.'}</p>
        ${pick ? `<a class="btn btn-seat" href="#/event/${encodeURIComponent(pick.id)}">See who's driving</a>` : ''}</div></div></section>`;
  }
  const { kind, offer, request } = myPlan(event.id);
  const riders = ridersFor(offer.id).filter(r => r.status === 'accepted');
  return `<a class="next" href="#/event/${encodeURIComponent(event.id)}">
    <div class="next-art">${eventArt(event, '(max-width: 700px) 100vw, 720px')}
      <div><h1>${esc(event.name)}</h1><p>${fmtWhen(event.date)}<br>${esc(event.location)}</p></div></div>
    <div class="next-car"><div class="bay">${liveCar(offer, kind === 'driving' ? seatsForDriver(offer) : seatsForRider(offer, request))}</div>
      <div class="next-foot">${kind === 'driving'
        ? `<b>You're driving</b>${riders.length ? `${esc(capitalize(listNames(riders.map(r => firstName(r.fromUserName)))))}` : 'Nobody is confirmed yet'}`
        : `<b>${esc(firstName(offer.driverName))} is driving you</b>${esc(offer.notes)}`}</div></div>
  </a>`;
}

function waitingPanel() {
  const waiting = pendingAsks();
  if (!waiting.length) return '';
  return `<section class="asks-now"><div class="block-title"><h2>Asking you for a seat</h2></div>${waiting.slice(0, 3).map(r => askRow(r, true)).join('')}
    ${waiting.length > 3 ? `<p style="padding-top:12px"><a class="link" href="#/inbox">See all ${waiting.length}</a></p>` : ''}</section>`;
}

function pendingAsks() {
  return state.received.filter(r => r.status === 'pending' && isUpcoming(eventFor(r)))
    .sort((a, b) => toDate(eventFor(a).date) - toDate(eventFor(b).date));
}

function askRow(r, withEvent) {
  return `<div class="ask">
    <div class="person" aria-hidden="true">${esc(initials(r.fromUserName))}</div>
    <div><h3>${esc(r.fromUserName || 'Someone')}</h3>
      <p>${withEvent ? `${esc(eventFor(r)?.name || 'An event')}, ` : ''}${withEvent ? fmtRelative(r.timestamp).toLowerCase() : `Asked ${fmtRelative(r.timestamp).toLowerCase()}`}</p></div>
    ${r.status === 'pending'
      ? `<div class="ask-answer"><button class="btn btn-main" data-action="accept" data-id="${esc(r.id)}">Accept</button>
         <button class="btn btn-line" data-action="decline" data-id="${esc(r.id)}">Decline</button></div>`
      : `<div class="ask-state status status-${r.status}">${r.status === 'accepted' ? 'Riding with you' : 'Declined'}</div>`}
  </div>`;
}

// ── Page: one event ───────────────────────────────────────────────────────

function renderEvent() {
  const e = state.events.find(ev => ev.id === state.eventId);
  const back = `<a class="back" href="#/">${icon('back')}Events</a>`;
  if (!e) return state.eventsLoaded
    ? `${back}<div class="empty"><h3>This event isn't here any more</h3><p>It may have been removed by whoever posted it.</p></div>`
    : `${back}<div class="bone" style="height:460px"></div>`;

  const mine = state.offers.find(o => o.eventId === e.id && o.driverUid === state.profile.uid);
  const cars = offersFor(e.id).filter(o => o !== mine);
  // The car I'm in, or asked to be in, comes first. Drivers who said no go last.
  const place = o => ({ accepted: 0, pending: 0, declined: 2 })[sentFor(o.id)?.status] ?? 1;
  const ranked = rankOffers(cars).sort((a, b) => place(a) - place(b));
  const past = !isUpcoming(e);
  const canOffer = !mine && !past && !['accepted', 'pending'].includes(myPlan(e.id)?.kind);
  const formOpen = canOffer && (state.offer.open || !cars.length);

  return `${back}
    <div class="poster vt-poster">${eventArt(e, '(max-width: 700px) 160vw, 1200px')}
      <div><h1>${esc(e.name)}</h1><p>${fmtWhen(e.date)}<br>${esc(e.location)}</p></div></div>
    <div class="columns">
      <section>
        ${mine ? ownCar(mine, past) : ''}
        <div class="rides-head"><h2>${mine ? 'Other cars going' : past ? 'Cars that went' : 'Cars going'}</h2>
          ${canOffer && !formOpen ? `<button class="btn btn-line" data-action="open-offer">Offer a ride</button>` : ''}</div>
        ${formOpen ? offerForm(e, cars.length) : ''}
        ${ranked.map(o => rideRow(o, past)).join('')
          || (mine || past ? `<p class="muted">${past ? 'Nobody offered a ride to this one.' : "You're the only one driving so far."}</p>` : '')}
      </section>
      <aside class="about">
        <h2>About</h2>
        <p>${esc(e.description) || 'No details yet.'}</p>
        ${past ? '' : `<button class="btn btn-line" data-action="calendar" data-id="${esc(e.id)}">${icon('calendar')}Add to calendar</button>`}
      </aside>
    </div>`;
}

function rideRow(offer, past) {
  const mine = sentFor(offer.id);
  const holding = mine && mine.status !== 'declined';
  const driving = offersFor(offer.eventId).some(o => o.driverUid === state.profile.uid);
  const elsewhere = !mine && state.sent.some(r => r.eventId === offer.eventId && r.status !== 'declined' && state.offers.some(o => o.id === r.offerId));
  const open = offer.seatsAvailable;
  const name = esc(firstName(offer.driverName || 'Driver'));
  const action = past ? ''
    : mine?.status === 'accepted' ? `<span class="yours">You're riding with ${name}</span>`
    : mine?.status === 'pending' ? `<b class="wait">Waiting for ${name} to answer</b>`
    : mine ? `<b class="status status-declined">${name} couldn't take you</b>`
    : !open || elsewhere || driving ? ''
    : `<button class="btn btn-seat" data-action="request-ride" data-id="${esc(offer.id)}">Ask for a seat</button>`;
  const room = open ? `${open} of ${plural(offer.totalSeats, 'seat')} open` : 'Every seat is taken';
  return `<article class="ride ${!open && !holding ? 'ride-full' : ''}">
    <div class="bay">${liveCar(offer, seatsForRider(offer, mine))}</div>
    <div class="ride-text"><h3>${esc(offer.driverName || 'Driver')}</h3>
      ${offer.notes ? `<p>${esc(offer.notes)}</p>` : ''}<p class="muted">${room}</p>${action}</div></article>`;
}

function ownCar(offer, past) {
  const riders = ridersFor(offer.id);
  const confirming = state.confirm === `remove-offer:${offer.id}`;
  const waiting = riders.filter(r => r.status === 'pending').length;
  return `<section class="own" aria-label="Your car">
    <div class="own-top"><div class="bay">${liveCar(offer, seatsForDriver(offer))}</div>
      <div class="ride-text"><h2>${past ? 'You drove' : "You're driving"}</h2>
        <p>${esc(offer.notes) || (past ? '' : 'No pickup note. Riders can only see your name.')}</p>
        <p class="muted">${offer.seatsAvailable ? `${plural(offer.seatsAvailable, 'seat')} still open` : waiting ? 'Every seat is asked for' : 'Every seat is taken'}</p>
        ${past ? '' : `<button class="btn ${confirming ? 'btn-danger' : 'btn-line'}" data-action="remove-offer" data-id="${esc(offer.id)}" data-key="remove-offer">
            ${confirming ? (riders.length ? `Yes, cancel on ${plural(riders.length, 'rider')}` : 'Yes, cancel my car') : "I can't drive any more"}</button>`}
      </div></div>
    ${riders.length ? `<div class="asks">${[...riders].sort((a, b) => (b.status === 'pending') - (a.status === 'pending')).map(r => askRow(r)).join('')}</div>` : ''}
  </section>`;
}

function offerForm(e, others) {
  const { seats } = state.offer;
  return `<form class="own" data-form="offer" data-id="${esc(e.id)}"><div class="own-top">
      <div class="bay">${car({ seats: Array.from({ length: seats }, () => ({ state: 'open' })), driverIsYou: true, paint: paintFor(state.profile.uid), title: `Your car with ${plural(seats, 'seat')} to offer` })}</div>
      <div class="offer-fields form">
        <h2>${others ? 'Offer seats in your car' : 'Nobody is driving yet. Can you?'}</h2>
        <fieldset><legend>How many people can you take?</legend>
          <div class="seat-count">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-action="offer-seats" data-id="${n}" data-key="offer-${n}" aria-pressed="${n === seats}" aria-label="${plural(n, 'seat')}">${n}</button>`).join('')}</div></fieldset>
        <label class="field">Where and when you're leaving<input type="text" id="offer-note" maxlength="300" placeholder="Student lot, 6:15" autocomplete="off" /></label>
        <div class="actions" style="margin-top:4px"><button class="btn btn-seat" type="submit">Offer ${plural(seats, 'seat')}</button>
          ${others ? '<button class="btn btn-line" type="button" data-action="close-offer">Not now</button>' : ''}</div>
      </div>
    </div></form>`;
}

// ── Page: my rides ────────────────────────────────────────────────────────

function renderRides() {
  const trips = [
    ...state.offers.filter(o => o.driverUid === state.profile.uid).map(offer => ({ offer, event: eventFor(offer) })),
    ...state.sent.map(request => ({ request, offer: state.offers.find(o => o.id === request.offerId), event: eventFor(request) })),
  ].filter(t => t.event).sort((a, b) => toDate(a.event.date) - toDate(b.event.date));
  const upcoming = trips.filter(t => isUpcoming(t.event));
  const past = trips.filter(t => !isUpcoming(t.event) && (!t.request || t.request.status === 'accepted')).reverse();

  return `<div class="trips"><h1>My rides</h1><div>
    ${upcoming.length ? upcoming.map(tripRow).join('') : `<div class="empty"><h3>No rides coming up</h3>
      <p>Ask for a seat, or offer the empty ones in your car. You earn 10 credits for each person you drive.</p><a class="btn btn-main" href="#/">Find an event</a></div>`}</div>
    ${past.length ? `<section class="section"><div class="block-title"><h2>Past rides</h2></div>${past.map(({ event, request, offer }) => {
      const drove = ridersFor(offer?.id).length;
      return `<div class="past">${eventArt(event, '84px')}<div><b>${esc(event.name)}</b><br><span>${fmtDate(event.date)}</span></div>
        <span>${request ? `Rode with ${esc(firstName(offer?.driverName || 'someone'))}` : `Drove ${plural(drove, 'person', 'people')}`}</span></div>`;
    }).join('')}</section>` : ''}</div>`;
}

function tripRow({ event, offer, request }) {
  const link = `#/event/${encodeURIComponent(event.id)}`;
  const name = esc(firstName(offer?.driverName || 'The driver'));
  let picture, line;
  if (!request) {
    const waiting = ridersFor(offer.id).filter(r => r.status === 'pending').length;
    picture = `<div class="bay">${liveCar(offer, seatsForDriver(offer))}</div>`;
    line = `<p class="muted">${waiting ? `${plural(waiting, 'person', 'people')} waiting for your answer` : `${plural(offer.seatsAvailable, 'seat')} open`}</p><span class="yours">You're driving</span>`;
  } else if (request.status === 'declined' || !offer) {
    const open = openSeats(event.id);
    picture = `<div class="trip-gap">${eventArt(event, '(max-width: 700px) 100vw, 420px')}</div>`;
    line = `<p class="status-declined">${offer ? `${name} couldn't take you` : 'That ride was cancelled'}</p><a class="btn btn-line" href="${link}">${open ? `See ${plural(open, 'open seat')}` : 'Look for another car'}</a>`;
  } else {
    picture = `<div class="bay">${liveCar(offer, seatsForRider(offer, request))}</div>`;
    line = request.status === 'accepted' ? `<span class="yours">Riding with ${name}</span>` : `<b class="wait">Waiting for ${name} to answer</b>`;
  }
  return `<article class="ride trip"><a class="trip-pic" href="${link}" tabindex="-1" aria-hidden="true">${picture}</a>
    <div class="ride-text"><h3><a href="${link}">${esc(event.name)}</a></h3><p>${fmtWhen(event.date)}</p>
      ${request && offer && request.status !== 'declined' && offer.notes ? `<p class="muted">${esc(offer.notes)}</p>` : ''}${line}</div></article>`;
}

// ── Page: inbox ───────────────────────────────────────────────────────────

function renderInbox() {
  const waiting = pendingAsks();
  const soon = state.events.filter(e => isUpcoming(e) && toDate(e.date) - Date.now() < 48 * 36e5 && ['driving', 'accepted'].includes(myPlan(e.id)?.kind));
  const news = [
    ...state.sent.filter(r => r.status !== 'pending').map(r => {
      const driver = esc(firstName(state.offers.find(o => o.id === r.offerId)?.driverName || 'The driver'));
      return { r, text: r.status === 'accepted' ? `<b>${driver} saved you a seat</b>` : `<b>${driver} couldn't take you</b>` };
    }),
    ...state.received.filter(r => r.status !== 'pending').map(r => ({ r, text: `<b>You ${r.status === 'accepted' ? 'said yes to' : 'declined'} ${esc(r.fromUserName)}</b>` })),
  ].filter(n => eventFor(n.r)).sort((a, b) => toDate(b.r.timestamp) - toDate(a.r.timestamp)).slice(0, 20);

  if (!waiting.length && !soon.length && !news.length) return `<div class="trips"><h1>Inbox</h1><div class="empty"><h3>Nothing yet</h3>
    <p>When someone asks for a seat in your car, or a driver answers you, it lands here.</p></div></div>`;

  return `<div class="trips"><div class="head"><h1>Inbox</h1></div>
    ${waiting.length ? `<section><div class="block-title"><h2>Waiting for your answer</h2></div>${waiting.map(r => askRow(r, true)).join('')}</section>` : ''}
    ${soon.length ? `<section class="${waiting.length ? 'section' : ''}"><div class="block-title"><h2>Coming up</h2></div>${soon.map(e => {
      const plan = myPlan(e.id);
      return `<a class="past" href="#/event/${encodeURIComponent(e.id)}">${eventArt(e, '84px')}<div><b>${esc(e.name)}</b><br><span>${fmtWhen(e.date)}</span></div><span>${plan.kind === 'driving' ? "You're driving" : `With ${esc(firstName(plan.driverName))}`}</span></a>`;
    }).join('')}</section>` : ''}
    ${news.length ? `<section class="${waiting.length || soon.length ? 'section' : ''}"><div class="block-title"><h2>Earlier</h2></div>${news.map(({ r, text }) => `
      <a class="past" href="#/event/${encodeURIComponent(r.eventId)}">${eventArt(eventFor(r), '84px')}<div>${text}<br><span>${esc(eventFor(r).name)}</span></div><span>${fmtRelative(r.timestamp)}</span></a>`).join('')}</section>` : ''}
  </div>`;
}

// ── Page: rewards ─────────────────────────────────────────────────────────

// Prices are also enforced in firestore.rules (redemptions). Keep both in sync.
const SHOP_ITEMS = [
  { id: 3, name: 'Sticker pack',  credits: 30 },
  { id: 6, name: 'Phone stand',   credits: 50 },
  { id: 2, name: 'Water bottle',  credits: 75 },
  { id: 1, name: 'School hoodie', credits: 150 },
  { id: 4, name: '$10 gift card', credits: 200 },
  { id: 5, name: 'Backpack',      credits: 300 },
];

function renderRewards() {
  const have = state.profile.credits || 0;
  const orders = [...state.redemptions].sort((a, b) => toDate(b.createdAt) - toDate(a.createdAt));
  return `<h1>Rewards</h1>
    <p class="balance">You have <b class="num"><span data-credits>${shownCredits ?? have}</span> credits</b>. You earn 10 for every person you say yes to.</p>
    <div class="rewards">${SHOP_ITEMS.map(item => {
      const short = item.credits - have;
      const confirming = state.confirm === `redeem:${item.id}`;
      return `<article class="reward">
        <div class="reward-pic">${rewardArt(item.id)}</div>
        <div class="reward-line"><h3>${item.name}</h3><span class="num">${item.credits} credits</span></div>
        ${short > 0 ? `<p>${short} to go. That's ${plural(Math.ceil(short / 10), 'more rider')}.</p>`
          : `<button class="btn ${confirming ? 'btn-seat' : 'btn-main'}" data-action="redeem" data-id="${item.id}" data-key="redeem-${item.id}">${confirming ? `Spend ${item.credits} credits?` : 'Redeem'}</button>`}
      </article>`;
    }).join('')}</div>
    ${orders.length ? `<section class="section trips"><div class="block-title"><h2>What you've redeemed</h2></div>${orders.map(o => `
      <div class="past"><div><b>${esc(SHOP_ITEMS.find(i => String(i.id) === o.itemId)?.name || 'Reward')}</b><br><span>${fmtDate(o.createdAt)}</span></div>
        <span>${o.status === 'pending' ? 'Being prepared' : esc(capitalize(o.status))}</span></div>`).join('')}</section>` : ''}`;
}

// ── Page: you ─────────────────────────────────────────────────────────────

const ROLE_NAMES = { student: 'Student', staff: 'Staff or faculty', studentRep: 'Student rep or club organizer' };
const YEARS = ['Freshman', 'Sophomore', 'Junior', 'Senior', 'Graduate Student', 'Faculty / Staff'];

function renderMe() {
  const p = state.profile;
  const waiting = p.role === 'student' && p.requestedRole && p.requestedRole !== 'student';
  const done = r => r.status === 'accepted' && eventFor(r) && !isUpcoming(eventFor(r));
  const head = `<div class="me-head"><div class="person person-you" aria-hidden="true">${esc(initials(p.name))}</div>
    <div><h1>${esc(p.name)}</h1><p>${esc(p.email)}</p></div></div>`;
  if (state.editing) return `<div class="narrow">${head}<form class="form" data-form="profile">
      <label class="field">Name<input type="text" id="me-name" maxlength="80" required value="${esc(p.name)}" /></label>
      <label class="field">School<input type="text" id="me-school" maxlength="120" required value="${esc(p.school)}" /></label>
      <label class="field">Year<select id="me-year">${[...new Set([p.year, ...YEARS].filter(Boolean))].map(y => `<option ${y === p.year ? 'selected' : ''}>${esc(y)}</option>`).join('')}</select></label>
      <div class="actions" style="margin-top:4px"><button class="btn btn-main" type="submit">Save</button><button class="btn btn-line" type="button" data-action="edit-profile">Cancel</button></div>
    </form></div>`;
  return `<div class="me">${head}<div class="columns"><div>
    ${waiting ? `<p class="note" style="margin-bottom:22px">You asked to post events as a ${ROLE_NAMES[p.requestedRole]?.toLowerCase()}. Someone at your school still needs to approve it.</p>` : ''}
    <dl class="facts">
      <div><dt>School</dt><dd>${esc(p.school)}</dd></div>
      <div><dt>Year</dt><dd>${esc(p.year || 'Not set')}</dd></div>
      <div><dt>Role</dt><dd>${ROLE_NAMES[p.role] || 'Student'}</dd></div>
      <div><dt>People you've driven</dt><dd class="num">${state.received.filter(done).length}</dd></div>
      <div><dt>Rides you've taken</dt><dd class="num">${state.sent.filter(done).length}</dd></div>
    </dl>
    <div class="actions"><button class="btn btn-line" data-action="edit-profile">Edit details</button><button class="btn btn-line" data-action="sign-out">Sign out</button></div></div>
    <figure class="my-car"><div class="bay">${car({ seats: Array(4).fill({ state: 'open' }), driverIsYou: true, paint: paintFor(state.user.uid), title: 'Your car' })}</div>
      <figcaption>This is your car when you drive. Riders see it on the event page.</figcaption></figure>
  </div></div>`;
}

async function saveProfile() {
  const name = $('me-name').value.trim(), school = $('me-school').value.trim();
  if (!name || !school) return;
  try {
    await db.collection('users').doc(state.user.uid).update({ name, school, year: $('me-year').value || '' });
    state.editing = false; rerender(); showToast('Saved');
  } catch (err) { actionFailed(err, "Couldn't save that. Please try again."); }
}

// ── Page: post an event ───────────────────────────────────────────────────

function renderComposer() {
  const back = `<a class="back" href="#/">${icon('back')}Events</a>`;
  if (!canPostEvents()) return `${back}<div class="empty"><h3>Posting needs approval</h3>
    <p>Only staff and approved student reps can post events. You can still offer a ride to any event.</p></div>`;
  return `${back}<h1 style="margin-bottom:24px">Post an event</h1>
    <div class="composer">
      <form class="form" data-form="event" id="event-form">
        <label class="field">Name<input type="text" id="ev-name" maxlength="120" required autocomplete="off" /></label>
        <div class="field-pair">
          <label class="field">Date<input type="date" id="ev-date" required min="${isoDay(new Date())}" /></label>
          <label class="field">Starts at<input type="time" id="ev-time" value="18:00" required /></label></div>
        <label class="field">Place<input type="text" id="ev-place" maxlength="160" required autocomplete="off" /></label>
        <label class="field">What should people know?<textarea id="ev-about" maxlength="2000"></textarea></label>
        <fieldset><legend>Kind of event</legend><div class="tags">${TAGS.map(t => `<label><input type="checkbox" name="tag" id="tag-${t}" value="${t}" /><span>${t}</span></label>`).join('')}</div><p class="hint" style="margin-top:10px">The picture follows the name and kind.</p></fieldset>
        <button type="submit" class="btn btn-main">Post event</button>
      </form>
      <div id="preview" aria-hidden="true">${posterPreview()}</div>
    </div>`;
}

function posterPreview() {
  const form = $('event-form');
  const picked = name => form ? [...form.querySelectorAll(`[name="${name}"]:checked`)].map(i => i.value) : [];
  const get = (id, fallback) => (form && $(id).value.trim()) || fallback;
  const when = form && $('ev-date').value ? fmtWhen(new Date(`${$('ev-date').value}T${$('ev-time').value || '18:00'}`)) : 'Date and time';
  return `<div class="poster">${eventArt({ name: get('ev-name', ''), tags: picked('tag') }, '(max-width: 1000px) 100vw, 600px')}
    <div><h1>${esc(get('ev-name', 'Your event'))}</h1><p>${when}<br>${esc(get('ev-place', 'Place'))}</p></div></div>`;
}

async function postEvent() {
  const date = new Date(`${$('ev-date').value}T${$('ev-time').value}`);
  if (date < Date.now()) return showToast('That time has already passed. Pick a later one.');
  const event = {
    name:         $('ev-name').value.trim(),
    date:         firebase.firestore.Timestamp.fromDate(date),
    location:     $('ev-place').value.trim(),
    description:  $('ev-about').value.trim(),
    tags:         [...document.querySelectorAll('[name="tag"]:checked')].map(i => i.value),
    colorTheme:   'cool',   // required by firestore.rules; older app versions draw with it
    organizerUid: state.profile.uid,
    isFeatured:   false,
  };
  if (!event.name || !event.location) return showToast('Add a name and a place first.');
  try {
    const { id } = await db.collection('events').add(event);
    showToast('Your event is up');
    go(`#/event/${id}`);
  } catch (err) { actionFailed(err, "Couldn't post the event. Please try again."); }
}

// ── What buttons do ───────────────────────────────────────────────────────
// Rendered HTML uses data-action instead of inline onclick, so user data is
// never placed inside JavaScript.

// Things that can't be undone need a second tap on the same button.
let confirmTimer;
function confirmed(key) {
  clearTimeout(confirmTimer);
  if (state.confirm === key) { state.confirm = null; return true; }
  state.confirm = key; rerender();
  confirmTimer = setTimeout(() => { state.confirm = null; rerender(); }, 5000);
  return false;
}

const ACTIONS = {
  'filter-seats':  d => { state.filter.seats = d.id; rerender(); },
  'clear-filter':  () => { state.filter = { query: '', seats: 'all', tag: '' }; render(); },
  'open-offer':    () => { state.offer.open = true; rerender(); $('offer-note').focus(); },
  'close-offer':   () => { state.offer.open = false; rerender(); },
  'offer-seats':   d => { state.offer.seats = Number(d.id); rerender(); },
  'remove-offer':  d => confirmed(`remove-offer:${d.id}`) && removeMyOffer(d.id),
  'request-ride':  d => requestRide(d.id),
  'accept':        d => acceptRequest(d.id),
  'decline':       d => declineRequest(d.id),
  'redeem':        d => confirmed(`redeem:${d.id}`) && redeemItem(d.id),
  'calendar':      d => downloadCalendar(d.id),
  'edit-profile':  () => { state.editing = !state.editing; render(); },
  'sign-out':      () => handleSignOut(),
};
const FORMS = {
  'offer':   form => registerDriver(form.dataset.id),
  'profile': saveProfile,
  'event':   postEvent,
};

document.addEventListener('click', async e => {
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  el.disabled = true;   // no double submits
  try { await ACTIONS[el.dataset.action](el.dataset); }
  finally { el.disabled = false; }
});

document.addEventListener('submit', async e => {
  e.preventDefault();
  const submit = FORMS[e.target.dataset.form] || AUTH_FORMS[e.target.id];
  const button = e.target.querySelector('[type="submit"]');
  if (!submit || button.disabled) return;
  button.disabled = true;
  try { await submit(e.target); }
  finally { button.disabled = false; }
});

document.addEventListener('input', e => {
  if (e.target.closest('#event-form')) $('preview').innerHTML = posterPreview();
  if (e.target.id === 'find') state.filter.query = e.target.value;
  else if (e.target.id === 'find-tag') state.filter.tag = e.target.value;
  else return;
  $('agenda').innerHTML = agenda();
});

const AUTH_FORMS = {
  'form-signin':     () => signIn($('si-email').value.trim(), $('si-password').value),
  'form-signup':     handleSignUp,
  'form-onboarding': handleOnboarding,
};
$('btn-swap').addEventListener('click', () => showAuthForm($('form-signup').classList.contains('hidden') ? 'signup' : 'signin'));
$('btn-google').addEventListener('click', handleGoogleSignIn);
$('btn-reset').addEventListener('click', handlePasswordReset);

// Local testing only: sign in as any of the demo people with one click.
if (LOCAL_TEST) {
  fetch('dev/accounts.json').then(r => r.json()).then(({ password, accounts }) => {
    $('test-accounts').innerHTML = `<section class="test-accounts"><h2>Test accounts</h2>${accounts.map((a, i) =>
      `<button type="button" data-test="${i}"><b>${esc(a.name)}</b>${esc(a.about)}</button>`).join('')}</section>`;
    $('test-accounts').addEventListener('click', e => {
      const a = accounts[e.target.closest('[data-test]')?.dataset.test];
      if (a) signIn(a.email, password);
    });
  }).catch(() => {});
}

// ── Actions ───────────────────────────────────────────────────────────────

const now = () => firebase.firestore.FieldValue.serverTimestamp();
const offerRef   = id => db.collection('rideOffers').doc(id);
const requestRef = id => db.collection('rideRequests').doc(id);

// An error whose message is safe to show to the user.
function userError(message) { return Object.assign(new Error(message), { friendly: true }); }
function actionFailed(err, fallback) {
  if (!err.friendly) console.error(err);
  showToast(err.friendly ? err.message : fallback);
}

async function registerDriver(eventId) {
  const { seats } = state.offer;
  try {
    await db.collection('rideOffers').add({
      eventId, driverUid: state.profile.uid, driverName: state.profile.name,
      seatsAvailable: seats, totalSeats: seats, notes: $('offer-note').value.trim(), createdAt: now(),
    });
    state.offer.open = false; rerender();
    showToast("You're driving. Requests will show up in your inbox.");
  } catch (err) { actionFailed(err, "Couldn't add your car. Please try again."); }
}

// Removing an offer also declines its riders, so nobody waits on a missing car.
async function removeMyOffer(offerId) {
  try {
    const batch = db.batch();
    state.received
      .filter(r => r.offerId === offerId && r.status !== 'declined')
      .forEach(r => batch.update(requestRef(r.id), { status: 'declined' }));
    batch.delete(offerRef(offerId));
    await batch.commit();
    showToast('Your car is off the list');
  } catch (err) { actionFailed(err, "Couldn't cancel your car. Please try again."); }
}

// The request ID is offerId_riderUid, so a rider can only request a ride once.
async function requestRide(offerId) {
  const { uid, name } = state.profile;
  try {
    await db.runTransaction(async tx => {
      const offer = (await tx.get(offerRef(offerId))).data();
      if (!offer || offer.seatsAvailable < 1) throw userError('Someone just took the last seat.');
      tx.set(requestRef(`${offerId}_${uid}`), {
        fromUserUid: uid, fromUserName: name, driverUid: offer.driverUid,
        offerId, eventId: offer.eventId, status: 'pending', timestamp: now(),
      });
      tx.update(offerRef(offerId), { seatsAvailable: offer.seatsAvailable - 1 });
    });
    showToast('Asked. You\'ll hear back in your inbox.');
  } catch (err) { actionFailed(err, "Couldn't ask for that seat. Please try again."); }
}

async function acceptRequest(requestId) {
  const userRef = db.collection('users').doc(state.profile.uid);
  try {
    await db.runTransaction(async tx => {
      const credits = (await tx.get(userRef)).data().credits;
      tx.update(requestRef(requestId), { status: 'accepted' });
      tx.update(userRef, { credits: credits + 10, lastCreditRequest: requestId });
    });
    showToast('They\'re in. You earned 10 credits.');
  } catch (err) { actionFailed(err, "That didn't go through. Please try again."); }
}

async function declineRequest(requestId) {
  const { offerId } = state.received.find(r => r.id === requestId);
  try {
    await db.runTransaction(async tx => {
      const offer = (await tx.get(offerRef(offerId))).data();
      tx.update(requestRef(requestId), { status: 'declined' });
      if (offer) {
        tx.update(offerRef(offerId), { seatsAvailable: Math.min(offer.seatsAvailable + 1, offer.totalSeats) });
      }
    });
    showToast('Declined. The seat is open again.');
  } catch (err) { actionFailed(err, "That didn't go through. Please try again."); }
}

// Records the redemption and spends the credits together. Redemptions start as
// `pending` so an admin can see and fulfil them in the Firebase console.
async function redeemItem(id) {
  const item = SHOP_ITEMS.find(i => String(i.id) === id);
  const userRef = db.collection('users').doc(state.user.uid);
  const redemption = db.collection('redemptions').doc();
  try {
    await db.runTransaction(async tx => {
      const credits = (await tx.get(userRef)).data().credits;
      if (credits < item.credits) throw userError("You don't have enough credits for that.");
      tx.set(redemption, {
        uid: state.user.uid, itemId: String(item.id), cost: item.credits,
        status: 'pending', createdAt: now(),
      });
      tx.update(userRef, { credits: credits - item.credits, lastRedemption: redemption.id });
    });
    showToast(`${item.name} redeemed. It's listed further down this page.`);
  } catch (err) { actionFailed(err, "Couldn't redeem that. You haven't been charged."); }
}

async function handleSignOut() {
  stopListeners();
  history.replaceState(null, '', location.pathname + location.search);
  await auth.signOut();
}

function downloadCalendar(id) {
  const e = state.events.find(ev => ev.id === id);
  const stamp = d => d.toISOString().replace(/[-:]|\.\d+/g, '');
  const text = s => String(s || '').replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
  const start = toDate(e.date);
  const file = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//RidePool//EN', 'BEGIN:VEVENT',
    `UID:${id}@ridepool`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(new Date(+start + 2 * 36e5))}`,
    `SUMMARY:${text(e.name)}`, `LOCATION:${text(e.location)}`, `DESCRIPTION:${text(e.description)}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const link = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(new Blob([file], { type: 'text/calendar' })), download: `${e.name.replace(/[^\w ]+/g, '').trim() || 'event'}.ics`,
  });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// ── Matching (mirrors MatchingService.swift) ──────────────────────────────

function rankOffers(offers) {
  const score = o => {
    const free = o.seatsAvailable / o.totalSeats;
    return Math.min(o.seatsAvailable, 4) * 10 + (free > 0.75 ? 10 : free > 0.25 ? 30 : 15) + ((o.notes || '').length > 10 ? 20 : 0);
  };
  return [...offers].sort((a, b) => score(b) - score(a) || (a.id < b.id ? -1 : 1));
}

// ── Looking things up ─────────────────────────────────────────────────────

const eventFor   = item => state.events.find(e => e.id === item.eventId);
const offersFor  = eventId => state.offers.filter(o => o.eventId === eventId);
const sentFor    = offerId => state.sent.find(r => r.offerId === offerId);
const openSeats  = eventId => offersFor(eventId).filter(o => o.driverUid !== state.profile.uid).reduce((n, o) => n + o.seatsAvailable, 0);
// An event stays listed for a few hours after it starts, for the ride home.
const isUpcoming = event => !!event && toDate(event.date) > Date.now() - 3 * 36e5;

// How I'm getting to an event: driving, accepted, pending, or nothing yet.
function myPlan(eventId) {
  const driving = offersFor(eventId).find(o => o.driverUid === state.profile.uid);
  if (driving) return { kind: 'driving', offer: driving, driverName: driving.driverName };
  const rides = state.sent.filter(r => r.eventId === eventId && r.status !== 'declined')
    .map(request => ({ kind: request.status, request, offer: state.offers.find(o => o.id === request.offerId) }))
    .filter(r => r.offer);
  const ride = rides.find(r => r.kind === 'accepted') || rides[0];
  return ride && { ...ride, driverName: ride.offer.driverName };
}

function canPostEvents() { return ['staff', 'studentRep'].includes(state.profile?.role); }

// ── Words and dates ───────────────────────────────────────────────────────

const firstName = name => (name || '').trim().split(/\s+/)[0] || '';
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const capitalize = s => s ? s[0].toUpperCase() + s.slice(1) : '';
const listNames = names => `with ${names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`}`;

// Server timestamps are briefly null on the client that wrote them.
function toDate(ts) { return ts?.toDate ? ts.toDate() : new Date(ts ?? Date.now()); }
const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const daysAway = d => Math.round((startOfDay(d) - startOfDay(new Date())) / 864e5);
const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayKey = e => isoDay(toDate(e.date));

function fmtTime(ts) { return toDate(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); }
function fmtWhen(ts) {
  const d = toDate(ts), away = daysAway(d);
  const day = away === 0 ? (d.getHours() >= 17 ? 'Tonight' : 'Today') : away === 1 ? 'Tomorrow'
    : d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  return `${day} at ${fmtTime(d)}`;
}
function fmtDate(ts) { return toDate(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); }
function fmtRelative(ts) {
  const secs = (Date.now() - toDate(ts)) / 1000;
  if (secs < 60)    return 'Just now';
  if (secs < 3600)  return `${Math.floor(secs / 60)} min ago`;
  if (secs < 86400) return `${plural(Math.floor(secs / 3600), 'hour')} ago`;
  if (secs < 7 * 86400) return `${plural(Math.floor(secs / 86400), 'day')} ago`;
  return fmtDate(ts);
}

// ── Messages ──────────────────────────────────────────────────────────────

let toastTimer;
function showToast(msg) {
  $('toast').textContent = msg;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 3500);
}

function showAuthError(msg) {
  $('auth-error').textContent = msg;
  $('auth-error').classList.remove('hidden');
}
function clearAuthMessages() { ['auth-error', 'auth-info'].forEach(id => $(id).classList.add('hidden')); }
function setAuthLoading(on) { ['btn-signin', 'btn-signup', 'btn-google'].forEach(id => { $(id).disabled = on; }); }

function friendlyError(err) {
  const code = err.code || '';
  if (code.includes('wrong-password') || code.includes('invalid-credential')) return 'Incorrect email or password.';
  if (code.includes('user-not-found'))   return 'No account found with that email.';
  if (code.includes('email-already'))    return 'An account already exists for this email.';
  if (code.includes('weak-password'))    return 'Password must be at least 6 characters.';
  return err.message || 'Something went wrong. Please try again.';
}
