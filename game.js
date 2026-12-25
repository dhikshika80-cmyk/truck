const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const scoreEl = document.getElementById("scoreValue");
const speedEl = document.getElementById("speedValue");
const livesEl = document.getElementById("livesValue");
const bestEl = document.getElementById("bestValue");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlayTitle");
const overlaySubtitle = document.getElementById("overlaySubtitle");
const startBtn = document.getElementById("startBtn");

const ROAD_LEFT = 140;
const ROAD_RIGHT = 660;
const ROAD_WIDTH = ROAD_RIGHT - ROAD_LEFT;
const LANE_COUNT = 4;
const LANE_WIDTH = ROAD_WIDTH / LANE_COUNT;

const keys = new Set();

const state = {
  running: false,
  score: 0,
  best: Number(localStorage.getItem("fireTruckRunBest") || 0),
  lives: 3,
  baseSpeed: 260,
  speedMultiplier: 1,
  roadOffset: 0,
  sirenTimer: 0,
  invulnTimer: 0,
  spawnTimer: 0,
  dropTimer: 0,
  lastTime: 0,
};

const player = {
  x: canvas.width / 2 - 28,
  y: canvas.height - 135,
  width: 56,
  height: 102,
  vx: 0,
  maxVx: 360,
};

let obstacles = [];
let pickups = [];
let props = [];

function initScenery() {
  props = [];
  const colors = ["#ff8a65", "#ffd54f", "#81c784", "#64b5f6", "#ba68c8"];
  for (let i = 0; i < 8; i++) {
    const y = i * 95;
    props.push({
      side: "left",
      x: 20,
      y,
      w: 88,
      h: 68,
      color: colors[i % colors.length],
      kind: i % 3 === 0 ? "tree" : "building",
    });
    props.push({
      side: "right",
      x: ROAD_RIGHT + 32,
      y: y + 40,
      w: 88,
      h: 68,
      color: colors[(i + 2) % colors.length],
      kind: i % 3 === 1 ? "tree" : "building",
    });
  }
}

function resetGame() {
  state.score = 0;
  state.lives = 3;
  state.baseSpeed = 260;
  state.speedMultiplier = 1;
  state.invulnTimer = 0;
  state.spawnTimer = 0.6;
  state.dropTimer = 1.2;
  player.x = canvas.width / 2 - player.width / 2;
  player.vx = 0;
  obstacles = [];
  pickups = [];
  initScenery();
  updateHud();
}

function updateHud() {
  scoreEl.textContent = Math.floor(state.score);
  const mph = Math.round((state.baseSpeed * state.speedMultiplier) / 4.2);
  speedEl.textContent = `${mph} mph`;
  livesEl.textContent = "❤️".repeat(Math.max(0, state.lives)) || "💔";
  bestEl.textContent = Math.floor(state.best);
}

function spawnObstacle() {
  const lane = Math.floor(Math.random() * LANE_COUNT);
  const types = [
    { kind: "car", w: 48, h: 82, color: "#ffd600", speed: 120 },
    { kind: "car", w: 48, h: 82, color: "#42a5f5", speed: 140 },
    { kind: "bus", w: 54, h: 112, color: "#ff7043", speed: 95 },
    { kind: "cone", w: 34, h: 34, color: "#ff6d00", speed: 0 },
  ];
  const pick = types[Math.floor(Math.random() * types.length)];
  const x = ROAD_LEFT + lane * LANE_WIDTH + (LANE_WIDTH - pick.w) / 2;

  obstacles.push({
    x,
    y: -pick.h - 20,
    width: pick.w,
    height: pick.h,
    color: pick.color,
    kind: pick.kind,
    ownSpeed: pick.speed,
  });
}

function spawnPickup() {
  const lane = Math.floor(Math.random() * LANE_COUNT);
  const size = 30;
  const x = ROAD_LEFT + lane * LANE_WIDTH + (LANE_WIDTH - size) / 2;
  pickups.push({
    x,
    y: -40,
    width: size,
    height: size,
  });
}

