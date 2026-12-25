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

const NEW_OFFER = () => ({ open: false, seats: 3, note: '' });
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
  offer:     NEW_OFFER(),
  pick:      null,   // the car chosen on an event page
  confirm:   null,   // the action waiting for a second tap
  more:      {},     // lists opened with "See more": { past, inbox }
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
  seatHistory.clear(); routesSeen.clear(); shownCredits = null;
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
  all:     { title: 'All events',  render: renderAll },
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
  if (state.view === 'events' || state.view === 'all') lastList = state.view === 'all' ? '#/all' : '#/';
  const swap = () => {
    readRoute();
    Object.assign(state, { confirm: null, editing: false, offer: NEW_OFFER(), pick: null });
    render();
    window.scrollTo(0, state.view === 'event' ? 0 : scrollFor[location.hash] || 0);
  };
  if (!document.startViewTransition) swap();
  else document.startViewTransition(swap).ready.catch(() => {});   // skipped when you move on quickly
  $('content').focus({ preventScroll: true });
});

function go(hash) { location.hash = hash; }

// The top bar sits on the photo until the page scrolls under it.
addEventListener('scroll', () => $('topbar').classList.toggle('over', scrollY > 40), { passive: true });

// ── Rendering ─────────────────────────────────────────────────────────────

function render() {
  document.body.dataset.view = state.view;
  renderTopbar();
  $('content').innerHTML = PAGES[state.view].render();
  const event = state.view === 'event' && state.events.find(e => e.id === state.eventId);
  document.title = `${event ? event.name : PAGES[state.view].title} – RidePool`;
  countCredits();
}

