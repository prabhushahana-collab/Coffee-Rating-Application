/*
  Bean Ballot - frontend logic
  ----------------------------
  1. Load coffees from GET /items and show them as cards.
  2. When Vote is clicked, send POST /items/<id>/vote.
  3. Use the coffee returned by the server to update the page,
     then re-rank the cards and highlight the leader.

  No vote counts are written in this file: every number comes from the server.
*/

// ---------- Page elements ----------
const grid = document.getElementById("coffeeGrid");
const statusBox = document.getElementById("status");
const toast = document.getElementById("toast");
const leaderName = document.getElementById("leaderName");
const leaderVotes = document.getElementById("leaderVotes");
const totalVotes = document.getElementById("totalVotes");

// ---------- State ----------
let items = [];                 // the coffees, as last reported by the server
const cardElements = new Map(); // coffee id -> its card element (reused between renders)
const pendingVotes = new Set(); // ids with a vote request still in flight
let toastTimer = null;

// =========================================================
// Illustrations: a small top-down drawing of each coffee (inline SVG)
// =========================================================
function cupArt(name) {
  const saucer =
    '<circle cx="100" cy="100" r="92" fill="#e7d6bd"/>' +
    '<circle cx="100" cy="100" r="86" fill="#f4e9d7"/>' +
    '<rect x="160" y="88" width="30" height="24" rx="12" fill="#fffaf1" stroke="#d9c4a4" stroke-width="2"/>';
  const rim = '<circle cx="100" cy="100" r="68" fill="#fffaf1" stroke="#d9c4a4" stroke-width="2"/>';
  let drink = "";

  switch (name) {
    case "Cappuccino":
      drink =
        '<circle cx="100" cy="100" r="58" fill="#7a4b30"/>' +
        '<circle cx="100" cy="100" r="50" fill="#f1e2c9"/>' +
        '<path d="M100 128c-22-14-26-30-14-38 8-5 14 0 14 7 0-7 6-12 14-7 12 8 8 24-14 38z" fill="#8a5a3a"/>';
      break;
    case "Latte":
      drink =
        '<circle cx="100" cy="100" r="58" fill="#b88a60"/>' +
        '<circle cx="100" cy="100" r="52" fill="#f6ead5"/>' +
        '<g fill="#a77a52"><ellipse cx="100" cy="82" rx="26" ry="7"/><ellipse cx="100" cy="98" rx="22" ry="6.5"/>' +
        '<ellipse cx="100" cy="113" rx="17" ry="6"/><ellipse cx="100" cy="127" rx="10" ry="5"/></g>' +
        '<path d="M100 74v60" stroke="#f6ead5" stroke-width="3" stroke-linecap="round"/>';
      break;
    case "Espresso":
      drink =
        '<circle cx="100" cy="100" r="42" fill="#fffaf1" stroke="#d9c4a4" stroke-width="2"/>' +
        '<circle cx="100" cy="100" r="36" fill="#2b140b"/>' +
        '<circle cx="100" cy="100" r="30" fill="#8a5427"/>' +
        '<circle cx="100" cy="100" r="22" fill="#a96a35"/>' +
        '<ellipse cx="90" cy="92" rx="8" ry="4" fill="#c9915a" opacity=".7"/>';
      break;
    case "Mocha":
      drink =
        '<circle cx="100" cy="100" r="58" fill="#4a2a1b"/>' +
        '<circle cx="100" cy="100" r="46" fill="#fbf3e4"/>' +
        '<circle cx="100" cy="100" r="32" fill="#f4e8d2"/>' +
        '<circle cx="100" cy="100" r="18" fill="#fbf3e4"/>' +
        '<path d="M62 84c18 10 58-10 76 4M62 112c20 10 56-10 76 4" stroke="#4a2a1b" stroke-width="4" fill="none" stroke-linecap="round"/>';
      break;
    case "Americano":
      drink =
        '<circle cx="100" cy="100" r="58" fill="#3a1f12"/>' +
        '<circle cx="100" cy="100" r="54" fill="#4b2a18"/>' +
        '<path d="M64 96a38 38 0 0 1 56-26" stroke="#9a6a40" stroke-width="5" fill="none" stroke-linecap="round" opacity=".8"/>' +
        '<ellipse cx="116" cy="112" rx="16" ry="8" fill="#6b4025" opacity=".7"/>';
      break;
    case "Caramel Macchiato":
      drink =
        '<circle cx="100" cy="100" r="58" fill="#9b6035"/>' +
        '<circle cx="100" cy="100" r="50" fill="#f6e7cd"/>' +
        '<g stroke="#d4821f" stroke-width="4" stroke-linecap="round" fill="none">' +
        '<path d="M64 80l72 40M64 100l72 40M64 120l56 32M80 66l56 30M120 66l-56 32M136 82l-72 40M136 102l-72 40"/></g>' +
        '<circle cx="100" cy="100" r="6" fill="#d4821f"/>';
      break;
    default:
      drink = '<circle cx="100" cy="100" r="54" fill="#6b4025"/>';
  }

  return (
    '<svg class="card__art" viewBox="0 0 200 200" role="img" aria-label="Top view of a cup of ' +
    name + '">' + saucer + rim + drink + "</svg>"
  );
}

