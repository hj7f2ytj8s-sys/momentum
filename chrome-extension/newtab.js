// ---------- Clock, date & greeting (uses the computer's local time zone) ----------
const clockEl = document.getElementById("clock");
const dateEl = document.getElementById("date");
const greetingEl = document.getElementById("greeting");
let userName = "";

function greetingFor(hour) {
  if (hour < 5) return "Good night";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function renderGreeting() {
  const prefix = greetingFor(new Date().getHours());
  greetingEl.textContent = "";
  greetingEl.append(prefix + ", ");
  const name = document.createElement("span");
  name.className = "name";
  name.contentEditable = "plaintext-only";
  name.spellcheck = false;
  name.textContent = userName || "Linus";
  name.title = "Click to edit your name";
  name.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); name.blur(); } });
  name.addEventListener("blur", () => {
    userName = name.textContent.trim();
    if (userName.toLowerCase() === "friend" || userName === "Linus") userName = "";
    chrome.storage.local.set({ userName });
    name.textContent = userName || "Linus";
  });
  greetingEl.append(name, ".");
}

let lastGreetingHour = -1;
function tick() {
  const now = new Date();
  clockEl.textContent = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  dateEl.textContent = now.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
  const h = now.getHours();
  // Only re-render the greeting when the part of day changes, so editing the name isn't interrupted.
  if (h !== lastGreetingHour && document.activeElement?.className !== "name") {
    lastGreetingHour = h;
    renderGreeting();
  }
}

// ---------- Todos (persisted in chrome.storage.local) ----------
const form = document.getElementById("todo-form");
const input = document.getElementById("todo-input");
const list = document.getElementById("todo-list");
const emptyEl = document.getElementById("todo-empty");
let todos = [];

const saveTodos = () => chrome.storage.local.set({ todos });

function renderTodos() {
  list.textContent = "";
  emptyEl.hidden = todos.length > 0;
  for (const t of todos) {
    const li = document.createElement("li");
    li.className = "todo" + (t.done ? " done" : "");

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = t.done;
    cb.setAttribute("aria-label", "Mark done");
    cb.addEventListener("change", () => { t.done = cb.checked; saveTodos(); renderTodos(); });

    const text = document.createElement("input");
    text.type = "text";
    text.className = "todo-text";
    text.value = t.text;
    text.maxLength = 200;
    text.setAttribute("aria-label", "Edit todo");
    text.addEventListener("keydown", (e) => { if (e.key === "Enter") text.blur(); if (e.key === "Escape") { text.value = t.text; text.blur(); } });
    text.addEventListener("blur", () => {
      const v = text.value.trim();
      if (!v) { todos = todos.filter((x) => x.id !== t.id); }
      else t.text = v;
      saveTodos();
      renderTodos();
    });

    const del = document.createElement("button");
    del.className = "todo-del";
    del.type = "button";
    del.textContent = "×";
    del.title = "Remove";
    del.setAttribute("aria-label", "Remove todo");
    del.addEventListener("click", () => { todos = todos.filter((x) => x.id !== t.id); saveTodos(); renderTodos(); });

    li.append(cb, text, del);
    list.append(li);
  }
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const v = input.value.trim();
  if (!v) return;
  todos.push({ id: crypto.randomUUID(), text: v, done: false });
  input.value = "";
  saveTodos();
  renderTodos();
});

// ---------- Focus mode (silent timer, logic lives in background.js) ----------
const DURATION_MS = 25 * 60 * 1000;
const focusDisplay = document.getElementById("focus-display");
const focusToggle = document.getElementById("focus-toggle");
let timer = { running: false, endTime: null, remainingMs: DURATION_MS };

function fmt(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return String(Math.floor(total / 60)).padStart(2, "0") + ":" + String(total % 60).padStart(2, "0");
}
function renderFocus() {
  const ms = timer.running ? timer.endTime - Date.now() : timer.remainingMs;
  focusDisplay.textContent = fmt(ms);
  focusToggle.textContent = timer.running ? "Pause" : (timer.remainingMs < DURATION_MS ? "Resume" : "Start");
  updateFocusMode();
}
focusToggle.addEventListener("click", () => chrome.runtime.sendMessage({ type: timer.running ? "pause" : "start" }));
document.getElementById("focus-reset").addEventListener("click", () => chrome.runtime.sendMessage({ type: "reset" }));

chrome.storage.onChanged.addListener((changes) => {
  if (changes.timer) { timer = changes.timer.newValue || timer; renderFocus(); }
});