// Live data can arrive while someone is typing: keep what they typed and
// where the cursor was.
function rerender() {
  if (!state.profile || $('screen-app').classList.contains('hidden') || slide.held) return;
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
    <a href="#/${key === 'events' ? '' : key}" ${state.view === key || (key === 'events' && state.view === 'all') ? 'aria-current="page"' : ''}>
      ${icon(key)}${p.tab}${key === 'inbox' && waiting ? `<b class="count" aria-label="${waiting} waiting">${waiting}</b>` : ''}
    </a>`).join('');
  $('topbar-end').innerHTML = `
    ${canPostEvents() ? `<a class="btn btn-line" href="#/new" aria-label="Post an event">${icon('plus')}<span class="post-label">Post event</span></a>` : ''}`;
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

// ── Things that change while you watch ────────────────────────────────────

// A route draws itself the first time it's seen, and again when the ride goes
// from asked to certain. Live data re-renders the page, so remember when.
const routesSeen = new Map();
function liveRoute(offer, from, to, sure) {
  const now = performance.now(), last = routesSeen.get(offer.id);
  if (last?.sure !== sure) routesSeen.set(offer.id, { sure, at: now });
  const drawnFor = now - routesSeen.get(offer.id).at;
  return route({ sure, from, to, drawnFor: drawnFor < 1200 ? drawnFor : null });
}

// Same idea for seats: only a seat that just changed pops in.
const seatHistory = new Map();
function liveSeats(offer, seats) {
  const last = seatHistory.get(offer.id), now = performance.now();
  const next = seats.map((s, i) => last?.[i]?.state === s ? last[i] : { state: s, at: last ? now : -Infinity });
  seatHistory.set(offer.id, next);
  return seatDots(seats, `${offer.seatsAvailable} of ${plural(offer.totalSeats, 'seat')} open`, i => now - next[i].at < 500);
}

function seatsForDriver(offer) {
  const seats = ridersFor(offer.id).map(r => r.status === 'accepted' ? 'taken' : 'asking');
  while (seats.length < offer.totalSeats - offer.seatsAvailable) seats.push('taken');
  while (seats.length < offer.totalSeats) seats.push('open');
  return seats.slice(0, offer.totalSeats);
}

function ridersFor(offerId) {
  return state.received.filter(r => r.offerId === offerId && r.status !== 'declined')
    .sort((a, b) => (a.status === 'pending') - (b.status === 'pending') || toDate(a.timestamp) - toDate(b.timestamp));
}

// How I'm going at one end of the line, where at the other.
const myRoute = (event, plan) => liveRoute(plan.offer, planStatus(plan), event.location, plan.kind !== 'pending');

function planStatus({ kind, offer }) {
  if (kind === 'driving') return "You're driving";
  const name = firstName(offer.driverName) || 'your driver';
  return kind === 'accepted' ? `Riding with ${name}` : `Waiting for ${name}`;
}

// Long names get a smaller size, so they never push the ride off the screen.
const bigTitle = name => `<h1 ${name.length > 24 ? 'class="long"' : ''}>${esc(name)}</h1>`;

// ── Page: events ──────────────────────────────────────────────────────────

const TAGS = ['Dance', 'Social', 'Cultural', 'Food', 'Tech', 'Club', 'Sports', 'Arts', 'Exhibition', 'Academic'];

function renderEvents() {
  const top = nextUp();
  const rest = state.events.filter(e => isUpcoming(e) && e.id !== top?.event.id);
  return `${hero(top)}
    <div class="wrap under-photo">${rest.length ? `<section class="agenda-group"><h2>Coming up</h2>
      <div><ul class="rows">${rest.slice(0, 4).map(e => `<li>${eventRow(e)}</li>`).join('')}</ul>
      <a class="btn btn-line see-all" href="#/all">See all events</a></div></section>` : ''}</div>`;
}

function renderAll() {
  const { query, seats, tag } = state.filter;
  return `<div class="wrap page"><a class="back" href="#/">${icon('back')}Events</a><h1>All events</h1>
    <div class="filters" role="search">
      <label class="search">${icon('search')}<input type="search" id="find" placeholder="Event or place" aria-label="Search events" value="${esc(query)}" /></label>
      <select id="find-seats" aria-label="Rides">
        ${[['all', 'Any ride'], ['open', 'Seats open'], ['none', 'Needs a driver']].map(([key, label]) =>
          `<option value="${key}" ${seats === key ? 'selected' : ''}>${label}</option>`).join('')}
      </select>
      <select id="find-tag" aria-label="Kind of event">
        <option value="">Any kind</option>
        ${TAGS.map(t => `<option ${t === tag ? 'selected' : ''}>${t}</option>`).join('')}
      </select>
    </div>
    <div id="agenda">${agenda()}</div></div>`;
}

function agenda() {
  if (!state.eventsLoaded) {
    return `<div class="agenda-group" aria-label="Loading events"><h2>Coming up</h2><div>${'<div class="row"><div class="row-photo bone"></div><div class="bone" style="height:44px;flex:1"></div></div>'.repeat(4)}</div></div>`;
  }
  const { query, seats, tag } = state.filter;
  const words = query.toLowerCase().trim();
  const shown = state.events.filter(e => isUpcoming(e)
    && (!words || `${e.name} ${e.location}`.toLowerCase().includes(words))
    && (!tag || (e.tags || []).includes(tag))
    && (seats === 'all' || (seats === 'open' ? openSeats(e.id) > 0 : offersFor(e.id).length === 0)));

  if (!shown.length) return `<div class="empty"><h2>No events match</h2><p>Try a shorter search, or look at everything.</p>
    <button class="btn btn-line" data-action="clear-filter">Show all events</button></div>`;

  return [['This week', 7], ['This month', 30], ['Later', Infinity]].map(([title, limit], i, all) =>
    [title, shown.filter(e => { const d = daysAway(toDate(e.date)); return d < limit && d >= (all[i - 1]?.[1] ?? -Infinity); })])
    .filter(([, events]) => events.length)
    .map(([title, events]) => `<section class="agenda-group"><h2>${title}</h2><ul class="rows">${events.map(e =>
      `<li>${eventRow(e)}</li>`).join('')}</ul></section>`).join('');
}

// Photo, name and day. Something at the end only when the ride is yours.
function eventRow(e, [text, cls = ''] = myStatus(e)) {
  return `<a class="row" href="#/event/${encodeURIComponent(e.id)}">
    <div class="row-photo ${e.id === state.eventId ? 'vt-photo' : ''}">${eventArt(e, '120px')}</div>
    <div class="row-text"><h3>${esc(e.name)}</h3><p>${fmtDay(e.date)}</p></div>
    ${text ? `<span class="row-end ${cls}">${esc(text)}</span>` : ''}</a>`;
}

// Two lines of text, for things you only need to skim.
const lineRow = (e, title, detail) => `<a class="line-row" href="#/event/${encodeURIComponent(e.id)}"><h3>${esc(title)}</h3><p>${esc(detail)}</p></a>`;

function myStatus(e) {
  const mine = myPlan(e.id);
  return mine ? [planStatus(mine), mine.kind === 'pending' ? 'yours maybe' : 'yours'] : [];
}

// The next thing you're going to, or the next one you could get to.
function nextUp() {
  const upcoming = state.events.filter(isUpcoming);
  const mine = upcoming.find(e => ['driving', 'accepted'].includes(myPlan(e.id)?.kind));
  const event = mine || upcoming.find(e => openSeats(e.id) > 0) || upcoming[0];
  return event && { event, plan: mine && myPlan(mine.id) };
}

function hero(top) {
  if (!state.eventsLoaded) return `<section class="hero"><h1 class="skip">Events</h1><div class="hero-photo"><div class="bone" style="height:100%;border-radius:0"></div></div></section>`;
  if (!top) return `<div class="wrap page"><div class="empty"><h1>Nothing on the calendar yet</h1>
    <p>${canPostEvents() ? 'You can post the first one, and people will be able to offer rides to it.' : 'When a club or the school posts an event, it shows up here.'}</p>
    ${canPostEvents() ? '<a class="btn btn-main" href="#/new">Post an event</a>' : ''}</div></div>`;
  const { event, plan } = top;
  return `<a class="hero-link" href="#/event/${encodeURIComponent(event.id)}"><section class="hero">
    <div class="hero-photo ${event.id === state.eventId ? 'vt-photo' : ''}">${eventArt(event, '100vw')}</div>
    <div class="wrap">${bigTitle(event.name)}<p class="when">${fmtWhen(event.date)}</p>
      ${plan ? myRoute(event, plan) : `<span class="btn btn-main">${openSeats(event.id) ? "See who's driving" : 'Offer the first ride'}</span>`}</div></section></a>`;
}

function pendingAsks() {
  return state.received.filter(r => r.status === 'pending' && isUpcoming(eventFor(r)))
    .sort((a, b) => toDate(eventFor(a).date) - toDate(eventFor(b).date));
}

function askRow(r, withEvent) {
  const name = esc(firstName(r.fromUserName) || 'this person');
  return `<div class="ask"><div><h3>${esc(r.fromUserName || 'Someone')}</h3>
      <p>${r.status === 'accepted' ? 'Riding with you' : `Wants a seat${withEvent ? ` to ${esc(eventFor(r)?.name || 'an event')}` : ''}`}</p></div>
    ${r.status === 'pending' ? `<div class="ask-answer"><button class="btn btn-main" data-action="accept" data-id="${esc(r.id)}" aria-label="Accept ${name}">Accept</button>
      <button class="btn btn-quiet" data-action="decline" data-id="${esc(r.id)}" aria-label="Decline ${name}">Decline</button></div>` : ''}</div>`;
}

// ── Slide to confirm ──────────────────────────────────────────────────────
// For the two things you can't take back: asking for a seat, spending credits.
// Drag it across, press Enter on it, or tap it twice.

function slider({ action, id, label, done, name }) {
  return `<button type="button" class="slide" data-slide="${action}" data-id="${esc(id)}" data-key="slide-${esc(id)}" aria-label="${esc(name)}">
    <span class="slide-label"><span>${esc(label)}</span></span><span class="slide-fill"></span><span class="slide-done">${esc(done)}</span>
    <span class="slide-thumb">${icon('forward')}<span class="spin"></span>${icon('check')}</span></button>`;
}

const slide = { el: null, held: false };   // held: don't re-render under the finger

function moveSlide(el, x) {
  const max = el.clientWidth - el.clientHeight;
  // Past either end it still follows, but with resistance.
  const at = x < 0 ? x / 6 : x > max ? max + (x - max) / 6 : x;
  el.querySelector('.slide-thumb').style.transform = `translateX(${at}px)`;
  el.querySelector('.slide-fill').style.transform = `translateX(calc(-100% + ${el.clientHeight + at}px))`;
  el.querySelector('.slide-label').style.opacity = Math.max(1 - x / max * 1.5, 0);
}

function releaseSlide(el, x) {
  el.classList.add('settle');
  moveSlide(el, x);
}

async function confirmSlide(el) {
  if (el.dataset.stage) return;
  slide.held = true;
  releaseSlide(el, el.clientWidth - el.clientHeight);
  el.dataset.stage = 'busy';
  $('toast').classList.remove('show');   // the last try's error, if any
  const worked = await ACTIONS[el.dataset.slide](el.dataset) !== false;
  if (worked) { el.dataset.stage = 'done'; navigator.vibrate?.(12); await new Promise(r => setTimeout(r, 1100)); }
  slide.held = false;
  if (worked) return rerender();
  delete el.dataset.stage;
  releaseSlide(el, 0); shake(el);
  setTimeout(rerender, 450);
}

document.addEventListener('pointerdown', e => {
  const el = e.target.closest('.slide');
  if (!el || el.dataset.stage || e.button) return;
  const thumb = el.querySelector('.slide-thumb').getBoundingClientRect().left - el.getBoundingClientRect().left;
  Object.assign(slide, { el, held: true, id: e.pointerId, from: e.clientX - thumb, x: thumb, startX: e.clientX, lastX: e.clientX, lastT: e.timeStamp, speed: 0, moved: false });
});
document.addEventListener('pointermove', e => {
  const { el } = slide;
  if (!el || e.pointerId !== slide.id) return;
  if (!slide.moved) {
    if (Math.abs(e.clientX - slide.startX) < 4) return;
    slide.moved = true; el.setPointerCapture(e.pointerId); el.classList.remove('settle');
  }
  const dt = Math.max(e.timeStamp - slide.lastT, 1);
  slide.speed = .6 * (e.clientX - slide.lastX) / dt + .4 * slide.speed;   // px per ms
  slide.lastX = e.clientX; slide.lastT = e.timeStamp;
  moveSlide(el, slide.x = e.clientX - slide.from);
});
function endSlide(e) {
  const { el, x, speed, moved } = slide;
  if (!el || e.pointerId !== slide.id) return;
  slide.el = null; slide.held = false;
  if (!moved) return;   // a tap: the click handler takes it from here
  const max = el.clientWidth - el.clientHeight;
  // Past the middle a flick is enough. Before it, letting go always means no.
  const landsAt = x + Math.min(speed, 1.5) * 160;
  if (e.type === 'pointerup' && x > max * .5 && landsAt > max * .85) confirmSlide(el);
  else { releaseSlide(el, 0); setTimeout(() => slide.held || rerender(), 450); }
}
document.addEventListener('pointerup', endSlide);
document.addEventListener('pointercancel', endSlide);

document.addEventListener('click', e => {
  const el = e.target.closest('.slide');
  if (!el || el.dataset.stage || slide.moved) { slide.moved = false; return; }
  if (e.detail === 0 || el.dataset.armed) return confirmSlide(el);   // keyboard, or the second tap
  el.dataset.armed = 'yes';
  el.querySelector('.slide-label span').textContent = `Tap again, or slide`;
  releaseSlide(el, 26); setTimeout(() => el.dataset.stage || slide.el === el || releaseSlide(el, 0), 240);
  setTimeout(() => { if (el.isConnected && !el.dataset.stage && !slide.held) rerender(); }, 3500);
});

function shake(el) {
  el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
  el.addEventListener('animationend', () => el.classList.remove('shake'), { once: true });
}

// ── Page: one event ───────────────────────────────────────────────────────

let lastList = '#/';   // where Back goes
function renderEvent() {
  const e = state.events.find(ev => ev.id === state.eventId);
  const back = `<a class="back" href="${lastList}">${icon('back')}${lastList === '#/all' ? 'All events' : 'Events'}</a>`;
  if (!e) return state.eventsLoaded
    ? `<div class="wrap page">${back}<div class="empty"><h2>This event isn't here any more</h2><p>It may have been removed by whoever posted it.</p></div></div>`
    : `<section class="hero hero-event"><div class="hero-photo"><div class="bone" style="height:100%;border-radius:0"></div></div></section>`;

  const past = !isUpcoming(e), plan = myPlan(e.id);
  return `<section class="hero hero-event"><div class="hero-photo vt-photo">${eventArt(e, '(max-width: 700px) 160vw, 100vw')}</div>
      <div class="wrap">${back}${bigTitle(e.name)}<p class="when">${fmtWhen(e.date)}${plan ? '' : `<br>${esc(e.location)}`}</p></div></section>
    <div class="wrap under-photo"><div class="columns">
      ${plan ? yourRide(e, plan, past) : past ? '' : carsGoing(e)}
      <aside class="about">
        ${e.description ? `<h2>About</h2><p>${esc(e.description)}</p>` : ''}
        ${past ? '' : `<button class="btn btn-quiet" data-action="calendar" data-id="${esc(e.id)}">Add to calendar</button>`}
      </aside>
    </div></div>`;
}

