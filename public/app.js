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
    const targetPanel = document.getElementById(`panel-${tab.dataset.tab}`);
    if (targetPanel) targetPanel.classList.add('active');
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

function setManualTimesFromFlight() {
  if (!currentFlight) return;
  document.getElementById('manualDep').value = currentFlight.departureAirport || '';
  document.getElementById('manualArr').value = currentFlight.arrivalAirport || '';
  
  if (currentFlight.departureLocalInput) {
    document.getElementById('manualDepTime').value = currentFlight.departureLocalInput;
  } else if (currentFlight.departureTime) {
    document.getElementById('manualDepTime').value = currentFlight.departureTime.slice(0, 16);
  }

  if (currentFlight.arrivalLocalInput) {
    document.getElementById('manualArrTime').value = currentFlight.arrivalLocalInput;
  } else if (currentFlight.arrivalTime) {
    document.getElementById('manualArrTime').value = currentFlight.arrivalTime.slice(0, 16);
  }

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
    flightResult.innerHTML = `<div class="error-inline">Please enter your AviationStack API key above. Get a free key at aviationstack.com.</div>`;
    flightResult.classList.add('visible');
    currentFlight = null;
    return;
  }
  flightResult.classList.remove('visible');
  searchBtn.disabled = true;
  searchBtn.textContent = 'Searching...';

  try {
    const query = new URLSearchParams();
    query.set('apiKey', key);
    const res = await fetch(`/api/flight/${encodeURIComponent(code)}?${query.toString()}`);
    const data = await res.json();

    if (data.error) {
      flightResult.innerHTML = `<div class="error-inline">${data.error}. You can switch to Manual Entry.</div>`;
      flightResult.classList.add('visible');
      currentFlight = null;
      return;
    }
    currentFlight = data;
    const depLabel = data.departureLocal
      ? `${data.departureLocal} (${data.departureTimezone || 'Dep TZ'})`
      : (data.departureTime ? new Date(data.departureTime).toLocaleString() : '');
    const arrLabel = data.arrivalLocal
      ? `${data.arrivalLocal} (${data.arrivalTimezone || 'Arr TZ'})`
      : (data.arrivalTime ? new Date(data.arrivalTime).toLocaleString() : '');

    flightResult.innerHTML = `
      <div class="result-card-inner">
        <div class="result-header">
          <strong>${data.airline} ${data.flightIata || ''}</strong>
          <span class="status-pill">${data.status || 'scheduled'}</span>
        </div>
        <div class="result-route">
          <span>${data.departureCity || data.departureAirport} (${data.departureAirport})</span>
          <span class="arrow">✈</span>
          <span>${data.arrivalCity || data.arrivalAirport} (${data.arrivalAirport})</span>
        </div>
        <div class="result-times">
          <div><small class="text-muted">Dep:</small> <strong>${depLabel}</strong></div>
          <div><small class="text-muted">Arr:</small> <strong>${arrLabel}</strong></div>
        </div>
      </div>
    `;
    flightResult.classList.add('visible');
    setManualTimesFromFlight();
  } catch (err) {
    showError('Search failed: ' + err.message);
  } finally {
    searchBtn.disabled = false;
    searchBtn.textContent = 'Search';
  }
});