const CROWN_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8z"/></svg>';

// =========================================================
// Small helpers
// =========================================================

// Safely put text into HTML (never trust text from outside).
function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text == null ? "" : String(text);
  return div.innerHTML;
}

function plural(n, word) {
  return n + " " + word + (n === 1 ? "" : "s");
}

// Show a short success / error pop-up.
function showToast(message, isError) {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.className = "toast" + (isError ? " toast--error" : "");
  toast.hidden = false;
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3200);
}

// Show a message above the grid (used for loading errors).
function showStatus(html, isError) {
  statusBox.innerHTML = html;
  statusBox.className = "status" + (isError ? " status--error" : "");
  statusBox.hidden = false;
}
function hideStatus() { statusBox.hidden = true; }

// Read JSON from a response and throw a helpful Error if it was not OK.
async function parseResponse(response) {
  let data = null;
  try { data = await response.json(); } catch (e) { /* not JSON */ }
  if (!response.ok) {
    throw new Error((data && data.error) || "Server error (" + response.status + ").");
  }
  return data;
}

// =========================================================
// Ranking (ties share a rank: 1, 1, 3, 4 ...)
// =========================================================
function sortItems(list) {
  return list.slice().sort((a, b) => b.votes - a.votes || a.id - b.id);
}

function rankOf(item) {
  // rank = 1 + how many coffees have MORE votes than this one
  return 1 + items.filter((other) => other.votes > item.votes).length;
}

function leaders() {
  const max = Math.max(0, ...items.map((i) => i.votes));
  return max > 0 ? items.filter((i) => i.votes === max) : [];
}

// =========================================================
// Rendering
// =========================================================
function buildCard(item) {
  const card = document.createElement("article");
  card.className = "card";
  card.dataset.id = item.id;
  card.innerHTML =
    '<div class="card__top"><div class="card__rank"></div><div class="card__badge"></div></div>' +
    cupArt(item.name) +
    '<h3 class="card__name">' + escapeHtml(item.name) + "</h3>" +
    '<p class="card__desc">' + escapeHtml(item.description) + "</p>" +
    '<div class="card__foot">' +
      '<div class="card__votes"><span class="card__count">0</span><span class="unit">votes</span></div>' +
      '<button class="vote-btn" type="button" data-vote="' + item.id + '">Vote</button>' +
    "</div>";
  return card;
}

function updateCard(card, item, leaderIds, isTied) {
  const rank = rankOf(item);
  const isLeader = leaderIds.has(item.id);

  card.querySelector(".card__rank").innerHTML = "#" + rank + (isLeader && isTied ? "<small>tied</small>" : "");
  card.querySelector(".card__badge").innerHTML = isLeader
    ? '<span class="badge">' + CROWN_SVG + (isTied ? "Co-leader" : "Leader") + "</span>"
    : "";
  card.classList.toggle("card--leader", isLeader);

  const count = card.querySelector(".card__count");
  const unit = card.querySelector(".unit");
  const newText = String(item.votes);
  if (count.textContent !== newText) {
    count.textContent = newText;
    count.classList.remove("bump");
    void count.offsetWidth; // restart the animation
    count.classList.add("bump");
  }
  unit.textContent = item.votes === 1 ? "vote" : "votes";

  const button = card.querySelector(".vote-btn");
  const busy = pendingVotes.has(item.id);
  button.disabled = busy;
  button.textContent = busy ? "Voting…" : "Vote";
  button.setAttribute("aria-label", "Vote for " + item.name);
}

