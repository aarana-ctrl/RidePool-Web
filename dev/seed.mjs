// Fills the local Firebase emulators with a believable school. Wipes them first,
// so it can be run again at any time. It only ever talks to 127.0.0.1.
import { readFileSync } from 'node:fs';

const PROJECT = 'project-ridepool';
const AUTH = `http://127.0.0.1:9099`;
const STORE = `http://127.0.0.1:8085`;
const DOCS = `projects/${PROJECT}/databases/(default)/documents`;
const { password, accounts } = JSON.parse(readFileSync(new URL('accounts.json', import.meta.url)));

async function call(method, url, body) {
  const res = await fetch(url, {
    method, body: body && JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
  });
  if (!res.ok) throw new Error(`${method} ${url}: ${res.status} ${await res.text()}`);
  return res.json();
}

const value = v =>
    typeof v === 'boolean' ? { booleanValue: v }
  : typeof v === 'number'  ? { integerValue: String(v) }
  : v instanceof Date      ? { timestampValue: v.toISOString() }
  : Array.isArray(v)       ? { arrayValue: { values: v.map(value) } }
  : { stringValue: v };

const writes = [];
const put = (path, data) => writes.push({ update: {
  name: `${DOCS}/${path}`,
  fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, value(v)])),
} });

// `days` from today at a local clock time, so the data never goes stale.
function at(days, hour, minute = 0) {
  const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, minute, 0, 0); return d;
}
const ago = minutes => new Date(Date.now() - minutes * 60000);
// The game is tonight, or tomorrow when it's already too late in the day.
const gameNight = at(new Date() < at(0, 17) ? 0 : 1, 19);

// key: [name, when, place, tags, theme, organizer, description]
const EVENTS = {
  bball:     ['Boys Basketball vs. Eastlake', gameNight, 'Main Gym', ['Sports'], 'warm', 'staff', 'League opener. Student section is wearing white. Doors open 45 minutes before tip-off, and entry is free with your student ID.'],
  robotics:  ['Robotics Build Night', at(1, 17, 30), 'Shop Room 114', ['Tech', 'Club'], 'cool', 'organizer', 'Drivetrain has to be done tonight. No experience needed, we will find you a job. Pizza at 7.'],
  choir:     ['Winter Choir Concert', at(2, 19), 'Performing Arts Center', ['Arts'], 'hero', 'staff', 'All four choirs, plus the jazz band in the second half. Runs about 90 minutes.'],
  formal:    ['Winter Formal', at(4, 20), 'Lakeside Ballroom, Pier 3', ['Dance', 'Social'], 'hero', 'organizer', 'Tickets are $25 at lunch or $30 at the door. The venue is 20 minutes from school and there is almost no parking, so please share cars. Last song is at 11.'],
  foodbank:  ['Food Bank Morning', at(4, 9), 'Hopelink Warehouse', ['Club', 'Food'], 'green', 'organizer', 'Sorting and packing until noon. Counts for three service hours. Closed-toe shoes only.'],
  swim:      ['Swim Meet at Juanita', at(6, 15, 30), 'Juanita Aquatic Center', ['Sports'], 'cool', 'staff', 'Away meet. The team bus is full, so families and friends need their own way there.'],
  lunar:     ['Lunar New Year Night Market', at(8, 17), 'Commons and Courtyard', ['Cultural', 'Food'], 'warm', 'organizer', 'Twelve food stalls run by student clubs, a lion dance at 6:30, and calligraphy tables all evening. Bring cash.'],
  debate:    ['Debate Regionals', at(9, 7, 30), 'Newport High School', ['Academic'], 'cool', 'staff', 'Round one starts at 8:15 sharp. Drivers, plan to stay all day.'],
  sat:       ['SAT Practice Test', at(11, 8, 30), 'Library', ['Academic'], 'green', 'staff', 'Full-length and timed. Bring a charged laptop and a snack.'],
  hackathon: ['24-Hour Hackathon', at(13, 10), 'UW Innovation Center', ['Tech', 'Academic'], 'cool', 'organizer', 'Teams of up to four. Overnight permission slips are due by Wednesday. Bring a sleeping bag.'],
  musical:   ['Spring Musical Auditions', at(15, 15, 15), 'Black Box Theater', ['Arts'], 'hero', 'staff', 'Prepare 16 bars and a short monologue. Callbacks are posted the next morning.'],
  ski:       ['Ski Club: Stevens Pass', at(17, 5, 45), 'Stevens Pass', ['Sports', 'Club'], 'cool', 'organizer', 'Leaving before sunrise, back by 8 PM. Rentals are cheaper if you book by Thursday. Cars need chains or snow tires.'],
  art:       ['Student Art Show', at(20, 16), 'Kirkland Arts Center', ['Exhibition', 'Arts'], 'hero', 'staff', 'Opening reception for the AP Studio portfolios. Family welcome.'],
  science:   ['Science Olympiad Invitational', at(23, 7), 'Skyline High School', ['Academic', 'Tech'], 'green', 'staff', 'Builds must be impounded by 7:45. Check the drive folder for your event block.'],
  soccer:    ['Girls Soccer Tryouts', at(26, 15, 30), 'Sixty Acres Park', ['Sports'], 'green', 'staff', 'Three days, attend at least two. Physical forms must be on file first.'],
  beach:     ['Senior Beach Bonfire', at(33, 18, 30), 'Golden Gardens', ['Social', 'Food'], 'warm', 'organizer', 'Bring layers and something to roast. We have two fire pits reserved until 10.'],
  // Past, so ride history and counts have something in them.
  home:      ['Homecoming Game', at(-61, 19), 'Stadium', ['Sports'], 'warm', 'staff', 'Kickoff at 7.'],
  halloween: ['Haunted Hallways', at(-48, 18), 'East Wing', ['Social'], 'hero', 'organizer', 'Drama Club takes over the east wing.'],
  mun:       ['Model UN Conference', at(-24, 8), 'Bellevue College', ['Academic'], 'cool', 'staff', 'Two committees, one very long day.'],
  toys:      ['Toy Drive Drop-off', at(-9, 15), "Seattle Children's", ['Club'], 'green', 'organizer', 'Delivering everything we collected.'],
};