// ---------- Init ----------
(async function init() {
  const data = await chrome.storage.local.get(["todos", "timer", "userName"]);
  todos = Array.isArray(data.todos) ? data.todos : [];
  if (data.timer) timer = data.timer;
  userName = (data.userName || "").trim().toLowerCase() === "friend" ? "" : (data.userName || "");
  renderTodos();
  renderFocus();
  tick();
  setInterval(tick, 1000);
  setInterval(renderFocus, 250);
})();

// ---------- Weather & surf (Open-Meteo: free, no API key) ----------
const CACHE_MS = 30 * 60 * 1000;
const weatherBody = document.getElementById("weather-body");
const surfBody = document.getElementById("surf-body");
const placeEl = document.getElementById("place");

// The surf card always shows this spot, wherever you are.
const SPOT = {
  name: "Carcavelos",
  region: "Cascais, Portugal",
  lat: 38.678,
  lon: -9.336,
  mapUrl: "https://www.google.com/maps/search/?api=1&query=38.678,-9.336",
};

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const compass = (deg) => ["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"][Math.round(deg / 22.5) % 16];
const r0 = (n) => Math.round(n);
const r1 = (n) => (Math.round(n * 10) / 10).toFixed(1);
const angDiff = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

const WMO = {
  0: ["☀️","Clear"], 1: ["🌤️","Mostly clear"], 2: ["⛅","Partly cloudy"], 3: ["☁️","Overcast"],
  45: ["🌫️","Fog"], 48: ["🌫️","Rime fog"],
  51: ["🌦️","Light drizzle"], 53: ["🌦️","Drizzle"], 55: ["🌧️","Heavy drizzle"],
  61: ["🌧️","Light rain"], 63: ["🌧️","Rain"], 65: ["🌧️","Heavy rain"],
  71: ["🌨️","Light snow"], 73: ["🌨️","Snow"], 75: ["❄️","Heavy snow"],
  80: ["🌦️","Showers"], 81: ["🌧️","Heavy showers"], 82: ["⛈️","Violent showers"],
  95: ["⛈️","Thunderstorm"], 96: ["⛈️","Thunderstorm, hail"], 99: ["⛈️","Severe thunderstorm"],
};
const wmo = (c) => WMO[c] || ["🌡️", "—"];

async function getJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error("HTTP " + res.status);
  return res.json();
}

function getPosition() {
  return new Promise((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      reject,
      { timeout: 10000, maximumAge: 60 * 60 * 1000 }
    ));
}

// Approximate location from the internet connection (used if the browser/OS won't give a precise one).
async function ipPosition() {
  const d = await getJSON("https://api.bigdatacloud.net/data/reverse-geocode-client?localityLanguage=en");
  if (typeof d.latitude !== "number") throw new Error("no IP location");
  return { lat: d.latitude, lon: d.longitude, place: d.city || d.locality || d.principalSubdivision || "" };
}

