const TYPES = { gift: "Gift card", credit: "Store credit", prepaid: "Prepaid Visa/MC", rewards: "Rewards", other: "Other" };
const COLORS = { gift: "#4c3bd6", credit: "#0b7a75", prepaid: "#3a3f58", rewards: "#d9480f", other: "#a02680" };
const TYPE_ORDER = Object.keys(TYPES);

const isWindow = new URLSearchParams(location.search).has("window");
let cards = [];
let host = "";
let sortBy = "exp";

const $ = (id) => document.getElementById(id);
const money = (n) => "$" + n.toFixed(2);

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

// Fill in missing fields so cards saved by the old version still work
function normalize(c) {
  return {
    type: "gift", site: "", number: "", pin: "", exp: "", uses: 0,
    ...c,
    id: c.id || crypto.randomUUID(),
    balance: Number(c.balance) || 0,
  };
}

function save() {
  chrome.storage.local.set({ cards, sortBy });
  render();
}

function cleanSite(s) {
  return s.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0];
}

function usableHere(c) {
  return !!c.site && (host === c.site || host.endsWith("." + c.site));
}

// Days until expiration; cards with no date sort last
function daysLeft(c) {
  if (!c.exp) return 1e9;
  return Math.ceil((new Date(c.exp + "T23:59:59") - new Date()) / 86400000);
}

const sorters = {
  exp: (a, b) => daysLeft(a) - daysLeft(b),
  name: () => 0, // name is the tiebreaker below
  used: (a, b) => b.uses - a.uses,
  type: (a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type),
  bal: (a, b) => b.balance - a.balance,
};

function copyButton(label, value) {
  const b = el("button", null, label);
  b.onclick = async () => {
    await navigator.clipboard.writeText(value);
    b.textContent = "Copied";
    setTimeout(() => (b.textContent = label), 1200);
  };
  return b;
}

function renderCard(c) {
  const here = usableHere(c);
  const card = el("article", "card" + (here ? " usable" : "") + (c.balance <= 0 ? " empty" : ""));
  card.style.setProperty("--face", COLORS[c.type] || COLORS.other);
  card.append(el("div", "stripe"));

  const body = el("div", "body");

  // Name, "use here" badge and balance
  const top = el("div", "top");
  const title = el("div", "title");
  title.append(el("span", "name", c.name));
  if (here) title.append(el("span", "here", "Use here"));
  top.append(title, el("span", "bal", money(c.balance)));
  body.append(top);

  // Chips: type, site, last four digits, expiry
  const chips = el("div", "chips");
  chips.append(el("span", "chip", TYPES[c.type] || "Other"));
  if (c.site) chips.append(el("span", "chip", c.site));
  if (c.number) chips.append(el("span", "chip", "•••• " + c.number.slice(-4)));
  if (c.exp) {
    const d = daysLeft(c);
    const date = new Date(c.exp + "T00:00").toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
    const text = d < 0 ? "Expired " + date : "Expires " + date + (d <= 30 ? ` (${d} day${d === 1 ? "" : "s"})` : "");
    chips.append(el("span", "chip" + (d <= 7 ? " urgent" : d <= 30 ? " soon" : ""), text));
  }
  body.append(chips);

  // Subtract a purchase
  const use = el("div", "use");
  const input = el("input");
  input.type = "number";
  input.step = "0.01";
  input.placeholder = "Purchase subtotal";
  input.setAttribute("aria-label", "Purchase subtotal for " + c.name);
  const sub = el("button", null, "Subtract");
  sub.onclick = () => {
    const amt = parseFloat(input.value);
    if (!(amt > 0)) return input.focus();
    c.balance = Math.max(0, Math.round((c.balance - amt) * 100) / 100);
    c.uses++;
    save();
  };
  use.append(input, sub);
  body.append(use);

  // Card number, PIN, delete
  const details = el("details");
  details.append(el("summary", null, "Details"));
  if (c.number) {
    const row = el("div", "row");
    row.append(el("span", null, "Number: " + c.number), copyButton("Copy", c.number));
    details.append(row);
  }
  if (c.pin) {
    const row = el("div", "row");
    row.append(el("span", null, "PIN: " + c.pin), copyButton("Copy", c.pin));
    details.append(row);
  }
  const del = el("button", null, "Delete card");
  del.onclick = () => {
    if (del.textContent !== "Click again to delete") {
      del.textContent = "Click again to delete";
      del.classList.add("danger");
      return;
    }
    cards = cards.filter((x) => x.id !== c.id);
    save();
  };
  const delRow = el("div", "row");
  delRow.append(del);
  details.append(delRow);
  body.append(details);

  card.append(body);
  return card;
}