function rectsOverlap(a, b) {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

function update(dt) {
  const boost = keys.has("ArrowUp") || keys.has("KeyW");
  const brake = keys.has("ArrowDown") || keys.has("KeyS");

  if (boost) {
    state.speedMultiplier = 1.45;
  } else if (brake) {
    state.speedMultiplier = 0.65;
  } else {
    state.speedMultiplier = 1;
  }

  state.baseSpeed = Math.min(480, state.baseSpeed + dt * 5);
  const scrollSpeed = state.baseSpeed * state.speedMultiplier;

  state.roadOffset = (state.roadOffset + scrollSpeed * dt) % 80;
  state.sirenTimer += dt;
  if (state.invulnTimer > 0) state.invulnTimer -= dt;

  // Player horizontal movement
  let moveDir = 0;
  if (keys.has("ArrowLeft") || keys.has("KeyA")) moveDir -= 1;
  if (keys.has("ArrowRight") || keys.has("KeyD")) moveDir += 1;

  player.vx = moveDir * player.maxVx;
  player.x += player.vx * dt;
  player.x = Math.max(ROAD_LEFT + 8, Math.min(ROAD_RIGHT - player.width - 8, player.x));

  // Scenery scroll
  for (const prop of props) {
    prop.y += scrollSpeed * dt;
    if (prop.y > canvas.height + 20) {
      prop.y = -90;
    }
  }

  // Spawn traffic & pickups
  state.spawnTimer -= dt;
  if (state.spawnTimer <= 0) {
    spawnObstacle();
    state.spawnTimer = Math.max(0.55, 1.35 - (state.baseSpeed - 260) / 350);
  }

  state.dropTimer -= dt;
  if (state.dropTimer <= 0) {
    spawnPickup();
    state.dropTimer = 1.6 + Math.random() * 1.4;
  }

  // Update obstacles
  for (let i = obstacles.length - 1; i >= 0; i--) {
    const obs = obstacles[i];
    obs.y += (scrollSpeed - obs.ownSpeed) * dt;

    if (state.invulnTimer <= 0 && rectsOverlap(player, obs)) {
      state.lives -= 1;
      state.invulnTimer = 1.2;
      obstacles.splice(i, 1);
      if (state.lives <= 0) {
        endGame();
        return;
      }
      continue;
    }

    if (obs.y > canvas.height + 40) {
      obstacles.splice(i, 1);
    }
  }

  // Update pickups
  for (let i = pickups.length - 1; i >= 0; i--) {
    const drop = pickups[i];
    drop.y += scrollSpeed * dt;

    if (rectsOverlap(player, drop)) {
      state.score += 50;
      pickups.splice(i, 1);
      continue;
    }

    if (drop.y > canvas.height + 40) {
      pickups.splice(i, 1);
    }
  }

  state.score += dt * 15 * state.speedMultiplier;
  if (state.score > state.best) {
    state.best = state.score;
  }

  updateHud();
}

function drawRoundedRect(x, y, w, h, r, fill, stroke = "#1e2430", lineWidth = 3) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = stroke;
  ctx.stroke();
}

function drawScenery() {
  // Grass shoulders
  ctx.fillStyle = "#66bb6a";
  ctx.fillRect(0, 0, ROAD_LEFT, canvas.height);
  ctx.fillRect(ROAD_RIGHT, 0, canvas.width - ROAD_RIGHT, canvas.height);

  // Sidewalks
  ctx.fillStyle = "#cfd8dc";
  ctx.fillRect(ROAD_LEFT - 18, 0, 18, canvas.height);
  ctx.fillRect(ROAD_RIGHT, 0, 18, canvas.height);

  ctx.strokeStyle = "#1e2430";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(ROAD_LEFT, 0);
  ctx.lineTo(ROAD_LEFT, canvas.height);
  ctx.moveTo(ROAD_RIGHT, 0);
  ctx.lineTo(ROAD_RIGHT, canvas.height);
  ctx.stroke();

  // Cartoon buildings & trees
  for (const prop of props) {
    if (prop.kind === "tree") {
      ctx.fillStyle = "#2e7d32";
      ctx.beginPath();
      ctx.arc(prop.x + prop.w / 2, prop.y + prop.h / 2, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#1e2430";
      ctx.stroke();
    } else {
      drawRoundedRect(prop.x, prop.y, prop.w, prop.h, 8, prop.color);
      // Windows
      ctx.fillStyle = "#fff9c4";
      ctx.fillRect(prop.x + 12, prop.y + 12, 18, 16);
      ctx.fillRect(prop.x + 52, prop.y + 12, 18, 16);
      ctx.fillRect(prop.x + 12, prop.y + 38, 18, 16);
      ctx.fillRect(prop.x + 52, prop.y + 38, 18, 16);
    }
  }
}

function drawRoad() {
  ctx.fillStyle = "#374151";
  ctx.fillRect(ROAD_LEFT, 0, ROAD_WIDTH, canvas.height);

  // Dashed lane lines
  ctx.strokeStyle = "#f9fafb";
  ctx.lineWidth = 4;
  ctx.setLineDash([40, 40]);
  ctx.lineDashOffset = -state.roadOffset;

  for (let i = 1; i < LANE_COUNT; i++) {
    const x = ROAD_LEFT + i * LANE_WIDTH;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvas.height);
    ctx.stroke();
  }
  ctx.setLineDash([]);
}

