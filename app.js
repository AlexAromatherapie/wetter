'use strict';
/* Wetter: Vorhersage von Open-Meteo (in Deutschland Modelle des DWD, ICON-D2/ICON-EU), Warnungen des DWD über Bright Sky. */

const PLACES = [
  { name: 'Derichsweiler', lat: 50.786, lon: 6.523 },
  { name: 'Düren', lat: 50.803, lon: 6.483 },
  { name: 'Kreuzau', lat: 50.747, lon: 6.491 },
  { name: 'Hürtgenwald', lat: 50.716, lon: 6.363 },
  { name: 'Köln', lat: 50.938, lon: 6.960 },
  { name: 'Aachen', lat: 50.776, lon: 6.084 },
];
const DEFAULT = PLACES[0];
const REFRESH_MS = 10 * 60 * 1000;
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hhmm = (iso) => iso.slice(11, 16);
const r = (n) => Math.round(n);
const DAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

let place = load('place') || DEFAULT;
let lastLoad = 0;

function load(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }
function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* Speicher voll oder privat: egal */ } }

/* WMO-Wettercodes -> Text und Symbolart */
const CODES = {
  0: ['Klar', 'clear'], 1: ['Überwiegend klar', 'clear'], 2: ['Teilweise bewölkt', 'partly'], 3: ['Bedeckt', 'cloudy'],
  45: ['Nebel', 'fog'], 48: ['Reifnebel', 'fog'],
  51: ['Leichter Niesel', 'drizzle'], 53: ['Niesel', 'drizzle'], 55: ['Starker Niesel', 'drizzle'],
  56: ['Gefrierender Niesel', 'sleet'], 57: ['Gefrierender Niesel', 'sleet'],
  61: ['Leichter Regen', 'rain'], 63: ['Regen', 'rain'], 65: ['Starker Regen', 'rain'],
  66: ['Gefrierender Regen', 'sleet'], 67: ['Gefrierender Regen', 'sleet'],
  71: ['Leichter Schneefall', 'snow'], 73: ['Schneefall', 'snow'], 75: ['Starker Schneefall', 'snow'], 77: ['Schneegriesel', 'snow'],
  80: ['Leichte Schauer', 'rain'], 81: ['Regenschauer', 'rain'], 82: ['Heftige Schauer', 'rain'],
  85: ['Schneeschauer', 'snow'], 86: ['Starke Schneeschauer', 'snow'],
  95: ['Gewitter', 'thunder'], 96: ['Gewitter mit Hagel', 'thunder'], 99: ['Schweres Gewitter mit Hagel', 'thunder'],
};
function desc(code, day) {
  const [t, k] = CODES[code] || ['–', 'cloudy'];
  return [code === 0 && day ? 'Sonnig' : t, k];
}
function bgClass(kind, day) {
  if (kind === 'clear' || kind === 'partly') return day ? 'clear-day' : 'clear-night';
  if (kind === 'cloudy') return day ? 'cloudy' : 'cloudy-night';
  if (kind === 'thunder') return 'storm';
  if (kind === 'snow' || kind === 'sleet') return 'snow';
  if (kind === 'fog') return 'fog';
  return 'rain';
}

