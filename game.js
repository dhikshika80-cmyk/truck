(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const ringCanvas = document.getElementById("ringCanvas");
  const ringCtx = ringCanvas.getContext("2d");

  // HUD elements
  const stageLabel = document.getElementById("stageLabel");
  const elevValue = document.getElementById("elevValue");
  const pressValue = document.getElementById("pressValue");
  const deltaValue = document.getElementById("deltaValue");
  const sluiceValue = document.getElementById("sluiceValue");
  const objectiveBanner = document.getElementById("objectiveBanner");
  const interactPrompt = document.getElementById("interactPrompt");

  // Overlays
  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlayTitle");
  const overlaySubtitle = document.getElementById("overlaySubtitle");
  const startBtn = document.getElementById("startBtn");

  const ringModal = document.getElementById("ringModal");
  const ringHint = document.getElementById("ringHint");
  const ringPrevBtn = document.getElementById("ringPrevBtn");
  const ringLeftBtn = document.getElementById("ringLeftBtn");
  const ringRightBtn = document.getElementById("ringRightBtn");
  const ringCloseBtn = document.getElementById("ringCloseBtn");

  // Input state
  const keys = {};
  let gameState = "menu"; // menu | playing | ring | stageClear | victory
  let currentStageIndex = 0;
  let time = 0;

  // Monsoon rain particles
  const rainDrops = Array.from({ length: 110 }, () => ({
    x: Math.random() * canvas.width,
    y: Math.random() * canvas.height,
    len: 10 + Math.random() * 14,
    speed: 380 + Math.random() * 220,
  }));

  // Player state
  const player = {
    x: 60,
    y: 120,
    w: 24,
    h: 36,
    vx: 0,
    vy: 0,
    onGround: false,
    onLadder: false,
    inWater: false,
    facing: 1,
  };

  // Stage definitions
  function createStages() {
    return [
      {
        id: 1,
        name: "STAGE 1 — UPPER MONSOON TERRACES",
        spawn: { x: 56, y: 120 },
        objective: "Measure both Barometric Tubes to find Δh, then calibrate the Puzzle Ring.",
        targetDelta: 24,
        ringTarget: [2, 4, 0],
        platforms: [
          // Upper Weir Terrace
          { x: 0, y: 170, w: 290, h: 410, type: "terrace" },
          // Mid Paddy Terrace
          { x: 290, y: 290, w: 220, h: 290, type: "terrace" },
          // Dry Channel Bed (floods when main sluice opens)
          { x: 510, y: 450, w: 210, h: 130, type: "stone" },
          // Lower Basin & Exit Ridge
          { x: 720, y: 310, w: 240, h: 270, type: "terrace" },
          // Stepping ledge
          { x: 560, y: 360, w: 110, h: 18, type: "wood" },
        ],
        ladders: [
          { x: 255, y: 170, w: 26, h: 120 },
        ],
        tubes: [
          {
            id: "A",
            label: "Upper Weir Tube",
            x: 130,
            y: 170,
            elevation: 142,
            pressure: 996.2,
            measured: false,
          },
          {
            id: "B",
            label: "Lower Basin Tube",
            x: 420,
            y: 290,
            elevation: 118,
            pressure: 999.0,
            measured: false,
          },
        ],
        sluices: [
          {
            id: "main",
            label: "Main Terrace Sluice",
            x: 485,
            y: 240,
            w: 28,
            h: 50,
            requiresRing: true,
            open: false,
          },
        ],
        waterZones: [
          {
            id: "channel",
            x: 510,
            y: 320,
            w: 210,
            h: 130,
            active: false, // activates when main sluice opens
          },
        ],
        exit: { x: 870, y: 254, w: 38, h: 56 },
      },
      {
        id: 2,
        name: "STAGE 2 — THE SUNKEN BAROMETRIC SHAFT",
        spawn: { x: 50, y: 100 },
        objective: "Open the Bypass Sluice to drain the shaft, measure both tubes, and unlock the Grand Spillway.",
        targetDelta: 48,
        ringTarget: [4, 8, 0],
        platforms: [
          // Ridge Observatory
          { x: 0, y: 150, w: 260, h: 430, type: "terrace" },
          // Shaft Rim
          { x: 260, y: 230, w: 150, h: 350, type: "stone" },
          // Shaft Mid-Ledge
          { x: 410, y: 360, w: 120, h: 18, type: "wood" },
          // Shaft Floor
          { x: 410, y: 500, w: 260, h: 80, type: "stone" },
          // Spillway Platform
          { x: 670, y: 280, w: 290, h: 300, type: "terrace" },
        ],
        ladders: [
          { x: 380, y: 230, w: 26, h: 270 },
          { x: 642, y: 280, w: 26, h: 220 },
        ],
        tubes: [
          {
            id: "C",
            label: "Ridge Observatory Tube",
            x: 140,
            y: 150,
            elevation: 132,
            pressure: 997.4,
            measured: false,
          },
          {
            id: "D",
            label: "Shaft Floor Tube",
            x: 520,
            y: 500,
            elevation: 84,
            pressure: 1003.1,
            measured: false,
          },
        ],
        sluices: [
          {
            id: "bypass",
            label: "Shaft Drain Valve",
            x: 310,
            y: 180,
            w: 28,
            h: 50,
            requiresRing: false,
            open: false,
          },
          {
            id: "spillway",
            label: "Grand Spillway Ring",
            x: 735,
            y: 230,
            w: 28,
            h: 50,
            requiresRing: true,
            open: false,
          },
        ],
        waterZones: [
          {
            id: "shaftFlood",
            x: 410,
            y: 410,
            w: 260,
            h: 90,
            active: true, // drains when bypass sluice opens
          },
        ],
        exit: { x: 880, y: 224, w: 38, h: 56 },
      },
    ];
  }

  let stages = createStages();
  let stage = stages[0];

  // Mechanical Puzzle Ring state
  const ringPuzzle = {
    values: [0, 0, 0],
    selected: 0,
    activeSluice: null,
  };

  function loadStage(index) {
    currentStageIndex = index;
    stage = stages[currentStageIndex];
    player.x = stage.spawn.x;
    player.y = stage.spawn.y;
    player.vx = 0;
    player.vy = 0;
    player.onGround = false;
    player.onLadder = false;
    player.inWater = false;

    stageLabel.textContent = stage.name;
    objectiveBanner.textContent = `Objective: ${stage.objective}`;
    updateHUD();
  }

  function updateHUD() {
    const measuredTubes = stage.tubes.filter((t) => t.measured);
    if (measuredTubes.length > 0) {
      const latest = measuredTubes[measuredTubes.length - 1];
      elevValue.textContent = `${latest.elevation} m`;
      pressValue.textContent = `${latest.pressure.toFixed(1)} hPa`;
    } else {
      elevValue.textContent = "-- m";
      pressValue.textContent = "-- hPa";
    }

    if (measuredTubes.length >= 2) {
      const diff = Math.abs(stage.tubes[0].elevation - stage.tubes[1].elevation);
      deltaValue.textContent = `${diff} m`;
    } else {
      deltaValue.textContent = "-- m";
    }

    const openCount = stage.sluices.filter((s) => s.open).length;
    sluiceValue.textContent = `${openCount} / ${stage.sluices.length}`;
  }

  function getNearbyInteractable() {
    const px = player.x + player.w / 2;
    const py = player.y + player.h / 2;

    for (const tube of stage.tubes) {
      if (Math.hypot(px - tube.x, py - (tube.y - 24)) < 46) {
        return { type: "tube", item: tube };
      }
    }
    for (const sluice of stage.sluices) {
      if (Math.hypot(px - (sluice.x + sluice.w / 2), py - (sluice.y + sluice.h / 2)) < 48) {
        return { type: "sluice", item: sluice };
      }
    }
    return null;
  }

  function handleInteract() {
    if (gameState !== "playing") return;
    const target = getNearbyInteractable();
    if (!target) return;

    if (target.type === "tube") {
      target.item.measured = true;
      updateHUD();
      const measuredCount = stage.tubes.filter((t) => t.measured).length;
      if (measuredCount >= 2) {
        objectiveBanner.textContent = `Measured Δh = ${stage.targetDelta} m! Calibrate the Mechanical Puzzle Ring.`;
      } else {
        objectiveBanner.textContent = `Recorded ${target.item.label}: ${target.item.elevation} m (${target.item.pressure} hPa).`;
      }
    } else if (target.type === "sluice") {
      const sluice = target.item;
      if (sluice.open) return;

      if (sluice.requiresRing) {
        const measuredCount = stage.tubes.filter((t) => t.measured).length;
        if (measuredCount < 2) {
          objectiveBanner.textContent = "Measure both Barometric Tubes first to determine Δh!";
          return;
        }
        ringPuzzle.activeSluice = sluice;
        ringPuzzle.values = [0, 0, 0];
        ringPuzzle.selected = 0;
        ringHint.textContent = `Align the 3 brass rings to Δh = ${stage.targetDelta} m (${stage.ringTarget.join(" - ")})`;
        ringModal.classList.remove("hidden");
        gameState = "ring";
        drawRingPuzzle();
      } else {
        activateSluice(sluice);
      }
    }
  }

  function activateSluice(sluice) {
    sluice.open = true;
    if (stage.id === 1 && sluice.id === "main") {
      stage.waterZones[0].active = true;
      objectiveBanner.textContent = "Main Sluice opened! Swim across the flooded channel to the Exit Gate.";
    } else if (stage.id === 2 && sluice.id === "bypass") {
      stage.waterZones[0].active = false;
      objectiveBanner.textContent = "Shaft drained! Descend the ladder to measure the Shaft Floor Tube.";
    } else if (stage.id === 2 && sluice.id === "spillway") {
      objectiveBanner.textContent = "Grand Spillway unlocked! Proceed to the Exit Gate.";
    }
    updateHUD();
  }

  function drawRingPuzzle() {
    const w = ringCanvas.width;
    const h = ringCanvas.height;
    const cx = w / 2;
    const cy = h / 2;
    ringCtx.clearRect(0, 0, w, h);

    const radii = [126, 90, 54];
    radii.forEach((r, idx) => {
      const isSelected = ringPuzzle.selected === idx;
      ringCtx.save();
      ringCtx.beginPath();
      ringCtx.arc(cx, cy, r, 0, Math.PI * 2);
      ringCtx.strokeStyle = isSelected ? "#f2c96d" : "#8c6a2b";
      ringCtx.lineWidth = isSelected ? 18 : 14;
      ringCtx.stroke();

      // Draw 10 tick marks (0-9)
      for (let n = 0; n < 10; n++) {
        const angle = ((n - ringPuzzle.values[idx]) * (Math.PI * 2)) / 10 - Math.PI / 2;
        const tx = cx + Math.cos(angle) * r;
        const ty = cy + Math.sin(angle) * r;
        ringCtx.fillStyle = n === ringPuzzle.values[idx] ? "#111" : "#cfece2";
        ringCtx.font = "bold 12px Segoe UI";
        ringCtx.textAlign = "center";
        ringCtx.textBaseline = "middle";
        ringCtx.fillText(String(n), tx, ty);
      }
      ringCtx.restore();
    });

    // Top alignment indicator needle
    ringCtx.beginPath();
    ringCtx.moveTo(cx, 8);
    ringCtx.lineTo(cx - 8, 22);
    ringCtx.lineTo(cx + 8, 22);
    ringCtx.closePath();
    ringCtx.fillStyle = "#3aa685";
    ringCtx.fill();

    // Center readout
    ringCtx.fillStyle = "#f2c96d";
    ringCtx.font = "bold 20px Segoe UI";
    ringCtx.textAlign = "center";
    ringCtx.textBaseline = "middle";
    ringCtx.fillText(ringPuzzle.values.join(" - "), cx, cy);
  }

  function rotateRing(delta) {
    const idx = ringPuzzle.selected;
    ringPuzzle.values[idx] = (ringPuzzle.values[idx] + delta + 10) % 10;
    drawRingPuzzle();

    // Check solution
    const solved = ringPuzzle.values.every((v, i) => v === stage.ringTarget[i]);
    if (solved) {
      ringModal.classList.add("hidden");
      gameState = "playing";
      if (ringPuzzle.activeSluice) {
        activateSluice(ringPuzzle.activeSluice);
        ringPuzzle.activeSluice = null;
      }
    }
  }

  // Physics & update
  function update(dt) {
    time += dt;

    // Update monsoon rain
    for (const drop of rainDrops) {
      drop.y += drop.speed * dt;
      drop.x -= 65 * dt;
      if (drop.y > canvas.height) {
        drop.y = -20;
        drop.x = Math.random() * (canvas.width + 120);
      }
    }

    if (gameState !== "playing") return;

    const moveLeft = keys["ArrowLeft"] || keys["KeyA"];
    const moveRight = keys["ArrowRight"] || keys["KeyD"];
    const moveUp = keys["ArrowUp"] || keys["KeyW"] || keys["Space"];
    const moveDown = keys["ArrowDown"] || keys["KeyS"];

    const speed = player.inWater ? 155 : 220;
    if (moveLeft) {
      player.vx = -speed;
      player.facing = -1;
    } else if (moveRight) {
      player.vx = speed;
      player.facing = 1;
    } else {
      player.vx *= 0.78;
    }

    // Check ladder overlap
    const pxCenter = player.x + player.w / 2;
    const pyBottom = player.y + player.h;
    player.onLadder = stage.ladders.some(
      (l) =>
        pxCenter >= l.x &&
        pxCenter <= l.x + l.w &&
        pyBottom >= l.y &&
        player.y <= l.y + l.h
    );

    // Check water overlap
    player.inWater = stage.waterZones.some(
      (wz) =>
        wz.active &&
        player.x + player.w > wz.x &&
        player.x < wz.x + wz.w &&
        player.y + player.h > wz.y &&
        player.y < wz.y + wz.h
    );

    if (player.onLadder && (moveUp || moveDown)) {
      player.vy = moveUp ? -160 : 160;
    } else if (player.inWater) {
      player.vy += 260 * dt;
      if (moveUp) player.vy = -170;
      player.vy = Math.min(player.vy, 140);
    } else {
      player.vy += 980 * dt;
      if (moveUp && player.onGround) {
        player.vy = -390;
        player.onGround = false;
      }
    }

    // Horizontal move & collision
    player.x += player.vx * dt;
    player.x = Math.max(0, Math.min(canvas.width - player.w, player.x));

    for (const p of stage.platforms) {
      if (rectsOverlap(player.x, player.y, player.w, player.h, p.x, p.y, p.w, p.h)) {
        if (player.vx > 0) player.x = p.x - player.w;
        else if (player.vx < 0) player.x = p.x + p.w;
      }
    }

    // Vertical move & collision
    player.y += player.vy * dt;
    player.onGround = false;

    for (const p of stage.platforms) {
      if (rectsOverlap(player.x, player.y, player.w, player.h, p.x, p.y, p.w, p.h)) {
        if (player.vy > 0) {
          player.y = p.y - player.h;
          player.vy = 0;
          player.onGround = true;
        } else if (player.vy < 0) {
          player.y = p.y + p.h;
          player.vy = 0;
        }
      }
    }

    // Interact prompt
    const nearby = getNearbyInteractable();
    if (nearby) {
      interactPrompt.classList.remove("hidden");
      interactPrompt.innerHTML =
        nearby.type === "tube"
          ? `Press <kbd>E</kbd> to measure ${nearby.item.label}`
          : `Press <kbd>E</kbd> to operate ${nearby.item.label}`;
    } else {
      interactPrompt.classList.add("hidden");
    }

    // Check exit gate
    const ex = stage.exit;
    const allMainSluicesOpen = stage.sluices.every((s) => s.open);
    if (
      allMainSluicesOpen &&
      rectsOverlap(player.x, player.y, player.w, player.h, ex.x, ex.y, ex.w, ex.h)
    ) {
      if (currentStageIndex < stages.length - 1) {
        gameState = "stageClear";
        overlayTitle.textContent = "STAGE 1 COMPLETE";
        overlaySubtitle.textContent =
          "Elevation difference Δh = 24 m verified and Upper Monsoon Terraces stabilized. Ready to descend into the Sunken Barometric Shaft.";
        startBtn.textContent = "ENTER STAGE 2";
        overlay.classList.remove("hidden");
      } else {
        gameState = "victory";
        overlayTitle.textContent = "SURVEY COMPLETE";
        overlaySubtitle.textContent =
          "Both stages of G0632: Monsoon Hypsometer are complete! All terrace-sluice systems and barometric shafts are calibrated.";
        startBtn.textContent = "PLAY AGAIN";
        overlay.classList.remove("hidden");
      }
    }
  }

  function rectsOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
  }

  // Rendering
  function render() {
    // Monsoon sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
    sky.addColorStop(0, "#10242b");
    sky.addColorStop(0.55, "#19383f");
    sky.addColorStop(1, "#0b181c");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Distant hillside silhouettes
    ctx.fillStyle = "#132c31";
    ctx.beginPath();
    ctx.moveTo(0, 260);
    ctx.quadraticCurveTo(220, 140, 480, 230);
    ctx.quadraticCurveTo(730, 130, 960, 220);
    ctx.lineTo(960, 580);
    ctx.lineTo(0, 580);
    ctx.closePath();
    ctx.fill();

    // Platforms (terraces & stone)
    for (const p of stage.platforms) {
      if (p.type === "terrace") {
        ctx.fillStyle = "#223b32";
        ctx.fillRect(p.x, p.y, p.w, p.h);
        // Lush paddy grass top
        ctx.fillStyle = "#3b7a57";
        ctx.fillRect(p.x, p.y, p.w, 10);
      } else if (p.type === "wood") {
        ctx.fillStyle = "#6e4e2e";
        ctx.fillRect(p.x, p.y, p.w, p.h);
      } else {
        ctx.fillStyle = "#2a3940";
        ctx.fillRect(p.x, p.y, p.w, p.h);
        ctx.fillStyle = "#3d525c";
        ctx.fillRect(p.x, p.y, p.w, 6);
      }
    }

    // Water zones
    for (const wz of stage.waterZones) {
      if (!wz.active) continue;
      ctx.fillStyle = "rgba(42, 135, 168, 0.58)";
      ctx.fillRect(wz.x, wz.y, wz.w, wz.h);
      // Animated surface wave
      ctx.strokeStyle = "rgba(162, 229, 247, 0.7)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = wz.x; x <= wz.x + wz.w; x += 12) {
        const wy = wz.y + Math.sin(time * 4 + x * 0.08) * 2.5;
        if (x === wz.x) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }

    // Ladders
    ctx.strokeStyle = "#b88946";
    ctx.lineWidth = 3;
    for (const l of stage.ladders) {
      ctx.beginPath();
      ctx.moveTo(l.x + 4, l.y);
      ctx.lineTo(l.x + 4, l.y + l.h);
      ctx.moveTo(l.x + l.w - 4, l.y);
      ctx.lineTo(l.x + l.w - 4, l.y + l.h);
      for (let ry = l.y + 14; ry < l.y + l.h; ry += 18) {
        ctx.moveTo(l.x + 4, ry);
        ctx.lineTo(l.x + l.w - 4, ry);
      }
      ctx.stroke();
    }

    // Barometric Tubes
    for (const t of stage.tubes) {
      ctx.fillStyle = "#8a6220";
      ctx.fillRect(t.x - 8, t.y - 46, 16, 46);
      ctx.fillStyle = t.measured ? "#3aa685" : "#f2c96d";
      ctx.fillRect(t.x - 4, t.y - 40, 8, 34);
      ctx.fillStyle = "#e6efe9";
      ctx.font = "11px Segoe UI";
      ctx.textAlign = "center";
      ctx.fillText(t.measured ? `${t.elevation}m` : `Tube ${t.id}`, t.x, t.y - 54);
    }

    // Sluice Mechanisms
    for (const s of stage.sluices) {
      ctx.fillStyle = s.open ? "#3aa685" : "#d4a44a";
      ctx.fillRect(s.x, s.y, s.w, s.h);
      ctx.strokeStyle = "#111";
      ctx.lineWidth = 2;
      ctx.strokeRect(s.x, s.y, s.w, s.h);
    }

    // Exit Gate
    const ex = stage.exit;
    const unlocked = stage.sluices.every((s) => s.open);
    ctx.fillStyle = unlocked ? "rgba(58, 166, 133, 0.85)" : "rgba(90, 100, 105, 0.6)";
    ctx.fillRect(ex.x, ex.y, ex.w, ex.h);
    ctx.strokeStyle = unlocked ? "#f2c96d" : "#555";
    ctx.lineWidth = 3;
    ctx.strokeRect(ex.x, ex.y, ex.w, ex.h);

    // Player (Surveyor)
    ctx.fillStyle = "#e8b85a";
    ctx.fillRect(player.x, player.y + 10, player.w, player.h - 10);
    // Rain hat
    ctx.fillStyle = "#2b4d44";
    ctx.fillRect(player.x - 3, player.y, player.w + 6, 10);

    // Monsoon Rain
    ctx.strokeStyle = "rgba(180, 220, 235, 0.28)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (const drop of rainDrops) {
      ctx.moveTo(drop.x, drop.y);
      ctx.lineTo(drop.x - 3, drop.y + drop.len);
    }
    ctx.stroke();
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

  // Event listeners
  window.addEventListener("keydown", (e) => {
    keys[e.code] = true;
    if (e.code === "KeyE") {
      handleInteract();
    } else if (gameState === "ring") {
      if (e.code === "Escape") {
        ringModal.classList.add("hidden");
        gameState = "playing";
      } else if (e.code === "ArrowUp" || e.code === "KeyW") {
        ringPuzzle.selected = (ringPuzzle.selected + 2) % 3;
        drawRingPuzzle();
      } else if (e.code === "ArrowDown" || e.code === "KeyS") {
        ringPuzzle.selected = (ringPuzzle.selected + 1) % 3;
        drawRingPuzzle();
      } else if (e.code === "ArrowLeft" || e.code === "KeyA") {
        rotateRing(-1);
      } else if (e.code === "ArrowRight" || e.code === "KeyD") {
        rotateRing(1);
      }
    }
  });

  window.addEventListener("keyup", (e) => {
    keys[e.code] = false;
  });

  ringPrevBtn.addEventListener("click", () => {
    ringPuzzle.selected = (ringPuzzle.selected + 1) % 3;
    drawRingPuzzle();
  });
  ringLeftBtn.addEventListener("click", () => rotateRing(-1));
  ringRightBtn.addEventListener("click", () => rotateRing(1));
  ringCloseBtn.addEventListener("click", () => {
    ringModal.classList.add("hidden");
    gameState = "playing";
  });

  startBtn.addEventListener("click", () => {
    overlay.classList.add("hidden");
    if (gameState === "stageClear") {
      loadStage(currentStageIndex + 1);
    } else if (gameState === "victory") {
      stages = createStages();
      loadStage(0);
    } else {
      loadStage(0);
    }
    gameState = "playing";
  });

  loadStage(0);
  requestAnimationFrame(loop);
})();
