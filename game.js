// ===== Card Siege — core prototype =====
// Card placement + unit combat loop, simplified Clash-Royale-style battler.

const CANVAS_W = 480;
const CANVAS_H = 720;
const MATCH_SECONDS = 180;

const CARD_DEFS = {
  knight:    { key: 'knight',    name: '기사',      icon: '⚔️', cost: 3, hp: 620,  dmg: 75,  range: 22,  speed: 62, atkSpeed: 1.1, count: 1, buildingOnly: false, flying: false, radius: 16 },
  archers:   { key: 'archers',   name: '궁수',      icon: '🏹', cost: 3, hp: 125,  dmg: 75,  range: 120, speed: 58, atkSpeed: 1.2, count: 2, buildingOnly: false, flying: false, radius: 12 },
  giant:     { key: 'giant',     name: '거인',      icon: '🛡️', cost: 5, hp: 1900, dmg: 100, range: 24,  speed: 42, atkSpeed: 1.4, count: 1, buildingOnly: true,  flying: false, radius: 20 },
  goblins:   { key: 'goblins',   name: '고블린',    icon: '🗡️', cost: 2, hp: 90,   dmg: 50,  range: 18,  speed: 90, atkSpeed: 1.0, count: 3, buildingOnly: false, flying: false, radius: 11 },
  minipekka: { key: 'minipekka', name: '미니페카',  icon: '🔨', cost: 4, hp: 600,  dmg: 280, range: 22,  speed: 68, atkSpeed: 1.7, count: 1, buildingOnly: false, flying: false, radius: 16 },
  musketeer: { key: 'musketeer', name: '머스킷병',  icon: '🔫', cost: 4, hp: 250,  dmg: 100, range: 140, speed: 56, atkSpeed: 1.1, count: 1, buildingOnly: false, flying: false, radius: 13 },
  dragon:    { key: 'dragon',    name: '아기 용',   icon: '🐉', cost: 4, hp: 700,  dmg: 90,  range: 120, speed: 58, atkSpeed: 1.3, count: 1, buildingOnly: false, flying: true,  radius: 15 },
};
const CARD_KEYS = Object.keys(CARD_DEFS);

// ---- Tower layout ----
function makeTowers() {
  return {
    playerKing:  { owner: 'player', kind: 'king',     x: 240, y: 672, hp: 2400, maxHp: 2400, range: 165, dmg: 90,  atkSpeed: 0.9, cd: 0, alive: true, radius: 30, lane: 'mid' },
    playerLeft:  { owner: 'player', kind: 'princess', x: 96,  y: 588, hp: 1400, maxHp: 1400, range: 140, dmg: 90,  atkSpeed: 0.8, cd: 0, alive: true, radius: 22, lane: 'left' },
    playerRight: { owner: 'player', kind: 'princess', x: 384, y: 588, hp: 1400, maxHp: 1400, range: 140, dmg: 90,  atkSpeed: 0.8, cd: 0, alive: true, radius: 22, lane: 'right' },
    enemyKing:   { owner: 'enemy',  kind: 'king',     x: 240, y: 48,  hp: 2400, maxHp: 2400, range: 165, dmg: 90,  atkSpeed: 0.9, cd: 0, alive: true, radius: 30, lane: 'mid' },
    enemyLeft:   { owner: 'enemy',  kind: 'princess', x: 96,  y: 132, hp: 1400, maxHp: 1400, range: 140, dmg: 90,  atkSpeed: 0.8, cd: 0, alive: true, radius: 22, lane: 'left' },
    enemyRight:  { owner: 'enemy',  kind: 'princess', x: 384, y: 132, hp: 1400, maxHp: 1400, range: 140, dmg: 90,  atkSpeed: 0.8, cd: 0, alive: true, radius: 22, lane: 'right' },
  };
}

let towers = makeTowers();
let units = [];
let unitIdSeq = 1;
let elixir = 5;
let elixirTimer = 0;
let matchTime = MATCH_SECONDS;
let gameOver = false;
let selectedHandIndex = null;
let deckCycle = shuffle([...CARD_KEYS, CARD_KEYS[0], CARD_KEYS[1]]); // 9-card cycle w/ 2 dupes
let hand = deckCycle.slice(0, 4);
let cycleIndex = 4;
let enemyElixir = 5;
let enemyElixirTimer = 0;
let enemyThinkCd = randRange(1.5, 3);
let enemyDeck = shuffle([...CARD_KEYS, CARD_KEYS[2], CARD_KEYS[5]]);
let enemyHand = enemyDeck.slice(0, 4);
let enemyCycleIndex = 4;

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const handEl = document.getElementById('hand');
const elixirFillEl = document.getElementById('elixir-fill');
const elixirCountEl = document.getElementById('elixir-count');
const timerEl = document.getElementById('timer');
const overlayEl = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlaySub = document.getElementById('overlay-sub');
const statusEl = document.getElementById('status');

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function randRange(a, b) { return a + Math.random() * (b - a); }
function dist(ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); }

