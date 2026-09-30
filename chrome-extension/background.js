const DURATION_MS = 25 * 60 * 1000;
const ALARM_DONE = "focus-done";
const ALARM_TICK = "focus-tick";

async function getState() {
  const { timer } = await chrome.storage.local.get("timer");
  return timer || { running: false, endTime: null, remainingMs: DURATION_MS };
}
const setState = (timer) => chrome.storage.local.set({ timer });

async function updateBadge() {
  const s = await getState();
  if (!s.running) {
    chrome.action.setBadgeText({ text: "" });
    return;
  }
  const mins = Math.max(0, Math.ceil((s.endTime - Date.now()) / 60000));
  chrome.action.setBadgeBackgroundColor({ color: "#4f46e5" });
  chrome.action.setBadgeText({ text: String(mins) });
}

async function start() {
  const s = await getState();
  const remaining = s.remainingMs > 0 ? s.remainingMs : DURATION_MS;
  const endTime = Date.now() + remaining;
  await setState({ running: true, endTime, remainingMs: remaining });
  chrome.alarms.create(ALARM_DONE, { when: endTime });
  chrome.alarms.create(ALARM_TICK, { periodInMinutes: 1 });
  updateBadge();
}

async function pause() {
  const s = await getState();
  if (!s.running) return;
  await setState({ running: false, endTime: null, remainingMs: Math.max(0, s.endTime - Date.now()) });
  chrome.alarms.clear(ALARM_DONE);
  chrome.alarms.clear(ALARM_TICK);
  updateBadge();
}

async function reset() {
  await setState({ running: false, endTime: null, remainingMs: DURATION_MS });
  chrome.alarms.clear(ALARM_DONE);
  chrome.alarms.clear(ALARM_TICK);
  updateBadge();
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === ALARM_TICK) return updateBadge();
  if (alarm.name === ALARM_DONE) {
    await reset();
    chrome.notifications.create({
      type: "basic",
      iconUrl: "icons/icon128.png",
      title: "Focus session complete",
      message: "25 minutes done. Time for a break!",
      priority: 2,
      silent: true
    });
  }
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === "start") start();
  if (msg.type === "pause") pause();
  if (msg.type === "reset") reset();
});

chrome.runtime.onStartup.addListener(updateBadge);
chrome.runtime.onInstalled.addListener(updateBadge);

chrome.action.onClicked.addListener(() => chrome.tabs.create({}));
