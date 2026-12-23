// Rules tests. Run with `npm install && npm test` in this folder (needs Java 21+).
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, it } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp,
  setDoc, Timestamp, updateDoc, where, writeBatch,
} from 'firebase/firestore';

let env;
const db = (uid, email = `${uid}@lwsd.org`) => env.authenticatedContext(uid, { email }).firestore();

const profile = (uid, extra = {}) => ({
  uid, name: uid, email: `${uid}@lwsd.org`, school: 'RHS', year: 'Junior', role: 'student', credits: 0, ...extra,
});
const event = (organizerUid, extra = {}) => ({
  name: 'Dance', date: Timestamp.now(), description: '', location: 'Gym',
  organizerUid, tags: [], colorTheme: 'cool', isFeatured: false, ...extra,
});
const offer = (driverUid, extra = {}) => ({
  eventId: 'e1', driverUid, driverName: driverUid, seatsAvailable: 2, totalSeats: 2, notes: '', ...extra,
});
const request = (rider, extra = {}) => ({
  fromUserUid: rider, fromUserName: rider, driverUid: 'driver', offerId: 'o1', eventId: 'e1', status: 'pending', ...extra,
});

function requestSeat(fs, rider, seats = 1, extra = {}) {
  const batch = writeBatch(fs);
  batch.set(doc(fs, 'rideRequests', `o1_${rider}`), request(rider, { timestamp: serverTimestamp(), ...extra }));
  batch.update(doc(fs, 'rideOffers', 'o1'), { seatsAvailable: seats });
  return batch.commit();
}
function accept(fs, credits = 10) {
  const batch = writeBatch(fs);
  batch.update(doc(fs, 'rideRequests', 'o1_rider'), { status: 'accepted' });
  batch.update(doc(fs, 'users', 'driver'), { credits, lastCreditRequest: 'o1_rider' });
  return batch.commit();
}
function redeem(fs, { id = 'r1', itemId = '3', cost = 30, credits = 70 } = {}) {
  const batch = writeBatch(fs);
  batch.set(doc(fs, 'redemptions', id), { uid: 'rich', itemId, cost, status: 'pending', createdAt: serverTimestamp() });
  batch.update(doc(fs, 'users', 'rich'), { credits, lastRedemption: id });
  return batch.commit();
}
const seed = (path, data) => env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), path), data));

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-ridepool',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
});
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await seed('users/driver', profile('driver'));
  await seed('users/rider', profile('rider'));
  await seed('users/other', profile('other'));
  await seed('users/rep', profile('rep', { role: 'studentRep' }));
  await seed('users/staff', profile('staff', { role: 'staff' }));
  await seed('users/rich', profile('rich', { credits: 100 }));
  await seed('events/e1', event('rep'));
  await seed('rideOffers/o1', offer('driver'));
});

describe('access', () => {
  it('denies signed-out and non-school users', async () => {
    const anon = env.unauthenticatedContext().firestore();
    await assertFails(getDocs(collection(anon, 'events')));
    await assertFails(getDocs(collection(db('x', 'x@gmail.com'), 'events')));
    await assertFails(getDocs(collection(db('x', 'x@notlwsd.org'), 'events')));
  });
  it('allows known school domains', async () => {
    for (const email of ['a@uw.edu', 'a@cs.uw.edu', 'a@kent.k12.wa.us', 'a@lwsd.org', 'A@LWSD.ORG', 'a@x.ac.uk', 'a@foo.isd.org', 'a@isd.org']) {
      await assertSucceeds(getDocs(collection(db('x', email), 'events')));
    }
  });
  it('denies unknown collections', () => assertFails(getDoc(doc(db('rider'), 'secrets/x'))));
});

describe('users', () => {
  it('keeps profiles private', async () => {
    await assertSucceeds(getDoc(doc(db('rider'), 'users/rider')));
    await assertFails(getDoc(doc(db('rider'), 'users/driver')));
    await assertFails(getDocs(collection(db('rider'), 'users')));
  });
  it('creates only student profiles with no credits', async () => {
    const mine = doc(db('new'), 'users/new');
    await assertFails(setDoc(mine, profile('new', { role: 'staff' })));
    await assertFails(setDoc(mine, profile('new', { credits: 500 })));
    await assertFails(setDoc(mine, profile('new', { email: 'someone@lwsd.org' })));
    await assertFails(setDoc(doc(db('new'), 'users/victim'), profile('victim')));
    await assertSucceeds(setDoc(mine, profile('new', { requestedRole: 'staff' })));
  });
  it('blocks changing own role or credits', async () => {
    const mine = doc(db('rider'), 'users/rider');
    await assertFails(updateDoc(mine, { role: 'staff' }));
    await assertFails(updateDoc(mine, { credits: 10 }));
    await assertFails(updateDoc(mine, { credits: 10, lastCreditRequest: 'nope' }));
    await assertSucceeds(updateDoc(mine, { school: 'EHS', year: 'Senior', requestedRole: 'staff' }));
  });
});