async function placeName({ lat, lon }) {
  try {
    const d = await getJSON(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`);
    return d.city || d.locality || d.principalSubdivision || "";
  } catch { return ""; }
}

// ----- Weather (your current location) -----
async function fetchWeather(pos) {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${pos.lat}&longitude=${pos.lon}` +
    `&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,wind_direction_10m` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1`;
  const [weather, place] = await Promise.all([getJSON(url), pos.place ? Promise.resolve(pos.place) : placeName(pos)]);
  return { weather, place, at: Date.now() };
}

function renderWeather(data) {
  placeEl.textContent = data.place ? `· ${data.place}` : "";
  const c = data.weather.current, d = data.weather.daily;
  const [icon, label] = wmo(c.weather_code);
  weatherBody.textContent = "";
  const main = el("div", "cond-main");
  const txt = el("div");
  txt.append(el("div", "cond-big", `${r0(c.temperature_2m)}°C`), el("div", "cond-sub", label));
  main.append(el("div", "cond-icon", icon), txt);
  const row = el("div", "cond-row");
  row.append(
    el("span", null, `Feels ${r0(c.apparent_temperature)}°`),
    el("span", null, `H ${r0(d.temperature_2m_max[0])}° / L ${r0(d.temperature_2m_min[0])}°`),
    el("span", null, `Wind ${r0(c.wind_speed_10m)} km/h ${compass(c.wind_direction_10m)}`),
    el("span", null, `Rain ${d.precipitation_probability_max[0] ?? 0}%`),
  );
  weatherBody.append(main, row);
}

function showWeatherPrompt(msg) {
  weatherBody.textContent = "";
  weatherBody.append(el("p", "hint", msg));
  const btn = el("button", "btn primary", "Retry");
  btn.type = "button";
  btn.addEventListener("click", () => loadWeather(true));
  weatherBody.append(btn);
}

async function loadWeather(force = false) {
  const { weatherCache } = await chrome.storage.local.get("weatherCache");
  if (weatherCache && !force) {
    renderWeather(weatherCache);
    if (Date.now() - weatherCache.at < CACHE_MS) return;
  }
  try {
    let pos;
    try { pos = await getPosition(); } catch { pos = await ipPosition(); }
    const data = await fetchWeather(pos);
    chrome.storage.local.set({ weatherCache: data });
    renderWeather(data);
  } catch (err) {
    console.error("Momentum weather error:", err);
    if (!weatherCache) showWeatherPrompt("Couldn't load weather (" + (err && err.message ? err.message : "network error") + ").");
  }
}

// ----- Surf at the fixed spot: traffic-light rating -----
const LEVELS = [
  { label: "Very poor",    color: "#e8546f" },
  { label: "Poor",         color: "#f5a03a" },
  { label: "Poor to fair", color: "#f6d44b" },
  { label: "Fair",         color: "#5fd68a" },
  { label: "Fair to good", color: "#3a9b78" },
];

// Rough rule-of-thumb rating for a SW-facing beach break like Carcavelos (1-5). Not an official forecast.
function rateSurf({ waveH, period, swellDir, windKmh, windDir }) {
  let size;
  if (waveH < 0.3) size = 0; else if (waveH < 0.6) size = 0.8; else if (waveH < 1.0) size = 1.6;
  else if (waveH < 2.2) size = 2.5; else if (waveH < 3.0) size = 1.8; else if (waveH < 3.8) size = 1; else size = 0;

  const per = period < 6 ? -1 : period < 8 ? -0.3 : period < 10 ? 0.5 : 1.2;

  let wind = 0;
  if (windKmh < 8) wind = 0.6;                                   // glassy
  else {
    const offshore = angDiff(windDir, 30) <= 70;                 // N to ENE
    const onshore = angDiff(windDir, 220) <= 70;                 // SW-ish
    if (offshore) wind = windKmh <= 28 ? 1 : 0;
    else if (onshore) wind = windKmh > 25 ? -2 : windKmh > 14 ? -1 : -0.3;
    else wind = windKmh > 25 ? -0.8 : -0.2;
  }

  let dir = 0;
  if (swellDir != null) dir = angDiff(swellDir, 265) <= 50 ? 0.5 : (swellDir > 330 || swellDir < 190) ? -1.5 : 0;

  const score = size + per + wind + dir;
  let lvl = score < 0.8 ? 0 : score < 1.8 ? 1 : score < 2.8 ? 2 : score < 3.8 ? 3 : 4;
  if (waveH < 0.5) lvl = Math.min(lvl, 1);
  else if (waveH < 0.8) lvl = Math.min(lvl, 2);
  return lvl;
}

function ratingBars(lvl, mini) {
  const wrap = el("div", "rating-bars" + (mini ? " mini" : ""));
  for (let i = 0; i < 5; i++) {
    const b = el("span", "bar");
    if (i <= lvl) b.style.background = LEVELS[lvl].color;
    wrap.append(b);
  }
  return wrap;
}

async function fetchSurf() {
  const marineUrl = `https://marine-api.open-meteo.com/v1/marine?latitude=${SPOT.lat}&longitude=${SPOT.lon}` +
    `&hourly=wave_height,wave_period,wave_direction,swell_wave_height,swell_wave_period,swell_wave_direction` +
    `&timezone=auto&forecast_days=1&cell_selection=sea`;
  const windUrl = `https://api.open-meteo.com/v1/forecast?latitude=${SPOT.lat}&longitude=${SPOT.lon}` +
    `&hourly=wind_speed_10m,wind_direction_10m&timezone=auto&forecast_days=1`;
  const [marine, wind] = await Promise.all([getJSON(marineUrl), getJSON(windUrl).catch(() => null)]);
  return { marine, wind, at: Date.now() };
}

function renderSurf(data) {
  surfBody.textContent = "";

  // Spot header with location
  const spot = el("div", "spot");
  spot.append(el("span", "spot-pin", "📍"));
  const info = el("div");
  info.append(el("div", "spot-name", SPOT.name), el("div", "spot-sub", `${SPOT.region} · ${Math.abs(SPOT.lat).toFixed(3)}°N ${Math.abs(SPOT.lon).toFixed(3)}°W`));
  const link = el("a", "spot-link", "Open map ↗");
  link.href = SPOT.mapUrl; link.target = "_blank"; link.rel = "noopener noreferrer";
  spot.append(info, link);
  surfBody.append(spot);

  const h = data.marine && data.marine.hourly;
  if (!h || !h.wave_height || h.wave_height.every((v) => v == null)) {
    surfBody.append(el("p", "hint", "No wave data available for this spot right now."));
    return;
  }
  const w = data.wind && data.wind.hourly;
  const at = (arr, i) => (arr && arr[i] != null ? arr[i] : null);
  const hourData = (i) => {
    const waveH = at(h.wave_height, i);
    if (waveH == null) return null;
    const useSwell = at(h.swell_wave_height, i) != null && at(h.swell_wave_height, i) >= 0.3;
    return {
      waveH,
      period: at(h.wave_period, i) ?? 0,
      waveDir: at(h.wave_direction, i),
      swellH: at(h.swell_wave_height, i), swellT: at(h.swell_wave_period, i), swellD: at(h.swell_wave_direction, i),
      windKmh: at(w && w.wind_speed_10m, i), windDir: at(w && w.wind_direction_10m, i),
      rating: rateSurf({
        waveH, period: (useSwell ? at(h.swell_wave_period, i) : at(h.wave_period, i)) ?? 0,
        swellDir: useSwell ? at(h.swell_wave_direction, i) : at(h.wave_direction, i),
        windKmh: at(w && w.wind_speed_10m, i) ?? 0, windDir: at(w && w.wind_direction_10m, i) ?? 0,
      }),
    };
  };

  const nowIdx = Math.min(new Date().getHours(), h.wave_height.length - 1);
  const cur = hourData(nowIdx) || hourData(h.wave_height.findIndex((v) => v != null));

  // Traffic-light rating
  const rate = el("div", "rating");
  const lvl = LEVELS[cur.rating];
  const lab = el("div", "rating-label", lvl.label);
  lab.style.color = lvl.color;
  rate.append(lab, ratingBars(cur.rating, false));
  surfBody.append(rate);

  // Current conditions
  const main = el("div", "cond-main surf-main");
  const txt = el("div");
  txt.append(el("div", "cond-big", `${r1(cur.waveH)} m`), el("div", "cond-sub", `${r0(cur.period)} s${cur.waveDir != null ? ` · from ${compass(cur.waveDir)}` : ""}`));
  main.append(el("div", "cond-icon", "🌊"), txt);
  surfBody.append(main);

  const row = el("div", "cond-row");
  if (cur.swellH != null) row.append(el("span", null, `Swell ${r1(cur.swellH)} m @ ${r0(cur.swellT)} s ${compass(cur.swellD)}`));
  if (cur.windKmh != null) row.append(el("span", null, `Wind ${r0(cur.windKmh)} km/h ${compass(cur.windDir)}`));
  surfBody.append(row);

  // Morning / midday / evening
  const slots = el("div", "cond-slots");
  for (const [label, hour] of [["Morning", 8], ["Midday", 13], ["Evening", 18]]) {
    const d = hourData(hour);
    const s = el("div", "cond-slot", label);
    if (d) s.append(el("b", null, `${r1(d.waveH)} m`), ratingBars(d.rating, true));
    else s.append(el("b", null, "—"));
    if (d) s.title = LEVELS[d.rating].label;
    slots.append(s);
  }
  surfBody.append(slots);
  surfBody.append(el("p", "hint", "Rating is a rough estimate from wave size, period, swell direction and wind."));
}

async function loadSurf() {
  const { surfCache } = await chrome.storage.local.get("surfCache");
  if (surfCache) {
    renderSurf(surfCache);
    if (Date.now() - surfCache.at < CACHE_MS) return;
  }
  try {
    const data = await fetchSurf();
    chrome.storage.local.set({ surfCache: data });
    renderSurf(data);
  } catch (err) {
    console.error("Momentum surf error:", err);
    if (!surfCache) {
      surfBody.textContent = "";
      surfBody.append(el("p", "hint", "Couldn't load surf (" + (err && err.message ? err.message : "network error") + ")."));
    }
  }
}

loadWeather();
loadSurf();


// ---------- Focus mode: fade out everything except the clock and the timer while it runs ----------
let inFocus = false, focusExited = false;
function setFocusMode(on) {
  inFocus = on;
  const cl = document.body.classList;
  if (on) {
    cl.add("focus-fading");
    setTimeout(() => { if (inFocus) cl.add("focus-mode"); }, 450);
  } else {
    cl.remove("focus-mode");
    requestAnimationFrame(() => requestAnimationFrame(() => cl.remove("focus-fading")));
  }
}
function updateFocusMode() {
  if (!timer.running) focusExited = false;
  const want = timer.running && !focusExited;
  if (want !== inFocus) setFocusMode(want);
}
document.getElementById("focus-exit").addEventListener("click", () => { focusExited = true; updateFocusMode(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && inFocus) { focusExited = true; updateFocusMode(); } });

// ---------- Ambient sounds (generated in the browser with Web Audio - no files, works offline) ----------
const SOUNDS = [
  { id: "rain",  label: "🌧️ Rain" },
  { id: "ocean", label: "🌊 Ocean" },
  { id: "wind",  label: "🍃 Wind" },
  { id: "brown", label: "〰️ Brown noise" },
  { id: "fire",  label: "🔥 Fireplace" },
];
let actx = null, master = null, active = null, volume = 0.5;
const noiseCache = {};

function audio() {
  if (!actx) {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    master = actx.createGain();
    master.gain.value = volume;
    master.connect(actx.destination);
  }
  if (actx.state === "suspended") actx.resume();
  return actx;
}
function noiseBuffer(kind) {
  if (noiseCache[kind]) return noiseCache[kind];
  const c = audio(), len = c.sampleRate * 4;
  const buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (kind === "white") d[i] = w;
    else if (kind === "pink") {
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
    } else { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } // brown
  }
  return (noiseCache[kind] = buf);
}
function noiseSrc(kind, stops) {
  const s = actx.createBufferSource();
  s.buffer = noiseBuffer(kind); s.loop = true; s.start();
  stops.push(() => s.stop());
  return s;
}
function lfo(freq, depth, target, stops) {
  const o = actx.createOscillator(), g = actx.createGain();
  o.frequency.value = freq; g.gain.value = depth;
  o.connect(g); g.connect(target); o.start();
  stops.push(() => o.stop());
}
function filt(type, freq, q) {
  const f = actx.createBiquadFilter(); f.type = type; f.frequency.value = freq; if (q) f.Q.value = q; return f;
}
function gainNode(v) { const g = actx.createGain(); g.gain.value = v; return g; }

const BUILDERS = {
  rain(out, stops) {
    const g1 = gainNode(0.32);
    noiseSrc("white", stops).connect(filt("highpass", 700)).connect(filt("lowpass", 7500)).connect(g1).connect(out);
    const g2 = gainNode(0.3);
    noiseSrc("pink", stops).connect(filt("lowpass", 1400)).connect(g2).connect(out);
  },
  ocean(out, stops) {
    const wave = gainNode(0.5);
    noiseSrc("brown", stops).connect(filt("lowpass", 1100)).connect(wave).connect(out);
    lfo(0.09, 0.4, wave.gain, stops);
    const foam = gainNode(0.07);
    noiseSrc("white", stops).connect(filt("highpass", 2200)).connect(filt("lowpass", 5500)).connect(foam).connect(out);
    lfo(0.09, 0.06, foam.gain, stops);
    lfo(0.14, 0.12, wave.gain, stops);
  },
  wind(out, stops) {
    const bp = filt("bandpass", 450, 0.7), g = gainNode(0.6);
    noiseSrc("pink", stops).connect(bp).connect(g).connect(out);
    lfo(0.06, 220, bp.frequency, stops);
    lfo(0.11, 0.25, g.gain, stops);
  },
  brown(out, stops) {
    noiseSrc("brown", stops).connect(gainNode(0.8)).connect(out);
  },
  fire(out, stops) {
    noiseSrc("brown", stops).connect(filt("lowpass", 420)).connect(gainNode(0.6)).connect(out);
    let alive = true, timer = null;
    const crackle = () => {
      if (!alive) return;
      const n = Math.floor(actx.sampleRate * (0.015 + Math.random() * 0.05));
      const buf = actx.createBuffer(1, n, actx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
      const src = actx.createBufferSource(); src.buffer = buf;
      src.connect(filt("highpass", 1200)).connect(gainNode(0.12 + Math.random() * 0.5)).connect(out);
      src.start();
      timer = setTimeout(crackle, 30 + Math.random() * 380);
    };
    crackle();
    stops.push(() => { alive = false; clearTimeout(timer); });
  },
};

function stopSound() {
  if (!active) return;
  const a = active; active = null;
  a.out.gain.setTargetAtTime(0, actx.currentTime, 0.25);
  setTimeout(() => { a.stops.forEach((f) => { try { f(); } catch {} }); a.out.disconnect(); }, 1200);
}
function startSound(id) {
  stopSound();
  const c = audio(), out = c.createGain(), stops = [];
  out.gain.value = 0; out.connect(master);
  BUILDERS[id](out, stops);
  out.gain.setTargetAtTime(1, c.currentTime, 0.5);
  active = { id, out, stops };
}

const chipsEl = document.getElementById("sound-chips");
const volEl = document.getElementById("sound-volume");
function renderChips() {
  chipsEl.textContent = "";
  for (const s of SOUNDS) {
    const b = el("button", "chip" + (active && active.id === s.id ? " active" : ""), s.label);
    b.type = "button";
    b.setAttribute("aria-pressed", String(!!active && active.id === s.id));
    b.addEventListener("click", () => {
      if (active && active.id === s.id) stopSound(); else startSound(s.id);
      renderChips();
    });
    chipsEl.append(b);
  }
}
volEl.addEventListener("input", () => {
  volume = Number(volEl.value);
  if (master) master.gain.setTargetAtTime(volume, actx.currentTime, 0.05);
  chrome.storage.local.set({ soundVolume: volume });
});
(async () => {
  const { soundVolume } = await chrome.storage.local.get("soundVolume");
  if (typeof soundVolume === "number") { volume = soundVolume; volEl.value = String(volume); }
  renderChips();
})();

// ---------- News (tagesschau) ----------
const newsBody = document.getElementById("news-body");
const NEWS_TTL = 15 * 60 * 1000;

const safeNewsUrl = (u) => typeof u === "string" && u.startsWith("https://www.tagesschau.de/") ? u : null;

async function fetchNews() {
  let items = [];
  try {
    const d = await getJSON("https://www.tagesschau.de/api2u/homepage/");
    items = (d.news || [])
      .map((n) => ({ title: n.title, topline: n.topline || "", url: safeNewsUrl(n.shareURL) || safeNewsUrl(n.detailsweb), date: n.date }))
      .filter((n) => n.title && n.url);
  } catch { /* fall back to RSS below */ }
  if (!items.length) {
    const res = await fetch("https://www.tagesschau.de/index~rss2.xml");
    if (!res.ok) throw new Error("HTTP " + res.status);
    const xml = new DOMParser().parseFromString(await res.text(), "text/xml");
    items = [...xml.querySelectorAll("item")].map((it) => ({
      title: it.querySelector("title")?.textContent?.trim(),
      topline: "",
      url: safeNewsUrl(it.querySelector("link")?.textContent?.trim()),
      date: it.querySelector("pubDate")?.textContent,
    })).filter((n) => n.title && n.url);
  }
  const seen = new Set();
  items = items.filter((n) => !seen.has(n.url) && seen.add(n.url)).slice(0, 7);
  if (!items.length) throw new Error("no headlines");
  return { items, at: Date.now() };
}

function ago(dateStr) {
  const t = Date.parse(dateStr);
  if (!t) return "";
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}

function renderNews(data) {
  newsBody.textContent = "";
  const ul = el("ul", "news-list");
  for (const n of data.items) {
    const li = document.createElement("li");
    const a = el("a", null, n.title);
    a.href = n.url; a.target = "_blank"; a.rel = "noopener noreferrer";
    li.append(a);
    const meta = [n.topline, ago(n.date)].filter(Boolean).join(" · ");
    if (meta) li.append(el("div", "news-meta", meta));
    ul.append(li);
  }
  newsBody.append(ul);
}

async function loadNews() {
  const { newsCache } = await chrome.storage.local.get("newsCache");
  if (newsCache) {
    renderNews(newsCache);
    if (Date.now() - newsCache.at < NEWS_TTL) return;
  }
  try {
    const data = await fetchNews();
    chrome.storage.local.set({ newsCache: data });
    renderNews(data);
  } catch (err) {
    console.error("Momentum news error:", err);
    if (!newsCache) { newsBody.textContent = ""; newsBody.append(el("p", "hint", "Couldn't load headlines (" + (err && err.message ? err.message : "network error") + ").")); }
  }
}
loadNews();

// ---------- Spotify: connect your account (PKCE) to list your playlists; official embedded player ----------
const spotifyBody = document.getElementById("spotify-body");
const spotifyActions = document.getElementById("spotify-actions");
const SPOTIFY_TYPES = ["playlist", "album", "track", "artist", "episode", "show"];
const SP_SCOPES = "playlist-read-private playlist-read-collaborative";

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const randomString = (n) => b64url(crypto.getRandomValues(new Uint8Array(n))).slice(0, n);
const lsGet = (keys) => chrome.storage.local.get(keys);
const lsSet = (obj) => chrome.storage.local.set(obj);

function parseSpotify(input) {
  const t = String(input || "").trim();
  let m = t.match(/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?(playlist|album|track|artist|episode|show)\/([A-Za-z0-9]{10,30})/);
  if (!m) m = t.match(/^spotify:(playlist|album|track|artist|episode|show):([A-Za-z0-9]{10,30})$/);
  return m && SPOTIFY_TYPES.includes(m[1]) ? { type: m[1], id: m[2] } : null;
}

async function spotifyTokenRequest(params) {
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(d.error_description || d.error || "HTTP " + res.status), { code: d.error });
  return d;
}

async function spotifyLogin(clientId) {
  const verifier = randomString(96);
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const redirectUri = chrome.identity.getRedirectURL();
  const state = randomString(16);
  const url = "https://accounts.spotify.com/authorize?" + new URLSearchParams({
    client_id: clientId, response_type: "code", redirect_uri: redirectUri, scope: SP_SCOPES,
    code_challenge_method: "S256", code_challenge: challenge, state,
  });
  const redirected = await chrome.identity.launchWebAuthFlow({ url, interactive: true });
  const q = new URL(redirected).searchParams;
  if (q.get("error")) throw new Error(q.get("error"));
  if (q.get("state") !== state) throw new Error("state mismatch");
  const t = await spotifyTokenRequest({
    client_id: clientId, grant_type: "authorization_code", code: q.get("code"), redirect_uri: redirectUri, code_verifier: verifier,
  });
  await lsSet({ spotifyClientId: clientId, spotifyAuth: { access_token: t.access_token, refresh_token: t.refresh_token, expires_at: Date.now() + t.expires_in * 1000 } });
}

async function spotifyAccessToken() {
  const { spotifyAuth, spotifyClientId } = await lsGet(["spotifyAuth", "spotifyClientId"]);
  if (!spotifyAuth) throw new Error("not connected");
  if (Date.now() < spotifyAuth.expires_at - 60000) return spotifyAuth.access_token;
  try {
    const t = await spotifyTokenRequest({ client_id: spotifyClientId, grant_type: "refresh_token", refresh_token: spotifyAuth.refresh_token });
    const next = { access_token: t.access_token, refresh_token: t.refresh_token || spotifyAuth.refresh_token, expires_at: Date.now() + t.expires_in * 1000 };
    await lsSet({ spotifyAuth: next });
    return next.access_token;
  } catch (e) {
    // Forget the sign-in only when Spotify rejects the token; keep it when offline or on a server error.
    if (e.code !== "invalid_grant") throw new Error("couldn't reach Spotify - please try again");
    await chrome.storage.local.remove("spotifyAuth");
    throw new Error("session expired - please reconnect");
  }
}

async function fetchPlaylists() {
  const token = await spotifyAccessToken();
  const all = [];
  let url = "https://api.spotify.com/v1/me/playlists?limit=50";
  while (url && all.length < 150) {
    const res = await fetch(url, { headers: { Authorization: "Bearer " + token } });
    if (res.status === 401) { await chrome.storage.local.remove("spotifyAuth"); throw new Error("session expired - please reconnect"); }
    if (!res.ok) throw new Error("Spotify said HTTP " + res.status + (res.status === 403 ? " (your app may need your account under User management in the Spotify dashboard)" : ""));
    const d = await res.json();
    for (const p of d.items || []) if (p && p.id) all.push({ id: p.id, name: p.name || "Untitled", image: p.images && p.images[0] ? p.images[0].url : "" });
    url = d.next;
  }
  return all;
}

function linkBtn(label, fn) {
  const b = el("button", "link-btn", label); b.type = "button"; b.addEventListener("click", fn); return b;
}

function playerFrame(p) {
  const f = document.createElement("iframe");
  f.src = `https://open.spotify.com/embed/${p.type}/${p.id}?utm_source=generator&theme=0`;
  f.allow = "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture";
  f.title = "Spotify player";
  return f;
}

function linkForm(hasCurrent, errorText) {
  const wrap = el("div");
  const form = el("form", "spotify-form"); form.autocomplete = "off";
  const input = el("input"); input.type = "text"; input.placeholder = "Paste a Spotify playlist, album or song link…"; input.setAttribute("aria-label", "Spotify link");
  const btn = el("button", "btn primary", "Load"); btn.type = "submit";
  form.append(input, btn);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const p = parseSpotify(input.value);
    if (!p) { wrap.querySelector(".spotify-err")?.remove(); wrap.append(el("p", "spotify-err", "That doesn't look like a Spotify link. In Spotify: Share → Copy link.")); return; }
    await lsSet({ spotify: p });
    loadSpotify();
  });
  wrap.append(form);
  if (errorText) wrap.append(el("p", "spotify-err", errorText));
  return wrap;
}

