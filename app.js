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
if (location.hostname === 'localhost' && new URLSearchParams(location.search).has('emulator')) {
  auth.useEmulator('http://127.0.0.1:9099');
  db.useEmulator('127.0.0.1', 8085);
}

// ── State ─────────────────────────────────────────────────────────────────

const state = {
  user:           null,   // Firebase Auth user
  profile:        null,   // Firestore /users/{uid}
  events:         [],
  offers:         [],
  eventsLoaded:   false,
  sent:           [],     // ride requests I made
  received:       [],     // ride requests for my offers
  currentView:    'home',
  selectedEventId: null,
  signingUp:      false,  // true while handleSignUp creates the profile
  selectedRole:   'student',
  selectedObRole: 'student',
  listeners:      [],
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
  state.user = null; state.profile = null;
  stopListeners();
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
  if (doc.exists && doc.data().school) {
    state.profile = { ...doc.data(), uid: user.uid };
    enterApp();
  } else {
    state.profile = doc.exists ? { ...doc.data(), uid: user.uid } : null;
    showScreen('onboarding');
  }
}

// ── Firestore listeners ───────────────────────────────────────────────────

function startListeners() {
  stopListeners();
  const uid = state.user.uid;
  const docs = snap => snap.docs.map(d => ({ ...d.data(), id: d.id }));
  const failed = err => {
    console.error('Firestore listener failed:', err);
    showToast("Couldn't load the latest data. Try reloading.");
  };
  const refresh = () => { updateNotifBadge(); rerender('home', 'event', 'rides', 'notifications'); };
  const requests = db.collection('rideRequests');

  state.listeners = [
    db.collection('users').doc(uid).onSnapshot(snap => {
      if (!snap.exists) return;
      state.profile = { ...snap.data(), uid };
      rerender('home', 'shop', 'profile');
    }, failed),
    db.collection('events').orderBy('date').onSnapshot(snap => {
      state.events = docs(snap); state.eventsLoaded = true; refresh();
    }, failed),
    db.collection('rideOffers').onSnapshot(snap => { state.offers = docs(snap); refresh(); }, failed),
    requests.where('fromUserUid', '==', uid).onSnapshot(snap => { state.sent = docs(snap); refresh(); }, failed),
    requests.where('driverUid', '==', uid).onSnapshot(snap => { state.received = docs(snap); refresh(); }, failed),
  ];
}

function stopListeners() {
  state.listeners.forEach(u => u()); state.listeners = [];
  // Never show one user's data to the next person signing in on this device.
  Object.assign(state, { events: [], eventsLoaded: false, offers: [], sent: [], received: [] });
}

// Re-render the current view if it is one of `views`, keeping a half-filled
// offer form intact when live data arrives.
function rerender(...views) {
  if (!views.includes(state.currentView)) return;
  const draft = ['seats-select', 'offer-notes'].map(id => {
    const el = document.getElementById(id);
    return el && { id, value: el.value, focused: el === document.activeElement };
  });
  RENDERERS[state.currentView]();
  draft.filter(Boolean).forEach(({ id, value, focused }) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.value = value;
    if (focused) el.focus();
  });
}

// ── Auth handlers ─────────────────────────────────────────────────────────

function switchAuthTab(tab) {
  document.querySelectorAll('.auth-tab').forEach((t, i) => {
    t.classList.toggle('active', (i === 0 && tab === 'signin') || (i === 1 && tab === 'signup'));
  });
  document.getElementById('form-signin').classList.toggle('hidden', tab !== 'signin');
  document.getElementById('form-signup').classList.toggle('hidden', tab !== 'signup');
  clearAuthError();
}

async function handleSignIn(e) {
  e.preventDefault();
  const email = document.getElementById('si-email').value.trim();
  const pass  = document.getElementById('si-password').value;
  if (!isSchoolEmail(email)) return showAuthError(NOT_SCHOOL_MESSAGE);
  clearAuthError();
  setAuthLoading(true);
  try { await auth.signInWithEmailAndPassword(email, pass); }
  catch(err) { showAuthError(friendlyError(err)); }
  finally { setAuthLoading(false); }
}

