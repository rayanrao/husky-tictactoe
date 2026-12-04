// The two players: a key, a name and a picture each
const P1 = { key: "gray", name: "Gray Husky", img: "husky-sitting.png" };
const P2 = { key: "red",  name: "Red Husky",  img: "husky-red.png" };

// Every way to get 3 in a row (squares are numbered 0–8)
const lines = [
  [0,1,2], [3,4,5], [6,7,8],   // rows
  [0,3,6], [1,4,7], [2,5,8],   // columns
  [0,4,8], [2,4,6]             // diagonals
];

// Parts of the page
const authSection = document.getElementById("auth");
const appSection  = document.getElementById("app");
const authForm    = document.getElementById("auth-form");
const usernameEl  = document.getElementById("username");
const passwordEl  = document.getElementById("password");
const signupBtn   = document.getElementById("signup-btn");
const authMsgEl   = document.getElementById("auth-message");
const userNameEl  = document.getElementById("user-name");
const logoutBtn   = document.getElementById("logout-btn");
const boardEl     = document.getElementById("board");
const statusEl    = document.getElementById("status");
const restartBtn  = document.getElementById("restart");
const noteEl      = document.getElementById("note");
const historyEl   = document.getElementById("history");

let board, turn, gameOver;

// ===================== Helper for talking to the server =====================
// Sends a request and returns { ok, status, data }.
// The browser automatically attaches the login cookie to every request.
async function api(path, method = "GET", body) {
  const options = { method, headers: {} };
  if (body) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }
  const response = await fetch(path, options);
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, data };
}

// ===================== Logged in or out? =====================

function showLoggedOut(message = "") {
  appSection.hidden = true;
  authSection.hidden = false;
  authMsgEl.textContent = message;
  passwordEl.value = "";
}

function showLoggedIn(username) {
  authSection.hidden = true;
  appSection.hidden = false;
  userNameEl.textContent = "Hi, " + username + "!";   // textContent, so a name can't inject HTML
  start();
  loadGames();
}

// When the page opens, ask the server who we are
async function checkWhoIAm() {
  const { data } = await api("/api/me");
  if (data.user) showLoggedIn(data.user.username);
  else showLoggedOut();
}

// "Log in" button (the form's submit)
authForm.addEventListener("submit", async (event) => {
  event.preventDefault();   // stop the browser from reloading the page
  await sendCredentials("/api/login");
});

// "Sign up" button
signupBtn.addEventListener("click", async () => {
  if (!authForm.reportValidity()) return;   // make sure both boxes are filled in
  await sendCredentials("/api/signup");
});

async function sendCredentials(path) {
  authMsgEl.textContent = "";
  const { ok, data } = await api(path, "POST", {
    username: usernameEl.value,
    password: passwordEl.value
  });
  if (ok) showLoggedIn(data.username);
  else authMsgEl.textContent = data.error || "Something went wrong.";
}

logoutBtn.addEventListener("click", async () => {
  await api("/api/logout", "POST");
  showLoggedOut("You're logged out.");
});

// ===================== Saving and loading games =====================

async function loadGames() {
  const { ok, status, data } = await api("/api/games");
  if (status === 401) return showLoggedOut("Please log in again.");
  if (!ok) { noteEl.textContent = "❌ Couldn't load your games."; return; }
  showScoreboard(data.totals);
  showHistory(data.recent);
  noteEl.textContent = "Your results are saved to your account.";
}

async function saveGame(result) {
  const { ok, status } = await api("/api/games", "POST", { result });
  if (status === 401) return showLoggedOut("Please log in again.");
  if (!ok) { noteEl.textContent = "❌ Couldn't save that game."; return; }
  await loadGames();
}

function showScoreboard(totals) {
  document.getElementById("score-p1").textContent = totals.gray;
  document.getElementById("score-p2").textContent = totals.red;
  document.getElementById("score-ties").textContent = totals.tie;
}

function showHistory(games) {
  historyEl.innerHTML = "";
  if (games.length === 0) {
    historyEl.innerHTML = "<li>No games yet.</li>";
    return;
  }
  for (const g of games) {
    const text = g.result === "tie" ? "Tie"
               : g.result === "gray" ? "🏆 Gray Husky won"
               : "🏆 Red Husky won";
    const when = new Date(g.played_at).toLocaleString([], {
      month: "short", day: "numeric", hour: "numeric", minute: "2-digit"
    });
    const li = document.createElement("li");
    li.innerHTML = `${text} <span class="when">· ${when}</span>`;
    historyEl.appendChild(li);
  }
}

// ===================== The game =====================

function label(player) {
  return `<img src="${player.img}" alt=""> ${player.name}`;
}

function start() {
  board = Array(9).fill("");
  turn = P1;
  gameOver = false;
  statusEl.innerHTML = label(turn) + "'s turn";
  boardEl.innerHTML = "";

  for (let i = 0; i < 9; i++) {
    const cell = document.createElement("button");
    cell.className = "cell";
    cell.addEventListener("click", () => play(i, cell));
    boardEl.appendChild(cell);
  }
}

function play(i, cell) {
  if (gameOver || board[i]) return;

  board[i] = turn;
  cell.innerHTML = `<img src="${turn.img}" alt="${turn.name}">`;

  const win = lines.find(([a, b, c]) =>
    board[a] && board[a] === board[b] && board[a] === board[c]
  );

  if (win) {
    win.forEach(j => boardEl.children[j].classList.add("win"));
    statusEl.innerHTML = label(turn) + " wins!";
    gameOver = true;
    saveGame(turn.key);
  } else if (board.every(square => square)) {
    statusEl.textContent = "It's a tie!";
    gameOver = true;
    saveGame("tie");
  } else {
    turn = turn === P1 ? P2 : P1;
    statusEl.innerHTML = label(turn) + "'s turn";
  }
}

restartBtn.addEventListener("click", start);
checkWhoIAm();