function renderHeroPanel() {
  const top = leaders();
  const total = items.reduce((sum, i) => sum + i.votes, 0);

  if (top.length === 0) {
    leaderName.textContent = "No votes yet";
    leaderVotes.textContent = "Be the first to vote.";
  } else {
    leaderName.textContent = top.map((i) => i.name).join(" & ");
    leaderVotes.textContent =
      (top.length > 1 ? "Tied with " : "") + plural(top[0].votes, "vote") + (top.length > 1 ? " each" : "");
  }
  totalVotes.textContent = plural(total, "vote") + " cast so far";
}

// Draw (or redraw) every card in ranked order. Cards slide to their new place.
function render() {
  items = sortItems(items);
  const top = leaders();
  const leaderIds = new Set(top.map((i) => i.id));
  const isTied = top.length > 1;

  // 1. Remember where each card is now (for the sliding animation).
  const before = new Map();
  cardElements.forEach((el, id) => before.set(id, el.getBoundingClientRect()));

  // 2. Update the cards and put them in the new order.
  items.forEach((item) => {
    let card = cardElements.get(item.id);
    if (!card) {
      card = buildCard(item);
      cardElements.set(item.id, card);
    }
    updateCard(card, item, leaderIds, isTied);
    grid.appendChild(card); // appending an existing element moves it
  });

  // 3. Slide each card from its old position to its new one.
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reduce) {
    cardElements.forEach((el, id) => {
      const old = before.get(id);
      if (!old) return;
      const now = el.getBoundingClientRect();
      const dx = old.left - now.left;
      const dy = old.top - now.top;
      if (dx || dy) {
        el.animate(
          [{ transform: "translate(" + dx + "px," + dy + "px)" }, { transform: "none" }],
          { duration: 450, easing: "cubic-bezier(.2,.8,.2,1)" }
        );
      }
    });
  }

  renderHeroPanel();
}

// =========================================================
// Talking to the server
// =========================================================
function showLoading() {
  grid.setAttribute("aria-busy", "true");
  grid.innerHTML = "";
  cardElements.clear();
  for (let i = 0; i < 6; i++) {
    const s = document.createElement("div");
    s.className = "skeleton";
    grid.appendChild(s);
  }
  showStatus("Loading coffees…", false);
}

async function loadItems() {
  showLoading();
  try {
    const response = await fetch("/items");
    const data = await parseResponse(response);
    items = data;
    grid.innerHTML = "";
    hideStatus();
    render();
  } catch (error) {
    grid.innerHTML = "";
    leaderName.textContent = "Unavailable";
    leaderVotes.textContent = "";
    totalVotes.textContent = "";
    const message = error instanceof TypeError
      ? "Could not reach the server. Check that Flask is running."
      : error.message;
    showStatus(escapeHtml(message) + '<button type="button" id="retryBtn">Try again</button>', true);
    document.getElementById("retryBtn").addEventListener("click", loadItems);
  } finally {
    grid.setAttribute("aria-busy", "false");
  }
}

async function castVote(id) {
  // Ignore extra clicks while this coffee's request is still running.
  if (pendingVotes.has(id)) return;
  pendingVotes.add(id);
  const card = cardElements.get(id);
  if (card) updateCard(card, items.find((i) => i.id === id), new Set(leaders().map((i) => i.id)), leaders().length > 1);

  try {
    const response = await fetch("/items/" + id + "/vote", { method: "POST" });
    const updated = await parseResponse(response); // the coffee as saved in the database

    // Replace our copy with the server's copy.
    items = items.map((i) => (i.id === updated.id ? updated : i));
    pendingVotes.delete(id);
    render();
    showToast("Thanks! " + updated.name + " now has " + plural(updated.votes, "vote") + ".", false);
  } catch (error) {
    pendingVotes.delete(id);
    render();
    const message = error instanceof TypeError
      ? "Network error. Your vote was not sent."
      : error.message;
    showToast(message, true);
  }
}

// One click listener for every Vote button (event delegation).
grid.addEventListener("click", (event) => {
  const button = event.target.closest("[data-vote]");
  if (button && !button.disabled) {
    castVote(Number(button.dataset.vote));
  }
});

// Start!
loadItems();
