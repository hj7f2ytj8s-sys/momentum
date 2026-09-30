const DURATION_MS = 25 * 60 * 1000;
const display = document.getElementById("display");
const toggle = document.getElementById("toggle");
let state = { running: false, endTime: null, remainingMs: DURATION_MS };

function fmt(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = String(Math.floor(total / 60)).padStart(2, "0");
  const s = String(total % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function render() {
  const ms = state.running ? state.endTime - Date.now() : state.remainingMs;
  display.textContent = fmt(ms);
  toggle.textContent = state.running ? "Pause" : (state.remainingMs < DURATION_MS ? "Resume" : "Start");
}

async function load() {
  const { timer } = await chrome.storage.local.get("timer");
  if (timer) state = timer;
  render();
}

toggle.addEventListener("click", () => chrome.runtime.sendMessage({ type: state.running ? "pause" : "start" }));
document.getElementById("reset").addEventListener("click", () => chrome.runtime.sendMessage({ type: "reset" }));

chrome.storage.onChanged.addListener((changes) => {
  if (changes.timer) { state = changes.timer.newValue; render(); }
});

setInterval(render, 250);
load();
