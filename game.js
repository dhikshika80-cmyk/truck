(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  // HUD elements
  const hudScore = document.getElementById("hud-score");
  const hudSpeed = document.getElementById("hud-speed");
  const hudBoost = document.getElementById("hud-boost");
  const hudLives = document.getElementById("hud-lives");
  const hudBest = document.getElementById("hud-best");

  const pauseBtn = document.getElementById("pause-btn");
  const restartBtn = document.getElementById("restart-btn");
  const muteBtn = document.getElementById("mute-btn");

  const W = canvas.width;
  const H = canvas.height;

  // Road geometry
  const ROAD_LEFT = 210;
  const ROAD_RIGHT = W - 210;
  const ROAD_WIDTH = ROAD_RIGHT - ROAD_LEFT;
  const LANE_COUNT = 4;
  const LANE_WIDTH = ROAD_WIDTH / LANE_COUNT;

  const BEST_KEY = "fire_truck_run_best_v1";

  // Game state
  const STATE = {
    START: "START",
    PLAYING: "PLAYING",
    PAUSED: "PAUSED",
    GAME_OVER: "GAME_OVER",
  };

  let gameState = STATE.START;
  let score = 0;
  let bestScore = Number(localStorage.getItem(BEST_KEY) || 0);
  let distance = 0;
  let lives = 3;
  let boost = 100;
  let boosting = false;
  let scrollOffset = 0;
  let sirenTimer = 0;
  let invulnTimer = 0;
  let shakeTimer = 0;
  let spawnTimer = 0;
  let pickupTimer = 0;
  let muted = false;

  // Input
  const keys = {};

  // Player Fire Truck
  const player = {
    x: W / 2 - 26,
    y: H - 140,
    w: 52,
    h: 96,
    vx: 0,
    speed: 260,
    minSpeed: 150,
    maxSpeed: 460,
    boostSpeed: 640,
  };

  // Entities
  let traffic = [];
  let pickups = [];
  let particles = [];
  let buildings = [];
  let streetProps = [];

  // Web Audio API (simple synthesized cartoon sounds)
  let audioCtx = null;
  function ensureAudio() {
    if (!audioCtx && !muted) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) audioCtx = new AudioContext();
    }
  }

  function playTone(freq, duration, type = "sine", volume = 0.08) {
    if (muted) return;
    ensureAudio();
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(volume, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  }

  function playPickupSound() {
    playTone(587, 0.09, "triangle", 0.1);
    setTimeout(() => playTone(880, 0.12, "triangle", 0.1), 60);
  }

  function playCrashSound() {
    playTone(130, 0.25, "sawtooth", 0.14);
    setTimeout(() => playTone(90, 0.28, "square", 0.12), 70);
  }

  // Initialize city scenery
  function initScenery() {
    buildings = [];
    streetProps = [];
    const palette = ["#f97316", "#eab308", "#38bdf8", "#a855f7", "#ec4899", "#22c55e"];

    for (let y = -120; y < H + 160; y += 130) {
      // Left side building
      buildings.push({
        side: "left",
        x: 16,
        y,
        w: ROAD_LEFT - 56,
        h: 108,
        color: palette[Math.floor(Math.random() * palette.length)],
        windows: 3,
      });
      // Right side building
      buildings.push({
        side: "right",
        x: ROAD_RIGHT + 40,
        y: y + 40,
        w: W - (ROAD_RIGHT + 56),
        h: 108,
        color: palette[Math.floor(Math.random() * palette.length)],
        windows: 3,
      });
    }

    for (let y = 0; y < H + 120; y += 140) {
      streetProps.push({ side: "left", y, kind: Math.random() > 0.4 ? "tree" : "hydrant" });
      streetProps.push({ side: "right", y: y + 70, kind: Math.random() > 0.4 ? "tree" : "hydrant" });
    }
  }

  function resetGame() {
    score = 0;
    distance = 0;
    lives = 3;
    boost = 100;
    boosting = false;
    invulnTimer = 0;
    shakeTimer = 0;
    spawnTimer = 0.6;
    pickupTimer = 1.4;
    player.x = W / 2 - player.w / 2;
    player.y = H - 140;
    player.vx = 0;
    player.speed = 260;
    traffic = [];
    pickups = [];
    particles = [];
    initScenery();
    updateHUD();
  }

  function updateHUD() {
    hudScore.textContent = Math.floor(score).toLocaleString();
    const mph = Math.round((player.speed / 460) * 85);
    hudSpeed.textContent = `${mph} mph`;
    hudBoost.style.width = `${Math.max(0, Math.min(100, boost))}%`;
    hudLives.textContent = lives > 0 ? "❤️".repeat(lives) : "💔";
    hudBest.textContent = Math.floor(bestScore).toLocaleString();
  }

  function spawnTraffic() {
    const lane = Math.floor(Math.random() * LANE_COUNT);
    const laneCenter = ROAD_LEFT + lane * LANE_WIDTH + LANE_WIDTH / 2;
    const types = [
      { w: 46, h: 82, color: "#facc15", label: "taxi", speed: 150 },
      { w: 46, h: 80, color: "#3b82f6", label: "sedan", speed: 185 },
      { w: 50, h: 92, color: "#10b981", label: "van", speed: 140 },
      { w: 36, h: 36, color: "#fb923c", label: "cone", speed: 0 },
    ];
    const t = types[Math.floor(Math.random() * types.length)];
    const x = laneCenter - t.w / 2;
    const y = -t.h - 20;

    // Avoid overlapping existing traffic
    for (const other of traffic) {
      if (Math.abs(other.x - x) < 52 && Math.abs(other.y - y) < 130) {
        return;
      }
    }

    traffic.push({
      x,
      y,
      w: t.w,
      h: t.h,
      color: t.color,
      label: t.label,
      speed: t.speed,
    });
  }

  function spawnPickup() {
    const lane = Math.floor(Math.random() * LANE_COUNT);
    const laneCenter = ROAD_LEFT + lane * LANE_WIDTH + LANE_WIDTH / 2;
    const kind = Math.random() > 0.45 ? "water" : "star";
    pickups.push({
      x: laneCenter,
      y: -30,
      r: 16,
      kind,
      bob: Math.random() * Math.PI * 2,
    });
  }

  function addParticles(x, y, color, count = 10) {
    for (let i = 0; i < count; i++) {
      particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 180,
        vy: (Math.random() - 0.5) * 180,
        r: 3 + Math.random() * 5,
        life: 0.35 + Math.random() * 0.3,
        maxLife: 0.65,
        color,
      });
    }
  }

  function update(dt) {
    sirenTimer += dt;

    if (gameState !== STATE.PLAYING) return;

    // Speed control
    const accel = keys["ArrowUp"] || keys["KeyW"];
    const brake = keys["ArrowDown"] || keys["KeyS"];
    const wantsBoost = keys["Space"] && boost > 5;

    boosting = wantsBoost;
    if (boosting) {
      boost = Math.max(0, boost - 34 * dt);
      player.speed += (player.boostSpeed - player.speed) * Math.min(1, dt * 6);
      if (Math.random() < 0.45) {
        addParticles(player.x + player.w / 2, player.y + player.h, "#38bdf8", 2);
      }
    } else {
      boost = Math.min(100, boost + 8 * dt);
      let targetSpeed = 270;
      if (accel) targetSpeed = player.maxSpeed;
      else if (brake) targetSpeed = player.minSpeed;
      player.speed += (targetSpeed - player.speed) * Math.min(1, dt * 4);
    }

    // Steering
    const left = keys["ArrowLeft"] || keys["KeyA"];
    const right = keys["ArrowRight"] || keys["KeyD"];
    const steerSpeed = 320;
    if (left && !right) player.vx = -steerSpeed;
    else if (right && !left) player.vx = steerSpeed;
    else player.vx *= Math.pow(0.001, dt);

    player.x += player.vx * dt;
    player.x = Math.max(ROAD_LEFT + 8, Math.min(ROAD_RIGHT - player.w - 8, player.x));

    // Scroll road & scenery
    scrollOffset = (scrollOffset + player.speed * dt) % 80;
    distance += player.speed * dt * 0.05;
    score += (player.speed * dt) * 0.08 * (boosting ? 1.8 : 1);

    for (const b of buildings) {
      b.y += player.speed * dt * 0.75;
      if (b.y > H + 40) b.y = -140;
    }
    for (const p of streetProps) {
      p.y += player.speed * dt * 0.9;
      if (p.y > H + 40) p.y = -60;
    }

    // Spawn traffic & pickups
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnTraffic();
      spawnTimer = Math.max(0.45, 1.15 - distance * 0.0008);
    }

    pickupTimer -= dt;
    if (pickupTimer <= 0) {
      spawnPickup();
      pickupTimer = 1.6 + Math.random() * 1.4;
    }

    if (invulnTimer > 0) invulnTimer -= dt;
    if (shakeTimer > 0) shakeTimer -= dt;

    // Update traffic
    for (let i = traffic.length - 1; i >= 0; i--) {
      const t = traffic[i];
      const relSpeed = player.speed - t.speed;
      t.y += relSpeed * dt;

      if (t.y > H + 120) {
        traffic.splice(i, 1);
        continue;
      }

      // Collision check
      if (
        invulnTimer <= 0 &&
        player.x + 6 < t.x + t.w &&
        player.x + player.w - 6 > t.x &&
        player.y + 6 < t.y + t.h &&
        player.y + player.h - 6 > t.y
      ) {
        if (boosting) {
          // Siren boost knocks traffic aside!
          addParticles(t.x + t.w / 2, t.y + t.h / 2, "#fde047", 14);
          score += 100;
          traffic.splice(i, 1);
          playPickupSound();
        } else {
          lives -= 1;
          invulnTimer = 1.6;
          shakeTimer = 0.35;
          player.speed = player.minSpeed;
          addParticles(player.x + player.w / 2, player.y + 20, "#ef4444", 18);
          playCrashSound();
          traffic.splice(i, 1);

          if (lives <= 0) {
            gameState = STATE.GAME_OVER;
            if (score > bestScore) {
              bestScore = Math.floor(score);
              localStorage.setItem(BEST_KEY, String(bestScore));
            }
          }
        }
      }
    }

    // Update pickups
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      p.y += player.speed * dt;
      p.bob += dt * 5;

      if (p.y > H + 40) {
        pickups.splice(i, 1);
        continue;
      }

      const px = player.x + player.w / 2;
      const py = player.y + player.h / 2;
      const dist = Math.hypot(px - p.x, py - p.y);
      if (dist < p.r + 28) {
        if (p.kind === "water") {
          boost = Math.min(100, boost + 30);
          score += 75;
          addParticles(p.x, p.y, "#38bdf8", 12);
        } else {
          score += 150;
          addParticles(p.x, p.y, "#fde047", 12);
        }
        playPickupSound();
        pickups.splice(i, 1);
      }
    }

    // Update particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
      if (pt.life <= 0) particles.splice(i, 1);
    }

    if (score > bestScore) {
      bestScore = Math.floor(score);
    }
    updateHUD();
  }

  // Drawing helpers
  function roundRect(x, y, w, h, r, fill, stroke = "#1e293b", lineWidth = 3) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
  }

  function drawEnvironment() {
    // Grass / Sidewalk base
    ctx.fillStyle = "#86efac";
    ctx.fillRect(0, 0, ROAD_LEFT, H);
    ctx.fillRect(ROAD_RIGHT, 0, W - ROAD_RIGHT, H);

    // Sidewalks
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(ROAD_LEFT - 26, 0, 26, H);
    ctx.fillRect(ROAD_RIGHT, 0, 26, H);

    // Curbs
    ctx.fillStyle = "#94a3b8";
    ctx.fillRect(ROAD_LEFT - 6, 0, 6, H);
    ctx.fillRect(ROAD_RIGHT, 0, 6, H);

    // Road asphalt
    ctx.fillStyle = "#334155";
    ctx.fillRect(ROAD_LEFT, 0, ROAD_WIDTH, H);

    // Road edge lines
    ctx.fillStyle = "#fde047";
    ctx.fillRect(ROAD_LEFT + 6, 0, 5, H);
    ctx.fillRect(ROAD_RIGHT - 11, 0, 5, H);

    // Dashed lane dividers
    ctx.fillStyle = "#f8fafc";
    for (let lane = 1; lane < LANE_COUNT; lane++) {
      const lx = ROAD_LEFT + lane * LANE_WIDTH - 3;
      for (let y = -80 + scrollOffset; y < H + 80; y += 80) {
        ctx.fillRect(lx, y, 6, 42);
      }
    }

    // Buildings
    for (const b of buildings) {
      roundRect(b.x, b.y, b.w, b.h, 10, b.color);
      // Roof highlight
      ctx.fillStyle = "rgba(255,255,255,0.22)";
      ctx.fillRect(b.x + 6, b.y + 6, b.w - 12, 14);
      // Cartoon windows
      ctx.fillStyle = "#fef08a";
      const winW = 18;
      const gap = (b.w - 20 - b.windows * winW) / Math.max(1, b.windows - 1);
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < b.windows; col++) {
          const wx = b.x + 10 + col * (winW + gap);
          const wy = b.y + 28 + row * 34;
          roundRect(wx, wy, winW, 22, 4, "#fef08a", "#1e293b", 2);
        }
      }
    }

    // Street props (trees & fire hydrants)
    for (const p of streetProps) {
      const px = p.side === "left" ? ROAD_LEFT - 14 : ROAD_RIGHT + 14;
      if (p.kind === "tree") {
        ctx.beginPath();
        ctx.arc(px, p.y, 13, 0, Math.PI * 2);
        ctx.fillStyle = "#22c55e";
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = "#1e293b";
        ctx.stroke();
      } else {
        roundRect(px - 6, p.y - 8, 12, 16, 4, "#ef4444", "#1e293b", 2);
      }
    }
  }

  function drawFireTruck() {
    if (invulnTimer > 0 && Math.floor(invulnTimer * 12) % 2 === 0) {
      return; // Blink when invulnerable
    }

    const { x, y, w, h } = player;

    // Wheels
    roundRect(x - 5, y + 14, 7, 18, 3, "#0f172a");
    roundRect(x + w - 2, y + 14, 7, 18, 3, "#0f172a");
    roundRect(x - 5, y + h - 32, 7, 18, 3, "#0f172a");
    roundRect(x + w - 2, y + h - 32, 7, 18, 3, "#0f172a");

    // Main red body
    roundRect(x, y, w, h, 12, "#ef4444");

    // White/yellow cartoon stripe
    ctx.fillStyle = "#fde047";
    ctx.fillRect(x + 4, y + 36, w - 8, 8);

    // Windshield
    roundRect(x + 7, y + 10, w - 14, 20, 6, "#bae6fd", "#1e293b", 2.5);

    // Ladder on roof
    roundRect(x + 14, y + 48, w - 28, h - 56, 4, "#e2e8f0", "#1e293b", 2);
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 2;
    for (let ry = y + 54; ry < y + h - 12; ry += 9) {
      ctx.beginPath();
      ctx.moveTo(x + 16, ry);
      ctx.lineTo(x + w - 16, ry);
      ctx.stroke();
    }

    // Flashing siren lights
    const flash = Math.floor(sirenTimer * 10) % 2 === 0;
    roundRect(x + 10, y + 34, 12, 7, 3, flash ? "#38bdf8" : "#1e40af", "#1e293b", 2);
    roundRect(x + w - 22, y + 34, 12, 7, 3, flash ? "#991b1b" : "#f87171", "#1e293b", 2);
  }

  function drawTraffic() {
    for (const t of traffic) {
      if (t.label === "cone") {
        ctx.beginPath();
        ctx.arc(t.x + t.w / 2, t.y + t.h / 2, t.w / 2, 0, Math.PI * 2);
        ctx.fillStyle = "#f97316";
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = "#1e293b";
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(t.x + t.w / 2, t.y + t.h / 2, 6, 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
      } else {
        roundRect(t.x, t.y, t.w, t.h, 10, t.color);
        roundRect(t.x + 6, t.y + 12, t.w - 12, 16, 4, "#e0f2fe", "#1e293b", 2);
        roundRect(t.x + 6, t.y + t.h - 22, t.w - 12, 12, 4, "#bae6fd", "#1e293b", 2);
      }
    }
  }

  function drawPickups() {
    for (const p of pickups) {
      const py = p.y + Math.sin(p.bob) * 4;
      ctx.beginPath();
      ctx.arc(p.x, py, p.r, 0, Math.PI * 2);
      ctx.fillStyle = p.kind === "water" ? "#38bdf8" : "#fde047";
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#1e293b";
      ctx.stroke();

      ctx.fillStyle = "#1e293b";
      ctx.font = "bold 16px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(p.kind === "water" ? "💧" : "★", p.x, py + 1);
    }
  }

  function drawParticles() {
    for (const pt of particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fillStyle = pt.color;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawOverlay(title, subtitle, buttonText) {
    ctx.fillStyle = "rgba(15, 23, 42, 0.55)";
    ctx.fillRect(0, 0, W, H);

    const cardW = 460;
    const cardH = 250;
    const cx = (W - cardW) / 2;
    const cy = (H - cardH) / 2;

    roundRect(cx, cy, cardW, cardH, 22, "#fffbeb", "#1e293b", 4);

    ctx.fillStyle = "#e11d48";
    ctx.font = "900 36px Trebuchet MS, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(title, W / 2, cy + 70);

    ctx.fillStyle = "#334155";
    ctx.font = "700 18px Trebuchet MS, sans-serif";
    ctx.fillText(subtitle, W / 2, cy + 120);

    roundRect(W / 2 - 110, cy + 158, 220, 50, 14, "#fde047", "#1e293b", 3);
    ctx.fillStyle = "#1e293b";
    ctx.font = "900 20px Trebuchet MS, sans-serif";
    ctx.fillText(buttonText, W / 2, cy + 190);
  }

  function render() {
    ctx.save();
    if (shakeTimer > 0) {
      const mag = 6 * (shakeTimer / 0.35);
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    drawEnvironment();
    drawPickups();
    drawTraffic();
    drawFireTruck();
    drawParticles();

    ctx.restore();

    if (gameState === STATE.START) {
      drawOverlay("FIRE TRUCK RUN", "Race through the city & dodge traffic!", "PRESS SPACE TO START");
    } else if (gameState === STATE.PAUSED) {
      drawOverlay("PAUSED", "Take a breather, Chief!", "PRESS P TO RESUME");
    } else if (gameState === STATE.GAME_OVER) {
      drawOverlay(
        "GAME OVER",
        `Final Score: ${Math.floor(score).toLocaleString()}  •  Best: ${Math.floor(bestScore).toLocaleString()}`,
        "PRESS R TO PLAY AGAIN"
      );
    }
  }

  // Main loop
  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // Controls
  window.addEventListener("keydown", (e) => {
    keys[e.code] = true;

    if (e.code === "Space" && (gameState === STATE.START || gameState === STATE.GAME_OVER)) {
      e.preventDefault();
      resetGame();
      gameState = STATE.PLAYING;
    } else if (e.code === "KeyP" && (gameState === STATE.PLAYING || gameState === STATE.PAUSED)) {
      gameState = gameState === STATE.PLAYING ? STATE.PAUSED : STATE.PLAYING;
    } else if (e.code === "KeyR") {
      resetGame();
      gameState = STATE.PLAYING;
    } else if (e.code === "KeyM") {
      muted = !muted;
      muteBtn.textContent = muted ? "🔇" : "🔊";
    }
  });

  window.addEventListener("keyup", (e) => {
    keys[e.code] = false;
  });

  canvas.addEventListener("click", () => {
    if (gameState === STATE.START || gameState === STATE.GAME_OVER) {
      resetGame();
      gameState = STATE.PLAYING;
    }
  });

  pauseBtn.addEventListener("click", () => {
    if (gameState === STATE.PLAYING) gameState = STATE.PAUSED;
    else if (gameState === STATE.PAUSED) gameState = STATE.PLAYING;
  });

  restartBtn.addEventListener("click", () => {
    resetGame();
    gameState = STATE.PLAYING;
  });

  muteBtn.addEventListener("click", () => {
    muted = !muted;
    muteBtn.textContent = muted ? "🔇" : "🔊";
  });

  resetGame();
  requestAnimationFrame(loop);
})();
