// Hypsometer measurement state & Mechanical Puzzle Ring controller
class PuzzleManager {
  constructor() {
    this.recordedStations = {};
    this.deltaH = null;
    this.activeRingPuzzle = null;
    this.toastText = '';
    this.toastTimer = 0;
  }

  reset() {
    this.recordedStations = {};
    this.deltaH = null;
    this.activeRingPuzzle = null;
    this.toastText = '';
    this.toastTimer = 0;
  }

  showToast(msg, duration = 3.0) {
    this.toastText = msg;
    this.toastTimer = duration;
  }

  update(dt) {
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
    }
  }

  measureStation(station) {
    this.recordedStations[station.id] = station;
    window.sound.playMeasure();

    const keys = Object.keys(this.recordedStations);
    if (keys.length >= 2) {
      const s1 = this.recordedStations[keys[0]];
      const s2 = this.recordedStations[keys[1]];
      this.deltaH = Math.abs(s1.elevation - s2.elevation);
      this.showToast(
        `Hypsometer Δh calculated: ${this.deltaH} m (${s1.elevation}m → ${s2.elevation}m)`,
        4.0
      );
    } else {
      this.showToast(
        `Recorded ${station.label}: ${station.elevation} m (${station.pressure} hPa). Measure 1 more tube!`,
        3.5
      );
    }
  }

  openRingPuzzle(puzzle) {
    if (puzzle.solved) {
      this.showToast('Sluice lock already calibrated and open.', 2.0);
      return;
    }
    this.activeRingPuzzle = puzzle;
  }

  closeRingPuzzle() {
    this.activeRingPuzzle = null;
  }

  rotateRing(ringIndex) {
    if (!this.activeRingPuzzle) return;
    const ring = this.activeRingPuzzle.rings[ringIndex];
    if (!ring) return;
    ring.currentIndex = (ring.currentIndex + 1) % ring.values.length;
    window.sound.playRingClick();
    return this.checkRingSolved();
  }

  checkRingSolved() {
    const p = this.activeRingPuzzle;
    if (!p) return false;
    const allMatch = p.rings.every((r) => r.currentIndex === r.targetIndex);
    if (allMatch) {
      p.solved = true;
      window.sound.playUnlock();
      window.sound.playSluice();
      this.showToast(`${p.label} unlocked! Sluice gate operating.`, 3.5);
      setTimeout(() => {
        this.activeRingPuzzle = null;
      }, 450);
      return true;
    }
    return false;
  }

  // Draw the interactive Mechanical Puzzle Ring modal on Canvas
  drawRingModal(ctx, canvasW, canvasH) {
    const p = this.activeRingPuzzle;
    if (!p) return;

    ctx.save();
    ctx.fillStyle = 'rgba(8, 15, 18, 0.82)';
    ctx.fillRect(0, 0, canvasW, canvasH);

    const cx = canvasW / 2;
    const cy = canvasH / 2 - 10;

    // Brass plate background
    ctx.fillStyle = '#18292e';
    ctx.strokeStyle = '#c89b3c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(cx - 210, cy - 190, 420, 390, 14);
    ctx.fill();
    ctx.stroke();

    // Title
    ctx.fillStyle = '#f0e6c8';
    ctx.font = 'bold 18px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(p.label, cx, cy - 155);

    ctx.fillStyle = '#9bbdb0';
    ctx.font = '13px Consolas, monospace';
    const targetHint =
      this.deltaH !== null
        ? `Measured Δh: ${this.deltaH} m — Click rings to align`
        : `Tip: Measure both barometric tubes first!`;
    ctx.fillText(targetHint, cx, cy - 132);

    // Draw concentric rings
    const radii = [105, 72, 40];
    p.rings.forEach((ring, idx) => {
      const r = radii[idx];
      const isMatch = ring.currentIndex === ring.targetIndex;

      ctx.beginPath();
      ctx.arc(cx, cy + 15, r, 0, Math.PI * 2);
      ctx.strokeStyle = isMatch ? '#6be09a' : '#c89b3c';
      ctx.lineWidth = 18;
      ctx.stroke();

      // Ring value label
      ctx.fillStyle = '#101b1e';
      ctx.font = 'bold 12px Consolas, monospace';
      ctx.fillText(`${ring.label}: ${ring.values[ring.currentIndex]}`, cx, cy + 15 - r + 4);
    });

    // Center hub
    ctx.beginPath();
    ctx.arc(cx, cy + 15, 20, 0, Math.PI * 2);
    ctx.fillStyle = p.solved ? '#6be09a' : '#c89b3c';
    ctx.fill();

    // Close hint
    ctx.fillStyle = '#8aa89d';
    ctx.font = '12px Segoe UI, sans-serif';
    ctx.fillText('Click a ring to rotate  |  Press ESC or E to close', cx, cy + 178);

    ctx.restore();
  }
}

window.PuzzleManager = PuzzleManager;