// [event, driver, seats, taken, note]. Drivers are account keys or invented people.
const OFFERS = [
  ['bball', 'driver', 4, 2, 'Leaving the student lot at 6:15. Coming straight back after.'],
  ['bball', 'Hannah Brooks', 3, 3, 'From Education Hill, 6 PM'],
  ['bball', 'Diego Ramos', 2, 0, 'Can pick up near Downtown Park'],
  ['robotics', 'Sam Whitfield', 3, 1, 'Leaving right after 6th period'],
  ['choir', 'Grace Kim', 4, 1, 'Leaving Rose Hill at 6:20. My mom is driving.'],
  ['choir', 'driver', 3, 0, 'From the student lot, 6:30'],
  ['formal', 'driver', 4, 3, 'Leaving Marymoor park-and-ride at 7:15. Room for coats in the back.'],
  ['formal', 'Hannah Brooks', 4, 2, 'Doing a loop through Education Hill from 7. Leaving the dance at 11.'],
  ['formal', 'Jordan Ellis', 5, 1, 'Minivan! Meet at the front office at 7:20.'],
  ['formal', 'Diego Ramos', 1, 0, 'One spot, leaving Kirkland at 7:30'],
  ['formal', 'Grace Kim', 3, 3, 'Full, sorry'],
  ['foodbank', 'organizer', 4, 1, 'Meeting at the flagpole at 8:30'],
  ['swim', 'Noah Fischer', 3, 1, 'Leaving at the last bell'],
  ['swim', 'Hannah Brooks', 2, 0, ''],
  ['lunar', 'Mei Lin', 4, 2, 'Setting up early, so leaving at 3:30'],
  ['lunar', 'driver', 4, 0, 'From the student lot at 4:40'],
  ['debate', 'staff', 5, 3, 'School van. Leaving the bus loop at 6:50, not a minute later.'],
  ['hackathon', 'Sam Whitfield', 4, 2, 'Leaving at 9. Trunk is full of monitors, so pack light.'],
  ['hackathon', 'Anika Rao', 3, 0, 'From Overlake transit center, 9:10'],
  ['ski', 'Noah Fischer', 4, 4, 'Snow tires, 4 AM pickup'],
  ['ski', 'Jordan Ellis', 5, 2, 'Minivan with a roof box. Leaving school at 3:45 AM.'],
  ['art', 'Mei Lin', 3, 0, 'Leaving at 3:30'],
  ['beach', 'Diego Ramos', 4, 1, 'Leaving Kirkland at 5:30'],
  ['home', 'driver', 4, 3, 'From the student lot'],
  ['halloween', 'Hannah Brooks', 3, 2, ''],
  ['mun', 'driver', 4, 2, 'Leaving at 7'],
  ['toys', 'Jordan Ellis', 5, 3, ''],
];

