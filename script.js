 // ══════════════════════════════════════════════
// AUDIO ENGINE  (defined first so all code can call it)
// ══════════════════════════════════════════════
let actx = null, masterGain = null, musicOn = false, bgNodes = [];

function getCtx() {
  if (!actx) {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    masterGain = actx.createGain();
    masterGain.gain.value = 0.4;
    masterGain.connect(actx.destination);
  }
  if (actx.state === 'suspended') actx.resume();
  return actx;
}

function beep(freq, type, dur, vol, delay) {
  vol   = vol   === undefined ? 0.18 : vol;
  delay = delay === undefined ? 0    : delay;
  try {
    const ctx = getCtx();
    const osc = ctx.createOscillator();
    const g   = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(vol, ctx.currentTime + delay);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + dur);
    osc.connect(g); g.connect(masterGain);
    osc.start(ctx.currentTime + delay);
    osc.stop(ctx.currentTime + delay + dur + 0.02);
  } catch (e) {}
}

function sfxPlace(isX) {
  if (isX) { beep(520, 'square', 0.07, 0.12); beep(780, 'square', 0.07, 0.10, 0.06); }
  else     { beep(440, 'sine', 0.09, 0.14);  beep(660, 'sine', 0.09, 0.12, 0.07); }
}
function sfxWin() {
  [523, 659, 784, 1047].forEach((f, i) => beep(f, 'square', 0.18, 0.18, i * 0.1));
  [800, 1200, 1600].forEach((f, i)      => beep(f, 'sine', 0.12, 0.08, 0.45 + i * 0.07));
}
function sfxDraw() {
  beep(400, 'sawtooth', 0.1, 0.12); beep(300, 'sawtooth', 0.12, 0.12, 0.12); beep(220, 'sawtooth', 0.14, 0.12, 0.24);
}
function sfxClick() { beep(900, 'square', 0.04, 0.08); }

function startBGMusic() {
  const ctx = getCtx(); stopBGMusic();
  const bpm = 128, step = 60 / bpm / 2;
  const prog = [[220, 277, 330], [175, 220, 262], [131, 165, 196], [196, 247, 294]];
  const arp  = [0, 1, 2, 1];
  let beat = 0;
  function tick() {
    const chord = prog[Math.floor(beat / 8) % prog.length];
    const freq  = chord[arp[beat % arp.length]] * 2;
    const osc = ctx.createOscillator(), env = ctx.createGain();
    osc.type = 'square'; osc.frequency.value = freq;
    env.gain.setValueAtTime(0.06, ctx.currentTime);
    env.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + step * 0.85);
    osc.connect(env); env.connect(masterGain);
    osc.start(ctx.currentTime); osc.stop(ctx.currentTime + step);
    bgNodes.push(osc);
    if (beat % 4 === 0) {
      const bf = prog[Math.floor(beat / 8) % prog.length][0] / 2;
      const bo = ctx.createOscillator(), be = ctx.createGain();
      bo.type = 'triangle'; bo.frequency.value = bf;
      be.gain.setValueAtTime(0.09, ctx.currentTime);
      be.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + step * 1.8);
      bo.connect(be); be.connect(masterGain);
      bo.start(ctx.currentTime); bo.stop(ctx.currentTime + step * 2);
      bgNodes.push(bo);
    }
    beat++;
    bgNodes.push(setTimeout(tick, step * 1000));
  }
  tick();
}
function stopBGMusic() {
  bgNodes.forEach(n => { try { typeof n === 'number' ? clearTimeout(n) : n.stop(); } catch (e) {} });
  bgNodes = [];
}

// ── Volume + Music toggle ──────────────────────
document.getElementById('vol-slider').addEventListener('input', function (e) {
  if (masterGain) masterGain.gain.value = e.target.value / 100;
});
document.getElementById('music-btn').addEventListener('click', function () {
  sfxClick();
  musicOn = !musicOn;
  this.classList.toggle('on', musicOn);
  document.getElementById('music-label').textContent = musicOn ? 'Music On' : 'Music Off';
  musicOn ? startBGMusic() : stopBGMusic();
});

// ══════════════════════════════════════════════
// GAME LOGIC
// ══════════════════════════════════════════════
const WINS = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