function setupView(errorText) {
  const wrap = el("div", "sp-setup");
  const redirect = chrome.identity.getRedirectURL();
  const ol = document.createElement("ol");
  const li1 = document.createElement("li");
  li1.append("Open ");
  const a = el("a", null, "developer.spotify.com/dashboard"); a.href = "https://developer.spotify.com/dashboard"; a.target = "_blank"; a.rel = "noopener noreferrer";
  li1.append(a, " and create an app (any name; tick “Web API”).");
  const li2 = document.createElement("li");
  li2.append("Add this Redirect URI to the app:", el("code", null, redirect));
  const copy = el("button", "btn", "Copy"); copy.type = "button";
  copy.addEventListener("click", () => { navigator.clipboard.writeText(redirect); copy.textContent = "Copied"; });
  li2.append(copy);
  const li3 = document.createElement("li"); li3.append("Paste the app’s Client ID below and connect.");
  ol.append(li1, li2, li3);
  const form = el("form", "spotify-form"); form.autocomplete = "off";
  const input = el("input"); input.type = "text"; input.placeholder = "Client ID"; input.setAttribute("aria-label", "Spotify Client ID");
  lsGet("spotifyClientId").then((d) => { if (d.spotifyClientId) input.value = d.spotifyClientId; });
  const btn = el("button", "btn primary", "Connect"); btn.type = "submit";
  form.append(input, btn);
  const err = el("p", "spotify-err"); err.hidden = !errorText; err.textContent = errorText || "";
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = input.value.trim();
    if (!/^[a-f0-9]{32}$/i.test(id)) { err.hidden = false; err.textContent = "A Client ID is 32 letters/numbers (copy it from the app’s page)."; return; }
    btn.disabled = true; btn.textContent = "Connecting…";
    try { await spotifyLogin(id); loadSpotify(); }
    catch (ex) { btn.disabled = false; btn.textContent = "Connect"; err.hidden = false; err.textContent = "Couldn't connect: " + (ex && ex.message ? ex.message : ex); }
  });
  wrap.append(ol, form, err, el("div", "sp-or", "Or just paste a link (no account needed):"), linkForm(false));
  return wrap;
}

