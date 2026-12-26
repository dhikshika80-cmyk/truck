(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const muteBtn = document.getElementById("mute-btn");
  const pauseBtn = document.getElementById("pause-btn");
  const restartBtn = document.getElementById("restart-btn");

  const W = canvas.width;
  const H = canvas.height;

  // Game states
  const STATE = {
    MENU: "MENU",
    PLAYING: "PLAYING",
    PAUSED: "PAUSED",
    LEVEL_COMPLETE: "LEVEL_COMPLETE",
    GAME_OVER: "GAME_OVER",
    VICTORY: "VICTORY"
  };

  // Physics & docking constants
  const SHIP_RADIUS = 13;
  const MAIN_THRUST = 155;       // px/s^2
  const RETRO_THRUST = 85;       // px/s^2
  const ROT_ACCEL = 4.2;         // rad/s^2
  const ROT_DAMPING = 2.6;       // angular damping when not rotating
  const LINEAR_DRAG = 0.08;      // subtle space-drag for gradual deceleration
  const BRAKE_DAMPING = 2.8;     // RCS brake damping
  const MAX_SAFE_SPEED = 28;     // px/s
  const MAX_SAFE_ANGLE = 0.22;   // ~12.6 degrees
  const MAX_SAFE_ANG_VEL = 0.6;  // rad/s
  const DOCK_HOLD_TIME = 0.65;   // seconds inside port to lock dock

  const HIGH_SCORE_KEY = "g0694_orbital_docking_highscore";

  // Audio synthesizer (Web Audio API)
  class SoundFX {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.lastThrustAt = 0;
    }

    init() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume();
      }
    }

    toggleMute() {
      this.muted = !this.muted;
      muteBtn.textContent = this.muted ? "🔇" : "🔊";
    }

    playTone(freq, duration, type = "sine", gainVal = 0.08, slideTo = null) {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
      }
      gain.gain.setValueAtTime(gainVal, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    }

    thrust() {
      const now = performance.now();
      if (now - this.lastThrustAt < 65) return;
      this.lastThrustAt = now;
      this.playTone(95 + Math.random() * 25, 0.07, "sawtooth", 0.025, 60);
    }

    dockSuccess() {
      this.playTone(440, 0.12, "triangle", 0.1);
      setTimeout(() => this.playTone(660, 0.15, "triangle", 0.1), 110);
      setTimeout(() => this.playTone(880, 0.25, "triangle", 0.12), 230);
    }

    crash() {
      this.playTone(140, 0.45, "sawtooth", 0.16, 32);
    }
  }

  const sfx = new SoundFX();
  function togglePause() {
    if (gameState === STATE.PLAYING) {
      gameState = STATE.PAUSED;
      pauseBtn.textContent = "▶";
    } else if (gameState === STATE.PAUSED) {
      gameState = STATE.PLAYING;
      pauseBtn.textContent = "⏸";
    }
  }

  function restartCurrentLevel() {
    if (gameState === STATE.MENU) return;
    totalScore = levelStartScore;
    loadLevel(currentLevelIdx);
    gameState = STATE.PLAYING;
    pauseBtn.textContent = "⏸";
  }

  pauseBtn.addEventListener("click", () => {
    sfx.init();
    togglePause();
  });

  restartBtn.addEventListener("click", () => {
    sfx.init();
    restartCurrentLevel();
  });

  muteBtn.addEventListener("click", () => {
    sfx.init();
    sfx.toggleMute();
  });

  // Level definitions
  const LEVELS = [
    {
      id: 1,
      name: "ORBITAL OUTPOST ALPHA",
      subtitle: "Stationary Relay — Match velocity & align with the green docking port",
      shipStart: { x: 150, y: 500, vx: 12, vy: -8, angle: -0.4, fuel: 100 },
      station: {
        x: 760,
        y: 230,
        radius: 52,
        angle: Math.PI, // Docking port faces left-ish
        rotSpeed: 0,
        vx: 0,
        vy: 0,
        portOffset: 62,
        portRadius: 24
      },
      hazards: [],
      parTime: 35,
      baseScore: 1000
    },
    {
      id: 2,
      name: "ROTATING RELAY STATION",
      subtitle: "Rotating Port & Debris Field — Match the rotating port angle!",
      shipStart: { x: 130, y: 150, vx: 18, vy: 10, angle: 0.3, fuel: 95 },
      station: {
        x: 740,
        y: 340,
        baseY: 340,
        oscAmp: 42,
        oscSpeed: 0.75,
        radius: 58,
        angle: 2.4,
        rotSpeed: 0.24, // rad/s
        vx: 0,
        vy: 0,
        portOffset: 68,
        portRadius: 18
      },
      hazards: [
        { x: 420, y: 210, r: 24, vx: 0, vy: 22, minY: 120, maxY: 360 },
        { x: 520, y: 450, r: 28, vx: 0, vy: -26, minY: 260, maxY: 540 },
        { x: 320, y: 390, r: 19, vx: 15, vy: 0, minX: 250, maxX: 430 }
      ],
      parTime: 45,
      timeLimit: 60,
      baseScore: 1800
    }
  ];

  // Starfield & atmospheric space dust
  const stars = Array.from({ length: 180 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    r: Math.random() * 1.7 + 0.3,
    alpha: Math.random() * 0.65 + 0.25,
    twinkle: Math.random() * 2.2 + 0.5,
    drift: Math.random() * 4 + 1,
    tint: Math.random() < 0.2 ? "#a5f3fc" : Math.random() < 0.35 ? "#c4b5fd" : "#e0f2fe"
  }));

  const spaceDust = Array.from({ length: 35 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    r: Math.random() * 2.2 + 0.8,
    vx: -(Math.random() * 6 + 2),
    vy: (Math.random() - 0.5) * 2,
    alpha: Math.random() * 0.22 + 0.06
  }));

  // Input state
  const keys = {};
  window.addEventListener("keydown", (e) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
      e.preventDefault();
    }
    keys[e.code] = true;
    sfx.init();

    if (e.code === "KeyR" && gameState !== STATE.MENU) {
      restartCurrentLevel();
    } else if (e.code === "KeyP" || e.code === "Escape") {
      togglePause();
    } else if (e.code === "Enter" || e.code === "Space") {
      if (gameState === STATE.PAUSED) {
        togglePause();
      } else if (gameState === STATE.MENU) {
        totalScore = 0;
        levelStartScore = 0;
        loadLevel(0);
        gameState = STATE.PLAYING;
      } else if (gameState === STATE.LEVEL_COMPLETE) {
        if (currentLevelIdx + 1 < LEVELS.length) {
          levelStartScore = totalScore;
          loadLevel(currentLevelIdx + 1);
          gameState = STATE.PLAYING;
        } else {
          gameState = STATE.VICTORY;
        }
      } else if (gameState === STATE.GAME_OVER || gameState === STATE.VICTORY) {
        totalScore = 0;
        levelStartScore = 0;
        loadLevel(0);
        gameState = STATE.PLAYING;
      }
    }
  });

  window.addEventListener("keyup", (e) => {
    keys[e.code] = false;
  });

  canvas.addEventListener("click", (e) => {
    if (gameState === STATE.PLAYING || !activeButtonRect) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = W / rect.width;
    const scaleY = H / rect.height;
    const mx = (e.clientX - rect.left) * scaleX;
    const my = (e.clientY - rect.top) * scaleY;
    const b = activeButtonRect;
    if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) {
      sfx.init();
      if (gameState === STATE.PAUSED) {
        togglePause();
      } else if (gameState === STATE.MENU) {
        totalScore = 0;
        levelStartScore = 0;
        loadLevel(0);
        gameState = STATE.PLAYING;
      } else if (gameState === STATE.LEVEL_COMPLETE) {
        if (currentLevelIdx + 1 < LEVELS.length) {
          levelStartScore = totalScore;
          loadLevel(currentLevelIdx + 1);
          gameState = STATE.PLAYING;
        } else {
          gameState = STATE.VICTORY;
        }
      } else if (gameState === STATE.GAME_OVER || gameState === STATE.VICTORY) {
        totalScore = 0;
        levelStartScore = 0;
        loadLevel(0);
        gameState = STATE.PLAYING;
      }
    }
  });

  // Mutable game state
  let gameState = STATE.MENU;
  let currentLevelIdx = 0;
  let totalScore = 0;
  let levelStartScore = 0;
  let highScore = Number(localStorage.getItem(HIGH_SCORE_KEY) || 0);
  let levelTime = 0;
  let timeRemaining = null;
  let dockTimer = 0;
  let dockFeedback = "";
  let failReason = "";
  let lastLevelBreakdown = null;
  let dockAnim = null;
  let activeButtonRect = null;

  let ship = null;
  let station = null;
  let hazards = [];
  let particles = [];

  function loadLevel(idx) {
    currentLevelIdx = idx;
    const def = LEVELS[idx];
    ship = {
      x: def.shipStart.x,
      y: def.shipStart.y,
      vx: def.shipStart.vx,
      vy: def.shipStart.vy,
      ax: 0,
      ay: 0,
      angle: def.shipStart.angle,
      moveDir: Math.atan2(def.shipStart.vy, def.shipStart.vx),
      angVel: 0,
      fuel: def.shipStart.fuel,
      maxFuel: def.shipStart.fuel
    };
    station = { ...def.station };
    hazards = def.hazards.map((h) => ({ ...h }));
    particles = [];
    levelTime = 0;
    timeRemaining = def.timeLimit || null;
    dockTimer = 0;
    dockFeedback = "";
    failReason = "";
  }

  function normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function spawnParticles(x, y, vx, vy, color, count = 2, life = 0.45, size = 2.5) {
    for (let i = 0; i < count; i++) {
      const spread = 0.45;
      particles.push({
        x,
        y,
        vx: vx + (Math.random() - 0.5) * 45 * spread,
        vy: vy + (Math.random() - 0.5) * 45 * spread,
        life,
        maxLife: life,
        color,
        size: size + Math.random() * 1.5
      });
    }
  }

  function getPortPosition() {
    return {
      x: station.x + Math.cos(station.angle) * station.portOffset,
      y: station.y + Math.sin(station.angle) * station.portOffset
    };
  }

  // Transform ship into station-local space to check rotated solar panel / boom OBBs
  function shipHitsStationRect(rx, ry, rw, rh) {
    const dx = ship.x - station.x;
    const dy = ship.y - station.y;
    const cos = Math.cos(-station.angle);
    const sin = Math.sin(-station.angle);
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    const closestX = Math.max(rx, Math.min(lx, rx + rw));
    const closestY = Math.max(ry, Math.min(ly, ry + rh));
    return Math.hypot(lx - closestX, ly - closestY) < SHIP_RADIUS - 2;
  }

  function triggerGameOver(reason) {
    failReason = reason;
    gameState = STATE.GAME_OVER;
    sfx.crash();
    spawnParticles(ship.x, ship.y, 0, 0, "#ff6b4a", 36, 0.9, 4);
  }

  function completeLevel() {
    const def = LEVELS[currentLevelIdx];
    const port = getPortPosition();
    const speed = Math.hypot(ship.vx, ship.vy);
    const targetAngle = normalizeAngle(station.angle + Math.PI);
    const angleErr = Math.abs(normalizeAngle(ship.angle - targetAngle));

    const fuelBonus = Math.round(ship.fuel * 8);
    const speedPrecision = Math.max(0, Math.round((1 - speed / MAX_SAFE_SPEED) * 400));
    const anglePrecision = Math.max(0, Math.round((1 - angleErr / MAX_SAFE_ANGLE) * 300));
    const timeBonus = Math.max(0, Math.round((def.parTime - levelTime) * 15));
    const levelScore = def.baseScore + fuelBonus + speedPrecision + anglePrecision + timeBonus;

    totalScore += levelScore;
    if (totalScore > highScore) {
      highScore = totalScore;
      localStorage.setItem(HIGH_SCORE_KEY, String(highScore));
    }

    lastLevelBreakdown = {
      levelName: def.name,
      base: def.baseScore,
      fuelBonus,
      precisionBonus: speedPrecision + anglePrecision,
      timeBonus,
      levelScore,
      completionTime: levelTime.toFixed(1)
    };

    // Start docking animation: glide into port & emit lock sparks
    dockAnim = {
      active: true,
      t: 0,
      duration: 0.55,
      startX: ship.x,
      startY: ship.y,
      startAngle: ship.angle,
      targetX: port.x,
      targetY: port.y,
      targetAngle
    };
    ship.vx = 0;
    ship.vy = 0;
    ship.angVel = 0;
    spawnParticles(port.x, port.y, 0, 0, "#34d399", 24, 0.7, 3);

    sfx.dockSuccess();
    gameState = STATE.LEVEL_COMPLETE;
  }

  function update(dt) {
    // Update particles even on game over
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    // Update docking animation during LEVEL_COMPLETE
    if (gameState === STATE.LEVEL_COMPLETE && dockAnim && dockAnim.active) {
      dockAnim.t = Math.min(1, dockAnim.t + dt / dockAnim.duration);
      const ease = 1 - Math.pow(1 - dockAnim.t, 3);
      ship.x = dockAnim.startX + (dockAnim.targetX - dockAnim.startX) * ease;
      ship.y = dockAnim.startY + (dockAnim.targetY - dockAnim.startY) * ease;
      const diff = normalizeAngle(dockAnim.targetAngle - dockAnim.startAngle);
      ship.angle = normalizeAngle(dockAnim.startAngle + diff * ease);
      if (dockAnim.t >= 1) dockAnim.active = false;
    }

    if (gameState !== STATE.PLAYING) return;

    levelTime += dt;
    if (timeRemaining !== null) {
      timeRemaining -= dt;
      if (timeRemaining <= 0) {
        timeRemaining = 0;
        triggerGameOver("Mission time expired before docking!");
        return;
      }
    }

    // Rotate & shift station (Level 2 shifting platform)
    station.angle = normalizeAngle(station.angle + station.rotSpeed * dt);
    if (station.oscAmp) {
      const prevY = station.y;
      station.y = station.baseY + Math.sin(levelTime * station.oscSpeed) * station.oscAmp;
      station.vy = (station.y - prevY) / Math.max(dt, 0.001);
    }

    // Update hazards
    for (const h of hazards) {
      h.x += h.vx * dt;
      h.y += h.vy * dt;
      if (h.minY !== undefined && (h.y < h.minY || h.y > h.maxY)) h.vy *= -1;
      if (h.minX !== undefined && (h.x < h.minX || h.x > h.maxX)) h.vx *= -1;
    }

    // Ship controls
    const thrustForward = keys["KeyW"] || keys["ArrowUp"];
    const thrustRetro = keys["KeyS"] || keys["ArrowDown"];
    const rotLeft = keys["KeyA"] || keys["ArrowLeft"];
    const rotRight = keys["KeyD"] || keys["ArrowRight"];
    const brake = keys["Space"];

    // Reset instantaneous acceleration each frame
    ship.ax = 0;
    ship.ay = 0;

    if (ship.fuel > 0) {
      if (rotLeft) {
        ship.angVel -= ROT_ACCEL * dt;
        ship.fuel = Math.max(0, ship.fuel - 3.5 * dt);
      }
      if (rotRight) {
        ship.angVel += ROT_ACCEL * dt;
        ship.fuel = Math.max(0, ship.fuel - 3.5 * dt);
      }
      if (thrustForward) {
        ship.ax += Math.cos(ship.angle) * MAIN_THRUST;
        ship.ay += Math.sin(ship.angle) * MAIN_THRUST;
        ship.fuel = Math.max(0, ship.fuel - 9.5 * dt);
        sfx.thrust();
        const exhaustX = ship.x - Math.cos(ship.angle) * 14;
        const exhaustY = ship.y - Math.sin(ship.angle) * 14;
        spawnParticles(
          exhaustX,
          exhaustY,
          ship.vx - Math.cos(ship.angle) * 120,
          ship.vy - Math.sin(ship.angle) * 120,
          "#38bdf8",
          2,
          0.35,
          2.6
        );
      }
      if (thrustRetro) {
        ship.ax -= Math.cos(ship.angle) * RETRO_THRUST;
        ship.ay -= Math.sin(ship.angle) * RETRO_THRUST;
        ship.fuel = Math.max(0, ship.fuel - 6.0 * dt);
        sfx.thrust();
        const noseX = ship.x + Math.cos(ship.angle) * 13;
        const noseY = ship.y + Math.sin(ship.angle) * 13;
        spawnParticles(
          noseX,
          noseY,
          ship.vx + Math.cos(ship.angle) * 80,
          ship.vy + Math.sin(ship.angle) * 80,
          "#fbbf24",
          1,
          0.25,
          2
        );
      }
      if (brake) {
        const speed = Math.hypot(ship.vx, ship.vy);
        if (speed > 1 || Math.abs(ship.angVel) > 0.05) {
          ship.vx -= ship.vx * BRAKE_DAMPING * dt;
          ship.vy -= ship.vy * BRAKE_DAMPING * dt;
          ship.angVel -= ship.angVel * BRAKE_DAMPING * dt;
          ship.fuel = Math.max(0, ship.fuel - 7.5 * dt);
          spawnParticles(ship.x, ship.y, 0, 0, "#93c5fd", 1, 0.2, 1.8);
        }
      }
    }

    // Apply acceleration to velocity
    ship.vx += ship.ax * dt;
    ship.vy += ship.ay * dt;

    // Gradual inertia-based deceleration when coasting
    if (!thrustForward && !thrustRetro) {
      ship.vx -= ship.vx * LINEAR_DRAG * dt;
      ship.vy -= ship.vy * LINEAR_DRAG * dt;
    }

    if (!rotLeft && !rotRight) {
      ship.angVel -= ship.angVel * ROT_DAMPING * dt;
    }

    // Update movement direction from velocity vector
    if (Math.hypot(ship.vx, ship.vy) > 0.5) {
      ship.moveDir = Math.atan2(ship.vy, ship.vx);
    }

    // Integrate ship motion
    ship.angle = normalizeAngle(ship.angle + ship.angVel * dt);
    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;

    // Out-of-bounds check
    const margin = 40;
    if (ship.x < -margin || ship.x > W + margin || ship.y < -margin || ship.y > H + margin) {
      triggerGameOver("Drifted outside orbital sector bounds.");
      return;
    }

    // Hazard collisions
    for (const h of hazards) {
      const d = Math.hypot(ship.x - h.x, ship.y - h.y);
      if (d < h.r + SHIP_RADIUS - 2) {
        triggerGameOver("Hull breached by orbital debris.");
        return;
      }
    }

    // Station hull & docking port checks
    const port = getPortPosition();
    const distToPort = Math.hypot(ship.x - port.x, ship.y - port.y);
    const distToStation = Math.hypot(ship.x - station.x, ship.y - station.y);
    const speed = Math.hypot(ship.vx, ship.vy);
    const relSpeed = Math.hypot(ship.vx - (station.vx || 0), ship.vy - (station.vy || 0));

    // Ship nose should face INTO the port (opposite of station.angle)
    const targetAngle = normalizeAngle(station.angle + Math.PI);
    const angleErr = Math.abs(normalizeAngle(ship.angle - targetAngle));

    if (distToPort <= station.portRadius) {
      const speedOk = relSpeed <= MAX_SAFE_SPEED;
      const angleOk = angleErr <= MAX_SAFE_ANGLE;
      const rotOk = Math.abs(ship.angVel) <= MAX_SAFE_ANG_VEL;

      if (speedOk && angleOk && rotOk) {
        dockFeedback = "";
        dockTimer += dt;
        if (dockTimer >= DOCK_HOLD_TIME) {
          completeLevel();
          return;
        }
      } else {
        dockTimer = 0;
        if (!speedOk) {
          dockFeedback = `SLOW DOWN! (${relSpeed.toFixed(1)} > ${MAX_SAFE_SPEED} px/s)`;
        } else if (!angleOk) {
          dockFeedback = `ALIGN ANGLE! (${Math.round((angleErr * 180) / Math.PI)}° > 12°)`;
        } else {
          dockFeedback = "STABILIZE ROTATION!";
        }
        if (relSpeed > MAX_SAFE_SPEED * 1.85) {
          triggerGameOver("Hard impact at docking port! Approach slower.");
          return;
        }
      }
    } else {
      dockTimer = 0;
      if (distToPort <= 140) {
        if (relSpeed > MAX_SAFE_SPEED) {
          dockFeedback = `APPROACH TOO FAST! (${relSpeed.toFixed(1)} > ${MAX_SAFE_SPEED} px/s)`;
        } else if (angleErr > MAX_SAFE_ANGLE) {
          dockFeedback = `CORRECT ANGLE! (${Math.round((angleErr * 180) / Math.PI)}° > 12°)`;
        } else {
          dockFeedback = "";
        }
      } else {
        dockFeedback = "";
      }
      if (distToStation < station.radius + SHIP_RADIUS - 3) {
        triggerGameOver("Collided with station hull.");
        return;
      }
      // Check solar panels & Level 2 structural boom
      if (
        shipHitsStationRect(-16, -station.radius - 42, 32, 36) ||
        shipHitsStationRect(-16, station.radius + 6, 32, 36) ||
        (currentLevelIdx === 1 && shipHitsStationRect(-station.radius - 30, -14, 30, 28))
      ) {
        triggerGameOver("Collided with station solar array.");
        return;
      }
    }
  }

  function drawBackground(timeSec) {
    // Deep navy and black space gradient
    const sky = ctx.createLinearGradient(0, 0, W, H);
    sky.addColorStop(0, "#030712");
    sky.addColorStop(0.5, "#060d1f");
    sky.addColorStop(1, "#02040a");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Atmospheric nebula clouds (blue, purple, cyan — deeper purple/magenta in Level 2)
    const isLvl2 = currentLevelIdx === 1 && gameState !== STATE.MENU;
    const nebulae = [
      { x: W * 0.22, y: H * 0.28, r: 320, c0: isLvl2 ? "rgba(147, 51, 234, 0.22)" : "rgba(109, 40, 217, 0.16)", c1: "rgba(109, 40, 217, 0)" },
      { x: W * 0.74, y: H * 0.34, r: 380, c0: isLvl2 ? "rgba(219, 39, 119, 0.14)" : "rgba(14, 165, 233, 0.15)", c1: "rgba(14, 165, 233, 0)" },
      { x: W * 0.52, y: H * 0.78, r: 300, c0: isLvl2 ? "rgba(56, 189, 248, 0.12)" : "rgba(34, 211, 238, 0.10)", c1: "rgba(34, 211, 238, 0)" }
    ];
    for (const n of nebulae) {
      const grad = ctx.createRadialGradient(n.x, n.y, 20, n.x, n.y, n.r);
      grad.addColorStop(0, n.c0);
      grad.addColorStop(1, n.c1);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }

    // Animated twinkling & gently drifting stars
    for (const s of stars) {
      const sx = (s.x - timeSec * s.drift + W * 10) % W;
      const a = s.alpha * (0.65 + 0.35 * Math.sin(timeSec * s.twinkle + s.x));
      ctx.fillStyle = s.tint;
      ctx.globalAlpha = a;
      ctx.beginPath();
      ctx.arc(sx, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Distant ringed planet (bottom-left)
    ctx.save();
    const px = 145;
    const py = H - 115;
    const pr = 64;

    // Planet atmospheric rim glow
    const pGlow = ctx.createRadialGradient(px, py, pr * 0.7, px, py, pr * 1.65);
    pGlow.addColorStop(0, "rgba(56, 189, 248, 0.22)");
    pGlow.addColorStop(0.6, "rgba(139, 92, 246, 0.08)");
    pGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = pGlow;
    ctx.beginPath();
    ctx.arc(px, py, pr * 1.65, 0, Math.PI * 2);
    ctx.fill();

    // Planet body
    const pBody = ctx.createLinearGradient(px - pr, py - pr, px + pr, py + pr);
    pBody.addColorStop(0, "#1e3a8a");
    pBody.addColorStop(0.55, "#312e81");
    pBody.addColorStop(1, "#090d1a");
    ctx.fillStyle = pBody;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();

    // Planet rings
    ctx.translate(px, py);
    ctx.rotate(-0.32);
    ctx.strokeStyle = "rgba(103, 232, 249, 0.32)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(0, 0, pr * 1.85, pr * 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "rgba(167, 139, 250, 0.22)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, pr * 1.55, pr * 0.33, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Distant small cyan-purple moon (top-right)
    const mx = W - 135;
    const my = 110;
    const mr = 22;
    const mGrad = ctx.createLinearGradient(mx - mr, my - mr, mx + mr, my + mr);
    mGrad.addColorStop(0, "#38bdf8");
    mGrad.addColorStop(0.5, "#6366f1");
    mGrad.addColorStop(1, "#0f172a");
    ctx.fillStyle = mGrad;
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, Math.PI * 2);
    ctx.fill();

    // Atmospheric drifting space dust
    for (const d of spaceDust) {
      const dx = (d.x + timeSec * d.vx + W * 20) % W;
      const dy = (d.y + timeSec * d.vy + H * 20) % H;
      ctx.fillStyle = `rgba(165, 243, 252, ${d.alpha})`;
      ctx.beginPath();
      ctx.arc(dx, dy, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawStation(timeSec) {
    const port = getPortPosition();

    // Approach corridor guide
    ctx.save();
    ctx.translate(port.x, port.y);
    ctx.rotate(station.angle);
    ctx.strokeStyle = "rgba(52, 211, 153, 0.22)";
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(130, -34);
    ctx.moveTo(0, 18);
    ctx.lineTo(130, 34);
    ctx.stroke();
    ctx.restore();

    // Station body
    ctx.save();
    ctx.translate(station.x, station.y);
    ctx.rotate(station.angle);

    // Solar panels
    ctx.fillStyle = "#14294a";
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 1.5;
    ctx.fillRect(-16, -station.radius - 42, 32, 36);
    ctx.strokeRect(-16, -station.radius - 42, 32, 36);
    ctx.fillRect(-16, station.radius + 6, 32, 36);
    ctx.strokeRect(-16, station.radius + 6, 32, 36);

    // Main octagonal/circular hull
    ctx.fillStyle = "#1e293b";
    ctx.strokeStyle = currentLevelIdx === 1 ? "#a855f7" : "#64748b";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, station.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Secondary structural booms for Level 2
    if (currentLevelIdx === 1) {
      ctx.strokeStyle = "#7c3aed";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-station.radius, 0);
      ctx.lineTo(-station.radius - 22, 0);
      ctx.stroke();
      ctx.fillStyle = "#312e81";
      ctx.fillRect(-station.radius - 30, -14, 10, 28);
    }

    // Inner core ring
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, station.radius * 0.55, 0, Math.PI * 2);
    ctx.stroke();

    // Docking port collar
    ctx.fillStyle = "#0f172a";
    ctx.strokeStyle = "#34d399";
    ctx.lineWidth = 2.5;
    ctx.fillRect(station.radius - 8, -18, 22, 36);
    ctx.strokeRect(station.radius - 8, -18, 22, 36);

    // Pulsing beacon
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 5);
    ctx.fillStyle = `rgba(52, 211, 153, ${0.4 + pulse * 0.6})`;
    ctx.beginPath();
    ctx.arc(station.portOffset, 0, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Docking capture ring
    ctx.strokeStyle = dockTimer > 0 ? "#34d399" : "rgba(52, 211, 153, 0.35)";
    ctx.lineWidth = dockTimer > 0 ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.arc(port.x, port.y, station.portRadius, 0, Math.PI * 2);
    ctx.stroke();
  }

  function drawHazards() {
    for (const h of hazards) {
      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.fillStyle = "#475569";
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, h.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#334155";
      ctx.beginPath();
      ctx.arc(-h.r * 0.3, -h.r * 0.25, h.r * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawShip() {
    if (!ship) return;

    const thrustForward = gameState === STATE.PLAYING && (keys["KeyW"] || keys["ArrowUp"]) && ship.fuel > 0;
    const thrustRetro = gameState === STATE.PLAYING && (keys["KeyS"] || keys["ArrowDown"]) && ship.fuel > 0;
    const rotLeft = gameState === STATE.PLAYING && (keys["KeyA"] || keys["ArrowLeft"]) && ship.fuel > 0;
    const rotRight = gameState === STATE.PLAYING && (keys["KeyD"] || keys["ArrowRight"]) && ship.fuel > 0;
    const braking = gameState === STATE.PLAYING && keys["Space"] && ship.fuel > 0;

    ctx.save();
    ctx.translate(ship.x, ship.y);
    ctx.rotate(ship.angle);

    // Main engine thruster flame
    if (thrustForward) {
      const flicker = 14 + Math.random() * 8;
      const flameGrad = ctx.createLinearGradient(-12, 0, -12 - flicker, 0);
      flameGrad.addColorStop(0, "#ffffff");
      flameGrad.addColorStop(0.35, "#38bdf8");
      flameGrad.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = flameGrad;
      ctx.beginPath();
      ctx.moveTo(-12, -4.5);
      ctx.lineTo(-12 - flicker, 0);
      ctx.lineTo(-12, 4.5);
      ctx.closePath();
      ctx.fill();
    }

    // Retro thruster jets (nose)
    if (thrustRetro) {
      ctx.fillStyle = "rgba(251, 191, 36, 0.85)";
      ctx.beginPath();
      ctx.moveTo(15, -3);
      ctx.lineTo(24 + Math.random() * 4, -5);
      ctx.lineTo(15, -1);
      ctx.moveTo(15, 3);
      ctx.lineTo(24 + Math.random() * 4, 5);
      ctx.lineTo(15, 1);
      ctx.fill();
    }

    // RCS rotational puffs
    if (rotLeft) {
      ctx.fillStyle = "rgba(165, 243, 252, 0.8)";
      ctx.beginPath();
      ctx.arc(8, 7, 3 + Math.random() * 1.5, 0, Math.PI * 2);
      ctx.arc(-8, -7, 3 + Math.random() * 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    if (rotRight) {
      ctx.fillStyle = "rgba(165, 243, 252, 0.8)";
      ctx.beginPath();
      ctx.arc(8, -7, 3 + Math.random() * 1.5, 0, Math.PI * 2);
      ctx.arc(-8, 7, 3 + Math.random() * 1.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Brake halo
    if (braking) {
      ctx.strokeStyle = "rgba(147, 197, 253, 0.45)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 19, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Rear engine nozzle
    ctx.fillStyle = "#334155";
    ctx.fillRect(-14, -5, 5, 10);

    // Wing fins
    ctx.fillStyle = "#1e3a8a";
    ctx.strokeStyle = "#60a5fa";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-2, -6);
    ctx.lineTo(-13, -13);
    ctx.lineTo(-10, -5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-2, 6);
    ctx.lineTo(-13, 13);
    ctx.lineTo(-10, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Main spacecraft fuselage
    const hullGrad = ctx.createLinearGradient(-12, -8, 16, 8);
    hullGrad.addColorStop(0, "#94a3b8");
    hullGrad.addColorStop(0.5, "#e2e8f0");
    hullGrad.addColorStop(1, "#cbd5e1");
    ctx.fillStyle = hullGrad;
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(17, 0);
    ctx.lineTo(4, -7);
    ctx.lineTo(-11, -7);
    ctx.lineTo(-9, 0);
    ctx.lineTo(-11, 7);
    ctx.lineTo(4, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Cockpit canopy
    const canopyGrad = ctx.createLinearGradient(0, -4, 10, 4);
    canopyGrad.addColorStop(0, "#0284c7");
    canopyGrad.addColorStop(1, "#67e8f9");
    ctx.fillStyle = canopyGrad;
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(1, -3.5);
    ctx.lineTo(-2, 0);
    ctx.lineTo(1, 3.5);
    ctx.closePath();
    ctx.fill();

    // Nose docking probe tip
    ctx.fillStyle = "#34d399";
    ctx.beginPath();
    ctx.arc(17, 0, 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawParticles() {
    for (const p of particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawHUD() {
    const def = LEVELS[currentLevelIdx];
    const port = getPortPosition();
    const dist = Math.round(Math.hypot(ship.x - port.x, ship.y - port.y));
    const speed = Math.hypot(ship.vx, ship.vy);
    const stationSpeed = Math.hypot(station.vx || 0, station.vy || 0);
    const relSpeed = Math.hypot(ship.vx - (station.vx || 0), ship.vy - (station.vy || 0));
    const velState =
      relSpeed > MAX_SAFE_SPEED
        ? { label: "EXCESSIVE", color: "#f87171" }
        : relSpeed < 3
          ? { label: "SLOW", color: "#38bdf8" }
          : { label: "CORRECT", color: "#34d399" };

    const targetAngle = normalizeAngle(station.angle + Math.PI);
    const angleErrDeg = Math.round((Math.abs(normalizeAngle(ship.angle - targetAngle)) * 180) / Math.PI);
    const shipDeg = Math.round(((ship.angle * 180) / Math.PI + 360) % 360);
    const targetDeg = Math.round(((targetAngle * 180) / Math.PI + 360) % 360);
    const isAligned = angleErrDeg <= 12;
    const alignState = isAligned
      ? { label: "ALIGNED", color: "#34d399" }
      : angleErrDeg <= 30
        ? { label: "MINOR MISALIGN", color: "#fbbf24" }
        : { label: "MISALIGNED", color: "#f87171" };

    const isReady = relSpeed <= MAX_SAFE_SPEED && isAligned && Math.abs(ship.angVel) <= MAX_SAFE_ANG_VEL;

    // Top-left telemetry panel
    ctx.fillStyle = "rgba(8, 15, 30, 0.78)";
    ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
    ctx.lineWidth = 1;
    ctx.fillRect(14, 14, 290, 178);
    ctx.strokeRect(14, 14, 290, 178);

    ctx.fillStyle = "#66d9ff";
    ctx.font = "bold 13px Consolas, monospace";
    ctx.fillText(`LVL ${def.id}: ${def.name}`, 24, 34);

    ctx.font = "12px Consolas, monospace";
    ctx.fillStyle = velState.color;
    ctx.fillText(`VEL   : ${speed.toFixed(1)}  TARGET: ${stationSpeed.toFixed(1)} px/s`, 24, 56);
    ctx.fillText(`DELTA : ${relSpeed.toFixed(1)} px/s [${velState.label}]`, 24, 76);

    ctx.fillStyle = alignState.color;
    ctx.fillText(`ANGLE : ${shipDeg}°  TARGET: ${targetDeg}°`, 24, 96);
    ctx.fillText(`ALIGN : ${alignState.label} (${angleErrDeg}° err)`, 24, 116);

    ctx.fillStyle = "#cbd5e1";
    ctx.fillText(`DIST  : ${dist} m`, 24, 136);

    ctx.fillStyle = isReady ? "#34d399" : "#fbbf24";
    ctx.fillText(`STATUS: ${isReady ? "READY TO DOCK" : "ADJUSTING"}`, 24, 156);

    // Fuel bar
    const fuelPct = ship.fuel / ship.maxFuel;
    ctx.fillStyle = "#94a3b8";
    ctx.fillText("FUEL", 24, 178);
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(68, 168, 220, 10);
    ctx.fillStyle = fuelPct > 0.25 ? "#38bdf8" : "#ef4444";
    ctx.fillRect(68, 168, 220 * fuelPct, 10);

    // Top-right score & time
    ctx.fillStyle = "rgba(8, 15, 30, 0.78)";
    ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
    ctx.fillRect(W - 194, 14, 180, 62);
    ctx.strokeRect(W - 194, 14, 180, 62);

    ctx.fillStyle = "#e2ecff";
    ctx.font = "bold 13px Consolas, monospace";
    ctx.fillText(`SCORE: ${totalScore}`, W - 182, 36);
    ctx.font = "12px Consolas, monospace";
    ctx.fillStyle = "#94a3b8";
    ctx.fillText(`TIME : ${levelTime.toFixed(1)}s`, W - 182, 58);

    // Prominent Level 2 countdown timer HUD with low-time warning
    if (timeRemaining !== null) {
      const isLow = timeRemaining <= 15;
      const pulse = isLow ? 0.55 + 0.45 * Math.sin(performance.now() * 0.012) : 1;
      ctx.fillStyle = isLow ? `rgba(127, 29, 29, ${(0.75 * pulse).toFixed(2)})` : "rgba(8, 15, 30, 0.85)";
      ctx.strokeStyle = isLow ? `rgba(248, 113, 113, ${pulse.toFixed(2)})` : "rgba(56, 189, 248, 0.45)";
      ctx.lineWidth = isLow ? 2 : 1;
      ctx.fillRect(W / 2 - 95, 14, 190, 42);
      ctx.strokeRect(W / 2 - 95, 14, 190, 42);

      ctx.textAlign = "center";
      ctx.fillStyle = isLow ? "#fecaca" : "#67e8f9";
      ctx.font = "bold 11px Consolas, monospace";
      ctx.fillText(isLow ? "⚠ TIME CRITICAL" : "DOCKING COUNTDOWN", W / 2, 29);
      ctx.fillStyle = isLow ? "#f87171" : "#f8fafc";
      ctx.font = "bold 17px Consolas, monospace";
      ctx.fillText(`${timeRemaining.toFixed(1)}s`, W / 2, 49);
      ctx.textAlign = "left";
    }

    // Docking lock progress bar or helpful rejection feedback
    if (dockTimer > 0) {
      const pct = Math.min(1, dockTimer / DOCK_HOLD_TIME);
      ctx.fillStyle = "rgba(16, 185, 129, 0.95)";
      ctx.font = "bold 14px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText("DOCKING LOCK ENGAGED...", W / 2, 42);
      ctx.fillStyle = "#064e3b";
      ctx.fillRect(W / 2 - 110, 52, 220, 10);
      ctx.fillStyle = "#34d399";
      ctx.fillRect(W / 2 - 110, 52, 220 * pct, 10);
      ctx.textAlign = "left";
    } else if (dockFeedback) {
      ctx.fillStyle = "rgba(248, 113, 113, 0.95)";
      ctx.font = "bold 14px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText(`DOCKING BLOCKED: ${dockFeedback}`, W / 2, 42);
      ctx.textAlign = "left";
    }
  }

  function drawOverlay(title, lines, promptText, accent = "#38bdf8") {
    ctx.fillStyle = "rgba(4, 8, 18, 0.82)";
    ctx.fillRect(0, 0, W, H);

    const boxW = 560;
    const boxH = 310;
    const bx = (W - boxW) / 2;
    const by = (H - boxH) / 2;

    ctx.fillStyle = "#0b1324";
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.fillRect(bx, by, boxW, boxH);
    ctx.strokeRect(bx, by, boxW, boxH);

    ctx.textAlign = "center";
    ctx.fillStyle = accent;
    ctx.font = "bold 26px Consolas, monospace";
    ctx.fillText(title, W / 2, by + 54);

    ctx.fillStyle = "#cbd5e1";
    ctx.font = "14px Consolas, monospace";
    lines.forEach((line, i) => {
      ctx.fillText(line, W / 2, by + 102 + i * 26);
    });

    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 15px Consolas, monospace";
    ctx.fillText(promptText, W / 2, by + boxH - 64);

    // Clickable action button
    const btnW = 240;
    const btnH = 36;
    const btnX = W / 2 - btnW / 2;
    const btnY = by + boxH - 50;
    activeButtonRect = { x: btnX, y: btnY, w: btnW, h: btnH };

    ctx.fillStyle = accent;
    ctx.fillRect(btnX, btnY, btnW, btnH);
    ctx.fillStyle = "#040812";
    ctx.font = "bold 14px Consolas, monospace";
    ctx.fillText(promptText.replace("Press ENTER or SPACE to ", "").toUpperCase(), W / 2, btnY + 23);
    ctx.textAlign = "left";
  }

  function render(now) {
    const timeSec = now * 0.001;
    drawBackground(timeSec);

    if (gameState === STATE.MENU) {
      drawOverlay(
        "G0694: ORBITAL DOCKING",
        [
          "Pilot your spacecraft to the designated orbital station.",
          "Match velocity (<= 28 px/s) and docking angle (<= 12°).",
          "Avoid station hulls and drifting orbital debris.",
          `High Score: ${highScore}`
        ],
        "Press ENTER or SPACE to Launch",
        "#38bdf8"
      );
      return;
    }

    drawStation(timeSec);
    drawHazards();
    drawParticles();
    drawShip();
    drawHUD();

    if (gameState === STATE.PAUSED) {
      drawOverlay(
        "SIMULATION PAUSED",
        [
          `Level ${currentLevelIdx + 1}: ${LEVELS[currentLevelIdx].name}`,
          `Current Score: ${totalScore}`
        ],
        "Press ENTER or SPACE to Resume",
        "#38bdf8"
      );
    } else if (gameState === STATE.LEVEL_COMPLETE && lastLevelBreakdown) {
      const b = lastLevelBreakdown;
      drawOverlay(
        "DOCKING SUCCESSFUL",
        [
          `Sector: ${b.levelName}  |  Time: ${b.completionTime}s`,
          `Base: +${b.base}  |  Fuel: +${b.fuelBonus}`,
          `Precision: +${b.precisionBonus}  |  Time Bonus: +${b.timeBonus}`,
          `Docking Score: ${b.levelScore}  |  Total: ${totalScore}`
        ],
        currentLevelIdx + 1 < LEVELS.length
          ? "Press ENTER or SPACE to Proceed to Level 2"
          : "Press ENTER or SPACE to Continue",
        "#34d399"
      );
    } else if (gameState === STATE.GAME_OVER) {
      drawOverlay(
        "MISSION FAILED",
        [failReason, `Total Score: ${totalScore}  |  High Score: ${highScore}`],
        "Press ENTER or SPACE to Retry",
        "#ef4444"
      );
    } else if (gameState === STATE.VICTORY) {
      drawOverlay(
        "ALL STATIONS DOCKED!",
        [
          "You completed both orbital docking missions.",
          `Final Score: ${totalScore}`,
          `High Score: ${highScore}`
        ],
        "Press ENTER or SPACE to Play Again",
        "#fbbf24"
      );
    }
  }

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    render(now);
    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);
})();