let mode = 'multi';
let difficulty = 'easy';
let board = Array(9).fill(null);
let current = 'X';
let gameOver = false;
let cpuBusy = false;
let scores = { X: 0, O: 0, D: 0 };

const cells    = document.querySelectorAll('.cell');
const statusEl = document.getElementById('status');
const sboxX    = document.getElementById('sbox-x');
const sboxO    = document.getElementById('sbox-o');
const nameO    = document.getElementById('name-o');
const overlay  = document.getElementById('overlay');
const diffRow  = document.getElementById('diff-row');

// ── SVG marks ──────────────────────────────────
const xSVG = () => '<svg viewBox="0 0 80 80" class="mark-x"><line x1="18" y1="18" x2="62" y2="62"/><line x1="62" y1="18" x2="18" y2="62"/></svg>';
const oSVG = () => '<svg viewBox="0 0 80 80" class="mark-o"><circle cx="40" cy="40" r="24"/></svg>';

// ── Check winner ───────────────────────────────
function checkWinner(b) {
  for (const [a, c, d] of WINS)
    if (b[a] && b[a] === b[c] && b[a] === b[d]) return { p: b[a], line: [a, c, d] };
  return null;
}
function empty(b) { return b.reduce((a, v, i) => v === null ? [...a, i] : a, []); }

// ── Minimax ────────────────────────────────────
function minimax(b, depth, isMax) {
  const w = checkWinner(b);
  if (w) return w.p === 'O' ? 10 - depth : depth - 10;
  const e = empty(b);
  if (!e.length) return 0;
  let best = isMax ? -Infinity : Infinity;
  for (const i of e) {
    b[i] = isMax ? 'O' : 'X';
    const s = minimax(b, depth + 1, !isMax);
    b[i] = null;
    best = isMax ? Math.max(best, s) : Math.min(best, s);
  }
  return best;
}
function bestAIMove(b) {
  let best = -Infinity, move = -1;
  for (const i of empty(b)) {
    b[i] = 'O';
    const s = minimax(b, 0, false);
    b[i] = null;
    if (s > best) { best = s; move = i; }
  }
  return move;
}

// ── Find win or block ──────────────────────────
function findWinBlock(player) {
  for (const [a, b, c] of WINS) {
    const vals = [board[a], board[b], board[c]];
    const idxs = [a, b, c];
    if (vals.filter(v => v === player).length === 2) {
      const ei = vals.indexOf(null);
      if (ei !== -1) return idxs[ei];
    }
  }
  return -1;
}

// ── CPU pick ───────────────────────────────────
function pickCPU() {
  const e = empty(board);
  const rand = arr => arr[Math.floor(Math.random() * arr.length)];
  if (difficulty === 'easy') return rand(e);
  if (difficulty === 'medium') {
    const w = findWinBlock('O'); if (w !== -1) return w;
    const b2 = findWinBlock('X'); if (b2 !== -1) return b2;
    return rand(e);
  }
  if (difficulty === 'hard') {
    return Math.random() < 0.75 ? bestAIMove(board) : rand(e);
  }
  return bestAIMove(board); // impossible
}

// ── Place mark ─────────────────────────────────
function place(idx) {
  if (board[idx] !== null || gameOver) return;
  board[idx] = current;
  const cell = cells[idx];
  cell.innerHTML = current === 'X' ? xSVG() : oSVG();
  cell.classList.add('taken');
  sfxPlace(current === 'X');

  const w = checkWinner(board);
  if (w) {
    gameOver = true;
    w.line.forEach(i => cells[i].classList.add('winner'));
    scores[w.p]++;
    syncScores();
    sfxWin();
    const lbl = mode === 'cpu' && w.p === 'O' ? '🤖 Computer' : `Player ${w.p}`;
    const sub = mode === 'cpu' && w.p === 'O' ? 'The machine prevails…' : 'Excellent play!';
    const emoji = mode === 'cpu' && w.p === 'O' ? '🤖' : '🏆';
    showOverlay(emoji, `${lbl} Wins!`, sub, 'win-' + w.p.toLowerCase());
    statusEl.textContent = `${lbl} wins!`;
    statusEl.className = 'status win-' + w.p.toLowerCase();
    glow(null); return;
  }
  if (!empty(board).length) {
    gameOver = true; scores.D++;
    document.getElementById('draws').textContent = scores.D;
    sfxDraw();
    showOverlay('🤝', "It's a Draw!", 'Nobody wins this round.', 'draw');
    statusEl.textContent = 'Draw!'; statusEl.className = 'status draw';
    glow(null); return;
  }

  current = current === 'X' ? 'O' : 'X';
  hintAttr();
  updateStatus();
  glow(current);

  if (mode === 'cpu' && current === 'O' && !gameOver) {
    cpuBusy = true;
    lockAll();
    const free = empty(board);
    free.forEach(i => cells[i].classList.add('thinking'));
    setTimeout(() => {
      free.forEach(i => cells[i].classList.remove('thinking'));
      cpuBusy = false;
      unlockAll();
      place(pickCPU());
    }, 450);
  }
}