/* Eigene Wettersymbole als SVG */
const SUN = '<circle cx="32" cy="32" r="11" fill="#FFCC00"/><g stroke="#FFCC00" stroke-width="3.5" stroke-linecap="round"><path d="M32 8v6M32 50v6M8 32h6M50 32h6M15 15l4 4M45 45l4 4M15 49l4-4M45 19l4-4"/></g>';
const MOON = '<path d="M38 12a20 20 0 1 0 14 30A16 16 0 0 1 38 12z" fill="#E5E5EA"/>';
const CLOUD = (y = 0, c = '#F2F2F7') => `<path transform="translate(0 ${y})" d="M19 48h28a10 10 0 0 0 0-20h-1a14 14 0 0 0-27 2 9 9 0 0 0 0 18z" fill="${c}"/>`;
const DROPS = '<g stroke="#5CB8FF" stroke-width="3.5" stroke-linecap="round"><path d="M22 50l-3 7M32 50l-3 7M42 50l-3 7"/></g>';
const DOTS = '<g fill="#5CB8FF"><circle cx="22" cy="54" r="2.5"/><circle cx="32" cy="56" r="2.5"/><circle cx="42" cy="54" r="2.5"/></g>';
const FLAKES = '<g fill="#fff"><circle cx="22" cy="54" r="3"/><circle cx="32" cy="58" r="3"/><circle cx="42" cy="54" r="3"/></g>';
function icon(kind, day = true, size = 32) {
  const sky = day ? SUN : MOON;
  const small = `<g transform="translate(-8 -10) scale(.75)">${sky}</g>`;
  const body = {
    clear: sky,
    partly: small + CLOUD(4),
    cloudy: CLOUD(-2, '#E5E5EA'),
    fog: '<g stroke="#E5E5EA" stroke-width="4" stroke-linecap="round"><path d="M12 24h40M8 34h44M14 44h36"/></g>',
    drizzle: CLOUD(-6) + DOTS,
    rain: CLOUD(-6) + DROPS,
    sleet: CLOUD(-6) + '<g stroke="#5CB8FF" stroke-width="3.5" stroke-linecap="round"><path d="M24 50l-3 7"/></g><circle cx="38" cy="55" r="3" fill="#fff"/>',
    snow: CLOUD(-6) + FLAKES,
    thunder: CLOUD(-6, '#C7C7CC') + '<path d="M34 40l-8 12h7l-4 10 11-14h-7l4-8z" fill="#FFCC00"/>',
  }[kind] || CLOUD();
  return `<svg viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true">${body}</svg>`;
}

/* Farbe für eine Temperatur (Balken in der 10-Tage-Liste) */
function tempColor(t) {
  const stops = [[-10, [111, 183, 255]], [5, [120, 210, 230]], [15, [155, 227, 138]], [22, [255, 210, 63]], [30, [255, 155, 61]], [38, [255, 80, 60]]];
  if (t <= stops[0][0]) return `rgb(${stops[0][1]})`;
  for (let i = 1; i < stops.length; i++) {
    const [t1, c1] = stops[i];
    if (t <= t1) {
      const [t0, c0] = stops[i - 1], f = (t - t0) / (t1 - t0);
      return `rgb(${c0.map((v, j) => r(v + (c1[j] - v) * f))})`;
    }
  }
  return `rgb(${stops[stops.length - 1][1]})`;
}
const compass = (deg) => ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'][r(deg / 45) % 8];
function uvText(u) { return u < 3 ? 'Niedrig' : u < 6 ? 'Mäßig' : u < 8 ? 'Hoch' : u < 11 ? 'Sehr hoch' : 'Extrem'; }

/* Regen in den nächsten 2 Stunden (15-Minuten-Werte) */
function rainCard(m) {
  const vals = m.precipitation.slice(0, 8), times = m.time.slice(0, 8);
  if (!vals.length) return '';
  const first = vals.findIndex((v) => v > 0.05);
  let text;
  if (first === -1) text = 'Kein Regen in den nächsten 2 Stunden.';
  else if (first === 0) {
    const end = vals.findIndex((v) => v <= 0.05);
    text = end === -1 ? 'Es regnet und hört in den nächsten 2 Stunden nicht auf.' : `Es regnet, voraussichtlich bis etwa ${hhmm(times[end])} Uhr.`;
  } else text = `Regen ab etwa ${hhmm(times[first])} Uhr.`;
  const bars = first === -1 ? '' :
    `<div class="rainbars">${vals.map((v) => `<span style="height:${Math.min(100, r(v / 1.5 * 100))}%"></span>`).join('')}</div>
     <div class="rainaxis"><span>Jetzt</span><span>+1 Std.</span><span>+2 Std.</span></div>`;
  return `<section class="card"><h2>Regen in den nächsten 2 Stunden</h2><p>${text}</p>${bars}</section>`;
}