// [rider, event, driver, status, minutes ago]. Every row also holds a seat unless
// declined, and is already counted in `taken` above.
const REQUESTS = [
  ['student', 'formal', 'Hannah Brooks', 'accepted', 60 * 26],
  ['student', 'bball', 'driver', 'accepted', 60 * 5],
  ['student', 'choir', 'Grace Kim', 'pending', 60 * 3],
  ['student', 'swim', 'Noah Fischer', 'declined', 60 * 20],
  ['student', 'home', 'driver', 'accepted', 60 * 24 * 63],
  ['student', 'halloween', 'Hannah Brooks', 'accepted', 60 * 24 * 50],
  ['Chloe Martin', 'bball', 'driver', 'pending', 18],
  ['Ravi Shah', 'formal', 'driver', 'pending', 42],
  ['Ella Novak', 'formal', 'driver', 'pending', 60 * 7],
  ['organizer', 'formal', 'driver', 'accepted', 60 * 30],
  ['Ben Carter', 'home', 'driver', 'accepted', 60 * 24 * 62],
  ['Ella Novak', 'home', 'driver', 'accepted', 60 * 24 * 62],
  ['Ravi Shah', 'mun', 'driver', 'accepted', 60 * 24 * 26],
  ['Chloe Martin', 'mun', 'driver', 'accepted', 60 * 24 * 26],
  ['Ben Carter', 'foodbank', 'organizer', 'pending', 60 * 2],
  ['Anika Rao', 'debate', 'staff', 'accepted', 60 * 48],
  ['Theo Vance', 'debate', 'staff', 'accepted', 60 * 47],
  ['Chloe Martin', 'debate', 'staff', 'pending', 60 * 4],
  ['driver', 'robotics', 'Sam Whitfield', 'accepted', 60 * 9],
];

const REDEMPTIONS = [['driver', '3', 30, 60 * 24 * 20], ['driver', '6', 50, 60 * 24 * 4]];

export async function seed() {
  await Promise.all([
    call('DELETE', `${AUTH}/emulator/v1/projects/${PROJECT}/accounts`),
    call('DELETE', `${STORE}/emulator/v1/${DOCS}`),
  ]);

  const people = {};   // key or name -> { uid, name }
  const person = who => people[who] ??= { uid: `demo-${Object.keys(people).length}-${who.toLowerCase().replace(/\W+/g, '-')}`, name: who };
  await Promise.all(accounts.map(async a => {
    const { localId } = await call('POST', `${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=local`,
      { email: a.email, password, displayName: a.name, returnSecureToken: true });
    people[a.key] = { uid: localId, name: a.name };
    put(`users/${localId}`, { uid: localId, email: a.email, name: a.name, school: 'Cedar Valley High School',
      year: a.year, role: a.role, requestedRole: a.requestedRole, credits: a.credits });
  }));

  for (const [key, [name, date, location, tags, colorTheme, organizer, description]] of Object.entries(EVENTS)) {
    put(`events/${key}`, { name, date, location, tags, colorTheme, description,
      organizerUid: person(organizer).uid, isFeatured: false });
  }
  const offerId = (event, driver) => `${event}-${person(driver).uid}`;
  OFFERS.forEach(([event, driver, totalSeats, taken, notes], i) => {
    const d = person(driver);
    put(`rideOffers/${offerId(event, driver)}`, { eventId: event, driverUid: d.uid, driverName: d.name,
      totalSeats, seatsAvailable: totalSeats - taken, notes, createdAt: ago(60 * 24 * 2 + i * 37) });
  });
  for (const [rider, event, driver, status, minutes] of REQUESTS) {
    const r = person(rider), id = offerId(event, driver);
    put(`rideRequests/${id}_${r.uid}`, { fromUserUid: r.uid, fromUserName: r.name, driverUid: person(driver).uid,
      offerId: id, eventId: event, status, timestamp: ago(minutes) });
  }
  REDEMPTIONS.forEach(([who, itemId, cost, minutes], i) =>
    put(`redemptions/demo-${i}`, { uid: person(who).uid, itemId, cost, status: 'pending', createdAt: ago(minutes) }));

  await call('POST', `${STORE}/v1/${DOCS}:commit`, { writes });
  const count = writes.length; writes.length = 0;
  return count;
}

if (import.meta.url === `file://${process.argv[1]}`) console.log(`Seeded ${await seed()} documents.`);
