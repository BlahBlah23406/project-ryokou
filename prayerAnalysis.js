const adhanPromise = import('./adhan-loader.mjs');
let adhan = null;
const fs = require('fs');
const path = require('path');

const airportsPath = path.join(__dirname, 'airports.json');
const airports = JSON.parse(fs.readFileSync(airportsPath, 'utf8'));

const PRAYER_NAMES = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
const FIVE_PRAYERS = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];

async function getAdhan() {
  if (!adhan) adhan = await adhanPromise;
  return adhan;
}

const CALCULATION_METHODS = {
  MWL: 'MuslimWorldLeague',
  ISNA: 'NorthAmerica',
  Egyptian: 'Egyptian',
  Makkah: 'UmmAlQura',
  Karachi: 'Karachi',
  Tehran: 'Tehran',
  Gulf: 'Dubai',
  Turkey: 'Turkey',
  Russia: 'Russia',
  France: 'France',
  Singapore: 'Singapore'
};

async function getCoordinates(airport) {
  const { Coordinates } = await getAdhan();
  return new Coordinates(airport.lat, airport.lng);
}

async function getCalculationMethod(methodKey) {
  const { CalculationMethod } = await getAdhan();
  const key = methodKey || 'MWL';
  const methodName = CALCULATION_METHODS[key] || 'MuslimWorldLeague';
  return CalculationMethod[methodName]();
}

function formatInTz(date, timeZone, options = {}) {
  if (!date || isNaN(date.getTime())) return '';
  const opts = { timeZone, hour: 'numeric', minute: '2-digit', hour12: true, ...options };
  return new Intl.DateTimeFormat('en-US', opts).format(date);
}

function formatDateInTz(date, timeZone) {
  return formatInTz(date, timeZone, { weekday: 'short', month: 'short', day: 'numeric' });
}

function formatFullInTz(date, timeZone) {
  if (!date || isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  }).format(date);
}

function toLocalInputValue(utcDate, timeZone) {
  const s = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(utcDate);
  const [datePart, timePart] = s.split(', ');
  return `${datePart}T${timePart}`;
}

function parseAirportTime(timeStr, timeZone) {
  if (!timeStr) return null;
  if (timeStr instanceof Date) return isNaN(timeStr.getTime()) ? null : timeStr;
  const str = String(timeStr).trim();
  
  const hasNonZeroOffset = /[+-](?:0[1-9]|1[0-4]):?[0-5]\d$/.test(str) && !/[+-]00:?00$/.test(str);
  if (hasNonZeroOffset) {
    const d = new Date(str);
    if (!isNaN(d.getTime())) return d;
  }

  const match = str.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2})?)/);
  if (!match) {
    const d = new Date(str);
    return isNaN(d.getTime()) ? null : d;
  }

  const datePart = match[1];
  let timePart = match[2];
  if (timePart.length === 5) timePart += ':00';

  if (!timeZone) {
    const d = new Date(`${datePart}T${timePart}Z`);
    return isNaN(d.getTime()) ? null : d;
  }

  const targetUtc = new Date(`${datePart}T${timePart}Z`);
  if (isNaN(targetUtc.getTime())) return null;

  let guess = new Date(targetUtc.getTime());
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23'
  });

  for (let i = 0; i < 3; i++) {
    const parts = {};
    formatter.formatToParts(guess).forEach(p => { parts[p.type] = p.value; });
    const formattedStr = `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}Z`;
    const formattedAsUtc = new Date(formattedStr);
    const diff = targetUtc.getTime() - formattedAsUtc.getTime();
    if (diff === 0) break;
    guess = new Date(guess.getTime() + diff);
  }
  return guess;
}

async function getPrayerTimesForDate(date, airport, methodKey) {
  const { PrayerTimes } = await getAdhan();
  const coords = await getCoordinates(airport);
  const params = await getCalculationMethod(methodKey);
  const dateObj = new Date(date);
  const dateForCalc = new Date(Date.UTC(
    dateObj.getUTCFullYear(),
    dateObj.getUTCMonth(),
    dateObj.getUTCDate()
  ));
  const pt = new PrayerTimes(coords, dateForCalc, params);
  return {
    date: dateForCalc,
    Fajr: pt.fajr,
    Sunrise: pt.sunrise,
    Dhuhr: pt.dhuhr,
    Asr: pt.asr,
    Maghrib: pt.maghrib,
    Isha: pt.isha
  };
}