// The ride I'm in, asked for, or driving.
function yourRide(e, plan, past) {
  const { kind, offer } = plan;
  const riders = kind === 'driving' ? ridersFor(offer.id) : [];
  const confirming = state.confirm === `remove-offer:${offer.id}`;
  return `<section class="your-ride" aria-label="Your ride">
    ${myRoute(e, plan)}
    ${offer.notes ? `<p class="pickup">${esc(offer.notes)}</p>` : ''}
    ${kind === 'driving' ? `<p class="seat-line">${liveSeats(offer, seatsForDriver(offer))}<span class="muted">${offer.seatsAvailable ? `${plural(offer.seatsAvailable, 'seat')} open` : 'Every seat is taken'}</span></p>` : ''}
    ${riders.length ? `<div class="asks">${[...riders].sort((a, b) => (b.status === 'pending') - (a.status === 'pending')).map(r => askRow(r)).join('')}</div>` : ''}
    ${kind === 'driving' && !past ? `<button class="btn ${confirming ? 'btn-danger' : 'btn-quiet'}" data-action="remove-offer" data-id="${esc(offer.id)}" data-key="remove-offer">
        ${confirming ? (riders.length ? `Yes, cancel on ${plural(riders.length, 'rider')}` : 'Yes, cancel my car') : "I can't drive any more"}</button>` : ''}
  </section>`;
}

