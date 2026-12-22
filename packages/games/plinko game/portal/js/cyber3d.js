/**
 * NEXUS 3D Cyberpunk Canvas Engine
 * Renders perspective neon grid, floating wireframe crystals, and 3D starfield
 * with interactive mouse parallax — zero external dependencies.
 */
(function () {
  const canvas = document.getElementById('cyber-bg-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  let width = 0;
  let height = 0;
  let dpr = 1;
  let mouseX = 0;
  let mouseY = 0;
  let targetMouseX = 0;
  let targetMouseY = 0;
  let time = 0;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  window.addEventListener('resize', resize);
  window.addEventListener('mousemove', (e) => {
    targetMouseX = (e.clientX / Math.max(1, width) - 0.5) * 2;
    targetMouseY = (e.clientY / Math.max(1, height) - 0.5) * 2;
  });
  resize();

  // 3D Particles
  const particles = Array.from({ length: 95 }, () => ({
    x: (Math.random() - 0.5) * 2400,
    y: (Math.random() - 0.5) * 1400,
    z: Math.random() * 1600 + 100,
    color: Math.random() > 0.45 ? '#00f0ff' : '#ff2a85',
    size: Math.random() * 2.2 + 0.8
  }));

  // Octahedron / Crystal geometry
  function createCrystal(x, y, z, scale, color, speed) {
    const verts = [
      [0, -1.4, 0],
      [1, 0, 0],
      [0, 0, 1],
      [-1, 0, 0],
      [0, 0, -1],
      [0, 1.4, 0]
    ];
    const edges = [
      [0, 1], [0, 2], [0, 3], [0, 4],
      [5, 1], [5, 2], [5, 3], [5, 4],
      [1, 2], [2, 3], [3, 4], [4, 1]
    ];
    return { x, y, z, scale, color, speed, verts, edges, rx: Math.random() * 6, ry: Math.random() * 6 };
  }

  const crystals = [
    createCrystal(-480, -180, 720, 75, '#00f0ff', 0.008),
    createCrystal(510, -140, 820, 90, '#ff2a85', -0.006),
    createCrystal(-620, 140, 980, 55, '#a855f7', 0.01),
    createCrystal(640, 120, 900, 62, '#00f0ff', -0.009)
  ];

  function rotatePoint(p, rx, ry) {
    const [x0, y0, z0] = p;
    // Rotate Y
    const cy = Math.cos(ry);
    const sy = Math.sin(ry);
    const x1 = x0 * cy - z0 * sy;
    const z1 = x0 * sy + z0 * cy;
    // Rotate X
    const cx = Math.cos(rx);
    const sx = Math.sin(rx);
    const y2 = y0 * cx - z1 * sx;
    const z2 = y0 * sx + z1 * cx;
    return [x1, y2, z2];
  }

  function project(x, y, z, fov = 560) {
    const camX = mouseX * 55;
    const camY = mouseY * 30;
    const dz = Math.max(40, z);
    const scale = fov / dz;
    return {
      sx: width / 2 + (x - camX) * scale,
      sy: height / 2 + (y - camY) * scale,
      scale
    };
  }

  function drawCyberGrid() {
    const horizonY = height * 0.56 - mouseY * 22;
    const gridBottom = height + 40;
    const vanishX = width / 2 - mouseX * 70;

    // Horizon glow
    const grad = ctx.createLinearGradient(0, horizonY - 120, 0, gridBottom);
    grad.addColorStop(0, 'rgba(0, 240, 255, 0)');
    grad.addColorStop(0.28, 'rgba(168, 85, 247, 0.16)');
    grad.addColorStop(0.55, 'rgba(0, 240, 255, 0.12)');
    grad.addColorStop(1, 'rgba(5, 4, 15, 0.92)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, horizonY - 120, width, gridBottom - horizonY + 120);

    // Perspective vertical lines
    ctx.lineWidth = 1;
    const numCols = 26;
    for (let i = -numCols; i <= numCols; i++) {
      const spread = i * 115;
      const bottomX = vanishX + spread * 3.8;
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(0, 240, 255, 0.28)' : 'rgba(168, 85, 247, 0.14)';
      ctx.beginPath();
      ctx.moveTo(vanishX + spread * 0.12, horizonY);
      ctx.lineTo(bottomX, gridBottom);
      ctx.stroke();
    }

    // Moving horizontal perspective lines
    const speed = (time * 0.55) % 1;
    const numRows = 16;
    for (let i = 0; i < numRows; i++) {
      const t = (i + speed) / numRows;
      const eased = Math.pow(t, 2.35);
      const y = horizonY + eased * (gridBottom - horizonY);
      const alpha = Math.min(0.45, eased * 0.5);
      ctx.strokeStyle = `rgba(0, 240, 255, ${alpha})`;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Horizon laser line
    ctx.strokeStyle = 'rgba(255, 42, 133, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    ctx.lineTo(width, horizonY);
    ctx.stroke();
  }

  function drawParticles() {
    for (const p of particles) {
      p.z -= 2.4;
      if (p.z <= 40) {
        p.z = 1650;
        p.x = (Math.random() - 0.5) * 2400;
        p.y = (Math.random() - 0.5) * 1400;
      }
      const proj = project(p.x, p.y, p.z);
      if (proj.sx < -20 || proj.sx > width + 20 || proj.sy < -20 || proj.sy > height + 20) continue;
      const alpha = Math.min(0.85, (1650 - p.z) / 1100);
      ctx.fillStyle = p.color;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(proj.sx, proj.sy, Math.max(0.7, p.size * proj.scale * 1.1), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawCrystals() {
    for (const c of crystals) {
      c.ry += c.speed;
      c.rx += c.speed * 0.65;
      const floatY = c.y + Math.sin(time * 1.4 + c.x) * 18;

      const projected = c.verts.map((v) => {
        const [rx, ry, rz] = rotatePoint(v, c.rx, c.ry);
        return project(c.x + rx * c.scale, floatY + ry * c.scale, c.z + rz * c.scale);
      });

      ctx.strokeStyle = c.color;
      ctx.lineWidth = 1.4;
      ctx.shadowColor = c.color;
      ctx.shadowBlur = 12;
      ctx.globalAlpha = 0.55;

      ctx.beginPath();
      for (const [a, b] of c.edges) {
        ctx.moveTo(projected[a].sx, projected[a].sy);
        ctx.lineTo(projected[b].sx, projected[b].sy);
      }
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
    }
  }

  function loop() {
    time += 0.016;
    mouseX += (targetMouseX - mouseX) * 0.06;
    mouseY += (targetMouseY - mouseY) * 0.06;

    // Deep cyber void background
    const bgGrad = ctx.createRadialGradient(width * 0.5, height * 0.25, 40, width * 0.5, height * 0.5, Math.max(width, height));
    bgGrad.addColorStop(0, '#160d36');
    bgGrad.addColorStop(0.45, '#09061a');
    bgGrad.addColorStop(1, '#04030c');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    drawParticles();
    drawCyberGrid();
    drawCrystals();

    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);
})();
