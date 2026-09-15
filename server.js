require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const { analyzePrayers, getAirport, parseAirportTime, toLocalInputValue, CALCULATION_METHODS } = require('./prayerAnalysis');

const app = express();
const PORT = process.env.PORT || 3000;
const AVIATIONSTACK_API_KEY = process.env.AVIATIONSTACK_API_KEY || '';

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function findBestFlight(flights, code) {
  if (!flights || flights.length === 0) return null;
  if (flights.length === 1) return flights[0];
  const now = Date.now();
  const scheduled = flights.map(f => ({
    flight: f,
    depTime: f.departure && f.departure.scheduled ? new Date(f.departure.scheduled).getTime() : 0
  }));
  scheduled.sort((a, b) => {
    const aDiff = Math.abs(a.depTime - now);
    const bDiff = Math.abs(b.depTime - now);
    return aDiff - bDiff;
  });
  return scheduled[0].flight;
}

async function fetchAviationStack(code, providedApiKey) {
  const accessKey = providedApiKey || AVIATIONSTACK_API_KEY;
  if (!accessKey) return { error: 'No API key configured', needsManual: true };
  const url = `https://api.aviationstack.com/v1/flights?access_key=${accessKey}&flight_iata=${encodeURIComponent(code)}`;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) {
      let msg = `API returned ${response.status}`;
      try {
        const errData = await response.json();
        if (errData && errData.error && errData.error.message) msg = errData.error.message;
      } catch (_) {}
      return { error: msg, needsManual: true };
    }
    const data = await response.json();
    if (data && data.error) {
      const msg = data.error.message || data.error.info || 'AviationStack API error';
      return { error: msg, needsManual: true };
    }
    if (!data || !data.data || data.data.length === 0) return { error: 'Flight not found', needsManual: true };
    const best = findBestFlight(data.data, code);
    return { flight: best };
  } catch (err) {
    return { error: err.message || 'Network error', needsManual: true };
  }
}

function pickTime(segment) {
  // Prefer actual, then estimated, then scheduled
  return segment.actual || segment.estimated || segment.scheduled || null;
}

function formatInTz(iso, timeZone) {
  if (!iso || !timeZone) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  }).format(d);
}

function flightToApiObject(raw) {
  const dep = raw.departure || {};
  const arr = raw.arrival || {};
  const airline = raw.airline || {};
  return {
    airline: airline.name || 'Unknown airline',
    flightIata: raw.flight && raw.flight.iata ? raw.flight.iata : null,
    departureAirport: dep.iata,
    arrivalAirport: arr.iata,
    departureTime: pickTime(dep),
    arrivalTime: pickTime(arr),
    departureScheduled: dep.scheduled || null,
    arrivalScheduled: arr.scheduled || null,
    status: raw.flight_status || 'scheduled'
  };
}

function makeFlightResponse({ airline, flightIata, departureAirport, arrivalAirport, departureTime, arrivalTime, departureScheduled, arrivalScheduled, status }, hasApiKey) {
  const depAirport = getAirport(departureAirport);
  const arrAirport = getAirport(arrivalAirport);

  const depTz = depAirport ? depAirport.timezone : '';
  const arrTz = arrAirport ? arrAirport.timezone : '';

  const depDate = parseAirportTime(departureTime, depTz);
  const arrDate = parseAirportTime(arrivalTime, arrTz);

  const depUtcIso = depDate ? depDate.toISOString() : departureTime;
  const arrUtcIso = arrDate ? arrDate.toISOString() : arrivalTime;

  return {
    airline,
    flightIata,
    departureAirport,
    departureAirportName: depAirport ? depAirport.name : departureAirport,
    departureCity: depAirport ? depAirport.city : '',
    departureTimezone: depTz,
    arrivalAirport,
    arrivalAirportName: arrAirport ? arrAirport.name : arrivalAirport,
    arrivalCity: arrAirport ? arrAirport.city : '',
    arrivalTimezone: arrTz,
    departureTime: depUtcIso,
    arrivalTime: arrUtcIso,
    departureLocal: formatInTz(depUtcIso, depTz),
    arrivalLocal: formatInTz(arrUtcIso, arrTz),
    departureLocalInput: depDate && depTz ? toLocalInputValue(depDate, depTz) : '',
    arrivalLocalInput: arrDate && arrTz ? toLocalInputValue(arrDate, arrTz) : '',
    departureScheduled,
    arrivalScheduled,
    status: status || 'scheduled',
    hasApiKey: !!hasApiKey
  };
}

app.get('/api/flight/:flightCode', async (req, res) => {
  const code = req.params.flightCode;
  const providedKey = (req.query.apiKey || '').trim();
  const result = await fetchAviationStack(code, providedKey);
  if (result.error) return res.status(200).json({ error: result.error, needsManual: true });
  const hasKey = !!providedKey || !!AVIATIONSTACK_API_KEY;
  res.json(makeFlightResponse(flightToApiObject(result.flight), hasKey));
});

app.post('/api/manual-flight', (req, res) => {
  const { departureIata, arrivalIata, departureTime, arrivalTime, airline, flightNumber, status } = req.body;
  if (!departureIata || !arrivalIata || !departureTime || !arrivalTime) {
    return res.status(400).json({ error: 'Missing required flight fields' });
  }
  const depAirport = getAirport(departureIata);
  const arrAirport = getAirport(arrivalIata);
  if (!depAirport || !arrAirport) {
    return res.status(400).json({ error: 'Unknown airport code(s)' });
  }
  res.json(makeFlightResponse({
    airline: airline || 'Manual flight',
    flightIata: flightNumber || null,
    departureAirport: depAirport.iata,
    arrivalAirport: arrAirport.iata,
    departureTime,
    arrivalTime,
    status
  }));
});

app.post('/api/prayer-analysis', async (req, res) => {
  try {
    const { departureIata, arrivalIata, departureTime, arrivalTime, method } = req.body;
    if (!departureIata || !arrivalIata || !departureTime || !arrivalTime) {
      return res.status(400).json({ error: 'Missing required fields' });
    }
    const result = await analyzePrayers({
      departureIata,
      arrivalIata,
      departureUtc: departureTime,
      arrivalUtc: arrivalTime,
      method
    });
    res.json(result);
  } catch (err) {
    console.error('Prayer analysis error:', err);
    res.status(400).json({ error: err.message || 'Analysis failed' });
  }
});

app.get('/api/calculation-methods', (req, res) => {
  res.json(Object.keys(CALCULATION_METHODS).map(k => ({ key: k, name: k })));
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Flight Prayer Planner running on http://localhost:${PORT}`);
});