// ---- Spawning ----
function spawnUnit(owner, key, x, y) {
  const def = CARD_DEFS[key];
  const jitter = def.count > 1 ? 22 : 0;
  for (let i = 0; i < def.count; i++) {
    const offset = def.count > 1 ? (i - (def.count - 1) / 2) * jitter : 0;
    units.push({
      id: unitIdSeq++,
      owner, key,
      name: def.name, icon: def.icon,
      x: x + offset, y,
      hp: def.hp, maxHp: def.hp,
      dmg: def.dmg, range: def.range, speed: def.speed,
      atkSpeed: def.atkSpeed, cd: randRange(0, 0.3),
      buildingOnly: def.buildingOnly, flying: def.flying,
      radius: def.radius,
      targetTowerKey: pickLaneTowerKey(owner, x + offset),
      targetUnitId: null,
      alive: true,
    });
  }
}

function pickLaneTowerKey(owner, x) {
  const oppo = owner === 'player' ? 'enemy' : 'player';
  const leftKey = oppo + 'Left', rightKey = oppo + 'Right', kingKey = oppo + 'King';
  const laneKey = x < 240 ? leftKey : rightKey;
  return towers[laneKey].alive ? laneKey : (towers[kingKey].alive ? kingKey : (towers[oppo+'Left'].alive?leftKey:rightKey));
}

// ---- Placement rules ----
function canPlaceAt(owner, x, y) {
  if (owner === 'player') return y >= 386 && y <= 700;
  return y >= 20 && y <= 334;
}

// ---- Card UI ----
// renderHandStructure rebuilds the DOM nodes (only when the hand's card set changes).
// updateHandState runs every frame and just toggles classes — no DOM rebuild.
function renderHandStructure() {
  handEl.innerHTML = '';
  hand.forEach((key, idx) => {
    const def = CARD_DEFS[key];
    const div = document.createElement('div');
    div.className = 'card';
    div.dataset.idx = idx;
    div.innerHTML = `<div class="cost">${def.cost}</div><div class="icon">${def.icon}</div><div class="name">${def.name}</div>`;
    div.addEventListener('click', () => {
      const d = CARD_DEFS[hand[idx]];
      if (elixir < d.cost) return;
      selectedHandIndex = (selectedHandIndex === idx) ? null : idx;
      updateHandState();
    });
    handEl.appendChild(div);
  });
  updateHandState();
}

function updateHandState() {
  const cards = handEl.children;
  for (let idx = 0; idx < cards.length; idx++) {
    const def = CARD_DEFS[hand[idx]];
    const el = cards[idx];
    el.classList.toggle('disabled', elixir < def.cost);
    el.classList.toggle('selected', selectedHandIndex === idx);
  }
}

canvas.addEventListener('click', (e) => {
  if (gameOver || selectedHandIndex === null) return;
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  const x = (e.clientX - rect.left) * scaleX;
  const y = (e.clientY - rect.top) * scaleY;
  if (!canPlaceAt('player', x, y)) return;

  const key = hand[selectedHandIndex];
  const def = CARD_DEFS[key];
  if (elixir < def.cost) return;

  elixir -= def.cost;
  spawnUnit('player', key, x, y);

  hand[selectedHandIndex] = deckCycle[cycleIndex % deckCycle.length];
  cycleIndex++;
  selectedHandIndex = null;
  renderHandStructure();
});

document.getElementById('restart-btn').addEventListener('click', () => resetGame());

function resetGame() {
  towers = makeTowers();
  units = [];
  elixir = 5; elixirTimer = 0;
  enemyElixir = 5; enemyElixirTimer = 0;
  matchTime = MATCH_SECONDS;
  gameOver = false;
  selectedHandIndex = null;
  deckCycle = shuffle([...CARD_KEYS, CARD_KEYS[0], CARD_KEYS[1]]);
  hand = deckCycle.slice(0, 4);
  cycleIndex = 4;
  enemyDeck = shuffle([...CARD_KEYS, CARD_KEYS[2], CARD_KEYS[5]]);
  enemyHand = enemyDeck.slice(0, 4);
  enemyCycleIndex = 4;
  enemyThinkCd = randRange(1.5, 3);
  overlayEl.classList.add('hidden');
  statusEl.classList.add('hidden');
  renderHandStructure();
}

