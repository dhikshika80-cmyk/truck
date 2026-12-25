(() => {
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  // UI elements
  const hud = document.getElementById('hud');
  const controlsBar = document.getElementById('controls-bar');
  const overlay = document.getElementById('overlay');
  const overlayTitle = document.getElementById('overlay-title');
  const overlayDesc = document.getElementById('overlay-desc');
  const overlayBtn = document.getElementById('overlay-btn');
  const stageLabel = document.getElementById('stage-label');
  const stageTitle = document.getElementById('stage-title');
  const hudElev = document.getElementById('hud-elev');
  const hudDelta = document.getElementById('hud-delta');
  const btnAudio = document.getElementById('btn-audio');
  const btnReset = document.getElementById('btn-reset');

  let currentStageIndex = 0;
  let level = null;
  let player = null;
  let puzzles = new window.PuzzleManager();
  let gameState = 'title'; // 'title' | 'playing' | 'stage_clear' | 'victory'
  const keys = {};

  // Rain particles
  const rain = Array.from({ length: 140 }, () => ({
    x: Math.random() * canvas.width,
    y: Math.random() * canvas.height,
    len: 10 + Math.random() * 14,
    speed: 450 + Math.random() * 250
  }));

  function loadStage(idx) {
    currentStageIndex = idx;
    // Deep clone level data so resets are clean
    level = JSON.parse(JSON.stringify(window.LEVELS[idx]));
    level.basins.forEach((b) => {
      b.currentLevel = b.initialLevel;
    });
    if (level.floats) {
      level.floats.forEach((f) => {
        const basin = level.basins.find((b) => b.id === f.basinId);
        f.currentY = basin.y + basin.h * (1 - basin.currentLevel) - f.h / 2;
      });
    }

    player = new window.Player(level.spawn.x, level.spawn.y);
    puzzles.reset();

    stageLabel.textContent = `STAGE ${level.id}`;
    stageTitle.textContent = level.name;
    hudDelta.textContent = 'None';
    hudElev.textContent = '-- m';
    puzzles.showToast(level.subtitle, 4.0);
  }

  function startGame(stageIdx = 0) {
    window.sound.init();
    loadStage(stageIdx);
    gameState = 'playing';
    overlay.classList.add('hidden');
    hud.classList.remove('hidden');
    controlsBar.classList.remove('hidden');
  }

  overlayBtn.addEventListener('click', () => {
    if (gameState === 'title' || gameState === 'victory') {
      startGame(0);
    } else if (gameState === 'stage_clear') {
      startGame(currentStageIndex + 1);
    }
  });

  btnAudio.addEventListener('click', () => {
    window.sound.init();
    const on = window.sound.toggle();
    btnAudio.textContent = on ? '🔊' : '🔇';
  });

  btnReset.addEventListener('click', () => {
    if (gameState === 'playing') {
      loadStage(currentStageIndex);
    }
  });

  // Keyboard input
  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (gameState !== 'playing') return;

    if (e.code === 'Escape' && puzzles.activeRingPuzzle) {
      puzzles.closeRingPuzzle();
      return;
    }

    if (e.code === 'KeyE') {
      if (puzzles.activeRingPuzzle) {
        puzzles.closeRingPuzzle();
      } else {
        handleInteract();
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
  });

  // Mouse click for Mechanical Puzzle Rings
  canvas.addEventListener('click', (e) => {
    if (gameState !== 'playing' || !puzzles.activeRingPuzzle) return;
    const rect = canvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const my = ((e.clientY - rect.top) / rect.height) * canvas.height;

    const cx = canvas.width / 2;
    const cy = canvas.height / 2 + 5;
    const dist = Math.hypot(mx - cx, my - cy);

    const radii = [105, 72, 40];
    for (let i = 0; i < puzzles.activeRingPuzzle.rings.length; i++) {
      if (Math.abs(dist - radii[i]) <= 14) {
        const solved = puzzles.rotateRing(i);
        if (solved) {
          applySluiceSolve(puzzles.activeRingPuzzle);
        }
        break;
      }
    }
  });

  function applySluiceSolve(puzzle) {
    const basin = level.basins.find((b) => b.id === puzzle.controlsBasin);
    if (basin) {
      basin.targetLevel = puzzle.drainTo;
    }
    level.sluiceGates.forEach((g) => {
      if (g.linkedPuzzle === puzzle.id) g.open = true;
    });
  }

  function handleInteract() {
    const px = player.x + player.w / 2;
    const py = player.y + player.h / 2;

    // Check barometric stations
    for (const s of level.stations) {
      if (Math.hypot(px - s.x, py - (s.y - 25)) < 48) {
        puzzles.measureStation(s);
        hudElev.textContent = `${s.elevation} m`;
        if (puzzles.deltaH !== null) {
          hudDelta.textContent = `${puzzles.deltaH} m`;
        }
        return;
      }
    }

    // Check ring puzzle pedestal
    const rp = level.ringPuzzle;
    if (rp && Math.hypot(px - rp.x, py - (rp.y - 25)) < 50) {
      puzzles.openRingPuzzle(rp);
    }
  }

  function update(dt) {
    // Rain always falls
    for (const r of rain) {
      r.x -= r.speed * 0.18 * dt;
      r.y += r.speed * dt;
      if (r.y > canvas.height) {
        r.y = -20;
        r.x = Math.random() * (canvas.width + 120);
      }
    }

    if (gameState !== 'playing') return;

    puzzles.update(dt);

    // Animate water basins
    for (const b of level.basins) {
      if (Math.abs(b.currentLevel - b.targetLevel) > 0.002) {
        b.currentLevel += (b.targetLevel - b.currentLevel) * Math.min(1, dt * 2.2);
      }
    }

    // Update floating platforms
    if (level.floats) {
      for (const f of level.floats) {
        const basin = level.basins.find((b) => b.id === f.basinId);
        if (basin) {
          const waterTop = basin.y + basin.h * (1 - basin.currentLevel);
          f.currentY = waterTop - f.h / 2;
        }
      }
    }

    if (!puzzles.activeRingPuzzle) {
      player.update(dt, keys, level.platforms, level.basins, level.floats);
    }

    // Check exit gate
    const ex = level.exit;
    if (
      player.x + player.w > ex.x &&
      player.x < ex.x + ex.w &&
      player.y + player.h > ex.y &&
      player.y < ex.y + ex.h
    ) {
      window.sound.playUnlock();
      if (currentStageIndex < window.LEVELS.length - 1) {
        gameState = 'stage_clear';
        overlayTitle.textContent = `Stage ${level.id} Complete!`;
        overlayDesc.textContent =
          'You measured the monsoon elevation differential and operated the terrace sluice. Ready to descend into the Vertical Shaft?';
        overlayBtn.textContent = 'Continue to Stage 2';
        overlay.classList.remove('hidden');
      } else {
        gameState = 'victory';
        overlayTitle.textContent = 'Survey Complete!';
        overlayDesc.textContent =
          'Both monsoon terrace-sluice systems are stabilized. Your hypsometer readings have been logged for the valley.';
        overlayBtn.textContent = 'Play Again';
        overlay.classList.remove('hidden');
      }
    }
  }

  function draw() {
    // Monsoon sky gradient
    const skyGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    skyGrad.addColorStop(0, '#122229');
    skyGrad.addColorStop(1, '#233d42');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Distant misty hills
    ctx.fillStyle = '#192d33';
    ctx.beginPath();
    ctx.moveTo(0, 340);
    ctx.quadraticCurveTo(240, 210, 520, 310);
    ctx.quadraticCurveTo(780, 190, 1024, 290);
    ctx.lineTo(1024, 600);
    ctx.lineTo(0, 600);
    ctx.fill();

    if (!level) {
      drawRain();
      return;
    }

    // Water basins (behind or around terraces)
    for (const b of level.basins) {
      const waterH = b.h * b.currentLevel;
      const waterY = b.y + (b.h - waterH);
      const wGrad = ctx.createLinearGradient(0, waterY, 0, b.y + b.h);
      wGrad.addColorStop(0, 'rgba(64, 168, 178, 0.72)');
      wGrad.addColorStop(1, 'rgba(22, 76, 92, 0.88)');
      ctx.fillStyle = wGrad;
      ctx.fillRect(b.x, waterY, b.w, waterH);

      // Water surface highlight
      ctx.fillStyle = 'rgba(170, 235, 240, 0.65)';
      ctx.fillRect(b.x, waterY, b.w, 3);
    }

    // Terraces & platforms
    for (const p of level.platforms) {
      ctx.fillStyle = p.type === 'stone' ? '#4a5a58' : '#2c3c39';
      ctx.fillRect(p.x, p.y, p.w, p.h);
      // Paddy grass top trim
      ctx.fillStyle = '#4e7d5b';
      ctx.fillRect(p.x, p.y, p.w, 7);
    }

    // Floating platforms
    if (level.floats) {
      for (const f of level.floats) {
        ctx.fillStyle = '#8c6638';
        ctx.fillRect(f.x, f.currentY, f.w, f.h);
        ctx.strokeStyle = '#c89b3c';
        ctx.lineWidth = 2;
        ctx.strokeRect(f.x, f.currentY, f.w, f.h);
      }
    }

    // Sluice gates
    for (const g of level.sluiceGates) {
      const offsetY = g.open ? -55 : 0;
      ctx.fillStyle = '#5c4b37';
      ctx.fillRect(g.x, g.y + offsetY, g.w, g.h);
      ctx.strokeStyle = '#c89b3c';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(g.x, g.y + offsetY, g.w, g.h);
    }

    // Barometric stations
    for (const s of level.stations) {
      const recorded = !!puzzles.recordedStations[s.id];
      // Brass stand
      ctx.fillStyle = '#8b6f38';
      ctx.fillRect(s.x - 4, s.y - 46, 8, 46);
      // Glass tube
      ctx.fillStyle = 'rgba(180, 230, 240, 0.35)';
      ctx.fillRect(s.x - 7, s.y - 54, 14, 34);
      // Mercury/fluid column
      ctx.fillStyle = recorded ? '#6be09a' : '#e06b6b';
      ctx.fillRect(s.x - 3, s.y - 42, 6, 20);
    }

    // Mechanical Ring Puzzle pedestal
    if (level.ringPuzzle) {
      const rp = level.ringPuzzle;
      ctx.fillStyle = '#3b4a48';
      ctx.fillRect(rp.x - 14, rp.y - 34, 28, 34);
      ctx.beginPath();
      ctx.arc(rp.x, rp.y - 42, 14, 0, Math.PI * 2);
      ctx.fillStyle = rp.solved ? '#6be09a' : '#c89b3c';
      ctx.fill();
      ctx.strokeStyle = '#18292e';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // Exit Shrine
    const ex = level.exit;
    ctx.fillStyle = '#243638';
    ctx.fillRect(ex.x, ex.y, ex.w, ex.h);
    ctx.strokeStyle = '#c89b3c';
    ctx.lineWidth = 2;
    ctx.strokeRect(ex.x, ex.y, ex.w, ex.h);
    ctx.fillStyle = '#e6c677';
    ctx.font = 'bold 11px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('EXIT', ex.x + ex.w / 2, ex.y - 8);

    // Player (Surveyor)
    drawPlayer();

    // Interaction prompt
    drawInteractPrompt();

    // Rain
    drawRain();

    // Toast message
    if (puzzles.toastTimer > 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(13, 24, 28, 0.88)';
      ctx.strokeStyle = '#c89b3c';
      ctx.lineWidth = 1;
      const tw = Math.min(680, ctx.measureText(puzzles.toastText).width + 48);
      ctx.beginPath();
      ctx.roundRect(canvas.width / 2 - tw / 2, 62, tw, 34, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f0e6c8';
      ctx.font = '13px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(puzzles.toastText, canvas.width / 2, 84);
      ctx.restore();
    }

    // Ring Puzzle Modal
    puzzles.drawRingModal(ctx, canvas.width, canvas.height);
  }

  function drawPlayer() {
    ctx.save();
    const bob = Math.sin(player.walkTimer) * 2;
    // Raincoat body
    ctx.fillStyle = '#d49a35';
    ctx.fillRect(player.x + 3, player.y + 12 + bob, player.w - 6, player.h - 14);
    // Head / Hat
    ctx.fillStyle = '#e8d5b7';
    ctx.fillRect(player.x + 6, player.y + 2 + bob, 14, 12);
    ctx.fillStyle = '#2d403e';
    ctx.fillRect(player.x + 2, player.y + bob, 22, 5);
    // Hypsometer lantern in hand
    const lx = player.facing > 0 ? player.x + player.w : player.x - 6;
    ctx.fillStyle = '#ffe58f';
    ctx.fillRect(lx, player.y + 20 + bob, 6, 8);
    ctx.restore();
  }

  function drawInteractPrompt() {
    if (puzzles.activeRingPuzzle) return;
    const px = player.x + player.w / 2;
    const py = player.y + player.h / 2;

    for (const s of level.stations) {
      if (Math.hypot(px - s.x, py - (s.y - 25)) < 48) {
        drawPromptBadge(s.x, s.y - 68, '[E] Measure Tube');
        return;
      }
    }
    const rp = level.ringPuzzle;
    if (rp && Math.hypot(px - rp.x, py - (rp.y - 25)) < 50) {
      drawPromptBadge(rp.x, rp.y - 68, '[E] Open Sluice Rings');
    }
  }

  function drawPromptBadge(x, y, text) {
    ctx.save();
    ctx.font = 'bold 12px Segoe UI, sans-serif';
    const w = ctx.measureText(text).width + 18;
    ctx.fillStyle = 'rgba(13, 24, 28, 0.9)';
    ctx.strokeStyle = '#c89b3c';
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - 14, w, 24, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f0e6c8';
    ctx.textAlign = 'center';
    ctx.fillText(text, x, y + 2);
    ctx.restore();
  }

  function drawRain() {
    ctx.save();
    ctx.strokeStyle = 'rgba(175, 215, 225, 0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const r of rain) {
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x - r.len * 0.18, r.y + r.len);
    }
    ctx.stroke();
    ctx.restore();
  }

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);
})();