function drawFireTruck() {
  if (state.invulnTimer > 0 && Math.floor(state.invulnTimer * 12) % 2 === 0) {
    return;
  }

  const { x, y, width, height } = player;

  // Wheels
  ctx.fillStyle = "#1e2430";
  ctx.fillRect(x - 5, y + 14, 7, 20);
  ctx.fillRect(x + width - 2, y + 14, 7, 20);
  ctx.fillRect(x - 5, y + height - 34, 7, 20);
  ctx.fillRect(x + width - 2, y + height - 34, 7, 20);

  // Truck body
  drawRoundedRect(x, y, width, height, 10, "#ff3b30");

  // Windshield
  drawRoundedRect(x + 8, y + 12, width - 16, 20, 5, "#b3e5fc", "#1e2430", 2);

  // Ladder
  drawRoundedRect(x + 14, y + 40, width - 28, 48, 4, "#e0e0e0", "#1e2430", 2);
  ctx.strokeStyle = "#1e2430";
  ctx.lineWidth = 2;
  for (let r = y + 48; r < y + 84; r += 10) {
    ctx.beginPath();
    ctx.moveTo(x + 14, r);
    ctx.lineTo(x + width - 14, r);
    ctx.stroke();
  }

  // Flashing siren bar
  const flash = Math.floor(state.sirenTimer * 8) % 2 === 0;
  drawRoundedRect(x + 12, y + 32, 14, 7, 3, flash ? "#ff1744" : "#2979ff", "#1e2430", 2);
  drawRoundedRect(x + width - 26, y + 32, 14, 7, 3, flash ? "#2979ff" : "#ff1744", "#1e2430", 2);
}

function drawObstacles() {
  for (const obs of obstacles) {
    if (obs.kind === "cone") {
      ctx.beginPath();
      ctx.moveTo(obs.x + obs.width / 2, obs.y);
      ctx.lineTo(obs.x + obs.width, obs.y + obs.height);
      ctx.lineTo(obs.x, obs.y + obs.height);
      ctx.closePath();
      ctx.fillStyle = obs.color;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#1e2430";
      ctx.stroke();
    } else {
      drawRoundedRect(obs.x, obs.y, obs.width, obs.height, 8, obs.color);
      drawRoundedRect(obs.x + 7, obs.y + 12, obs.width - 14, 16, 4, "#e1f5fe", "#1e2430", 2);
    }
  }
}

function drawPickups() {
  for (const drop of pickups) {
    const cx = drop.x + drop.width / 2;
    const cy = drop.y + drop.height / 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 13, 0, Math.PI * 2);
    ctx.fillStyle = "#29b6f6";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#1e2430";
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(cx - 4, cy - 4, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawScenery();
  drawRoad();
  drawPickups();
  drawObstacles();
  drawFireTruck();
}

function loop(timestamp) {
  if (!state.running) return;
  const dt = Math.min(0.05, (timestamp - state.lastTime) / 1000);
  state.lastTime = timestamp;

  update(dt);
  render();

  if (state.running) {
    requestAnimationFrame(loop);
  }
}

function startGame() {
  resetGame();
  state.running = true;
  state.lastTime = performance.now();
  overlay.classList.add("hidden");
  requestAnimationFrame(loop);
}

function endGame() {
  state.running = false;
  localStorage.setItem("fireTruckRunBest", String(Math.floor(state.best)));
  overlayTitle.textContent = "GAME OVER!";
  overlaySubtitle.textContent = `You scored ${Math.floor(state.score)} points. Ready for another run?`;
  startBtn.textContent = "PLAY AGAIN";
  overlay.classList.remove("hidden");
}

window.addEventListener("keydown", (e) => {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
    e.preventDefault();
  }
  keys.add(e.code);
});

window.addEventListener("keyup", (e) => {
  keys.delete(e.code);
});

startBtn.addEventListener("click", startGame);

// Initial render
initScenery();
updateHud();
render();
