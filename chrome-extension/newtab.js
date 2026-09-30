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
  name.textContent = userName || "friend";
  name.title = "Click to edit your name";
  name.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); name.blur(); } });
  name.addEventListener("blur", () => {
    userName = name.textContent.trim();
    chrome.storage.local.set({ userName });
    name.textContent = userName || "friend";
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
  userName = data.userName || "";
  renderTodos();
  renderFocus();
  tick();
  setInterval(tick, 1000);
  setInterval(renderFocus, 250);
})();