// ---- Enemy AI ----
function enemyAI(dt) {
  enemyThinkCd -= dt;
  if (enemyThinkCd > 0) return;
  enemyThinkCd = randRange(1.6, 3.2);

  const affordable = enemyHand
    .map((k, i) => ({ k, i, def: CARD_DEFS[k] }))
    .filter(c => c.def.cost <= enemyElixir);
  if (affordable.length === 0) return;

  const choice = affordable[Math.floor(Math.random() * affordable.length)];
  const laneX = [96, 240, 384][Math.floor(Math.random() * 3)];
  const y = randRange(160, 300);

  enemyElixir -= choice.def.cost;
  spawnUnit('enemy', choice.k, laneX, y);
  enemyHand[choice.i] = enemyDeck[enemyCycleIndex % enemyDeck.length];
  enemyCycleIndex++;
}

// ---- Combat / movement ----
function findNearestEnemyUnit(u) {
  let best = null, bestD = Infinity;
  for (const o of units) {
    if (!o.alive || o.owner === u.owner) continue;
    if (u.buildingOnly) continue;
    const d = dist(u.x, u.y, o.x, o.y);
    if (d < bestD) { bestD = d; best = o; }
  }
  return { unit: best, d: bestD };
}

function towerEdgeDist(u, t) {
  return Math.max(0, dist(u.x, u.y, t.x, t.y) - t.radius);
}

function updateUnits(dt) {
  const AGGRO_RANGE = 130;

  for (const u of units) {
    if (!u.alive) continue;
    u.cd = Math.max(0, u.cd - dt);

    // Retarget: prefer nearby enemy unit unless buildingOnly
    let targetUnit = null;
    if (!u.buildingOnly) {
      const { unit, d } = findNearestEnemyUnit(u);
      if (unit && d <= AGGRO_RANGE) targetUnit = unit;
    }

    if (targetUnit) {
      const d = dist(u.x, u.y, targetUnit.x, targetUnit.y) - u.radius - targetUnit.radius;
      if (d <= u.range) {
        if (u.cd <= 0) {
          targetUnit.hp -= u.dmg;
          u.cd = u.atkSpeed;
          if (targetUnit.hp <= 0) targetUnit.alive = false;
        }
      } else {
        moveToward(u, targetUnit.x, targetUnit.y, dt);
      }
      continue;
    }

    // Otherwise advance on assigned tower
    if (!u.targetTowerKey || !towers[u.targetTowerKey] || !towers[u.targetTowerKey].alive) {
      u.targetTowerKey = pickLaneTowerKey(u.owner, u.x);
    }
    const t = towers[u.targetTowerKey];
    if (!t) continue;
    const d = towerEdgeDist(u, t);
    if (d <= u.range) {
      if (u.cd <= 0) {
        t.hp -= u.dmg;
        u.cd = u.atkSpeed;
        if (t.hp <= 0) { t.hp = 0; t.alive = false; }
      }
    } else {
      moveToward(u, t.x, t.y, dt);
    }
  }

  units = units.filter(u => u.alive);
}

function moveToward(u, tx, ty, dt) {
  const dx = tx - u.x, dy = ty - u.y;
  const d = Math.hypot(dx, dy) || 1;
  u.x += (dx / d) * u.speed * dt;
  u.y += (dy / d) * u.speed * dt;
}

function updateTowers(dt) {
  for (const key in towers) {
    const t = towers[key];
    if (!t.alive) continue;
    t.cd = Math.max(0, t.cd - dt);
    let best = null, bestD = Infinity;
    for (const u of units) {
      if (!u.alive || u.owner === t.owner) continue;
      const d = dist(t.x, t.y, u.x, u.y) - u.radius;
      if (d <= t.range && d < bestD) { bestD = d; best = u; }
    }
    if (best && t.cd <= 0) {
      best.hp -= t.dmg;
      t.cd = t.atkSpeed;
      if (best.hp <= 0) best.alive = false;
    }
  }
}

function checkGameOver() {
  if (!towers.playerKing.alive) endGame(false);
  else if (!towers.enemyKing.alive) endGame(true);
}

function endGame(playerWon) {
  gameOver = true;
  overlayEl.classList.remove('hidden');
  overlayTitle.textContent = playerWon ? '승리!' : '패배...';
  overlaySub.textContent = playerWon ? '적의 킹 타워를 파괴했습니다.' : '내 킹 타워가 파괴되었습니다.';
}