// ── Click handler ──────────────────────────────
function onCell(e) {
  if (gameOver || cpuBusy) return;
  if (mode === 'cpu' && current === 'O') return;
  const i = +e.currentTarget.dataset.i;
  if (board[i] !== null) return;
  place(i);
}

// ── UI ─────────────────────────────────────────
function updateStatus() {
  const lbl = mode === 'cpu' && current === 'O' ? '🤖 Computer' : `Player ${current}`;
  statusEl.textContent = `${lbl}'s turn`;
  statusEl.className = 'status';
}
function glow(p) {
  sboxX.className = 'score-box' + (p === 'X' ? ' glow-x' : '');
  sboxO.className = 'score-box' + (p === 'O' ? ' glow-o' : '');
}
function syncScores() {
  document.getElementById('score-x').textContent = scores.X;
  document.getElementById('score-o').textContent = scores.O;
  document.getElementById('draws').textContent   = scores.D;
}
function hintAttr() { cells.forEach(c => c.setAttribute('data-h', current)); }
function lockAll()   { cells.forEach(c => c.style.pointerEvents = 'none'); }
function unlockAll() { cells.forEach(c => c.style.pointerEvents = ''); }

function showOverlay(emoji, title, sub, cls) {
  document.getElementById('ov-emoji').textContent = emoji;
  const t = document.getElementById('ov-title');
  t.textContent = title; t.className = 'ov-title ' + cls;
  document.getElementById('ov-sub').textContent = sub;
  overlay.classList.remove('hidden');
}

// ── Restart / Reset ────────────────────────────
function restart() {
  board = Array(9).fill(null);
  current = 'X'; gameOver = false; cpuBusy = false;
  cells.forEach(c => { c.innerHTML = ''; c.classList.remove('taken', 'winner', 'thinking'); c.style.pointerEvents = ''; });
  overlay.classList.add('hidden');
  updateStatus(); glow('X'); hintAttr();
}
function resetAll() { scores = { X: 0, O: 0, D: 0 }; syncScores(); restart(); }

// ── Mode / Difficulty ──────────────────────────
document.getElementById('btn-multi').addEventListener('click', () => {
  sfxClick();
  mode = 'multi';
  document.getElementById('btn-multi').classList.add('active');
  document.getElementById('btn-cpu').classList.remove('active');
  diffRow.classList.add('hidden');
  nameO.textContent = 'Player O';
  resetAll();
});
document.getElementById('btn-cpu').addEventListener('click', () => {
  sfxClick();
  mode = 'cpu';
  document.getElementById('btn-cpu').classList.add('active');
  document.getElementById('btn-multi').classList.remove('active');
  diffRow.classList.remove('hidden');
  nameO.textContent = '🤖 CPU';
  resetAll();
});

document.querySelectorAll('.diff-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    sfxClick();
    difficulty = btn.dataset.d;
    document.querySelectorAll('.diff-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    resetAll();
  });
});

// ── Buttons ────────────────────────────────────
cells.forEach(c => c.addEventListener('click', onCell));
document.getElementById('btn-restart').addEventListener('click', restart);
document.getElementById('btn-reset').addEventListener('click', resetAll);
document.getElementById('ov-again').addEventListener('click', restart);
document.getElementById('ov-menu').addEventListener('click', resetAll);

// ── Init ───────────────────────────────────────
glow('X'); hintAttr();