function render(d, alerts, stamp, offline) {
  const c = d.current, dl = d.daily, h = d.hourly;
  const [txt, kind] = desc(c.weather_code, !!c.is_day);
  document.body.className = 'bg-' + bgClass(kind, !!c.is_day);

  const alertHtml = alerts.map((a) => `<section class="card alert"><h3>⚠︎ ${esc(a.headline_de || a.event_de || 'Wetterwarnung')}</h3>
    <p>${esc(a.description_de || '')}</p></section>`).join('');

  const hours = h.time.slice(0, 25).map((t, i) => {
    const p = h.precipitation_probability[i];
    return `<div class="hour"><span class="t">${i === 0 ? 'Jetzt' : t.slice(11, 13)}</span>
      ${icon(desc(h.weather_code[i], !!h.is_day[i])[1], !!h.is_day[i], 30)}
      <span class="prob">${p >= 20 ? p + ' %' : ''}</span><span class="tmp">${r(i === 0 ? c.temperature_2m : h.temperature_2m[i])}°</span></div>`;
  }).join('');

  const lo = Math.min(...dl.temperature_2m_min), hi = Math.max(...dl.temperature_2m_max), span = Math.max(1, hi - lo);
  const days = dl.time.map((t, i) => {
    const mn = dl.temperature_2m_min[i], mx = dl.temperature_2m_max[i], p = dl.precipitation_probability_max[i];
    const left = (mn - lo) / span * 100, width = Math.max(3, (mx - mn) / span * 100);
    const dot = i === 0 ? `<b style="left:${(c.temperature_2m - lo) / span * 100}%"></b>` : '';
    return `<li class="day"><span class="name">${i === 0 ? 'Heute' : DAYS[new Date(t + 'T12:00').getDay()]}</span>
      <span class="ico">${icon(desc(dl.weather_code[i], true)[1], true, 28)}<span class="prob">${p >= 20 ? p + ' %' : ''}</span></span>
      <span class="lo">${r(mn)}°</span>
      <span class="range"><i style="left:${left}%;width:${width}%;background:linear-gradient(90deg,${tempColor(mn)},${tempColor(mx)})"></i>${dot}</span>
      <span class="hi">${r(mx)}°</span></li>`;
  }).join('');

  const feels = c.apparent_temperature, diff = feels - c.temperature_2m;
  const feelsText = Math.abs(diff) < 2 ? 'Ungefähr wie die echte Temperatur.' : diff < 0 ? 'Fühlt sich kälter an, vor allem durch Wind.' : 'Fühlt sich wärmer an, vor allem durch Luftfeuchte.';
  const uv = dl.uv_index_max[0] ?? 0;

  $('#app').innerHTML = `
    ${offline ? `<p class="status">Keine Verbindung. Stand von ${stamp} Uhr.</p>` : ''}
    <section class="hero">
      <button class="place" id="placeBtn" aria-label="${esc(place.name)}, neu laden">${esc(place.name)}</button>
      <p class="temp">${r(c.temperature_2m)}°</p>
      <p class="cond">${txt}</p>
      <p class="hl">H: ${r(dl.temperature_2m_max[0])}°  T: ${r(dl.temperature_2m_min[0])}°</p>
    </section>
    ${alertHtml}
    ${rainCard(d.minutely_15)}
    <section class="card"><h2>Stündliche Vorhersage</h2><div class="hours">${hours}</div></section>
    <section class="card"><h2>Vorhersage für 10 Tage</h2><ul class="days">${days}</ul></section>
    <div class="grid">
      <section class="card"><h2>Gefühlt</h2><p class="big">${r(feels)}°</p><p class="small">${feelsText}</p></section>
      <section class="card"><h2>Wind</h2><p class="big">${r(c.wind_speed_10m)} <small>km/h</small></p><p class="small">Böen bis ${r(c.wind_gusts_10m)} km/h, aus ${compass(c.wind_direction_10m)}</p></section>
      <section class="card"><h2>Niederschlag</h2><p class="big">${dl.precipitation_sum[0].toFixed(1).replace('.', ',')} <small>mm</small></p><p class="small">Heute insgesamt</p></section>
      <section class="card"><h2>Luftfeuchte</h2><p class="big">${r(c.relative_humidity_2m)} %</p><p class="small">Luftdruck ${r(c.pressure_msl)} hPa</p></section>
      <section class="card"><h2>UV-Index</h2><p class="big">${r(uv)}</p><p class="small">${uvText(uv)} (Tageshöchstwert)</p></section>
      <section class="card"><h2>Sonne</h2><p class="big">${hhmm(dl.sunrise[0])}</p><p class="small">Aufgang. Untergang um ${hhmm(dl.sunset[0])} Uhr.</p></section>
    </div>
    <p class="foot">Stand ${stamp} Uhr · Vorhersage: <a href="https://open-meteo.com/">Open-Meteo</a> (Modelle des DWD) · Warnungen: DWD über Bright Sky</p>`;
  $('#placeBtn').onclick = () => refresh(true);
}