analyzeBtn.addEventListener('click', async () => {
  clearError();
  const activeTabEl = document.querySelector('.tab.active');
  const activeTab = activeTabEl ? activeTabEl.dataset.tab : 'flight';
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
    showError('Please fill in all required fields (Departure/Arrival airports & times).');
    return;
  }

  const method = document.getElementById('calcMethod').value;
  analyzeBtn.disabled = true;
  analyzeBtn.textContent = 'Analyzing...';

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
  } finally {
    analyzeBtn.disabled = false;
    analyzeBtn.textContent = 'Analyze Prayers';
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
  document.getElementById('resMethod').textContent = data.calculationMethodName || data.method;

  const depTimes = data.departurePrayerTimes || {};
  const arrTimes = data.arrivalPrayerTimes || {};

  const depDateLabel = data.departure.local ? data.departure.local.split(',').slice(0, 2).join(',') : '';
  const arrDateLabel = data.arrival.local ? data.arrival.local.split(',').slice(0, 2).join(',') : '';

  const prayers = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];

  document.getElementById('depPrayerTable').innerHTML = prayers.map(p => {
    const t = depTimes[p];
    const time = t ? new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: data.departure.timezone }) : '-';
    return `<div class="prayer-row">
      <div class="prayer-name">${p}</div>
      <div class="prayer-time">${time}</div>
      <div class="prayer-date">${depDateLabel}</div>
    </div>`;
  }).join('');

  document.getElementById('arrPrayerTable').innerHTML = prayers.map(p => {
    const t = arrTimes[p];
    const time = t ? new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: data.arrival.timezone }) : '-';
    return `<div class="prayer-row">
      <div class="prayer-name">${p}</div>
      <div class="prayer-time">${time}</div>
      <div class="prayer-date">${arrDateLabel}</div>
    </div>`;
  }).join('');

  renderTimeline(data.timeline);
  renderPrayerAnalysis(data.prayers);

  // Smooth scroll to results
  results.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderTimeline(events) {
  const container = document.getElementById('timeline');
  if (!events || events.length === 0) {
    container.innerHTML = '';
    return;
  }
  const dep = events.find(e => e.type === 'departure') || events[0];
  const arr = events.find(e => e.type === 'arrival') || events[events.length - 1];
  const startTime = new Date(dep.time).getTime();
  const endTime = new Date(arr.time).getTime();
  const duration = endTime - startTime;

  const html = ['<div class="timeline-track">'];
  let prayerIdx = 0;
  for (const ev of events) {
    const t = new Date(ev.time);
    const pct = duration > 0 ? ((t.getTime() - startTime) / duration) * 100 : ev.position;
    const clampedPct = Math.max(0, Math.min(100, pct));
    
    let label = ev.label;
    let cls = ev.type;
    if (ev.type === 'prayer') {
      cls = `prayer ${ev.color || 'orange'}`;
      prayerIdx++;
      if (prayerIdx % 2 === 1) cls += ' odd';
      else cls += ' even';
    } else {
      cls += ' terminal-event';
    }

    const timeFormatted = t.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });

    html.push(`
      <div class="timeline-event ${cls}" style="left: ${clampedPct.toFixed(2)}%">
        <div class="label-container">
          <div class="label">${label}</div>
          <div class="time">${timeFormatted} UTC</div>
        </div>
        <div class="timeline-dot" title="${label}"></div>
      </div>
    `);
  }
  html.push('</div>');
  container.innerHTML = html.join('');
}

function renderPrayerAnalysis(prayers) {
  const container = document.getElementById('prayerAnalysis');
  if (!prayers || prayers.length === 0) {
    container.innerHTML = '<p class="text-muted">No prayer analysis available.</p>';
    return;
  }
  container.innerHTML = prayers.map(p => {
    let extra = '';
    if (p.details && p.details.qibla !== undefined && p.details.qibla !== null) {
      extra += `<div class="qibla">${qiblaIcon()} Qibla Direction: <strong>${p.details.qibla}°</strong></div>`;
    }
    if (p.details && p.details.bufferMinutes !== undefined) {
      extra += `<div class="analysis-detail"><span class="icon">⏱</span> Buffer: ${p.details.bufferMinutes} min</div>`;
    }
    return `<div class="analysis-card ${p.color || 'gray'}">
      <div class="analysis-header">
        <h3>${p.prayer}</h3>
        <span class="badge ${p.color || 'gray'}">${statusLabel(p.status)}</span>
      </div>
      <p class="recommendation-text">${p.recommendation}</p>
      ${extra}
    </div>`;
  }).join('');
}

function statusLabel(status) {
  const map = {
    'before-departure': 'Before departure',
    'after-arrival': 'After arrival',
    'during-flight': 'In flight',
    'combine-before-departure': 'Combine before',
    'combine-after-arrival': 'Combine after',
    'none': 'None'
  };
  return map[status] || status;
}

function qiblaIcon() {
  return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
    <circle cx="12" cy="12" r="10"/>
    <polygon points="12,6 15,13 12,11 9,13" fill="currentColor"/>
  </svg>`;
}

(function init() {
  loadSavedApiKey();
})();