function getAirport(iata) {
  if (!iata) return null;
  return airports[iata.toUpperCase()] || null;
}

function determineDefaultMethod(depIata, arrIata, userMethod) {
  if (userMethod && userMethod !== 'auto') return userMethod;
  const dep = getAirport(depIata);
  const arr = getAirport(arrIata);
  if (dep && dep.country === 'SA') return 'Makkah';
  if (arr && arr.country === 'SA') return 'Makkah';
  if ((dep && dep.country === 'US') || (dep && dep.country === 'CA') ||
      (arr && arr.country === 'US') || (arr && arr.country === 'CA')) {
    return 'ISNA';
  }
  return 'MWL';
}

function getDaysBetween(start, end) {
  const dates = [];
  const startMid = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()));
  const endMid = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()));
  let current = new Date(startMid);
  while (current <= endMid) {
    dates.push(new Date(current));
    current.setUTCDate(current.getUTCDate() + 1);
  }
  // If departure and arrival fall on the same UTC day but span two local days, include an extra day.
  const spansMultipleLocalDays = startMid.getTime() === endMid.getTime() &&
    (start.getUTCHours() > 12 || end.getUTCHours() > 12);
  if (spansMultipleLocalDays) {
    const extra = new Date(endMid);
    extra.setUTCDate(extra.getUTCDate() + 1);
    dates.push(extra);
  }
  return dates;
}

async function getPrayerTimesForWindow(depAirport, arrAirport, depUtc, arrUtc, methodKey) {
  const days = getDaysBetween(depUtc, arrUtc);
  const depTimes = [];
  const arrTimes = [];
  for (const d of days) {
    depTimes.push({ date: d, times: await getPrayerTimesForDate(d, depAirport, methodKey) });
    arrTimes.push({ date: d, times: await getPrayerTimesForDate(d, arrAirport, methodKey) });
  }
  return { depTimes, arrTimes, days };
}

function isWithinWindow(time, dep, arr) {
  return time > dep && time < arr;
}

function minutesBetween(a, b) {
  return Math.round((b.getTime() - a.getTime()) / 60000);
}

function interpolatePosition(depAirport, arrAirport, depUtc, arrUtc, time) {
  const total = arrUtc.getTime() - depUtc.getTime();
  const elapsed = time.getTime() - depUtc.getTime();
  const ratio = Math.max(0, Math.min(1, total ? elapsed / total : 0));
  const lat = depAirport.lat + (arrAirport.lat - depAirport.lat) * ratio;
  const lng = depAirport.lng + (arrAirport.lng - depAirport.lng) * ratio;
  return { lat, lng, ratio, minutesIntoFlight: Math.round(ratio * (total / 60000)) };
}

async function qiblaFromPosition(lat, lng) {
  try {
    const { Qibla, Coordinates } = await getAdhan();
    return Qibla(new Coordinates(lat, lng));
  } catch (e) {
    return null;
  }
}

function findRelevantPrayerTime(prayerName, timeList, dateUtc) {
  const dayEntry = timeList.find(e => {
    const d = new Date(e.date);
    return d.getUTCFullYear() === dateUtc.getUTCFullYear() &&
           d.getUTCMonth() === dateUtc.getUTCMonth() &&
           d.getUTCDate() === dateUtc.getUTCDate();
  });
  return dayEntry ? dayEntry.times[prayerName] : null;
}