// Only cars you could still get into.
function carsGoing(e) {
  if (state.offer.open) return offerForm(e);
  const name = o => firstName(o.driverName) || 'The driver';
  const all = offersFor(e.id), free = rankOffers(all.filter(o => o.seatsAvailable && !sentFor(o.id)));
  if (!free.length) {
    const no = all.find(o => sentFor(o.id)?.status === 'declined');
    return `<section><h2>${!all.length ? 'Nobody is driving yet' : no ? `${esc(name(no))} couldn't take you` : 'Every car is full'}</h2>
      <button class="btn btn-main" data-action="open-offer">Offer a ride</button></section>`;
  }
  const chosen = free.find(o => o.id === state.pick) || free[0];
  return `<section>
    <h2>Who's driving</h2>
    <div class="cars" role="radiogroup" aria-label="Choose a car">${free.map(o => `<button type="button" class="car" role="radio" aria-checked="${o === chosen}" data-action="pick-car" data-id="${esc(o.id)}" data-key="car-${esc(o.id)}">
      <span><b>${esc(o.driverName || 'Driver')}</b>${o.notes ? `<small>${esc(o.notes)}</small>` : ''}</span><span class="num">${o.seatsAvailable} open</span></button>`).join('')}</div>
    ${slider({ action: 'request-ride', id: chosen.id, label: `Slide to ask ${name(chosen)}`, done: `${name(chosen)} has your request`, name: `Ask ${name(chosen)} for a seat` })}
    <button class="btn btn-quiet" data-action="open-offer">Offer a ride instead</button>
  </section>`;
}

function offerForm(e) {
  const { seats, note } = state.offer;
  return `<form class="offer" data-form="offer" data-id="${esc(e.id)}">
      <h2>Offer a ride</h2>
      <div class="form">
        <fieldset><legend>How many people can you take?</legend>
          <div class="seat-count">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-action="offer-seats" data-id="${n}" data-key="offer-${n}" aria-pressed="${n === seats}" aria-label="${plural(n, 'seat')}">${n}</button>`).join('')}</div></fieldset>
        <label class="field">Where and when you're leaving<input type="text" id="offer-note" maxlength="300" placeholder="Student lot, 6:15" autocomplete="off" value="${esc(note)}" /></label>
      </div>
      <div class="actions"><button class="btn btn-main" type="submit">Offer ${plural(seats, 'seat')}</button>
        <button class="btn btn-quiet" type="button" data-action="close-offer">Not now</button></div>
    </form>`;
}
// ── Page: my rides ────────────────────────────────────────────────────────

function renderRides() {
  const trips = [
    ...state.offers.filter(o => o.driverUid === state.profile.uid).map(offer => ({ offer, event: eventFor(offer) })),
    ...state.sent.map(request => ({ request, offer: state.offers.find(o => o.id === request.offerId), event: eventFor(request) })),
  ].filter(t => t.event).sort((a, b) => toDate(a.event.date) - toDate(b.event.date));
  const upcoming = trips.filter(t => isUpcoming(t.event));
  const past = trips.filter(t => !isUpcoming(t.event) && (!t.request || t.request.status === 'accepted')).reverse();

  const kind = t => !t.request ? 'driving' : t.offer && t.request.status !== 'declined' ? t.request.status : null;
  const next = upcoming.find(kind);   // the big photo goes to a ride you still have
  const rest = upcoming.filter(t => t !== next);
  const status = t => kind(t) ? myStatus(t.event) : [t.offer ? `${firstName(t.offer.driverName)} couldn't take you` : 'That ride was cancelled'];

  return `<div class="wrap page"><h1>My rides</h1>
    ${upcoming.length ? '' : `<div class="empty"><h2>No rides coming up</h2>
      <p>Ask for a seat, or offer the empty ones in your car.</p><a class="btn btn-main" href="#/">Find an event</a></div>`}
    ${next ? nextRide(next.event, { kind: kind(next), offer: next.offer }) : ''}
    ${rest.length ? `<div class="section">${rest.map(t => eventRow(t.event, status(t))).join('')}</div>` : ''}
    ${past.length ? `<section class="section"><button class="btn btn-quiet" data-action="more" data-id="past" data-key="past" aria-expanded="${!!state.more.past}">${state.more.past ? 'Hide past rides' : 'Past rides'}</button>
      ${state.more.past ? past.map(({ event, request, offer }) =>
        lineRow(event, event.name, request ? `Rode with ${firstName(offer?.driverName) || 'someone'}` : `Drove ${plural(ridersFor(offer.id).filter(r => r.status === 'accepted').length, 'person', 'people')}`)).join('') : ''}</section>` : ''}</div>`;
}

function nextRide(event, plan) {
  return `<a class="trip" href="#/event/${encodeURIComponent(event.id)}"><div class="trip-photo ${event.id === state.eventId ? 'vt-photo' : ''}">${eventArt(event, '(max-width: 1000px) 100vw, 560px')}</div>
    <div><h2>${esc(event.name)}</h2><p class="trip-when">${fmtWhen(event.date)}</p>${myRoute(event, plan)}</div></a>`;
}

// ── Page: inbox ───────────────────────────────────────────────────────────

function renderInbox() {
  const waiting = pendingAsks();
  const answers = state.sent.filter(r => r.status !== 'pending' && eventFor(r)).sort((a, b) => toDate(b.timestamp) - toDate(a.timestamp)).map(r => {
    const driver = firstName(state.offers.find(o => o.id === r.offerId)?.driverName) || 'The driver';
    return lineRow(eventFor(r), r.status === 'accepted' ? `${driver} saved you a seat` : `${driver} couldn't take you`, eventFor(r).name);
  });
  return `<div class="wrap page"><div class="narrow"><h1>Inbox</h1>
    ${waiting.map(r => askRow(r, true)).join('')}
    ${answers.length ? `<section ${waiting.length ? 'class="section"' : ''}>${waiting.length ? '<h2>Earlier</h2>' : ''}
      ${answers.slice(0, state.more.inbox ? 30 : 4).join('')}
      ${answers.length > 4 && !state.more.inbox ? '<button class="btn btn-quiet" data-action="more" data-id="inbox">Show older</button>' : ''}</section>` : ''}
    ${waiting.length || answers.length ? '' : '<div class="empty"><h2>Nothing yet</h2><p>Requests for your car, and answers from drivers, land here.</p></div>'}</div></div>`;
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
  return `<div class="wrap page"><h1>Rewards</h1>
    <div class="balance"><h2 class="num"><span data-credits>${shownCredits ?? have}</span> credits</h2><p>Earn 10 for each person you drive.</p></div>
    <div class="rewards">${SHOP_ITEMS.map(item => {
      const canHave = have >= item.credits, body = `<div class="reward-photo">${rewardArt(item.id)}</div><h3>${item.name}</h3>`;
      if (!canHave) return `<article class="reward far">${body}<p class="num">${item.credits} credits</p></article>`;
      return state.confirm === `redeem:${item.id}`
        ? `<article class="reward">${body}${slider({ action: 'redeem', id: String(item.id), label: `Slide to spend ${item.credits}`, done: "It's yours", name: `Spend ${item.credits} credits on ${item.name}` })}</article>`
        : `<button class="reward" data-action="want" data-id="${item.id}" data-key="want-${item.id}">${body}<p class="num">Redeem for ${item.credits}</p></button>`;
    }).join('')}</div>
    ${orders.length ? `<section class="section narrow"><h2>Redeemed</h2><dl class="facts">${orders.map(o => `
      <div><dt>${esc(SHOP_ITEMS.find(i => String(i.id) === o.itemId)?.name || 'Reward')}, ${fmtDate(o.createdAt)}</dt>
        <dd>${o.status === 'pending' ? 'Being prepared' : esc(capitalize(o.status))}</dd></div>`).join('')}</dl></section>` : ''}</div>`;
}

// ── Page: you ─────────────────────────────────────────────────────────────

const YEARS = ['Freshman', 'Sophomore', 'Junior', 'Senior', 'Graduate Student', 'Faculty / Staff'];

function renderMe() {
  const p = state.profile;
  const waiting = p.role === 'student' && p.requestedRole && p.requestedRole !== 'student';
  const done = r => r.status === 'accepted' && eventFor(r) && !isUpcoming(eventFor(r));
  const head = `<div class="me-head"><h1>${esc(p.name)}</h1><p>${esc(p.year ? `${p.year} at ${p.school}` : p.school)}</p></div>`;
  if (state.editing) return `<div class="wrap page"><div class="narrow">${head}<form class="form" data-form="profile">
      <label class="field">Name<input type="text" id="me-name" maxlength="80" required value="${esc(p.name)}" /></label>
      <label class="field">School<input type="text" id="me-school" maxlength="120" required value="${esc(p.school)}" /></label>
      <label class="field">Year<select id="me-year">${[...new Set([p.year, ...YEARS].filter(Boolean))].map(y => `<option ${y === p.year ? 'selected' : ''}>${esc(y)}</option>`).join('')}</select></label>
      <div class="actions" style="margin-top:4px"><button class="btn btn-main" type="submit">Save</button><button class="btn btn-line" type="button" data-action="edit-profile">Cancel</button></div>
    </form></div></div>`;
  return `<div class="wrap page"><div class="narrow">${head}
    ${waiting ? `<p class="approval">Your school still needs to approve you to post events.</p>` : ''}
    <dl class="facts">
      <div><dt>People you've driven</dt><dd class="num">${state.received.filter(done).length}</dd></div>
      <div><dt>Rides you've taken</dt><dd class="num">${state.sent.filter(done).length}</dd></div>
    </dl>
    <div class="actions"><button class="btn btn-line" data-action="edit-profile">Edit details</button><button class="btn btn-quiet" data-action="sign-out">Sign out</button></div>
    <p class="hint">${esc(p.email)}</p></div></div>`;
}

async function saveProfile() {
  const name = $('me-name').value.trim(), school = $('me-school').value.trim();
  if (!name || !school) return;
  try {
    await sent(db.collection('users').doc(state.user.uid).update({ name, school, year: $('me-year').value || '' }), 'Saved');
    state.editing = false; rerender();
  } catch (err) { return actionFailed(err, "Couldn't save that. Please try again."); }
}

// ── Page: post an event ───────────────────────────────────────────────────

function renderComposer() {
  const back = `<a class="back" href="#/">${icon('back')}Events</a>`;
  if (!canPostEvents()) return `<div class="wrap page">${back}<div class="empty"><h2>Posting needs approval</h2>
    <p>Only staff and approved student reps can post events. You can still offer a ride to any event.</p></div></div>`;
  return `<div class="wrap page">${back}<h1>Post an event</h1>
    <div class="composer">
      <form class="form" data-form="event" id="event-form">
        <label class="field">Name<input type="text" id="ev-name" maxlength="120" required autocomplete="off" /></label>
        <div class="field-pair">
          <label class="field">Date<input type="date" id="ev-date" required min="${isoDay(new Date())}" /></label>
          <label class="field">Starts at<input type="time" id="ev-time" value="18:00" required /></label></div>
        <label class="field">Place<input type="text" id="ev-place" maxlength="160" required autocomplete="off" /></label>
        <label class="field">What should people know?<textarea id="ev-about" maxlength="2000"></textarea></label>
        <fieldset><legend>Kind of event</legend><div class="tags">${TAGS.map(t => `<label><input type="checkbox" name="tag" id="tag-${t}" value="${t}" /><span>${t}</span></label>`).join('')}</div><p class="hint" style="margin-top:10px">The photo follows the name and kind.</p></fieldset>
        <button type="submit" class="btn btn-main">Post event</button>
      </form>
      <div id="preview" aria-hidden="true">${posterPreview()}</div>
    </div></div>`;
}

function posterPreview() {
  const form = $('event-form');
  const picked = name => form ? [...form.querySelectorAll(`[name="${name}"]:checked`)].map(i => i.value) : [];
  const get = (id, fallback) => (form && $(id).value.trim()) || fallback;
  const when = form && $('ev-date').value ? fmtWhen(new Date(`${$('ev-date').value}T${$('ev-time').value || '18:00'}`)) : 'Date and time';
  return `<div class="poster">${eventArt({ name: get('ev-name', ''), tags: picked('tag') }, '(max-width: 1000px) 100vw, 600px')}
    <div><h2>${esc(get('ev-name', 'Your event'))}</h2><p>${when}<br>${esc(get('ev-place', 'Place'))}</p></div></div>`;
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
    const ref = db.collection('events').doc();
    await sent(ref.set(event), 'Your event is up');
    go(`#/event/${ref.id}`);
  } catch (err) { return actionFailed(err, "Couldn't post the event. Please try again."); }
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
  'more':          d => { state.more[d.id] = !state.more[d.id]; rerender(); },
  'clear-filter':  () => { state.filter = { query: '', seats: 'all', tag: '' }; render(); },
  'open-offer':    () => { state.offer.open = true; rerender(); $('offer-note').focus(); },
  'close-offer':   () => { state.offer.open = false; rerender(); },
  'pick-car':      d => { state.pick = d.id; rerender(); },
  'offer-seats':   d => { state.offer.seats = Number(d.id); rerender(); },
  'remove-offer':  d => confirmed(`remove-offer:${d.id}`) && removeMyOffer(d.id),
  'request-ride':  d => requestRide(d.id),
  'accept':        d => acceptRequest(d.id),
  'decline':       d => declineRequest(d.id),
  'want':          d => { clearTimeout(confirmTimer); state.confirm = `redeem:${d.id}`; rerender(); },
  'redeem':        d => redeemItem(d.id),
  'calendar':      d => downloadCalendar(d.id),
  'edit-profile':  () => { state.editing = !state.editing; render(); },
  'sign-out':      () => handleSignOut(),
};
const FORMS = {
  'offer':   form => registerDriver(form.dataset.id),
  'profile': saveProfile,
  'event':   postEvent,
};