function render() {
  const list = $("list");
  list.innerHTML = "";
  if (!cards.length) {
    const msg = el("div", "empty-state");
    msg.append(el("strong", null, "No cards yet"), el("p", null, "Add a gift card or voucher to track its balance and expiry."));
    list.append(msg);
  }

  // Cards usable on the current site always go first, then the chosen sort
  [...cards]
    .sort((a, b) =>
      (usableHere(b) - usableHere(a)) ||
      sorters[sortBy](a, b) ||
      a.name.localeCompare(b.name))
    .forEach((c) => list.append(renderCard(c)));

  $("total").textContent = cards.length ? "Total " + money(cards.reduce((s, c) => s + c.balance, 0)) : "";
}

// ---- Add-card form (collapsed until needed) ----
function setAddOpen(open) {
  $("addPanel").hidden = !open;
  $("toggleAdd").hidden = open;
  $("toggleAdd").setAttribute("aria-expanded", String(open));
  if (open) $("name").focus();
}
$("toggleAdd").onclick = () => setAddOpen(true);
$("cancelAdd").onclick = () => setAddOpen(false);

$("add").onclick = () => {
  const name = $("name").value.trim();
  if (!name) return $("name").focus();
  cards.push(normalize({
    name,
    type: $("type").value,
    site: cleanSite($("site").value),
    balance: parseFloat($("bal").value) || 0,
    number: $("num").value.replace(/\s+/g, ""),
    pin: $("pin").value.trim(),
    exp: $("exp").value,
  }));
  ["name", "site", "bal", "num", "pin", "exp"].forEach((id) => ($(id).value = ""));
  setAddOpen(false);
  save();
};

$("sort").onchange = () => {
  sortBy = $("sort").value;
  save();
};

// ---- Pop-out window ----
function openWindow() {
  chrome.windows.create({ url: "popup.html?window=1", type: "popup", width: 400, height: 680 });
  window.close();
}
$("popout").onclick = openWindow;
if (isWindow) {
  document.body.classList.add("window");
  $("popout").hidden = true;
}

// ---- Export / import (move cards to another browser or account) ----
$("export").onclick = () => {
  const blob = new Blob([JSON.stringify({ app: "gift-cards", version: 1, cards }, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "gift-cards-" + new Date().toISOString().slice(0, 10) + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

// The file picker closes the small popup, so import runs from the window
$("import").onclick = () => (isWindow ? $("file").click() : openWindow());
if (!isWindow) $("import").title = "Opens the wallet window, then click Import again";

$("file").onchange = async () => {
  const f = $("file").files[0];
  if (!f) return;
  const btn = $("import");
  try {
    const data = JSON.parse(await f.text());
    const incoming = (Array.isArray(data) ? data : data.cards || []).map(normalize);
    const have = new Set(cards.map((c) => c.id));
    const fresh = incoming.filter((c) => !have.has(c.id));
    cards.push(...fresh);
    save();
    btn.textContent = `Imported ${fresh.length}`;
  } catch {
    btn.textContent = "Not a card file";
  }
  $("file").value = "";
  setTimeout(() => (btn.textContent = "Import cards"), 2000);
};

// ---- Which site is the user on? ----
async function refreshHost() {
  try {
    const win = await chrome.windows.getLastFocused({ populate: true, windowTypes: ["normal"] });
    const tab = win.tabs.find((t) => t.active);
    host = new URL(tab.url).hostname.replace(/^www\./, "");
  } catch {
    host = "";
  }
  render();
}

if (isWindow) {
  chrome.tabs.onActivated.addListener(refreshHost);
  chrome.tabs.onUpdated.addListener((id, info) => info.url && refreshHost());
  chrome.windows.onFocusChanged.addListener(refreshHost);
}

// Keep the popup and the window in sync if both are open
chrome.storage.onChanged.addListener((changes) => {
  if (changes.cards) {
    cards = (changes.cards.newValue || []).map(normalize);
    render();
  }
});

chrome.storage.local.get(["cards", "sortBy"], (data) => {
  cards = (data.cards || []).map(normalize);
  sortBy = sorters[data.sortBy] ? data.sortBy : "exp";
  $("sort").value = sortBy;
  refreshHost();
});