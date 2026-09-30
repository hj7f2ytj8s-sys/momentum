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