async function analyzePrayers({
  departureIata,
  arrivalIata,
  departureUtc,
  arrivalUtc,
  method: methodKey
}) {
  const depAirport = getAirport(departureIata);
  const arrAirport = getAirport(arrivalIata);
  if (!depAirport) throw new Error(`Unknown departure airport: ${departureIata}`);
  if (!arrAirport) throw new Error(`Unknown arrival airport: ${arrivalIata}`);

  const depUtc = parseAirportTime(departureUtc, depAirport.timezone);
  const arrUtc = parseAirportTime(arrivalUtc, arrAirport.timezone);
  if (!depUtc || !arrUtc || isNaN(depUtc.getTime()) || isNaN(arrUtc.getTime())) {
    throw new Error('Invalid departure or arrival time');
  }
  if (arrUtc <= depUtc) throw new Error('Arrival must be after departure');

  const durationMinutes = minutesBetween(depUtc, arrUtc);
  const durationHours = Math.floor(durationMinutes / 60);
  const durationMins = durationMinutes % 60;
  const durationText = `${durationHours}h ${durationMins}m`;

  const selectedMethod = determineDefaultMethod(departureIata, arrivalIata, methodKey);

  const { depTimes, arrTimes } = await getPrayerTimesForWindow(depAirport, arrAirport, depUtc, arrUtc, selectedMethod);

  const depDayPrayers = depTimes.find(e => sameDay(e.date, depUtc));
  const arrDayPrayers = arrTimes.find(e => sameDay(e.date, depUtc));

  const allDayEntries = [];
  for (const depEntry of depTimes) {
    const arrEntry = arrTimes.find(e => sameDay(e.date, depEntry.date));
    allDayEntries.push({ date: depEntry.date, dep: depEntry.times, arr: arrEntry.times });
  }

  const prayerAnalyses = [];

  for (const prayerName of FIVE_PRAYERS) {
    const relevantDayEntries = allDayEntries.filter(entry => {
      const tDep = entry.dep[prayerName];
      const tArr = entry.arr[prayerName];
      return (tDep && isWithinOrTouchingWindow(tDep, depUtc, arrUtc)) ||
             (tArr && isWithinOrTouchingWindow(tArr, depUtc, arrUtc));
    });

    if (relevantDayEntries.length === 0) {
      const depT = depDayPrayers.times[prayerName];
      const arrT = arrDayPrayers.times[prayerName];
      if (depT && depT < depUtc) {
        prayerAnalyses.push(await createAnalysis(prayerName, depUtc, arrUtc, depAirport, arrAirport, 'before-departure', depT, depAirport, selectedMethod, durationMinutes));
      } else if (arrT && arrT > arrUtc) {
        prayerAnalyses.push(await createAnalysis(prayerName, depUtc, arrUtc, depAirport, arrAirport, 'after-arrival', arrT, arrAirport, selectedMethod, durationMinutes));
      } else {
        prayerAnalyses.push(await createAnalysis(prayerName, depUtc, arrUtc, depAirport, arrAirport, 'none', null, null, selectedMethod, durationMinutes));
      }
      continue;
    }

    for (const entry of relevantDayEntries) {
      const depT = entry.dep[prayerName];
      const arrT = entry.arr[prayerName];

      let found = false;

      if (depT && isWithinWindow(depT, depUtc, arrUtc)) {
        const midFlight = interpolatePosition(depAirport, arrAirport, depUtc, arrUtc, depT);
        prayerAnalyses.push(await createAnalysis(prayerName, depUtc, arrUtc, depAirport, arrAirport, 'during-flight', depT, depAirport, selectedMethod, durationMinutes, midFlight));
        found = true;
      } else if (arrT && isWithinWindow(arrT, depUtc, arrUtc)) {
        const midFlight = interpolatePosition(depAirport, arrAirport, depUtc, arrUtc, arrT);
        prayerAnalyses.push(await createAnalysis(prayerName, depUtc, arrUtc, depAirport, arrAirport, 'during-flight', arrT, arrAirport, selectedMethod, durationMinutes, midFlight));
        found = true;
      }

      if (!found) {
        if (depT && depT < depUtc) {
          prayerAnalyses.push(await createAnalysis(prayerName, depUtc, arrUtc, depAirport, arrAirport, 'before-departure', depT, depAirport, selectedMethod, durationMinutes));
        } else if (arrT && arrT > arrUtc) {
          prayerAnalyses.push(await createAnalysis(prayerName, depUtc, arrUtc, depAirport, arrAirport, 'after-arrival', arrT, arrAirport, selectedMethod, durationMinutes));
        }
      }
    }
  }

  await applyCombiningRecommendations(prayerAnalyses, depUtc, arrUtc, depAirport, arrAirport, selectedMethod, durationMinutes);

  const uniqueAnalyses = [];
  const seen = new Set();
  for (const a of prayerAnalyses) {
    const time = a.time ? new Date(Date.parse(a.time)) : null;
    const key = a.prayer + '|' + (time ? time.toISOString() : '');
    if (!seen.has(key)) {
      seen.add(key);
      uniqueAnalyses.push(a);
    }
  }

  uniqueAnalyses.sort((a, b) => FIVE_PRAYERS.indexOf(a.prayer) - FIVE_PRAYERS.indexOf(b.prayer));

  const timeline = await buildTimeline(depUtc, arrUtc, depAirport, arrAirport, uniqueAnalyses, depTimes, arrTimes);

  return {
    departure: {
      iata: depAirport.iata,
      name: depAirport.name,
      timezone: depAirport.timezone,
      utc: depUtc.toISOString(),
      local: formatFullInTz(depUtc, depAirport.timezone),
      localInput: toLocalInputValue(depUtc, depAirport.timezone)
    },
    arrival: {
      iata: arrAirport.iata,
      name: arrAirport.name,
      timezone: arrAirport.timezone,
      utc: arrUtc.toISOString(),
      local: formatFullInTz(arrUtc, arrAirport.timezone),
      localInput: toLocalInputValue(arrUtc, arrAirport.timezone)
    },
    durationMinutes,
    durationText,
    method: selectedMethod,
    calculationMethodName: CALCULATION_METHODS[selectedMethod],
    departurePrayerTimes: depDayPrayers.times,
    arrivalPrayerTimes: arrDayPrayers.times,
    allPrayerTimes: allDayEntries.map(e => ({
      date: e.date.toISOString(),
      departure: Object.fromEntries(PRAYER_NAMES.map(p => [p, e.dep[p] ? e.dep[p].toISOString() : null])),
      arrival: Object.fromEntries(PRAYER_NAMES.map(p => [p, e.arr[p] ? e.arr[p].toISOString() : null]))
    })),
    prayers: uniqueAnalyses,
    timeline
  };
}

