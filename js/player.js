class Player {
  constructor(x, y) {
    this.x = x;
    this.y = y;
    this.w = 26;
    this.h = 42;
    this.vx = 0;
    this.vy = 0;
    this.speed = 230;
    this.jumpForce = -430;
    this.gravity = 1100;
    this.onGround = false;
    this.inWater = false;
    this.facing = 1;
    this.walkTimer = 0;
  }

  update(dt, keys, platforms, basins, floats) {
    // Horizontal movement
    let move = 0;
    if (keys['ArrowLeft'] || keys['KeyA']) move -= 1;
    if (keys['ArrowRight'] || keys['KeyD']) move += 1;

    this.vx = move * this.speed * (this.inWater ? 0.65 : 1);
    if (move !== 0) {
      this.facing = move;
      this.walkTimer += dt * 8;
    } else {
      this.walkTimer = 0;
    }

    // Jump
    if ((keys['ArrowUp'] || keys['KeyW'] || keys['Space']) && (this.onGround || this.inWater)) {
      this.vy = this.inWater ? this.jumpForce * 0.72 : this.jumpForce;
      this.onGround = false;
      window.sound.playJump();
    }

    // Gravity & water buoyancy
    this.vy += this.gravity * (this.inWater ? 0.35 : 1) * dt;
    if (this.inWater && this.vy > 120) this.vy = 120;

    // Combine solid platforms + floating platforms
    const solids = [...platforms];
    if (floats) {
      for (const f of floats) {
        solids.push({ x: f.x, y: f.currentY, w: f.w, h: f.h, type: 'float' });
      }
    }

    // Move X
    this.x += this.vx * dt;
    if (this.x < 0) this.x = 0;
    if (this.x + this.w > 1024) this.x = 1024 - this.w;

    for (const p of solids) {
      if (this.aabb(p)) {
        if (this.vx > 0) this.x = p.x - this.w;
        else if (this.vx < 0) this.x = p.x + p.w;
      }
    }

    // Move Y
    this.y += this.vy * dt;
    this.onGround = false;
    for (const p of solids) {
      if (this.aabb(p)) {
        if (this.vy > 0) {
          this.y = p.y - this.h;
          this.vy = 0;
          this.onGround = true;
        } else if (this.vy < 0) {
          this.y = p.y + p.h;
          this.vy = 0;
        }
      }
    }

    // Check water overlap
    this.inWater = false;
    if (basins) {
      for (const b of basins) {
        const waterTop = b.y + b.h * (1 - b.currentLevel);
        if (
          this.x + this.w > b.x &&
          this.x < b.x + b.w &&
          this.y + this.h > waterTop &&
          this.y < b.y + b.h
        ) {
          this.inWater = true;
        }
      }
    }
  }

  aabb(rect) {
    return (
      this.x < rect.x + rect.w &&
      this.x + this.w > rect.x &&
      this.y < rect.y + rect.h &&
      this.y + this.h > rect.y
    );
  }
}

window.Player = Player;