async function loadSpotify() {
  const st = await lsGet(["spotify", "spotifyAuth", "spotifyClientId"]);
  const selected = st.spotify && SPOTIFY_TYPES.includes(st.spotify.type) && /^[A-Za-z0-9]+$/.test(st.spotify.id || "") ? st.spotify : null;
  spotifyBody.textContent = "";
  spotifyActions.textContent = "";

  if (st.spotifyAuth) {
    spotifyActions.append(
      linkBtn("Paste link", () => { spotifyBody.prepend(linkForm(true)); }),
      linkBtn("Disconnect", async () => { await chrome.storage.local.remove(["spotifyAuth"]); loadSpotify(); }),
    );
    if (selected) spotifyBody.append(playerFrame(selected));
    const grid = el("div", "pl-grid");
    grid.append(el("p", "hint", "Loading your playlists…"));
    spotifyBody.append(grid);
    try {
      const lists = await fetchPlaylists();
      grid.textContent = "";
      if (!lists.length) { grid.append(el("p", "hint", "No playlists found in your library.")); return; }
      if (!selected) {
        const first = { type: "playlist", id: lists[0].id };
        grid.before(playerFrame(first));
      }
      const frame = () => spotifyBody.querySelector("iframe");
      for (const p of lists) {
        const tile = el("button", "pl-tile" + (selected && selected.id === p.id ? " active" : ""));
        tile.type = "button"; tile.title = p.name;
        if (p.image) { const img = document.createElement("img"); img.src = p.image; img.alt = ""; img.loading = "lazy"; tile.append(img); }
        else tile.append(el("div", "pl-ph"));
        tile.append(el("div", "pl-name", p.name));
        tile.addEventListener("click", async () => {
          const sel = { type: "playlist", id: p.id };
          await lsSet({ spotify: sel });
          const f = frame(); const nf = playerFrame(sel);
          if (f) f.replaceWith(nf); else grid.before(nf);
          grid.querySelectorAll(".pl-tile").forEach((t) => t.classList.remove("active"));
          tile.classList.add("active");
        });
        grid.append(tile);
      }
    } catch (err) {
      console.error("Momentum spotify error:", err);
      grid.textContent = "";
      grid.append(el("p", "spotify-err", String(err && err.message ? err.message : err)));
      if (!(await lsGet("spotifyAuth")).spotifyAuth) spotifyBody.append(setupView("Please reconnect your Spotify account."));
    }
    return;
  }

  if (selected) {
    spotifyActions.append(
      linkBtn("Connect account", () => { spotifyBody.textContent = ""; spotifyBody.append(setupView()); }),
      linkBtn("Change", () => { spotifyBody.prepend(linkForm(true)); }),
    );
    spotifyBody.append(playerFrame(selected));
    return;
  }
  spotifyBody.append(setupView());
}
loadSpotify();