function timeUp() {
  gameOver = true;
  overlayEl.classList.remove('hidden');
  const playerTowersLeft = ['playerKing','playerLeft','playerRight'].filter(k => towers[k].alive).length;
  const enemyTowersLeft = ['enemyKing','enemyLeft','enemyRight'].filter(k => towers[k].alive).length;
  if (playerTowersLeft === enemyTowersLeft) {
    overlayTitle.textContent = '무승부';
    overlaySub.textContent = '시간 종료 — 남은 타워 수가 같습니다.';
  } else {
    const won = enemyTowersLeft < playerTowersLeft;
    overlayTitle.textContent = won ? '승리!' : '패배...';
    overlaySub.textContent = `시간 종료 — 남은 타워 ${won ? '더 많음' : '더 적음'}.`;
  }
}

// ---- Render ----
function drawBoard() {
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

  // Field
  const grad = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
  grad.addColorStop(0, '#215a34');
  grad.addColorStop(0.5, '#1c4d2e');
  grad.addColorStop(1, '#1a4429');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // Lane guides
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 1;
  [96, 384].forEach(x => {
    ctx.beginPath(); ctx.moveTo(x, 20); ctx.lineTo(x, 700); ctx.stroke();
  });

  // River
  ctx.fillStyle = '#2f6fa8';
  ctx.fillRect(0, 348, CANVAS_W, 24);
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  for (let i = 0; i < CANVAS_W; i += 26) ctx.fillRect(i, 358, 14, 3);

  // Bridges
  ctx.fillStyle = '#8a6a44';
  [96, 384].forEach(x => ctx.fillRect(x - 26, 344, 52, 32));

  // Deploy zone hint when a card is selected
  if (selectedHandIndex !== null && !gameOver) {
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.fillRect(0, 386, CANVAS_W, 700 - 386);
  }

  drawTowers();
  drawUnits();
}

function drawTowers() {
  for (const key in towers) {
    const t = towers[key];
    const color = t.owner === 'player' ? '#4a90c4' : '#c14b3a';
    const glow = t.owner === 'player' ? '#7cc4f0' : '#ef8066';
    ctx.save();
    if (!t.alive) ctx.globalAlpha = 0.25;

    ctx.fillStyle = '#33364a';
    ctx.strokeStyle = t.alive ? glow : '#666';
    ctx.lineWidth = 3;
    roundRect(ctx, t.x - t.radius, t.y - t.radius, t.radius * 2, t.radius * 2, 8);
    ctx.fill(); ctx.stroke();

    ctx.fillStyle = color;
    ctx.font = `${t.kind === 'king' ? 22 : 16}px serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(t.kind === 'king' ? '👑' : '🏯', t.x, t.y);

    if (t.alive) drawHealthBar(t.x, t.y - t.radius - 10, t.radius * 2, 5, t.hp / t.maxHp, glow);
    ctx.restore();
  }
}

function drawUnits() {
  for (const u of units) {
    const color = u.owner === 'player' ? '#4a90c4' : '#c14b3a';
    ctx.save();
    ctx.fillStyle = 'rgba(20,20,30,0.55)';
    ctx.beginPath();
    ctx.arc(u.x, u.y, u.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.font = `${u.radius * 1.4}px serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(u.icon, u.x, u.y + 1);

    drawHealthBar(u.x, u.y - u.radius - 8, u.radius * 2.2, 4, u.hp / u.maxHp, color);
    ctx.restore();
  }
}

function drawHealthBar(cx, topY, w, h, pct, color) {
  pct = Math.max(0, Math.min(1, pct));
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(cx - w / 2, topY, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(cx - w / 2, topY, w * pct, h);
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

// ---- Main loop ----
let lastTs = performance.now();
function loop(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;

  if (!gameOver) {
    matchTime -= dt;
    const doubleElixir = matchTime <= 60;
    const regenRate = doubleElixir ? 1.4 : 2.8;

    elixirTimer += dt;
    if (elixirTimer >= regenRate) { elixirTimer -= regenRate; elixir = Math.min(10, elixir + 1); }
    enemyElixirTimer += dt;
    if (enemyElixirTimer >= regenRate) { enemyElixirTimer -= regenRate; enemyElixir = Math.min(10, enemyElixir + 1); }

    enemyAI(dt);
    updateUnits(dt);
    updateTowers(dt);
    checkGameOver();

    if (matchTime <= 0 && !gameOver) timeUp();

    statusEl.classList.toggle('hidden', !doubleElixir);
    statusEl.textContent = doubleElixir ? '더블 엘릭서!' : '';

    elixirFillEl.style.width = (elixir / 10 * 100) + '%';
    elixirCountEl.textContent = elixir;
    const mm = Math.max(0, Math.floor(matchTime / 60));
    const ss = Math.max(0, Math.floor(matchTime % 60)).toString().padStart(2, '0');
    timerEl.textContent = `${mm}:${ss}`;

    updateHandState();
  }

  drawBoard();
  requestAnimationFrame(loop);
}

renderHandStructure();
requestAnimationFrame(loop);
