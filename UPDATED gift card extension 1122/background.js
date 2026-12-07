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

// ---- Remind the user when they land on a store that has a card ----
// ---- Remind the user when they land on a store that has a card ----
const TAB_STATE_KEY = "tabStore"; // { tabId: { host, rank } } kept in session storage

// Rank 1 = on the store, rank 2 = on a cart/checkout-style page
const CHECKOUT_RE = /(^|[\/_-])(cart|basket|bag|checkout|payment|billing)([\/_.-]|$)/i;
function rankFor(url) {
  try {
    return CHECKOUT_RE.test(new URL(url).pathname) ? 2 : 1;
  } catch {
    return 1;
  }
}

function siteFromUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return "";
    return u.hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}
const siteMatches = (host, site) => !!site && (host === site || host.endsWith("." + site));

// Run checks one at a time so two quick tab events can't both read "rank 0"
let storeQueue = Promise.resolve();
function queueStoreCheck(tabId, url) {
  storeQueue = storeQueue
    .then(() => checkStore(tabId, url))
    .catch((e) => console.error("Swipe+ store check failed", e));
}

async function setStoreBadge(tabId, count) {
  try { // Required because tabs.onRemoved will try a tab that doesn't exist anymore.
    if (count > 0) {
      await chrome.action.setBadgeBackgroundColor({ color: "#12b886", tabId }); // Green because cards are supposed to be "used here".
      await chrome.action.setBadgeText({ text: count ? String(count) : "", tabId });
    } else {
      await chrome.action.setBadgeText({ text: "", tabId });
    }
  } catch (e) {
    // Tab might be closed, it's okay. 
  }
}

async function checkStore(tabId, url) {
  const host = siteFromUrl(url);
  console.log("checkStore", { tabId, url, host });
  const { cards = [] } = await chrome.storage.local.get("cards");
  const session = await chrome.storage.session.get(TAB_STATE_KEY);
  const tabs = session[TAB_STATE_KEY] || {};

  const usable = cards.filter(
    (c) => siteMatches(host, c.site) && Number(c.balance) > 0 && !(c.exp && daysLeft(c) < 1)
  );

  // Not on a store with a usable card: forget this tab
  if (!host || !usable.length) {
    if (tabs[tabId]) {
      setStoreBadge(tabId, 0);
      delete tabs[tabId];
      await chrome.storage.session.set({ [TAB_STATE_KEY]: tabs });
    }
    return;
  }

  const prev = tabs[tabId];
  const prevRank = prev && prev.host === host ? prev.rank : 0;
  const rank = rankFor(url);
  tabs[tabId] = { host, rank };
  await chrome.storage.session.set({ [TAB_STATE_KEY]: tabs });
  setStoreBadge(tabId, usable.length);

  if (rank <= prevRank) return; // nothing new to say
  notifyStore(host, usable, rank);
}

function notifyStore(host, usable, rank) {
  if (!usable.length) return;

  const checkout = rank === 2;
  const total = usable.reduce((s, c) => s + Number(c.balance), 0);

  const title = checkout
    ? "Before you pay!"
    : usable.length === 1
      ? "You have a card for this store"
      : `You have ${usable.length} cards for this store`;

  const what = usable.length === 1
    ? `${usable[0].name} has ${money(total)} left.`
    : `${usable.length} cards totaling ${money(total)}.`;

  const action = checkout ? "Apply it before you check out." : "Use it before you buy.";

  chrome.notifications.create(`use-${host}-${rank}`, {
    type: "basic",
    iconUrl: "icons/icon128.png",
    title,
    message: `${what} ${action}`,
    priority: checkout ? 2 : 1,
  });
}

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if ((info.url || info.status === "complete") && tab.url) queueStoreCheck(tabId, tab.url);
});
chrome.tabs.onRemoved.addListener((tabId) => queueStoreCheck(tabId, ""));

// Clicking a notification opens the wallet window
chrome.notifications.onClicked.addListener((id) => {
  chrome.notifications.clear(id);
  chrome.windows.create({ url: "popup.html?window=1", type: "popup", width: 400, height: 680 });
});

// Service workers can be woken without an install/startup event
ensureAlarm();