let currentFlight = null;

const tabs = document.querySelectorAll('.tab');
const panels = document.querySelectorAll('.tab-panel');
const searchBtn = document.getElementById('searchFlight');
const flightCodeInput = document.getElementById('flightCode');
const analyzeBtn = document.getElementById('analyzeBtn');
const apiKeyInput = document.getElementById('apiKey');
const toggleApiKeyBtn = document.getElementById('toggleApiKey');
const flightResult = document.getElementById('flightResult');
const results = document.getElementById('results');
const errorBox = document.getElementById('error');

const API_KEY_STORAGE_KEY = 'aviationstack_api_key';

function loadSavedApiKey() {
  const saved = localStorage.getItem(API_KEY_STORAGE_KEY);
  if (saved) apiKeyInput.value = saved;
}

function saveApiKey(key) {
  if (key) localStorage.setItem(API_KEY_STORAGE_KEY, key);
  else localStorage.removeItem(API_KEY_STORAGE_KEY);
}

tabs.forEach(tab => {
  tab.addEventListener('click', () => {
    tabs.forEach(t => { t.classList.remove('active'); t.setAttribute('aria-selected', 'false'); });
    panels.forEach(p => p.classList.remove('active'));
    tab.classList.add('active');
    tab.setAttribute('aria-selected', 'true');
    document.getElementById(`panel-${tab.dataset.tab}`).classList.add('active');
  });
});

function showError(msg) {
  errorBox.textContent = msg;
  errorBox.classList.remove('hidden');
  results.classList.add('hidden');
}

function clearError() {
  errorBox.classList.add('hidden');
}

