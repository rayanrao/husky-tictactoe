// The two players: a name and a picture each
const P1 = { name: "Gray Husky", img: "husky-sitting.png" };
const P2 = { name: "Red Husky",  img: "husky-red.png" };

// Every way to get 3 in a row (squares are numbered 0–8)
const lines = [
  [0,1,2], [3,4,5], [6,7,8],   // rows
  [0,3,6], [1,4,7], [2,5,8],   // columns
  [0,4,8], [2,4,6]             // diagonals
];

const boardEl = document.getElementById("board");
const statusEl = document.getElementById("status");
const restartBtn = document.getElementById("restart");

let board, turn, gameOver;

// Small picture + name, used in the status line
function label(player) {
  return `<img src="${player.img}" alt=""> ${player.name}`;
}

function start() {
  board = Array(9).fill("");   // 9 empty squares
  turn = P1;
  gameOver = false;
  statusEl.innerHTML = label(turn) + "'s turn";
  boardEl.innerHTML = "";

  // Build the 9 squares
  for (let i = 0; i < 9; i++) {
    const cell = document.createElement("button");
    cell.className = "cell";
    cell.addEventListener("click", () => play(i, cell));
    boardEl.appendChild(cell);
  }
}

function play(i, cell) {
  if (gameOver || board[i]) return;   // ignore if game over or square taken

  board[i] = turn;
  cell.innerHTML = `<img src="${turn.img}" alt="${turn.name}">`;

  // Did this move win?
  const win = lines.find(([a, b, c]) =>
    board[a] && board[a] === board[b] && board[a] === board[c]
  );

  if (win) {
    win.forEach(j => boardEl.children[j].classList.add("win"));
    statusEl.innerHTML = label(turn) + " wins!";
    gameOver = true;
  } else if (board.every(square => square)) {
    statusEl.textContent = "It's a tie!";
    gameOver = true;
  } else {
    turn = turn === P1 ? P2 : P1;   // switch players
    statusEl.innerHTML = label(turn) + "'s turn";
  }
}

restartBtn.addEventListener("click", start);
start();