// No double submits, and a spinner once the wait is long enough to notice.
async function working(button, task) {
  button.disabled = true;
  const slow = setTimeout(() => button.setAttribute('aria-busy', 'true'), 120);
  try { return await task(); }
  finally { clearTimeout(slow); button.disabled = false; button.removeAttribute('aria-busy'); }
}

document.addEventListener('click', async e => {
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  if (await working(el, () => ACTIONS[el.dataset.action](el.dataset)) === false) shake(el);
});

document.addEventListener('submit', async e => {
  e.preventDefault();
  const submit = FORMS[e.target.dataset.form] || AUTH_FORMS[e.target.id];
  const button = e.target.querySelector('[type="submit"]');
  if (!submit || button.disabled) return;
  if (await working(button, () => submit(e.target)) === false) shake(button);
});

document.addEventListener('input', e => {
  if (e.target.closest('#event-form')) $('preview').innerHTML = posterPreview();
  if (e.target.id === 'find') state.filter.query = e.target.value;
  else if (e.target.id === 'find-tag') state.filter.tag = e.target.value;
  else if (e.target.id === 'find-seats') state.filter.seats = e.target.value;
  else if (e.target.id === 'offer-note') {
    state.offer.note = e.target.value;
    return;
  }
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
// Offline, Firestore keeps a write and sends it later, so its promise never settles.
// Wait a few seconds for an answer, then say so and let people get on.
async function sent(write, message) {
  let timer;
  const late = new Promise(resolve => { timer = setTimeout(resolve, 6000, true); });
  const isLate = await Promise.race([write.then(() => false), late]);
  clearTimeout(timer);
  if (isLate) write.catch(err => actionFailed(err, "That didn't go through. Please try again."));
  showToast(isLate ? "You're offline. This will send once you're back." : message);
}

function actionFailed(err, fallback) {
  if (!err.friendly) console.error(err);
  showToast(err.friendly ? err.message : fallback);
  return false;
}

async function registerDriver(eventId) {
  const { seats } = state.offer;
  try {
    await sent(db.collection('rideOffers').add({
      eventId, driverUid: state.profile.uid, driverName: state.profile.name,
      seatsAvailable: seats, totalSeats: seats, notes: state.offer.note.trim(), createdAt: now(),
    }), "You're driving. Requests will show up in your inbox.");
    state.offer = NEW_OFFER(); rerender();
  } catch (err) { return actionFailed(err, "Couldn't add your car. Please try again."); }
}

// Removing an offer also declines its riders, so nobody waits on a missing car.
async function removeMyOffer(offerId) {
  try {
    const batch = db.batch();
    state.received
      .filter(r => r.offerId === offerId && r.status !== 'declined')
      .forEach(r => batch.update(requestRef(r.id), { status: 'declined' }));
    batch.delete(offerRef(offerId));
    await sent(batch.commit(), 'Your car is off the list');
  } catch (err) { return actionFailed(err, "Couldn't cancel your car. Please try again."); }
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
  } catch (err) { return actionFailed(err, "Couldn't ask for that seat. Please try again."); }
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
  } catch (err) { return actionFailed(err, "That didn't go through. Please try again."); }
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
  } catch (err) { return actionFailed(err, "That didn't go through. Please try again."); }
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
    state.confirm = null;
  } catch (err) { return actionFailed(err, "Couldn't redeem that. You haven't been charged."); }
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
const listNames = names => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

// Server timestamps are briefly null on the client that wrote them.
function toDate(ts) { return ts?.toDate ? ts.toDate() : new Date(ts ?? Date.now()); }
const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const daysAway = d => Math.round((startOfDay(d) - startOfDay(new Date())) / 864e5);
const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function fmtTime(ts) { return toDate(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); }
function fmtDay(ts) {
  const d = toDate(ts), away = daysAway(d);
  return away === 0 ? 'Today' : away === 1 ? 'Tomorrow' : d.toLocaleDateString('en-US', away < 7 ? { weekday: 'long' } : { weekday: 'short', month: 'long', day: 'numeric' });
}
function fmtWhen(ts) {
  const d = toDate(ts), away = daysAway(d);
  const day = away === 0 ? (d.getHours() >= 17 ? 'Tonight' : 'Today') : away === 1 ? 'Tomorrow'
    : d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  return `${day} at ${fmtTime(d)}`;
}
function fmtDate(ts) { return toDate(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); }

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