async function getJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(res.status);
  return res.json();
}

async function refresh(force = false) {
  if (!force && Date.now() - lastLoad < REFRESH_MS) return;
  const { lat, lon } = place;
  const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon +
    '&current=temperature_2m,apparent_temperature,relative_humidity_2m,is_day,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,pressure_msl' +
    '&minutely_15=precipitation&forecast_minutely_15=8' +
    '&hourly=temperature_2m,weather_code,precipitation_probability,is_day&forecast_hours=25' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,sunrise,sunset,uv_index_max' +
    '&forecast_days=10&timezone=auto';
  try {
    const [d, al] = await Promise.all([
      getJSON(url),
      getJSON(`https://api.brightsky.dev/alerts?lat=${lat}&lon=${lon}`).catch(() => null), // nur Deutschland; Fehler sind kein Grund abzubrechen
    ]);
    if (place.gps && al?.location?.name_short) { place.name = al.location.name_short; save('place', place); }
    const stamp = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    const alerts = al?.alerts || [];
    lastLoad = Date.now();
    save('last', { key: lat + ',' + lon, d, alerts, stamp });
    render(d, alerts, stamp, false);
  } catch {
    const last = load('last');
    if (last && last.key === lat + ',' + lon) render(last.d, last.alerts, last.stamp, true);
    else $('#app').innerHTML = '<p class="status">Wetter konnte nicht geladen werden. Bitte Internet prüfen und auf den Ortsnamen tippen.</p>';
  }
}

function setPlace(p) { place = p; save('place', p); renderChips(); refresh(true); }

/* Standort per GPS (der Ortsname kommt später von der DWD-Warnzelle) */
$('#gpsBtn').onclick = () => {
  if (!navigator.geolocation) return;
  navigator.geolocation.getCurrentPosition(
    (pos) => setPlace({ name: 'Mein Standort', lat: +pos.coords.latitude.toFixed(3), lon: +pos.coords.longitude.toFixed(3), gps: true }),
    () => alert('Standort nicht verfügbar. Bitte oben einen Ort antippen.'),
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
  );
};

/* Feste Orte zum Antippen */
function renderChips() {
  $('#places').innerHTML = PLACES.map((p, i) =>
    `<button class="chip" data-i="${i}" aria-pressed="${p.lat === place.lat && p.lon === place.lon}">${esc(p.name)}</button>`).join('');
  $('#places').querySelectorAll('button').forEach((b) => { b.onclick = () => setPlace(PLACES[b.dataset.i]); });
}
renderChips();

/* Ortssuche */
let timer;
const sheet = $('#sheet'), q = $('#q'), results = $('#results');
$('#searchBtn').onclick = () => { sheet.hidden = false; q.value = ''; results.innerHTML = ''; q.focus(); };
$('#closeBtn').onclick = () => { sheet.hidden = true; };
sheet.onclick = (e) => { if (e.target === sheet) sheet.hidden = true; };
q.oninput = () => {
  clearTimeout(timer);
  const name = q.value.trim();
  if (name.length < 2) { results.innerHTML = ''; return; }
  timer = setTimeout(async () => {
    try {
      const data = await getJSON('https://geocoding-api.open-meteo.com/v1/search?count=8&language=de&format=json&name=' + encodeURIComponent(name));
      const list = data.results || [];
      results.innerHTML = list.length ? list.map((p, i) =>
        `<li><button class="row-btn" data-i="${i}">${esc(p.name)}<small>${esc([p.admin1, p.country].filter(Boolean).join(', '))}</small></button></li>`).join('')
        : '<li class="status">Kein Ort gefunden.</li>';
      results.querySelectorAll('button').forEach((b) => {
        b.onclick = () => { const p = list[b.dataset.i]; sheet.hidden = true; setPlace({ name: p.name, lat: p.latitude, lon: p.longitude }); };
      });
    } catch { results.innerHTML = '<li class="status">Suche gerade nicht möglich.</li>'; }
  }, 300);
};

document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

const cached = load('last');
if (cached && cached.key === place.lat + ',' + place.lon) render(cached.d, cached.alerts, cached.stamp, false);
refresh(true);