function sameDay(a, b) {
  return a.getUTCFullYear() === b.getUTCFullYear() &&
         a.getUTCMonth() === b.getUTCMonth() &&
         a.getUTCDate() === b.getUTCDate();
}

function isWithinOrTouchingWindow(time, dep, arr) {
  return time >= dep && time <= arr;
}

async function createAnalysis(prayer, depUtc, arrUtc, depAirport, arrAirport, status, time, referenceAirport, method, durationMinutes, midFlight = null) {
  let recommendation = '';
  let color = 'gray';
  let details = {};

  switch (status) {
    case 'before-departure': {
      const buffer = minutesBetween(time, depUtc);
      if (buffer >= 10) {
        recommendation = `Pray before departure at ${formatInTz(time, referenceAirport.timezone)} ${referenceAirport.timezone}`;
        color = 'green';
      } else {
        recommendation = `Pray before departure at ${formatInTz(time, referenceAirport.timezone)} ${referenceAirport.timezone} (${buffer} min before departure — tight)`;
        color = 'yellow';
      }
      details.bufferMinutes = buffer;
      break;
    }
    case 'after-arrival': {
      const buffer = minutesBetween(arrUtc, time);
      if (buffer >= 10) {
        recommendation = `Pray after arrival at ${formatInTz(time, referenceAirport.timezone)} ${referenceAirport.timezone}`;
        color = 'green';
      } else {
        recommendation = `Pray after arrival at ${formatInTz(time, referenceAirport.timezone)} ${referenceAirport.timezone} (${buffer} min after arrival — tight)`;
        color = 'yellow';
      }
      details.bufferMinutes = buffer;
      break;
    }
    case 'during-flight': {
      if (midFlight) {
        recommendation = `Pray during flight at ${formatInTz(time, referenceAirport.timezone)} ${referenceAirport.timezone} (${midFlight.minutesIntoFlight} min into flight)`;
        const qibla = await qiblaFromPosition(midFlight.lat, midFlight.lng);
        details.midFlightPosition = midFlight;
        details.qibla = qibla !== null ? Math.round(qibla) : null;
      } else {
        recommendation = `Pray during flight at ${formatInTz(time, referenceAirport.timezone)} ${referenceAirport.timezone}`;
      }
      color = 'orange';
      break;
    }
    case 'none': {
      recommendation = 'No relevant prayer time during this flight window';
      color = 'gray';
      break;
    }
    default:
      recommendation = 'No specific recommendation';
  }

  return {
    prayer,
    status,
    time: time ? time.toISOString() : null,
    timeFormatted: time ? formatInTz(time, referenceAirport.timezone) : null,
    timezone: referenceAirport.timezone,
    recommendation,
    color,
    details
  };
}

