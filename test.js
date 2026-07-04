const { analyzePrayers, getAirport, FIVE_PRAYERS, CALCULATION_METHODS } = require('./prayerAnalysis');

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    passed++;
    console.log('  ✓', message);
  } else {
    failed++;
    console.log('  ✗', message);
  }
}

function findPrayer(result, name) {
  if (!result) return [];
  return result.prayers.filter(p => p.prayer === name);
}

function hasStatus(result, name, status) {
  if (!result) return false;
  return findPrayer(result, name).some(p => p.status === status);
}

function hasColor(result, name, color) {
  if (!result) return false;
  return findPrayer(result, name).some(p => p.color === color);
}

function statusSummary(result, name) {
  if (!result) return 'no result';
  const list = findPrayer(result, name);
  return list.map(p => `${p.status}(${p.color})`).join(', ');
}

async function describe(label, fn) {
  console.log(`\n${label}`);
  await fn();
}

(async () => {

// 1. Short domestic flight — SEA 14:00 PST → SFO 16:00 PST (same TZ)
await describe('1. Short domestic flight (SEA→SFO)', async () => {
  const date = '2026-06-15T14:00:00-07:00';
  const arr = '2026-06-15T16:00:00-07:00';
  const result = await analyzePrayers({ departureIata: 'SEA', arrivalIata: 'SFO', departureUtc: date, arrivalUtc: arr, method: 'ISNA' });
  assert(result.durationMinutes === 120, `Duration is 120 min (${result.durationMinutes})`);
  assert(!hasStatus(result, 'Fajr', 'during-flight'), 'Fajr not during flight');
  assert(!hasStatus(result, 'Dhuhr', 'during-flight'), 'Dhuhr not during flight');
  assert(!hasStatus(result, 'Asr', 'during-flight'), 'Asr not during flight');
  assert(!hasStatus(result, 'Maghrib', 'during-flight'), 'Maghrib not during flight');
  assert(!hasStatus(result, 'Isha', 'during-flight'), 'Isha not during flight');
  assert(result.departure.timezone === 'America/Los_Angeles', 'Departure timezone correct');
  assert(result.arrival.timezone === 'America/Los_Angeles', 'Arrival timezone correct');
});

// 2. Long international flight — JFK 22:00 EST → DXB 19:30+1 GST
await describe('2. Long international flight (JFK→DXB)', async () => {
  const dep = '2026-06-15T22:00:00-04:00';
  const arr = '2026-06-16T19:30:00+04:00';
  const result = await analyzePrayers({ departureIata: 'JFK', arrivalIata: 'DXB', departureUtc: dep, arrivalUtc: arr, method: 'MWL' });
  assert(result.durationMinutes === 810 || Math.abs(result.durationMinutes - 810) < 10, `Duration is ~13.5h (${result.durationText})`);
  assert(hasStatus(result, 'Fajr', 'during-flight') || hasStatus(result, 'Fajr', 'before-departure'), 'Fajr handled: ' + statusSummary(result, 'Fajr'));
  assert(result.prayers.some(p => p.status === 'during-flight' || p.status === 'combine-after-arrival' || p.status === 'combine-before-departure'),
    'At least one prayer handled during/combined');
  assert(result.arrival.timezone === 'Asia/Dubai', 'Arrival timezone correct');
});

// 3. Combining needed — LHR 09:00 GMT → JFK 12:00 EST
await describe('3. Flight where combining is needed (LHR→JFK)', async () => {
  const dep = '2026-06-15T09:00:00+01:00';
  const arr = '2026-06-15T12:00:00-04:00';
  const result = await analyzePrayers({ departureIata: 'LHR', arrivalIata: 'JFK', departureUtc: dep, arrivalUtc: arr, method: 'MWL' });
  assert(result.durationMinutes === 480, `Duration is 8h (${result.durationText})`);
  const hasCombine = result.prayers.some(p => p.status.startsWith('combine'));
  assert(hasCombine, 'Some combining recommendation exists');
});

// 4. Overnight flight crossing midnight — LAX 23:00 PST → LHR 17:00+1 GMT
await describe('4. Overnight flight crossing midnight (LAX→LHR)', async () => {
  const dep = '2026-06-15T23:00:00-07:00';
  const arr = '2026-06-16T17:00:00+01:00';
  const result = await analyzePrayers({ departureIata: 'LAX', arrivalIata: 'LHR', departureUtc: dep, arrivalUtc: arr, method: 'MWL' });
  assert(result.allPrayerTimes.length >= 2, 'Prayers calculated for both dates (' + result.allPrayerTimes.length + ' days)');
  assert(result.prayers.some(p => p.prayer === 'Fajr'),
    'Fajr listed: ' + statusSummary(result, 'Fajr'));
});

// 5. Very long flight — DXB 08:00 GST → LAX 13:00 PST
await describe('5. Very long flight (DXB→LAX)', async () => {
  const dep = '2026-06-15T08:00:00+04:00';
  const arr = '2026-06-15T13:00:00-07:00';
  const result = await analyzePrayers({ departureIata: 'DXB', arrivalIata: 'LAX', departureUtc: dep, arrivalUtc: arr, method: 'MWL' });
  assert(result.durationMinutes >= 16 * 60, `Duration is 16+ hours (${result.durationText})`);
  const handled = result.prayers.filter(p => p.status === 'during-flight' || p.status.startsWith('combine'));
  assert(handled.length >= 2, `Multiple prayers handled during/combined (${handled.length})`);
});

// 6. Hajj/Umrah flight to Jeddah — JFK 20:00 EST → JED 18:00+1 AST
await describe('6. Hajj/Umrah flight to Jeddah (JFK→JED)', async () => {
  const dep = '2026-06-15T20:00:00-04:00';
  const arr = '2026-06-16T18:00:00+03:00';
  const result = await analyzePrayers({ departureIata: 'JFK', arrivalIata: 'JED', departureUtc: dep, arrivalUtc: arr, method: 'auto' });
  assert(result.method === 'Makkah', `Makkah method used for Saudi destination (${result.method})`);
  assert(result.prayers.some(p => p.prayer === 'Fajr'),
    'Fajr listed: ' + statusSummary(result, 'Fajr'));
});

// 7. Date formatting sanity
await describe('7. Time formatting', async () => {
  const dep = '2026-06-15T14:00:00-07:00';
  const arr = '2026-06-15T16:00:00-07:00';
  const result = await analyzePrayers({ departureIata: 'SEA', arrivalIata: 'SFO', departureUtc: dep, arrivalUtc: arr, method: 'ISNA' });
  assert(result.departure.local.includes('2:00'), 'Departure formatted in local time: ' + result.departure.local);
  assert(result.arrival.local.includes('4:00'), 'Arrival formatted in local time: ' + result.arrival.local);
});

// 8. North America default ISNA
await describe('8. North America default method', async () => {
  const result = await analyzePrayers({ departureIata: 'JFK', arrivalIata: 'LAX', departureUtc: '2026-06-15T14:00:00-04:00', arrivalUtc: '2026-06-15T17:00:00-07:00', method: 'auto' });
  assert(result.method === 'ISNA', `ISNA default for North America (${result.method})`);
});

console.log('\n────────────────────────────');
console.log(`Tests: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

})();
