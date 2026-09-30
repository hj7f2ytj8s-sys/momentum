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
const surfCard = document.getElementById("surf-card");

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const compass = (deg) => ["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"][Math.round(deg / 22.5) % 16];
const r0 = (n) => Math.round(n);
const r1 = (n) => (Math.round(n * 10) / 10).toFixed(1);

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

function getPosition() {
  return new Promise((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      reject,
      { timeout: 10000, maximumAge: 60 * 60 * 1000 }
    ));
}

async function getJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(res.status);
  return res.json();
}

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

async function fetchConditions(pos) {
  const { lat, lon } = pos;
  const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,wind_direction_10m` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1`;
  const marineUrl = `https://marine-api.open-meteo.com/v1/marine?latitude=${lat}&longitude=${lon}` +
    `&hourly=wave_height,wave_period,wave_direction,swell_wave_height,swell_wave_period,swell_wave_direction` +
    `&timezone=auto&forecast_days=1&cell_selection=sea`;
  const [weather, marine, place] = await Promise.all([
    getJSON(weatherUrl),
    getJSON(marineUrl).catch(() => null),
    pos.place ? Promise.resolve(pos.place) : placeName(pos),
  ]);
  return { weather, marine, place, at: Date.now() };
}

function renderWeather(w) {
  const c = w.current, d = w.daily;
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

function renderSurf(m, w) {
  surfBody.textContent = "";
  const h = m && m.hourly;
  if (!h || !h.wave_height || h.wave_height.every((v) => v == null)) {
    surfCard.hidden = true; // inland / no marine data for this location
    return;
  }
  surfCard.hidden = false;
  const nowIdx = Math.min(new Date().getHours(), h.wave_height.length - 1);
  const pick = (arr) => arr[nowIdx] ?? arr.find((v) => v != null);
  const waveH = pick(h.wave_height), waveT = pick(h.wave_period), waveD = pick(h.wave_direction);
  const swH = pick(h.swell_wave_height), swT = pick(h.swell_wave_period), swD = pick(h.swell_wave_direction);

  const main = el("div", "cond-main");
  const txt = el("div");
  txt.append(el("div", "cond-big", `${r1(waveH)} m`), el("div", "cond-sub", `${r0(waveT)} s · from ${compass(waveD)}`));
  main.append(el("div", "cond-icon", "🌊"), txt);

  const row = el("div", "cond-row");
  if (swH != null) row.append(el("span", null, `Swell ${r1(swH)} m @ ${r0(swT)} s ${compass(swD)}`));
  if (w?.current) row.append(el("span", null, `Wind ${r0(w.current.wind_speed_10m)} km/h ${compass(w.current.wind_direction_10m)}`));

  const slots = el("div", "cond-slots");
  for (const [label, hour] of [["Morning", 8], ["Midday", 13], ["Evening", 18]]) {
    const s = el("div", "cond-slot", label);
    const v = h.wave_height[hour], t = h.wave_period[hour];
    s.append(el("b", null, v == null ? "—" : `${r1(v)} m`), el("span", null, t == null ? "" : `${r0(t)} s`));
    slots.append(s);
  }
  surfBody.append(main, row, slots);
}

function showConditions(data) {
  placeEl.textContent = data.place ? `· ${data.place}` : "";
  renderWeather(data.weather);
  renderSurf(data.marine, data.weather);
}

function showLocationPrompt(msg) {
  for (const body of [weatherBody, surfBody]) {
    body.textContent = "";
    body.append(el("p", "hint", msg));
  }
  const btn = el("button", "btn primary", "Allow location");
  btn.type = "button";
  btn.addEventListener("click", () => loadConditions(true));
  weatherBody.append(btn);
}

async function loadConditions(force = false) {
  const { conditions } = await chrome.storage.local.get("conditions");
  if (conditions && !force) {
    showConditions(conditions.data);
    if (Date.now() - conditions.data.at < CACHE_MS) return;
  }
  try {
    let pos;
    try { pos = await getPosition(); }
    catch (geoErr) { pos = await ipPosition(); } // GPS/OS location unavailable -> approximate location from IP
    const data = await fetchConditions(pos);
    chrome.storage.local.set({ conditions: { data } });
    showConditions(data);
  } catch (err) {
    console.error("Momentum conditions error:", err);
    if (!conditions) showLocationPrompt("Couldn't load conditions (" + (err && err.message ? err.message : "network error") + ").");
  }
}
loadConditions();
