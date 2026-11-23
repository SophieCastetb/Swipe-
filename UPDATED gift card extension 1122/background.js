// Swipe+ background worker: warns about cards that are about to expire.

const ALARM = "expiry-check";
const CHECK_EVERY_MINUTES = 180;   // re-check every 3 hours
const THRESHOLDS = [30, 7, 1];     // notify at 30 days, 7 days, and the last day
const BADGE_DAYS = 7;              // badge counts cards expiring within this many days

const money = (n) => "$" + Number(n).toFixed(2);

// Same calculation the popup uses; a card expiring today returns 1
function daysLeft(c) {
  if (!c.exp) return Infinity;
  return Math.ceil((new Date(c.exp + "T23:59:59") - new Date()) / 86400000);
}

// Stable key, even for old cards that were saved without an id
const keyOf = (c) => c.id || `${c.name}|${c.number || ""}|${c.exp || ""}`;

// Which threshold bucket is this many days in? (null = not close enough yet)
function stageFor(d) {
  if (d < 1) return null; // already expired
  for (const t of THRESHOLDS.slice().reverse()) if (d <= t) return t;
  return null;
}

function messageFor(c, d) {
  const bal = Number(c.balance) > 0 ? ` (${money(c.balance)} left)` : "";
  if (d <= 1) return `${c.name} expires today${bal}. Use it before it's gone.`;
  return `${c.name} expires in ${d} days${bal}.`;
}

let running = Promise.resolve();
function check() {
  // Serialize runs so storage changes can't trigger overlapping checks
  running = running.then(runCheck).catch((e) => console.error("Swipe+ check failed", e));
  return running;
}

async function runCheck() {
  const data = await chrome.storage.local.get(["cards", "notified"]);
  const cards = data.cards || [];
  const notified = data.notified || {};
  const next = {};
  let badgeCount = 0;

  for (const c of cards) {
    if (!c.exp || !(Number(c.balance) > 0)) continue; // nothing to lose
    const d = daysLeft(c);
    if (d >= 1 && d <= BADGE_DAYS) badgeCount++;

    const stage = stageFor(d);
    const key = keyOf(c);
    const prev = notified[key];

    // Keep history for this card; reset if its expiry date changed
    next[key] = prev && prev.exp === c.exp ? prev : { exp: c.exp, stage: null };

    // Notify only when we enter a new, closer bucket
    if (stage !== null && (next[key].stage === null || stage < next[key].stage)) {
      next[key].stage = stage;
      chrome.notifications.create("exp-" + key, {
        type: "basic",
        iconUrl: "icons/icon128.png",
        title: d <= 1 ? "Gift card expires today" : "Gift card expiring soon",
        message: messageFor(c, d),
        priority: d <= 7 ? 2 : 0,
        requireInteraction: d <= 1,
      });
    }
  }

  // Dropping unseen keys also cleans up deleted cards
  await chrome.storage.local.set({ notified: next });

  await chrome.action.setBadgeBackgroundColor({ color: "#ff4d4d" });
  await chrome.action.setBadgeText({ text: badgeCount ? String(badgeCount) : "" });
}

function ensureAlarm() {
  chrome.alarms.get(ALARM, (a) => {
    if (!a) chrome.alarms.create(ALARM, { delayInMinutes: 1, periodInMinutes: CHECK_EVERY_MINUTES });
  });
}

chrome.runtime.onInstalled.addListener(() => { ensureAlarm(); check(); });
chrome.runtime.onStartup.addListener(() => { ensureAlarm(); check(); });
chrome.alarms.onAlarm.addListener((a) => a.name === ALARM && check());

// Cards added, spent or deleted in the popup: re-check right away
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.cards) check();
});

// Clicking a notification opens the wallet window
chrome.notifications.onClicked.addListener((id) => {
  chrome.notifications.clear(id);
  chrome.windows.create({ url: "popup.html?window=1", type: "popup", width: 400, height: 680 });
});

// Service workers can be woken without an install/startup event
ensureAlarm();
