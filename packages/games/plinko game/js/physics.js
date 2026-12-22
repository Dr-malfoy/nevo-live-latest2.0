/**
 * Plinko Physics Engine & Canvas Renderer
 * High-performance 2D particle simulation with sub-step collision detection,
 * glowing trails, dynamic lighting effects, and auto-scaling support.
 */

class PlinkoPhysics {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.options = Object.assign({}, PLINKO_CONFIG.physics, options);

    this.rows = 16;
    this.pegs = [];
    this.balls = [];
    this.buckets = [];
    this.bucketHitEffects = [];
    
    this.onBucketLand = options.onBucketLand || (() => {});
    this.onPegHit = options.onPegHit || (() => {});

    this.width = 0;
    this.height = 0;
    this.dpr = window.devicePixelRatio || 1;

    this.isRunning = false;
    this.lastFrameTime = performance.now();

    this.resize();
    this.initBoard();
    this.startLoop();
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    this.width = rect.width;
    this.height = rect.height;

    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = this.width * this.dpr;
    this.canvas.height = this.height * this.dpr;
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;

    this.ctx.scale(this.dpr, this.dpr);

    // Recompute pegs & buckets on resize
    this.initBoard();
  }

  setRows(newRows) {
    if (this.rows === newRows) return;
    this.rows = newRows;
    this.initBoard();
  }

  initBoard() {
    this.pegs = [];
    this.buckets = [];

    const totalRows = this.rows;
    // Calculate board dimensions
    const topMargin = this.height * 0.085;
    const bottomMargin = this.height * 0.135;
    const availableHeight = this.height - topMargin - bottomMargin;
    const rowSpacing = availableHeight / (totalRows + 0.5);

    // Calculate peg radius based on canvas size (spacious clearance)
    const pegRadius = Math.max(2.2, Math.min(3.6, this.width * 0.0065));
    const ballRadius = Math.max(4.5, Math.min(6.2, this.width * 0.012));

    this.topMargin = topMargin;
    this.bottomMargin = bottomMargin;
    this.ballRadius = ballRadius;
    this.pegRadius = pegRadius;
    this.rowSpacing = rowSpacing;

    // Generate Pegs in pyramid formation
    // Row 0 has 3 pegs, Row 1 has 4, ..., Row totalRows-1 has totalRows + 2 pegs
    // Maximum width is at the last row
    const lastRowCount = totalRows + 2;
    const maxBoardWidth = this.width * 0.90;
    const colSpacing = maxBoardWidth / (lastRowCount - 1);
    this.colSpacing = colSpacing;

    for (let r = 0; r < totalRows; r++) {
      const pegCountInRow = r + 3;
      const rowY = topMargin + r * rowSpacing;
      const rowWidth = (pegCountInRow - 1) * colSpacing;
      const startX = (this.width - rowWidth) / 2;

      for (let c = 0; c < pegCountInRow; c++) {
        const x = startX + c * colSpacing;
        this.pegs.push({
          x: x,
          y: rowY,
          r: pegRadius,
          row: r,
          col: c,
          glow: 0,
          lastHit: 0
        });
      }
    }

    // Generate Buckets at the bottom
    // Total buckets = totalRows + 1
    const bucketCount = totalRows + 1;
    const bucketY = topMargin + totalRows * rowSpacing + (this.height * 0.015);
    const bucketHeight = Math.max(26, this.height * 0.045);
    
    // Each bucket aligns with the gap between pegs of the last row
    const lastRowWidth = (lastRowCount - 1) * colSpacing;
    const lastRowStartX = (this.width - lastRowWidth) / 2;
    const bucketWidth = colSpacing - 3;

    for (let b = 0; b < bucketCount; b++) {
      const leftPegX = lastRowStartX + b * colSpacing;
      const rightPegX = leftPegX + colSpacing;
      const bucketCenterX = (leftPegX + rightPegX) / 2;

      this.buckets.push({
        index: b,
        x: bucketCenterX - bucketWidth / 2,
        y: bucketY,
        width: bucketWidth,
        height: bucketHeight,
        centerX: bucketCenterX,
        scale: 1.0,
        flash: 0,
        glow: 0
      });
    }

    this.dispenserX = this.width / 2;
    this.dispenserY = topMargin - (this.height * 0.04);
  }

  /**
   * Calculates the exact triangular pyramid boundary at any vertical height y.
   * Ensures the ball stays strictly inside the peg lattice.
   */
  getPyramidBounds(y) {
    const topMargin = this.topMargin || (this.height * 0.085);
    const rowSpacing = this.rowSpacing || 25;
    const colSpacing = this.colSpacing || 25;
    const dispenserY = this.dispenserY || (topMargin - this.height * 0.04);
    const centerX = this.width / 2;

    if (y < topMargin) {
      // Funnel from dispenser down to row 0
      const progress = Math.max(0, Math.min(1, (y - dispenserY) / Math.max(1, topMargin - dispenserY)));
      const halfWidth = 12 + progress * (colSpacing + this.pegRadius * 0.8 - 12);
      return {
        minX: centerX - halfWidth,
        maxX: centerX + halfWidth,
        normalLeft: { x: 0.88, y: 0.47 },
        normalRight: { x: -0.88, y: 0.47 }
      };
    }

    // Inside peg lattice
    const rFraction = (y - topMargin) / rowSpacing;
    const clampedR = Math.max(0, Math.min(this.rows - 0.2, rFraction));
    // Each row r has width = (r + 2) * colSpacing
    const halfWidth = ((clampedR + 2) * colSpacing) / 2 + this.pegRadius * 0.85;

    // Angled normal vector pointing into the board
    const L = Math.hypot(rowSpacing, colSpacing / 2) || 1;
    const nx = rowSpacing / L;
    const ny = (colSpacing / 2) / L;

    return {
      minX: centerX - halfWidth,
      maxX: centerX + halfWidth,
      normalLeft: { x: nx, y: ny },
      normalRight: { x: -nx, y: ny }
    };
  }

  /**
   * Spawn a new ball
   */
  dropBall(metadata = {}) {
    // Determine target bucket according to requested probability:
    // 80% Low, 15% Mid, 5% High
    const riskLevel = window.plinkoRiskLevel || 'regular';
    const targetBucketIndex = PLINKO_CONFIG.pickTargetBucket(this.rows, riskLevel);
    const targetBucket = this.buckets[targetBucketIndex] || this.buckets[Math.floor(this.buckets.length / 2)];
    const targetX = targetBucket ? targetBucket.centerX : this.width / 2;

    // Add tiny random offset at top hole
    const offsetX = (Math.random() - 0.5) * 3;
    const ball = {
      x: this.dispenserX + offsetX,
      y: this.dispenserY + 4,
      vx: (Math.random() - 0.5) * 0.4,
      vy: 1.1 + Math.random() * 0.35, // Snappy drop
      r: this.ballRadius,
      history: [],
      metadata: metadata,
      targetBucketIndex: targetBucketIndex,
      targetX: targetX,
      id: Math.random().toString(36).substring(2, 9),
      createdAt: performance.now(),
      settled: false
    };

    this.balls.push(ball);
    return ball;
  }

  startLoop() {
    this.isRunning = true;
    const loop = (timestamp) => {
      if (!this.isRunning) return;
      const dt = Math.min((timestamp - this.lastFrameTime) / 1000, 0.05);
      this.lastFrameTime = timestamp;

      this.update(dt, timestamp);
      this.render(timestamp);

      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  stopLoop() {
    this.isRunning = false;
  }

  update(dt, timestamp) {
    // Physics Sub-stepping for ultra stable collision
    const subSteps = 6;
    const gravity = this.options.gravity;
    const friction = this.options.ballFriction;
    const restitution = this.options.ballRestitution;

    for (let step = 0; step < subSteps; step++) {
      for (let i = this.balls.length - 1; i >= 0; i--) {
        const ball = this.balls[i];
        if (ball.settled) continue;

        // Apply gentle gravity & friction per sub-step
        ball.vy += gravity * 0.20;
        ball.vx *= friction;
        ball.vy *= friction;

        // Clamp speed to an ideal sweet spot
        const maxSpeed = 6.2;
        const currentSpeed = Math.hypot(ball.vx, ball.vy);
        if (currentSpeed > maxSpeed) {
          ball.vx = (ball.vx / currentSpeed) * maxSpeed;
          ball.vy = (ball.vy / currentSpeed) * maxSpeed;
        }

        // Reset touched peg row per sub-step
        ball.lastTouchedRow = -1;

        // Anti-stuck time-based watchdog (detects any stall > 180ms)
        if (!ball.watchdogTime) {
          ball.watchdogTime = timestamp;
          ball.watchdogY = ball.y;
        } else if (timestamp - ball.watchdogTime > 180) {
          const deltaY = ball.y - ball.watchdogY;
          if (deltaY < 8) { // Ball hasn't progressed down by at least 8px
            const escapeDir = (ball.targetX !== undefined && ball.targetX > ball.x) ? 1 : (Math.random() > 0.5 ? 1 : -1);
            ball.y += 6;
            ball.vy = 2.4;
            ball.vx = escapeDir * 1.5;
          }
          ball.watchdogTime = timestamp;
          ball.watchdogY = ball.y;
        }

        // Natural trajectory guidance toward target bucket (80% Low / 15% Mid / 5% High)
        if (ball.targetX !== undefined) {
          const bottomY = this.buckets.length > 0 ? this.buckets[0].y : this.height * 0.88;
          const topMargin = this.topMargin || (this.height * 0.085);
          const progress = Math.max(0, Math.min(1, (ball.y - topMargin) / Math.max(1, bottomY - topMargin)));
          
          // Interpolate the expected horizontal position at this height
          const idealX = this.dispenserX + (ball.targetX - this.dispenserX) * progress;
          const diffX = idealX - ball.x;

          // Gentle steering force (imperceptible, organic motion)
          const steerLimit = progress > 0.75 ? 0.075 : (progress > 0.4 ? 0.045 : 0.025);
          ball.vx += Math.sign(diffX) * Math.min(Math.abs(diffX) * 0.015, steerLimit);

          // Clean alignment near the bottom slots
          if (progress > 0.86) {
            const finalDist = ball.targetX - ball.x;
            ball.vx += finalDist * 0.035;
          }
        }

        ball.x += ball.vx * 0.28;
        ball.y += ball.vy * 0.28;

        // Peg collisions
        for (let p = 0; p < this.pegs.length; p++) {
          const peg = this.pegs[p];
          const dx = ball.x - peg.x;
          const dy = ball.y - peg.y;
          const distSq = dx * dx + dy * dy;
          const minDist = ball.r + peg.r;

          if (distSq < minDist * minDist) {
            const dist = Math.sqrt(distSq) || 0.001;
            const nx = dx / dist;
            const ny = dy / dist;

            // Separate overlapping bodies
            const overlap = minDist - dist;
            ball.x += nx * overlap;
            ball.y += ny * overlap;

            // Anti-pinch: if ball touches two pegs on the exact same row simultaneously
            if (ball.lastTouchedRow === peg.row && Math.abs(ball.y - peg.y) < peg.r * 1.5) {
              ball.y = peg.y + peg.r + ball.r + 2.5;
              ball.vy = Math.max(ball.vy, 2.2);
            }
            ball.lastTouchedRow = peg.row;

            // If collision is predominantly lateral (side of peg, ny close to 0)
            if (Math.abs(ny) < 0.65) {
              if (ball.vy < 0.8) ball.vy = 1.1;
              if (Math.abs(dy) < peg.r) {
                ball.y += 0.8;
                ball.vy += 0.4;
              }
            }

            // Compute reflection
            const dot = ball.vx * nx + ball.vy * ny;
            if (dot < 0) {
              const impulse = -(1 + restitution) * dot;
              ball.vx += nx * impulse;
              ball.vy += ny * impulse;

              // Anti-stuck: if ball hits near top apex of the peg (ny < -0.3)
              // guarantee strong horizontal roll-off impulse away from the peak
              if (ny < -0.3) {
                let rollDir = 0;
                if (Math.abs(dx) > 0.4) {
                  rollDir = Math.sign(dx);
                } else if (ball.targetX !== undefined) {
                  rollDir = ball.targetX >= peg.x ? 1 : -1;
                } else {
                  rollDir = Math.random() > 0.5 ? 1 : -1;
                }

                // If directly on peak, separate horizontally to break equilibrium
                if (Math.abs(dx) < 2.0) {
                  ball.x = peg.x + rollDir * 2.2;
                }

                // Guarantee minimum lateral escape speed
                const minRollSpeed = 0.95;
                if (Math.abs(ball.vx) < minRollSpeed) {
                  ball.vx = rollDir * (minRollSpeed + Math.random() * 0.3);
                } else if (Math.sign(ball.vx) !== rollDir && Math.abs(dx) < 1.0) {
                  ball.vx = rollDir * minRollSpeed;
                }

                // Smooth roll-off: avoid infinite vertical bouncing on peg peak
                if (ball.vy < -0.5) {
                  ball.vy = -0.25;
                }
              }

              // Micro tangential jitter biased toward target
              let targetBias = 0;
              if (ball.targetX !== undefined) {
                const diffX = ball.targetX - ball.x;
                targetBias = Math.sign(diffX) * 0.12;
              }
              const jitter = (Math.random() - 0.5) * this.options.jitterRange + targetBias;
              ball.vx += jitter;

              // Ensure downward movement bias after hitting upper peg half
              if (ball.vy < -1.1) {
                ball.vy = -0.5;
              }

              // Trigger Peg Glow and Sound
              peg.glow = 1.0;
              peg.lastHit = timestamp;
              
              const depthRatio = peg.row / this.rows;
              this.onPegHit(peg, depthRatio);
            }
          }
        }

        // Strict Pyramid Boundaries (Ball can NEVER leave the peg lattice)
        const bounds = this.getPyramidBounds(ball.y);
        if (ball.x - ball.r < bounds.minX) {
          ball.x = bounds.minX + ball.r;
          const dot = ball.vx * bounds.normalLeft.x + ball.vy * bounds.normalLeft.y;
          if (dot < 0) {
            const restitution = 0.65;
            ball.vx -= (1 + restitution) * dot * bounds.normalLeft.x;
            ball.vy -= (1 + restitution) * dot * bounds.normalLeft.y;
            if (ball.vy < 0.6) ball.vy = 0.9;
          }
        } else if (ball.x + ball.r > bounds.maxX) {
          ball.x = bounds.maxX - ball.r;
          const dot = ball.vx * bounds.normalRight.x + ball.vy * bounds.normalRight.y;
          if (dot < 0) {
            const restitution = 0.65;
            ball.vx -= (1 + restitution) * dot * bounds.normalRight.x;
            ball.vy -= (1 + restitution) * dot * bounds.normalRight.y;
            if (ball.vy < 0.8) ball.vy = 0.9;
          }
        }

        // Check Bucket landing
        const bottomY = this.buckets.length > 0 ? this.buckets[0].y : this.height * 0.88;
        if (ball.y >= bottomY + 2 && !ball.settled) {
          // Determine which bucket it fell into
          let landedBucket = null;

          if (ball.targetBucketIndex !== undefined && this.buckets[ball.targetBucketIndex]) {
            landedBucket = this.buckets[ball.targetBucketIndex];
          } else {
            let minDistance = Infinity;
            for (let b = 0; b < this.buckets.length; b++) {
              const bucket = this.buckets[b];
              const dist = Math.abs(ball.x - bucket.centerX);
              if (dist < minDistance) {
                minDistance = dist;
                landedBucket = bucket;
              }
            }
          }

          if (landedBucket) {
            ball.settled = true;
            this.handleBucketLand(ball, landedBucket);
            this.balls.splice(i, 1);
            break;
          }
        }

        // Failsafe cleanup for balls out of bounds
        if (ball.y > this.height + 50) {
          this.balls.splice(i, 1);
          break;
        }
      }
    }

    // Update ball history trails & peg glows
    for (let b of this.balls) {
      b.history.push({ x: b.x, y: b.y });
      if (b.history.length > 7) b.history.shift();
    }

    // Decay peg glow
    for (let peg of this.pegs) {
      if (peg.glow > 0) {
        peg.glow -= dt * 3.5;
        if (peg.glow < 0) peg.glow = 0;
      }
    }

    // Decay bucket animations
    for (let bucket of this.buckets) {
      if (bucket.scale > 1.0) {
        bucket.scale -= dt * 2.2;
        if (bucket.scale < 1.0) bucket.scale = 1.0;
      }
      if (bucket.glow > 0) {
        bucket.glow -= dt * 2.5;
        if (bucket.glow < 0) bucket.glow = 0;
      }
    }

    // Update floating hit effects
    for (let k = this.bucketHitEffects.length - 1; k >= 0; k--) {
      const effect = this.bucketHitEffects[k];
      effect.life -= dt * 1.8;
      effect.y -= dt * 35;
      if (effect.life <= 0) {
        this.bucketHitEffects.splice(k, 1);
      }
    }
  }

  handleBucketLand(ball, bucket) {
    bucket.scale = 1.25;
    bucket.glow = 1.0;

    // Create hit floating text effect
    this.bucketHitEffects.push({
      x: bucket.centerX,
      y: bucket.y - 12,
      text: ball.metadata ? `${ball.metadata.multiplier || ''}` : '',
      life: 1.0,
      color: bucket.color || '#fff'
    });

    this.onBucketLand(bucket.index, ball.metadata, bucket);
  }

  render(timestamp) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // 1. Draw Dispenser Hole at the top
    this.drawDispenser(ctx);

    // 2. Draw Pegs with collision glow
    this.drawPegs(ctx);

    // 3. Draw Buckets at the bottom
    this.drawBuckets(ctx);

    // 4. Draw Ball Trails & Balls (Magenta glow matching screenshot)
    this.drawBalls(ctx);

    // 5. Draw Floating Hit Effects
    this.drawHitEffects(ctx);
  }

  drawDispenser(ctx) {
    const x = this.dispenserX;
    const y = this.dispenserY;
    const r = Math.max(16, this.width * 0.042);

    // Outer dark rim
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r + 2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(20, 16, 45, 0.7)';
    ctx.fill();

    // Deep black hole gradient
    const grad = ctx.createRadialGradient(x, y - 2, 2, x, y, r);
    grad.addColorStop(0, '#0a0817');
    grad.addColorStop(0.85, '#120f26');
    grad.addColorStop(1, '#2c225a');

    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    // Subtle inner shadow / border
    ctx.strokeStyle = 'rgba(120, 100, 200, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  drawPegs(ctx) {
    for (let p = 0; p < this.pegs.length; p++) {
      const peg = this.pegs[p];

      // Draw Bloom when hit
      if (peg.glow > 0.02) {
        ctx.save();
        const bloomR = peg.r * (3.5 + (1 - peg.glow) * 2.5);
        const bloomGrad = ctx.createRadialGradient(peg.x, peg.y, peg.r * 0.5, peg.x, peg.y, bloomR);
        bloomGrad.addColorStop(0, `rgba(255, 255, 255, ${peg.glow * 0.95})`);
        bloomGrad.addColorStop(0.35, `rgba(130, 215, 255, ${peg.glow * 0.7})`);
        bloomGrad.addColorStop(1, 'rgba(100, 150, 255, 0)');

        ctx.beginPath();
        ctx.arc(peg.x, peg.y, bloomR, 0, Math.PI * 2);
        ctx.fillStyle = bloomGrad;
        ctx.fill();
        ctx.restore();
      }

      // Base peg shadow
      ctx.beginPath();
      ctx.arc(peg.x, peg.y + 1.2, peg.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(15, 10, 40, 0.55)';
      ctx.fill();

      // Base peg body (bright white pin)
      ctx.beginPath();
      ctx.arc(peg.x, peg.y, peg.r, 0, Math.PI * 2);
      ctx.fillStyle = peg.glow > 0.2 ? '#ffffff' : '#e6eaf8';
      ctx.fill();

      // Highlight specular dot
      ctx.beginPath();
      ctx.arc(peg.x - peg.r * 0.3, peg.y - peg.r * 0.3, peg.r * 0.35, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.fill();
    }
  }

  drawBuckets(ctx) {
    // Get current multipliers from config
    const currentMultipliers = PLINKO_CONFIG.multipliers[this.rows] 
      ? PLINKO_CONFIG.multipliers[this.rows][window.plinkoRiskLevel || 'regular'] 
      : [];

    for (let i = 0; i < this.buckets.length; i++) {
      const b = this.buckets[i];
      const mult = currentMultipliers[i] !== undefined ? currentMultipliers[i] : 1;
      const colorInfo = PLINKO_CONFIG.getSlotColor(mult, this.rows, window.plinkoRiskLevel || 'regular');
      b.color = colorInfo.bg;

      ctx.save();
      // Apply hit scale bounce
      const scale = b.scale;
      const w = b.width * scale;
      const h = b.height * scale;
      const x = b.centerX - w / 2;
      const y = b.y - (h - b.height) / 2;
      const radius = 4;

      // Glow on hit
      if (b.glow > 0.05) {
        ctx.shadowColor = colorInfo.glow;
        ctx.shadowBlur = 16 * b.glow;
      }

      // Draw rounded slot container
      ctx.beginPath();
      this.roundRect(ctx, x, y, w, h, radius);
      ctx.fillStyle = colorInfo.bg;
      ctx.fill();

      // Top edge highlight for glossy beveled look
      ctx.beginPath();
      ctx.moveTo(x + 2, y + 1.5);
      ctx.lineTo(x + w - 2, y + 1.5);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Multiplier Text
      ctx.shadowBlur = 0;
      ctx.fillStyle = colorInfo.text;
      const fontSize = Math.max(9, Math.min(13, w * 0.42));
      ctx.font = `bold ${fontSize}px "Segoe UI", Roboto, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      
      const label = mult >= 1000 ? '1000' : mult.toString();
      ctx.fillText(label, b.centerX, y + h / 2 + 1);

      ctx.restore();
    }
  }

  drawBalls(ctx) {
    for (let b of this.balls) {
      // 1. Draw glowing trail behind the ball
      if (b.history.length > 1) {
        for (let t = 0; t < b.history.length - 1; t++) {
          const pt = b.history[t];
          const ratio = (t + 1) / b.history.length;
          const trailR = b.r * (0.4 + ratio * 0.5);

          ctx.beginPath();
          ctx.arc(pt.x, pt.y, trailR, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255, 0, 140, ${ratio * 0.35})`;
          ctx.fill();
        }
      }

      // 2. Outer magenta neon bloom
      ctx.save();
      const glowR = b.r * 2.6;
      const bloom = ctx.createRadialGradient(b.x, b.y, b.r * 0.2, b.x, b.y, glowR);
      bloom.addColorStop(0, 'rgba(255, 40, 160, 0.85)');
      bloom.addColorStop(0.5, 'rgba(255, 0, 120, 0.4)');
      bloom.addColorStop(1, 'rgba(255, 0, 120, 0)');

      ctx.beginPath();
      ctx.arc(b.x, b.y, glowR, 0, Math.PI * 2);
      ctx.fillStyle = bloom;
      ctx.fill();

      // 3. Ball core (Vibrant magenta/fuchsia sphere with 3D gradient)
      const ballGrad = ctx.createRadialGradient(
        b.x - b.r * 0.35, 
        b.y - b.r * 0.35, 
        b.r * 0.1, 
        b.x, 
        b.y, 
        b.r
      );
      ballGrad.addColorStop(0, '#ffffff');
      ballGrad.addColorStop(0.25, '#ff4fa8');
      ballGrad.addColorStop(0.75, '#e6006e');
      ballGrad.addColorStop(1, '#9e0046');

      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fillStyle = ballGrad;
      ctx.fill();

      // 4. Subtle border
      ctx.strokeStyle = 'rgba(255, 180, 220, 0.6)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.restore();
    }
  }

  drawHitEffects(ctx) {
    for (let effect of this.bucketHitEffects) {
      ctx.save();
      ctx.font = `bold 14px "Segoe UI", Roboto, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = `rgba(255, 255, 255, ${effect.life})`;
      ctx.shadowColor = effect.color || '#fff';
      ctx.shadowBlur = 10;
      ctx.fillText(`+${effect.text}x`, effect.x, effect.y);
      ctx.restore();
    }
  }

  roundRect(ctx, x, y, width, height, radius) {
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + width - radius, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
    ctx.lineTo(x + width, y + height - radius);
    ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    ctx.lineTo(x + radius, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
  }
}

window.PlinkoPhysics = PlinkoPhysics;