async function applyCombiningRecommendations(analyses, depUtc, arrUtc, depAirport, arrAirport, method, durationMinutes) {
  const dhuhr = analyses.filter(a => a.prayer === 'Dhuhr' && a.status === 'during-flight');
  const asr = analyses.filter(a => a.prayer === 'Asr' && a.status === 'during-flight');
  const maghrib = analyses.filter(a => a.prayer === 'Maghrib' && a.status === 'during-flight');
  const isha = analyses.filter(a => a.prayer === 'Isha' && a.status === 'during-flight');

  if (dhuhr.length && !asr.length) {
    const asrAfter = await findAfterArrivalPrayerTime('Asr', arrAirport, arrUtc, method);
    if (asrAfter) {
      const idx = analyses.findIndex(a => a.prayer === 'Dhuhr' && a.status === 'during-flight');
      if (idx >= 0) {
        analyses[idx].recommendation = `Combine Dhuhr + Asr — pray both at ${formatInTz(asrAfter, arrAirport.timezone)} ${arrAirport.timezone} after arrival`;
        analyses[idx].color = 'teal';
        analyses[idx].status = 'combine-after-arrival';
        analyses[idx].details.combineWith = 'Asr';
      }
      analyses.push(await createAnalysis('Asr', depUtc, arrUtc, depAirport, arrAirport, 'combine-after-arrival', asrAfter, arrAirport, method, durationMinutes));
      const toRemove = analyses.findIndex(a => a.prayer === 'Asr' && a.status === 'during-flight');
      if (toRemove >= 0) analyses.splice(toRemove, 1);
    }
  }

  if (asr.length && !dhuhr.length) {
    const dhuhrBefore = await findBeforeDeparturePrayerTime('Dhuhr', depAirport, depUtc, method);
    if (dhuhrBefore) {
      const idx = analyses.findIndex(a => a.prayer === 'Asr' && a.status === 'during-flight');
      if (idx >= 0) {
        analyses[idx].recommendation = `Combine Dhuhr + Asr — pray both at ${formatInTz(dhuhrBefore, depAirport.timezone)} ${depAirport.timezone} before departure`;
        analyses[idx].color = 'teal';
        analyses[idx].status = 'combine-before-departure';
        analyses[idx].details.combineWith = 'Dhuhr';
      }
      analyses.push(await createAnalysis('Dhuhr', depUtc, arrUtc, depAirport, arrAirport, 'combine-before-departure', dhuhrBefore, depAirport, method, durationMinutes));
      const toRemove = analyses.findIndex(a => a.prayer === 'Dhuhr' && a.status === 'during-flight');
      if (toRemove >= 0) analyses.splice(toRemove, 1);
    }
  }

  if (maghrib.length && !isha.length) {
    const ishaAfter = await findAfterArrivalPrayerTime('Isha', arrAirport, arrUtc, method);
    if (ishaAfter) {
      const idx = analyses.findIndex(a => a.prayer === 'Maghrib' && a.status === 'during-flight');
      if (idx >= 0) {
        analyses[idx].recommendation = `Combine Maghrib + Isha — pray both at ${formatInTz(ishaAfter, arrAirport.timezone)} ${arrAirport.timezone} after arrival`;
        analyses[idx].color = 'teal';
        analyses[idx].status = 'combine-after-arrival';
        analyses[idx].details.combineWith = 'Isha';
      }
      analyses.push(await createAnalysis('Isha', depUtc, arrUtc, depAirport, arrAirport, 'combine-after-arrival', ishaAfter, arrAirport, method, durationMinutes));
      const toRemove = analyses.findIndex(a => a.prayer === 'Isha' && a.status === 'during-flight');
      if (toRemove >= 0) analyses.splice(toRemove, 1);
    }
  }

  if (isha.length && !maghrib.length) {
    const maghribBefore = await findBeforeDeparturePrayerTime('Maghrib', depAirport, depUtc, method);
    if (maghribBefore) {
      const idx = analyses.findIndex(a => a.prayer === 'Isha' && a.status === 'during-flight');
      if (idx >= 0) {
        analyses[idx].recommendation = `Combine Maghrib + Isha — pray both at ${formatInTz(maghribBefore, depAirport.timezone)} ${depAirport.timezone} before departure`;
        analyses[idx].color = 'teal';
        analyses[idx].status = 'combine-before-departure';
        analyses[idx].details.combineWith = 'Maghrib';
      }
      analyses.push(await createAnalysis('Maghrib', depUtc, arrUtc, depAirport, arrAirport, 'combine-before-departure', maghribBefore, depAirport, method, durationMinutes));
      const toRemove = analyses.findIndex(a => a.prayer === 'Maghrib' && a.status === 'during-flight');
      if (toRemove >= 0) analyses.splice(toRemove, 1);
    }
  }
}