describe('events', () => {
  it('only approved users can post, as themselves', async () => {
    await assertFails(addDoc(collection(db('rider'), 'events'), event('rider')));
    await assertSucceeds(addDoc(collection(db('rep'), 'events'), event('rep')));
    await assertSucceeds(addDoc(collection(db('staff'), 'events'), event('staff')));
    await assertFails(addDoc(collection(db('rep'), 'events'), event('staff')));
    await assertFails(addDoc(collection(db('rep'), 'events'), event('rep', { colorTheme: '"><script>' })));
  });
  it('only the organizer edits; organizer or staff delete', async () => {
    await assertFails(updateDoc(doc(db('staff'), 'events/e1'), { name: 'Hacked' }));
    await assertSucceeds(updateDoc(doc(db('rep'), 'events/e1'), { name: 'Renamed' }));
    await assertFails(deleteDoc(doc(db('rider'), 'events/e1')));
    await assertSucceeds(deleteDoc(doc(db('staff'), 'events/e1')));
  });
});

describe('offers', () => {
  const add = (fs, data) => addDoc(collection(fs, 'rideOffers'), { ...data, createdAt: serverTimestamp() });
  it('creates only valid offers as yourself', async () => {
    await assertSucceeds(add(db('rider'), offer('rider')));
    await assertFails(add(db('rider'), offer('driver')));
    await assertFails(add(db('rider'), offer('rider', { driverName: 'Principal' })));
    await assertFails(add(db('rider'), offer('rider', { seatsAvailable: 50, totalSeats: 50 })));
    await assertFails(add(db('rider'), offer('rider', { eventId: 'missing' })));
  });
  it('blocks others from editing or deleting', async () => {
    await assertFails(updateDoc(doc(db('rider'), 'rideOffers/o1'), { seatsAvailable: 1 }));
    await assertFails(updateDoc(doc(db('rider'), 'rideOffers/o1'), { notes: 'x' }));
    await assertFails(deleteDoc(doc(db('rider'), 'rideOffers/o1')));
    await assertSucceeds(updateDoc(doc(db('driver'), 'rideOffers/o1'), { notes: 'Leaving at 6' }));
    await assertSucceeds(deleteDoc(doc(db('driver'), 'rideOffers/o1')));
  });
});

describe('requests', () => {
  it('takes exactly one seat, once', async () => {
    const fs = db('rider');
    await assertFails(requestSeat(fs, 'rider', 0));
    await assertFails(requestSeat(fs, 'rider', 2));
    await assertFails(setDoc(doc(fs, 'rideRequests/o1_rider'), request('rider', { timestamp: serverTimestamp() })));
    await assertSucceeds(requestSeat(fs, 'rider'));
    await assertFails(requestSeat(fs, 'rider', 0));
  });
  it('rejects forged, full and self requests', async () => {
    await assertFails(requestSeat(db('rider'), 'rider', 1, { status: 'accepted' }));
    await assertFails(requestSeat(db('rider'), 'rider', 1, { driverUid: 'other' }));
    await assertFails(requestSeat(db('other'), 'rider'));
    await assertFails(requestSeat(db('driver'), 'driver'));
    await seed('rideOffers/o1', offer('driver', { seatsAvailable: 0 }));
    await assertFails(requestSeat(db('rider'), 'rider', -1));
  });
  it('is visible only to the rider and driver', async () => {
    await requestSeat(db('rider'), 'rider');
    const mine = (uid, field) => getDocs(query(collection(db(uid), 'rideRequests'), where(field, '==', uid)));
    await assertSucceeds(mine('rider', 'fromUserUid'));
    await assertSucceeds(mine('driver', 'driverUid'));
    await assertFails(getDoc(doc(db('other'), 'rideRequests/o1_rider')));
    await assertFails(getDocs(collection(db('other'), 'rideRequests')));
  });
  it('only the driver responds', async () => {
    await requestSeat(db('rider'), 'rider');
    await assertFails(updateDoc(doc(db('rider'), 'rideRequests/o1_rider'), { status: 'accepted' }));
    await assertSucceeds(updateDoc(doc(db('driver'), 'rideRequests/o1_rider'), { status: 'declined' }));
    await assertFails(updateDoc(doc(db('driver'), 'rideRequests/o1_rider'), { status: 'accepted' }));
  });
});

describe('credits', () => {
  it('pays 10 credits once per accepted request', async () => {
    await requestSeat(db('rider'), 'rider');
    await assertFails(updateDoc(doc(db('driver'), 'users/driver'), { credits: 10, lastCreditRequest: 'o1_rider' }));
    await assertFails(accept(db('driver'), 500));
    await assertSucceeds(accept(db('driver')));
    await assertFails(accept(db('driver'), 20));
    await assertFails(updateDoc(doc(db('driver'), 'users/driver'), { credits: 20, lastCreditRequest: 'o1_rider' }));
    await assertSucceeds(updateDoc(doc(db('driver'), 'rideRequests/o1_rider'), { status: 'declined' }));
    await assertFails(accept(db('driver'), 20));
  });
  it('redeems only at list price with enough credits', async () => {
    const fs = db('rich');
    await assertFails(redeem(fs, { cost: 1, credits: 99 }));
    await assertFails(redeem(fs, { credits: 100 }));
    await assertFails(redeem(fs, { itemId: '1', cost: 150, credits: -50 }));
    await assertFails(redeem(fs, { itemId: '99', cost: 0, credits: 100 }));
    await assertFails(updateDoc(doc(fs, 'users/rich'), { credits: 70, lastRedemption: 'r1' }));
    await assertSucceeds(redeem(fs));
    await assertFails(redeem(fs, { credits: 40 }));
    await assertSucceeds(redeem(fs, { id: 'r2', credits: 40 }));
  });
});