async function handleSignUp(e) {
  e.preventDefault();
  const name   = document.getElementById('su-name').value.trim();
  const email  = document.getElementById('su-email').value.trim();
  const pass   = document.getElementById('su-password').value;
  const school = document.getElementById('su-school').value.trim();
  const year   = document.getElementById('su-year').value;
  const role   = state.selectedRole;
  if (!isSchoolEmail(email)) return showAuthError(NOT_SCHOOL_MESSAGE);
  clearAuthError();
  setAuthLoading(true);
  state.signingUp = true;
  let user;
  try {
    user = (await auth.createUserWithEmailAndPassword(email, pass)).user;
    await createProfile(user, { name, school, year, requestedRole: role });
  } catch(err) { showAuthError(friendlyError(err)); }
  finally { state.signingUp = false; setAuthLoading(false); }
  // If only the profile write failed, this lands on onboarding to finish it.
  if (user) await routeUser(user);
}

async function handleGoogleSignIn() {
  const provider = new firebase.auth.GoogleAuthProvider();
  clearAuthError();
  try { await auth.signInWithPopup(provider); }
  catch(err) { showAuthError(friendlyError(err)); }
}

async function handleOnboarding(e) {
  e.preventDefault();
  const school = document.getElementById('ob-school').value.trim();
  const year   = document.getElementById('ob-year').value;
  const requestedRole = state.selectedObRole;
  if (!school || !year) return;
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

function selectRole(btn) {
  document.querySelectorAll('#role-picker .role-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  state.selectedRole = btn.dataset.role;
}
function selectObRole(btn) {
  document.querySelectorAll('#ob-role-picker .role-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  state.selectedObRole = btn.dataset.role;
}

// ── App entry / navigation ────────────────────────────────────────────────

function enterApp() {
  showScreen('app');
  startListeners();
  navigate('home');
}

function showScreen(name) {
  ['auth','onboarding','app'].forEach(s => {
    const el = document.getElementById(`screen-${s}`);
    el.classList.toggle('active', s === name);
    el.classList.toggle('hidden', s !== name);
  });
}

function navigate(view, data = {}) {
  Object.assign(state, data, { currentView: view });
  document.querySelectorAll('.view').forEach(v => { v.classList.remove('active'); v.classList.add('hidden'); });
  const el = document.getElementById(`view-${view}`);
  el.classList.add('active'); el.classList.remove('hidden');

  // Update sidebar + bottom nav
  document.querySelectorAll('.nav-item, .bnav-item').forEach(b => {
    b.classList.toggle('active', b.dataset.view === view);
  });

  RENDERERS[view]();
}

const RENDERERS = {
  home:          renderHome,
  event:         renderEventDetail,
  create:        renderCreateEvent,
  rides:         renderRides,
  notifications: renderNotifications,
  shop:          renderShop,
  profile:       renderProfile,
};

// Buttons in rendered HTML use data-action instead of inline onclick, so user
// data is never placed inside JavaScript.
const ACTIONS = {
  'navigate':      d => navigate(d.view),
  'open-event':    d => navigate('event', { selectedEventId: d.id }),
  'offer-ride':    d => registerDriver(d.id),
  'remove-offer':  d => removeMyOffer(d.id),
  'request-ride':  d => requestRide(d.id),
  'accept':        d => acceptRequest(d.id),
  'decline':       d => declineRequest(d.id),
  'redeem':        d => redeemItem(d.id),
  'sign-out':      () => handleSignOut(),
};
document.getElementById('content').addEventListener('click', async e => {
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  if (el.tagName === 'BUTTON') el.disabled = true;   // no double submits
  try { await ACTIONS[el.dataset.action](el.dataset); }
  finally { if (el.tagName === 'BUTTON') el.disabled = false; }
});

// ── Render: Home ──────────────────────────────────────────────────────────

function renderHome() {
  const el = document.getElementById('view-home');
  const canPost = canPostEvents();
  const today = new Date().setHours(0, 0, 0, 0);
  const upcoming = state.events.filter(e => toDate(e.date) >= today);

  el.innerHTML = `
    <div class="header-row">
      <div>
        <h2>Upcoming Events</h2>
        <p style="color:var(--text-secondary);font-size:14px;margin-top:4px">
          Hi ${esc(state.profile?.name?.split(' ')[0])} 👋  Find your next ride.
        </p>
      </div>
      ${canPost ? `<button class="btn-primary" style="width:auto;padding:10px 18px;font-size:14px" data-action="navigate" data-view="create">+ Post Event</button>` : ''}
    </div>
    ${!state.eventsLoaded
      ? `<div class="loading">Loading events…</div>`
      : upcoming.length === 0
      ? `<div class="empty-state"><div class="empty-emoji">📅</div><h3>No upcoming events</h3><p>New events will show up here.</p></div>`
      : `<div class="event-grid">${upcoming.map(eventCard).join('')}</div>`
    }
  `;
}

function eventCard(e) {
  const icon = themeIcon(e.colorTheme);
  const bgClass = themeClass(e.colorTheme);
  return `
    <div class="event-card" data-action="open-event" data-id="${esc(e.id)}">
      <div class="event-card-icon ${bgClass}">${icon}</div>
      <div class="event-card-body">
        <div class="event-card-name">${esc(e.name)}</div>
        <div class="event-card-meta">${fmtDate(e.date)} · ${esc(e.location)}</div>
        <div class="tag-row">${(e.tags || []).map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>
      </div>
    </div>
  `;
}

// ── Render: Event Detail ──────────────────────────────────────────────────

function renderEventDetail() {
  const e = state.events.find(ev => ev.id === state.selectedEventId);
  if (!e) return navigate('home');

  const offers = state.offers.filter(o => o.eventId === e.id
    && o.driverUid !== state.profile?.uid && (o.seatsAvailable > 0 || hasRequested(o.id)));
  const scored = rankOffers(offers);
  const myOffer = state.offers.find(o => o.eventId === e.id && o.driverUid === state.profile?.uid);
  const bgClass = themeClass(e.colorTheme);
  const icon = themeIcon(e.colorTheme);

  document.getElementById('view-event').innerHTML = `
    <button class="back-btn" data-action="navigate" data-view="home">← Back to Events</button>

    <div class="event-hero ${bgClass}">
      <div class="event-hero-icon">${icon}</div>
      <div>
        <div class="event-hero-name">${esc(e.name)}</div>
        <div class="event-hero-meta">${fmtDate(e.date)} · ${esc(e.location)}</div>
      </div>
    </div>

    <div class="card" style="margin-bottom:24px">
      <div class="section-title">About</div>
      <p style="font-size:14px;color:var(--text-secondary);line-height:1.6">${esc(e.description)}</p>
      <div class="tag-row" style="margin-top:12px">${(e.tags || []).map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>
    </div>

    <!-- My offer -->
    ${myOffer ? `
    <div class="section-title">Your Offer</div>
    <div class="offer-card" style="border:1.5px solid var(--primary)">
      <div class="offer-left">
        <div class="offer-driver">You are driving 🚗</div>
        <div class="offer-notes">${esc(myOffer.notes || 'No notes')}</div>
        <div class="offer-seats">${myOffer.seatsAvailable} / ${myOffer.totalSeats} seats remaining</div>
      </div>
      <button class="btn-secondary" style="width:auto;padding:8px 14px;font-size:12px"
        data-action="remove-offer" data-id="${esc(myOffer.id)}">Remove</button>
    </div>` : `
    <div class="section-title">Offer a Ride</div>
    <div class="card" style="margin-bottom:24px">
      <div style="display:flex;gap:10px;margin-bottom:10px">
        <select id="seats-select" style="background:var(--background);padding:10px 12px;border-radius:var(--r-md);flex:1">
          <option value="1">1 seat</option><option value="2">2 seats</option>
          <option value="3" selected>3 seats</option><option value="4">4 seats</option>
        </select>
      </div>
      <input id="offer-notes" placeholder="Add a note for riders (optional)" maxlength="300"
        style="background:var(--background);padding:10px 12px;border-radius:var(--r-md);width:100%;margin-bottom:10px" />
      <button class="btn-primary" style="font-size:14px" data-action="offer-ride" data-id="${esc(e.id)}">Register as Driver</button>
    </div>`}

    <!-- Available rides -->
    <div class="section-title">Available Rides (${offers.length})</div>
    ${scored.length === 0
      ? `<div class="empty-state"><div class="empty-emoji">🚘</div><h3>No rides yet</h3><p>Be the first to offer a ride!</p></div>`
      : scored.map((s, i) => offerCard(s, i === 0)).join('')
    }
  `;
}

function offerCard({ offer, reason }, isBest) {
  const mine = state.sent.find(r => r.offerId === offer.id);
  return `
    <div class="offer-card">
      <div class="offer-left">
        ${isBest && !mine ? `<span class="suggested-badge">✦ Best match</span><br>` : ''}
        <div class="offer-driver">${esc(offer.driverName || 'Driver')}</div>
        <div class="offer-notes">${esc(offer.notes)}</div>
        <div class="offer-seats">${offer.seatsAvailable} seat${offer.seatsAvailable !== 1 ? 's' : ''} available · ${reason}</div>
      </div>
      <div class="offer-actions">
        <span class="seats-pill">${offer.seatsAvailable}/${offer.totalSeats}</span>
        ${mine
          ? statusPill(mine.status)
          : offer.seatsAvailable > 0
          ? `<button class="btn-primary" style="padding:8px 14px;font-size:13px;width:auto" data-action="request-ride" data-id="${esc(offer.id)}">Request</button>`
          : `<span style="font-size:12px;color:var(--text-tertiary)">Full</span>`
        }
      </div>
    </div>
  `;
}

// ── Render: Create Event ──────────────────────────────────────────────────

function renderCreateEvent() {
  const el = document.getElementById('view-create');
  if (!canPostEvents()) {
    el.innerHTML = `
      <div class="page-header"><h2>Post an Event</h2></div>
      <div class="empty-state">
        <div class="empty-emoji">🔒</div>
        <h3>Restricted</h3>
        <p>Only approved Staff and Student Reps can post events.</p>
      </div>`;
    return;
  }
  el.innerHTML = `
    <div class="page-header"><h2>Post an Event</h2></div>
    <form class="create-form" onsubmit="handleCreateEvent(event)">
      <div class="field-group">
        <label>Event Name</label>
        <input type="text" id="ev-name" placeholder="Spring Dance" maxlength="120" required />
      </div>
      <div class="field-group">
        <label>Date</label>
        <input type="date" id="ev-date" required />
      </div>
      <div class="field-group">
        <label>Start Time</label>
        <input type="time" id="ev-time" value="18:00" required />
      </div>
      <div class="field-group">
        <label>Location</label>
        <input type="text" id="ev-location" placeholder="School Gymnasium" maxlength="160" required />
      </div>
      <div class="field-group">
        <label>Description</label>
        <textarea id="ev-desc" rows="4" placeholder="What's happening?" maxlength="2000" required
          style="background:var(--background);padding:13px 14px;border-radius:var(--r-md);resize:vertical;font-size:15px;color:var(--text)"></textarea>
      </div>
      <div class="field-group">
        <label>Tags (comma separated)</label>
        <input type="text" id="ev-tags" placeholder="Dance, Social" />
      </div>
      <div class="field-group">
        <label>Theme</label>
        <select id="ev-theme" style="background:var(--background);padding:13px 14px;border-radius:var(--r-md)">
          <option value="warm">Warm (Terracotta)</option>
          <option value="cool" selected>Cool (Blue)</option>
          <option value="hero">Indigo</option>
          <option value="green">Green</option>
        </select>
      </div>
      <button type="submit" class="btn-primary">Post Event</button>
    </form>
  `;
}

async function handleCreateEvent(e) {
  e.preventDefault();
  const newEvent = {
    name:        document.getElementById('ev-name').value.trim(),
    date:        firebase.firestore.Timestamp.fromDate(new Date(`${document.getElementById('ev-date').value}T${document.getElementById('ev-time').value}`)),
    location:    document.getElementById('ev-location').value.trim(),
    description: document.getElementById('ev-desc').value.trim(),
    tags:        document.getElementById('ev-tags').value.split(',').map(t => t.trim()).filter(Boolean).slice(0, 10),
    colorTheme:  document.getElementById('ev-theme').value,
    organizerUid: state.profile?.uid || '',
    isFeatured:  false,
  };
  try {
    await db.collection('events').add(newEvent);
    showToast('Event posted!');
    navigate('home');
  } catch (err) { console.error(err); showToast('Failed to post event.'); }
}

// ── Render: Notifications ─────────────────────────────────────────────────

function renderNotifications() {
  const newest = (a, b) => toDate(b.timestamp) - toDate(a.timestamp);
  const received = [...state.received].sort(newest);
  const answered = state.sent.filter(r => r.status !== 'pending').sort(newest);
  const reminders = upcomingRides();

  document.getElementById('view-notifications').innerHTML = `
    <div class="page-header"><h2>Notifications</h2></div>
    ${reminders.map(({ event, role }) => `
      <div class="request-card">
        <div style="font-size:14px;font-weight:600">Coming up: ${esc(event.name)}</div>
        <div class="request-meta">${fmtDateTime(event.date)} · ${role}</div>
      </div>`).join('')}
    ${received.map(r => `
      <div class="request-card">
        <div style="font-size:14px;font-weight:600">${esc(r.fromUserName || 'Someone')} wants a ride</div>
        <div class="request-meta">${esc(eventName(r.eventId))} · ${fmtRelative(r.timestamp)}</div>
        ${r.status === 'pending' ? `
        <div class="request-actions">
          <button class="btn-accept" data-action="accept" data-id="${esc(r.id)}">Accept</button>
          <button class="btn-decline" data-action="decline" data-id="${esc(r.id)}">Decline</button>
        </div>` : statusPill(r.status)}
      </div>`).join('')}
    ${answered.map(r => `
      <div class="request-card">
        <div style="font-size:14px;font-weight:600">Your ride request was ${r.status === 'accepted' ? 'accepted' : 'declined'}</div>
        <div class="request-meta">${esc(eventName(r.eventId))}</div>
      </div>`).join('')}
    ${reminders.length + received.length + answered.length === 0
      ? `<div class="empty-state"><div class="empty-emoji">🔔</div><h3>All quiet</h3><p>Ride requests will show up here.</p></div>`
      : ''}
  `;
}

// Rides I'm driving or accepted for that start within the next 48 hours.
function upcomingRides() {
  const now = Date.now();
  return state.events
    .filter(e => toDate(e.date) >= now && toDate(e.date) - now < 48 * 3600 * 1000)
    .map(event => ({
      event,
      role: state.offers.some(o => o.eventId === event.id && o.driverUid === state.profile?.uid) ? "You're driving"
          : state.sent.some(r => r.eventId === event.id && r.status === 'accepted') ? 'You have a ride'
          : null,
    }))
    .filter(r => r.role);
}

// ── Render: My Rides ──────────────────────────────────────────────────────

function renderRides() {
  const myDrives = state.offers.filter(o => o.driverUid === state.profile?.uid);

  document.getElementById('view-rides').innerHTML = `
    <div class="page-header"><h2>My Rides</h2></div>

    <div class="section-title" style="margin-bottom:12px">My Drives</div>
    ${myDrives.length === 0
      ? `<p style="color:var(--text-secondary);font-size:14px;margin-bottom:28px">You haven't offered any rides yet.</p>`
      : myDrives.map(o => {
          return `<div class="ride-row">
            <div class="ride-left">
              <div class="ride-event">${esc(eventName(o.eventId))}</div>
              <div class="ride-role">${o.seatsAvailable}/${o.totalSeats} seats remaining</div>
            </div>
            <span class="status-pill" style="background:var(--tint);color:var(--primary)">Driver</span>
          </div>`;
        }).join('')
    }

    <div class="section-title" style="margin-top:24px;margin-bottom:12px">My Requests</div>
    ${state.sent.length === 0
      ? `<p style="color:var(--text-secondary);font-size:14px">You haven't requested any rides yet.</p>`
      : state.sent.map(r => {
          return `<div class="ride-row">
            <div class="ride-left">
              <div class="ride-event">${esc(eventName(r.eventId))}</div>
              <div class="ride-role">Passenger</div>
            </div>
            ${statusPill(r.status)}
          </div>`;
        }).join('')
    }
  `;
}

// ── Render: Shop ──────────────────────────────────────────────────────────

// Prices are also enforced in firestore.rules (redemptions). Keep both in sync.
const SHOP_ITEMS = [
  { id:1, name:'School Hoodie',  credits:150, emoji:'👕', category:'Apparel' },
  { id:2, name:'Water Bottle',   credits:75,  emoji:'🫙', category:'Accessories' },
  { id:3, name:'Sticker Pack',   credits:30,  emoji:'⭐', category:'Fun' },
  { id:4, name:'$10 Gift Card',  credits:200, emoji:'🎁', category:'Gift Cards' },
  { id:5, name:'Backpack',       credits:300, emoji:'🎒', category:'Accessories' },
  { id:6, name:'Phone Stand',    credits:50,  emoji:'📱', category:'Tech' },
];

function renderShop() {
  const myCredits = state.profile?.credits || 0;
  document.getElementById('view-shop').innerHTML = `
    <div class="header-row" style="margin-bottom:24px">
      <div><h2>Rewards Shop</h2><p style="color:var(--text-secondary);font-size:14px;margin-top:4px">Spend your credits</p></div>
      <div style="text-align:right">
        <div style="font-size:24px;font-weight:700">${myCredits}</div>
        <div style="font-size:12px;color:var(--text-secondary)">credits</div>
      </div>
    </div>
    <div class="shop-grid">
      ${SHOP_ITEMS.map(item => `
        <div class="shop-card">
          <div class="shop-emoji">${item.emoji}</div>
          <div class="shop-name">${item.name}</div>
          <div class="shop-cost">${item.credits} credits</div>
          <button class="shop-btn" data-action="redeem" data-id="${item.id}"
            ${myCredits < item.credits ? 'disabled style="opacity:.4;cursor:default"' : ''}>Redeem</button>
        </div>
      `).join('')}
    </div>
  `;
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
      if (credits < item.credits) throw userError('Not enough credits 😔');
      tx.set(redemption, {
        uid: state.user.uid, itemId: String(item.id), cost: item.credits,
        status: 'pending', createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      });
      tx.update(userRef, { credits: credits - item.credits, lastRedemption: redemption.id });
    });
    showToast(`🎉 ${item.name} redeemed!`);
  } catch (err) { actionFailed(err, 'Failed to redeem.'); }
}

// ── Render: Profile ───────────────────────────────────────────────────────

function renderProfile() {
  const p = state.profile || {};
  const initials = (p.name || '').split(' ').map(w => w[0]).slice(0,2).join('');
  const roleNames = { student:'Student', staff:'Staff / Faculty', studentRep:'Student Rep / Club Organizer' };
  const pendingRole = p.requestedRole && p.requestedRole !== 'student' && p.role === 'student';
  const roleLabel = (roleNames[p.role] || 'Student')
    + (pendingRole ? ` (${roleNames[p.requestedRole] || 'role'} pending approval)` : '');

  document.getElementById('view-profile').innerHTML = `
    <div class="page-header"><h2>Profile</h2></div>
    <div class="profile-card">
      <div class="avatar-ring">${esc(initials)}</div>
      <div class="profile-name">${esc(p.name)}</div>
      <div class="profile-email">${esc(p.email)}</div>
      <div class="profile-row"><span>School</span><span>${esc(p.school || '—')}</span></div>
      <div class="profile-row"><span>Year</span><span>${esc(p.year || '—')}</span></div>
      <div class="profile-row"><span>Role</span><span>${roleLabel}</span></div>
      <div class="profile-row"><span>Credits</span><span>${p.credits || 0} ⭐</span></div>
      <div style="margin-top:20px">
        <button class="btn-secondary" data-action="sign-out">Sign Out</button>
      </div>
    </div>
  `;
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
  const seats = parseInt(document.getElementById('seats-select').value);
  const notes = document.getElementById('offer-notes').value.trim();
  try {
    await db.collection('rideOffers').add({
      eventId, driverUid: state.profile.uid, driverName: state.profile.name,
      seatsAvailable: seats, totalSeats: seats, notes, createdAt: now(),
    });
    showToast("You're registered as a driver 🚗");
  } catch (err) { actionFailed(err, 'Failed to register.'); }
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
    showToast('Offer removed.');
  } catch (err) { actionFailed(err, 'Failed to remove offer.'); }
}

// The request ID is offerId_riderUid, so a rider can only request a ride once.
async function requestRide(offerId) {
  const { uid, name } = state.profile;
  try {
    await db.runTransaction(async tx => {
      const offer = (await tx.get(offerRef(offerId))).data();
      if (!offer || offer.seatsAvailable < 1) throw userError('That ride just filled up.');
      tx.set(requestRef(`${offerId}_${uid}`), {
        fromUserUid: uid, fromUserName: name, driverUid: offer.driverUid,
        offerId, eventId: offer.eventId, status: 'pending', timestamp: now(),
      });
      tx.update(offerRef(offerId), { seatsAvailable: offer.seatsAvailable - 1 });
    });
    showToast('Ride request sent ✨');
  } catch (err) { actionFailed(err, 'Failed to send request.'); }
}

async function acceptRequest(requestId) {
  const userRef = db.collection('users').doc(state.profile.uid);
  try {
    await db.runTransaction(async tx => {
      const credits = (await tx.get(userRef)).data().credits;
      tx.update(requestRef(requestId), { status: 'accepted' });
      tx.update(userRef, { credits: credits + 10, lastCreditRequest: requestId });
    });
    showToast('Ride accepted! +10 credits 🎉');
  } catch (err) { actionFailed(err, 'Action failed.'); }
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
    showToast('Request declined.');
  } catch (err) { actionFailed(err, 'Action failed.'); }
}

async function handleSignOut() {
  stopListeners();
  await auth.signOut();
}

// ── Matching (mirrors MatchingService.swift) ──────────────────────────────

function rankOffers(offers) {
  return offers
    .map(o => {
      let score = 0; const reasons = [];
      score += Math.min(o.seatsAvailable, 4) * 10;
      const free = o.seatsAvailable / o.totalSeats;
      if (free > 0.75)      { score += 10; }
      else if (free > 0.25) { score += 30; reasons.push('great fit'); }
      else                  { score += 15; }
      if ((o.notes || '').length > 10) { score += 20; reasons.push('driver left a note'); }
      if (o.seatsAvailable >= 3) reasons.push('plenty of room');
      const reason = reasons.length ? reasons.map(r => r[0].toUpperCase()+r.slice(1)).join(' · ') : 'Available';
      return { offer: o, score, reason };
    })
    .sort((a, b) => b.score - a.score || (a.offer.id < b.offer.id ? -1 : 1));
}

// ── Helpers ───────────────────────────────────────────────────────────────

// Escape anything user-written before putting it in innerHTML.
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, c =>
    ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
}

function eventName(id) { return state.events.find(e => e.id === id)?.name || 'Event'; }
function hasRequested(offerId) { return state.sent.some(r => r.offerId === offerId); }
function statusPill(status) {
  const known = ['pending', 'accepted', 'declined'].includes(status) ? status : 'pending';
  return `<span class="status-pill ${known}">${capitalize(known)}</span>`;
}

function canPostEvents() {
  return ['staff','studentRep'].includes(state.profile?.role);
}

function updateNotifBadge() {
  const count = state.received.filter(r => r.status === 'pending').length;
  const badge = document.getElementById('notif-badge');
  const bnavBadge = document.getElementById('bnav-badge');
  [badge, bnavBadge].forEach(b => {
    if (!b) return;
    b.textContent = count;
    b.classList.toggle('hidden', count === 0);
  });
}

function themeIcon(theme) {
  return { warm:'🎉', cool:'🌊', hero:'✨', green:'🌿' }[theme] || '📅';
}

function themeClass(theme) {
  return `bg-${['warm', 'cool', 'hero', 'green'].includes(theme) ? theme : 'cool'}`;
}

// Server timestamps are briefly null on the client that wrote them.
function toDate(ts) { return ts?.toDate ? ts.toDate() : new Date(ts ?? Date.now()); }

function fmtDateTime(ts) {
  return toDate(ts).toLocaleString('en-US', { weekday:'short', month:'short', day:'numeric', hour:'numeric', minute:'2-digit' });
}

function fmtDate(ts) {
  return toDate(ts).toLocaleDateString('en-US', { month:'short', day:'numeric', year:'numeric' });
}

function fmtRelative(ts) {
  const secs = (Date.now() - toDate(ts)) / 1000;
  if (secs < 60)    return 'Just now';
  if (secs < 3600)  return `${Math.floor(secs/60)}m ago`;
  if (secs < 86400) return `${Math.floor(secs/3600)}h ago`;
  return `${Math.floor(secs/86400)}d ago`;
}

function capitalize(s) { return s ? s[0].toUpperCase() + s.slice(1) : ''; }

let toastTimer;
function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 3000);
}

function showAuthError(msg) {
  const el = document.getElementById('auth-error');
  el.textContent = msg;
  el.classList.remove('hidden');
}
function clearAuthError() { document.getElementById('auth-error').classList.add('hidden'); }

function setAuthLoading(on) {
  ['btn-signin','btn-signup'].forEach(id => {
    const btn = document.getElementById(id);
    if (btn) btn.disabled = on;
  });
}

function friendlyError(err) {
  const code = err.code || '';
  if (code.includes('wrong-password') || code.includes('invalid-credential')) return 'Incorrect email or password.';
  if (code.includes('user-not-found'))   return 'No account found with that email.';
  if (code.includes('email-already'))    return 'An account already exists for this email.';
  if (code.includes('weak-password'))    return 'Password must be at least 6 characters.';
  return err.message || 'Something went wrong. Please try again.';
}