async function findAfterArrivalPrayerTime(prayer, airport, arrUtc, method) {
  const days = getDaysBetween(arrUtc, new Date(arrUtc.getTime() + 24 * 60 * 60 * 1000));
  for (const day of days) {
    const times = await getPrayerTimesForDate(day, airport, method);
    const t = times[prayer];
    if (t && t >= arrUtc && minutesBetween(arrUtc, t) >= 10) return t;
  }
  return null;
}

async function findBeforeDeparturePrayerTime(prayer, airport, depUtc, method) {
  const days = getDaysBetween(new Date(depUtc.getTime() - 24 * 60 * 60 * 1000), depUtc).reverse();
  for (const day of days) {
    const times = await getPrayerTimesForDate(day, airport, method);
    const t = times[prayer];
    if (t && t <= depUtc && minutesBetween(t, depUtc) >= 10) return t;
  }
  return null;
}

async function buildTimeline(depUtc, arrUtc, depAirport, arrAirport, analyses, depTimes, arrTimes) {
  const events = [];
  events.push({ type: 'departure', time: depUtc.toISOString(), label: `Depart ${depAirport.iata}`, position: 0 });
  events.push({ type: 'arrival', time: arrUtc.toISOString(), label: `Arrive ${arrAirport.iata}`, position: 100 });

  const duration = arrUtc.getTime() - depUtc.getTime();

  for (const a of analyses) {
    if (a.time && a.status !== 'none') {
      const t = new Date(a.time);
      const pct = duration ? ((t.getTime() - depUtc.getTime()) / duration) * 100 : 0;
      events.push({
        type: 'prayer',
        prayer: a.prayer,
        time: a.time,
        label: `${a.prayer} ${a.timeFormatted || ''}`,
        status: a.status,
        color: a.color,
        position: Math.max(0, Math.min(100, pct))
      });
    }
  }

  events.sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime());
  return events;
}

module.exports = {
  airports,
  getAirport,
  determineDefaultMethod,
  getPrayerTimesForDate,
  analyzePrayers,
  formatInTz,
  formatFullInTz,
  toLocalInputValue,
  parseAirportTime,
  FIVE_PRAYERS,
  CALCULATION_METHODS
};