function formatDuration(min) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${h}h ${m}m`;
}

function setManualTimesFromFlight() {
  if (!currentFlight) return;
  document.getElementById('manualDep').value = currentFlight.departureAirport;
  document.getElementById('manualArr').value = currentFlight.arrivalAirport;
  document.getElementById('manualDepTime').value = currentFlight.departureTime.slice(0, 16);
  document.getElementById('manualArrTime').value = currentFlight.arrivalTime.slice(0, 16);
  if (currentFlight.airline) document.getElementById('manualAirline').value = currentFlight.airline;
  if (currentFlight.flightIata) document.getElementById('manualFlight').value = currentFlight.flightIata;
}

toggleApiKeyBtn.addEventListener('click', () => {
  const isPassword = apiKeyInput.type === 'password';
  apiKeyInput.type = isPassword ? 'text' : 'password';
  toggleApiKeyBtn.textContent = isPassword ? 'Hide' : 'Show';
  toggleApiKeyBtn.setAttribute('aria-label', isPassword ? 'Hide API key' : 'Show API key');
});

apiKeyInput.addEventListener('input', () => saveApiKey(apiKeyInput.value.trim()));

searchBtn.addEventListener('click', async () => {
  const code = flightCodeInput.value.trim();
  const key = apiKeyInput.value.trim();
  if (!code) return;
  if (!key) {
    flightResult.innerHTML = `<div class="error">Please enter your AviationStack API key above. Get a free key at aviationstack.com.</div>`;
    flightResult.classList.add('visible');
    currentFlight = null;
    return;
  }
  flightResult.classList.remove('visible');
  try {
    const query = new URLSearchParams();
    query.set('apiKey', key);
    const res = await fetch(`/api/flight/${encodeURIComponent(code)}?${query.toString()}`);
    const data = await res.json();
    if (data.error) {
      flightResult.innerHTML = `<div class="error">${data.error}. Please use the Manual Entry tab.</div>`;
      flightResult.classList.add('visible');
      currentFlight = null;
      return;
    }
    currentFlight = data;
    flightResult.innerHTML = `
      <strong>${data.airline} ${data.flightIata || ''}</strong><br>
      ${data.departureCity || data.departureAirport} → ${data.arrivalCity || data.arrivalAirport}
      <br>
      <small>${new Date(data.departureTime).toLocaleString()} → ${new Date(data.arrivalTime).toLocaleString()}</small>
    `;
    flightResult.classList.add('visible');
    setManualTimesFromFlight();
  } catch (err) {
    showError('Search failed: ' + err.message);
  }
});

analyzeBtn.addEventListener('click', async () => {
  clearError();
  const activeTab = document.querySelector('.tab.active').dataset.tab;
  let depIata, arrIata, depTime, arrTime, airline, flightNumber;

  if (activeTab === 'flight') {
    if (!currentFlight) {
      showError('Search for a flight first, or switch to Manual Entry.');
      return;
    }
    depIata = currentFlight.departureAirport;
    arrIata = currentFlight.arrivalAirport;
    depTime = currentFlight.departureTime;
    arrTime = currentFlight.arrivalTime;
    airline = currentFlight.airline;
    flightNumber = currentFlight.flightIata;
  } else {
    depIata = document.getElementById('manualDep').value.trim();
    arrIata = document.getElementById('manualArr').value.trim();
    depTime = document.getElementById('manualDepTime').value;
    arrTime = document.getElementById('manualArrTime').value;
    airline = document.getElementById('manualAirline').value.trim() || 'Manual flight';
    flightNumber = document.getElementById('manualFlight').value.trim();
  }

  if (!depIata || !arrIata || !depTime || !arrTime) {
    showError('Please fill in all required fields.');
    return;
  }

  const method = document.getElementById('calcMethod').value;

  try {
    const res = await fetch('/api/prayer-analysis', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ departureIata: depIata, arrivalIata: arrIata, departureTime: depTime, arrivalTime: arrTime, method })
    });
    const data = await res.json();
    if (!res.ok || data.error) {
      showError(data.error || 'Analysis failed');
      return;
    }
    renderResults(data, airline, flightNumber);
  } catch (err) {
    showError('Analysis failed: ' + err.message);
  }
});

function renderResults(data, airline, flightNumber) {
  results.classList.remove('hidden');

  document.getElementById('resDepIata').textContent = data.departure.iata;
  document.getElementById('resArrIata').textContent = data.arrival.iata;
  document.getElementById('resAirline').textContent = airline + (flightNumber ? ` ${flightNumber}` : '');

  document.getElementById('resDepTime').textContent = data.departure.local;
  document.getElementById('resDepTz').textContent = data.departure.timezone;
  document.getElementById('resDepName').textContent = data.departure.name;

  document.getElementById('resArrTime').textContent = data.arrival.local;
  document.getElementById('resArrTz').textContent = data.arrival.timezone;
  document.getElementById('resArrName').textContent = data.arrival.name;

  document.getElementById('resDuration').textContent = data.durationText;
  document.getElementById('resStatus').textContent = 'Analyzed';
  document.getElementById('resMethod').textContent = data.method;

  const depTimes = data.allPrayerTimes[0];
  const arrTimes = data.allPrayerTimes[0];
  const depDateLabel = new Date(depTimes.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: data.departure.timezone });
  const arrDateLabel = new Date(arrTimes.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: data.arrival.timezone });

  const prayers = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];

  document.getElementById('depPrayerTable').innerHTML = prayers.map(p => {
    const t = depTimes.departure[p];
    const time = t ? new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: data.departure.timezone }) : '-';
    return `<div class="prayer-row">
      <div class="prayer-name">${p}</div>
      <div class="prayer-time">${time}</div>
      <div class="prayer-date">${depDateLabel}</div>
    </div>`;
  }).join('');

  document.getElementById('arrPrayerTable').innerHTML = prayers.map(p => {
    const t = arrTimes.arrival[p];
    const time = t ? new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: data.arrival.timezone }) : '-';
    return `<div class="prayer-row">
      <div class="prayer-name">${p}</div>
      <div class="prayer-time">${time}</div>
      <div class="prayer-date">${arrDateLabel}</div>
    </div>`;
  }).join('');

  renderTimeline(data.timeline);
  renderPrayerAnalysis(data.prayers);
}

function renderTimeline(events) {
  const container = document.getElementById('timeline');
  const dep = events.find(e => e.type === 'departure');
  const arr = events.find(e => e.type === 'arrival');
  const duration = new Date(arr.time).getTime() - new Date(dep.time).getTime();
  const html = ['<div class="timeline-events">'];
  for (const ev of events) {
    const t = new Date(ev.time);
    const pct = duration ? ((t.getTime() - new Date(dep.time).getTime()) / duration) * 100 : 0;
    let label = ev.label;
    let cls = ev.type;
    if (ev.type === 'prayer') {
      cls = `prayer ${ev.color || 'orange'}`;
    }
    html.push(`
      <div class="timeline-event ${cls}" style="left: ${Math.max(0, Math.min(100, pct))}%">
        <div class="timeline-dot"></div>
        <div class="label-container" style="transform: translateX(-50%); white-space: nowrap;">
          <div class="label" style="font-weight: bold; font-size: 0.85rem;">${label}</div>
          <div class="time" style="font-size: 0.75rem; opacity: 0.9;">${t.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })} UTC</div>
        </div>
      </div>
    `);
  }
  html.push('</div>');
  container.innerHTML = html.join('');
}

function renderPrayerAnalysis(prayers) {
  const container = document.getElementById('prayerAnalysis');
  container.innerHTML = prayers.map(p => {
    let extra = '';
    if (p.details.qibla !== undefined && p.details.qibla !== null) {
      extra += `<div class="qibla">${qiblaIcon()} Approx Qibla: ${p.details.qibla}°</div>`;
    }
    if (p.details.bufferMinutes !== undefined) {
      extra += `<div class="analysis-detail">Buffer: ${p.details.bufferMinutes} min</div>`;
    }
    return `<div class="analysis-card ${p.color}">
      <div class="analysis-header">
        <h3>${p.prayer}</h3>
        <span class="badge">${statusLabel(p.status)}</span>
      </div>
      <p>${p.recommendation}</p>
      ${extra}
    </div>`;
  }).join('');
}

function statusLabel(status) {
  const map = {
    'before-departure': 'Before departure',
    'after-arrival': 'After arrival',
    'during-flight': 'During flight',
    'combine-before-departure': 'Combine',
    'combine-after-arrival': 'Combine',
    'none': 'None'
  };
  return map[status] || status;
}

function qiblaIcon() {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
    <path d="M12 2l-2 9h4l-2 11 8-11h-4l4-9z" />
  </svg>`;
}

(function init() {
  loadSavedApiKey();
})();
